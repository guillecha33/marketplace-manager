package com.disfracesmary.floatingpublisher.ui.product

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import coil.compose.AsyncImage
import com.disfracesmary.floatingpublisher.ColorDMGold
import com.disfracesmary.floatingpublisher.ColorDMGoldDark
import com.disfracesmary.floatingpublisher.ColorDMText
import com.disfracesmary.floatingpublisher.accessibility.MessengerAutopasteService
import com.disfracesmary.floatingpublisher.model.ProductDetail
import com.disfracesmary.floatingpublisher.model.ProductImage
import com.disfracesmary.floatingpublisher.model.ProductStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.net.URL

// ── Estado de compartir todas las fotos ───────────────────────────────────────

private sealed class ShareAllState {
    object Idle : ShareAllState()
    data class Preparing(val done: Int, val total: Int) : ShareAllState()
}

// ── Pantalla principal ────────────────────────────────────────────────────────

@Composable
fun ProductDetailScreen(
    productId: String,
    viewModel: ProductDetailViewModel,
    onBack: () -> Unit,
) {
    val state by viewModel.state.collectAsState()
    val copyToast by viewModel.copyToast.collectAsState()
    val context = LocalContext.current

    LaunchedEffect(productId) {
        viewModel.load(productId)
    }

    // Toast de copiado
    LaunchedEffect(copyToast) {
        if (copyToast != null) {
            kotlinx.coroutines.delay(2000)
            viewModel.clearCopyToast()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.White, RoundedCornerShape(16.dp))
    ) {
        when (val s = state) {
            is ProductDetailUiState.Loading -> {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(300.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(color = ColorDMGold)
                }
            }

            is ProductDetailUiState.Error -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(s.message, color = Color(0xFF757575), fontSize = 14.sp)
                    Button(
                        onClick = { viewModel.load(productId) },
                        colors = ButtonDefaults.buttonColors(containerColor = ColorDMGold),
                    ) { Text("Reintentar") }
                    TextButton(onClick = onBack) { Text("Volver", color = ColorDMGoldDark) }
                }
            }

            is ProductDetailUiState.Unauthorized -> {
                // El overlay container maneja la navegación
                LaunchedEffect(Unit) { onBack() }
            }

            is ProductDetailUiState.Success -> {
                ProductDetailContent(
                    product = s.product,
                    onBack = onBack,
                    onCopyTitle = {
                        copyToClipboard(context, "titulo", s.product.publishTitle)
                        viewModel.notifyCopied("Título")
                    },
                    onCopyDescription = {
                        copyToClipboard(context, "descripcion", s.product.publishDescription)
                        viewModel.notifyCopied("Descripción")
                    },
                    onOpenMarketplace = {
                        openUrl(context, "https://www.facebook.com/marketplace/create/item")
                    },
                )
            }
        }

        // Toast superpuesto
        if (copyToast != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 16.dp)
                    .background(Color(0xFF323232), RoundedCornerShape(8.dp))
                    .padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                Text(copyToast!!, color = Color.White, fontSize = 13.sp)
            }
        }
    }
}

@Composable
private fun ProductDetailContent(
    product: ProductDetail,
    onBack: () -> Unit,
    onCopyTitle: () -> Unit,
    onCopyDescription: () -> Unit,
    onOpenMarketplace: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()
    val pagerState = rememberPagerState(pageCount = { product.images.size })

    // Estado compartido para "copiar imagen" — usado tanto en el toque de imagen como en el botón
    var isCopyingImage by remember { mutableStateOf(false) }
    var tapCopyMessage by remember { mutableStateOf<String?>(null) }

    // Limpiar mensaje de toque tras 2 segundos
    LaunchedEffect(tapCopyMessage) {
        if (tapCopyMessage != null) {
            kotlinx.coroutines.delay(2000)
            tapCopyMessage = null
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(scrollState)
    ) {
        // Header con botón volver
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver", tint = ColorDMText)
            }
            Text(
                text = product.sku,
                fontSize = 12.sp,
                color = Color(0xFF9E9E9E),
                modifier = Modifier.weight(1f),
            )
            val status = ProductStatus.from(product.status)
            val statusColor = when (product.status) {
                "ACTIVE"       -> Color(0xFF4CAF50)
                "SOLD"         -> Color(0xFFE53935)
                "OUT_OF_STOCK" -> Color(0xFFFF9800)
                else           -> Color(0xFF9E9E9E)
            }
            Text(status.label, fontSize = 12.sp, color = statusColor, fontWeight = FontWeight.Medium)
        }

        HorizontalDivider(color = Color(0xFFEEEEEE))

        // Galería de imágenes
        if (product.images.isNotEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
            ) {
                HorizontalPager(
                    state = pagerState,
                    modifier = Modifier.fillMaxSize(),
                ) { page ->
                    AsyncImage(
                        model = product.images[page].url,
                        contentDescription = "Foto ${page + 1}",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxSize()
                            .clickable(enabled = !isCopyingImage) {
                                scope.launch {
                                    isCopyingImage = true
                                    tapCopyMessage = null
                                    val img = product.images[page]
                                    val galleryUri = saveImageToGallery(context, img.url, product.publishTitle)
                                    tapCopyMessage = if (galleryUri != null) {
                                        copyImageToClipboard(context, galleryUri)
                                        "✓ Copiada"
                                    } else {
                                        "Error al copiar"
                                    }
                                    isCopyingImage = false
                                }
                            },
                    )
                }

                // Badge de feedback al tocar imagen
                tapCopyMessage?.let { msg ->
                    Box(
                        modifier = Modifier
                            .align(Alignment.Center)
                            .background(Color(0xCC000000), RoundedCornerShape(8.dp))
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                    ) {
                        Text(msg, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                }

                // Indicador de copia en progreso
                if (isCopyingImage) {
                    Box(
                        modifier = Modifier.align(Alignment.Center),
                    ) {
                        CircularProgressIndicator(color = ColorDMGold, modifier = Modifier.size(32.dp))
                    }
                }
                // Indicadores de página
                if (product.images.size > 1) {
                    Row(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .padding(bottom = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        repeat(product.images.size) { index ->
                            Box(
                                modifier = Modifier
                                    .size(if (index == pagerState.currentPage) 8.dp else 6.dp)
                                    .background(
                                        if (index == pagerState.currentPage) ColorDMGold else Color(0x60B88A44),
                                        CircleShape,
                                    )
                            )
                        }
                    }
                }
                // Contador
                if (product.images.size > 1) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                            .background(Color(0x80000000), RoundedCornerShape(12.dp))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        Text(
                            "${pagerState.currentPage + 1}/${product.images.size}",
                            color = Color.White,
                            fontSize = 11.sp,
                        )
                    }
                }
            }
        }

        // Contenido principal
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Precio
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "$${"%.2f".format(product.price)}",
                    fontSize = 22.sp,
                    fontWeight = FontWeight.Bold,
                    color = ColorDMGold,
                )
                if (product.salePrice != null) {
                    Text(
                        text = "$${"%.2f".format(product.salePrice)}",
                        fontSize = 16.sp,
                        color = Color(0xFF4CAF50),
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                if (product.stock > 0) {
                    Text(
                        text = "${product.stock} disponibles",
                        fontSize = 12.sp,
                        color = Color(0xFF757575),
                    )
                }
            }

            // Metadatos: categoría, temporada, condición
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (!product.category.isNullOrBlank()) {
                    Surface(color = Color(0xFFE3F2FD), shape = RoundedCornerShape(6.dp)) {
                        Text(product.category, fontSize = 11.sp, color = Color(0xFF1565C0),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                    }
                }
                if (!product.season.isNullOrBlank()) {
                    Surface(color = Color(0xFFFFF3E0), shape = RoundedCornerShape(6.dp)) {
                        Text(product.season, fontSize = 11.sp, color = Color(0xFFE65100),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                    }
                }
                if (product.condition == "used") {
                    Surface(color = Color(0xFFFCE4EC), shape = RoundedCornerShape(6.dp)) {
                        Text("Usado", fontSize = 11.sp, color = Color(0xFFC62828),
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                    }
                }
            }

            // Variantes (tallas/colores)
            if (product.variants.isNotEmpty()) {
                SectionLabel("VARIANTES")
                Surface(color = Color(0xFFFAFAFA), shape = RoundedCornerShape(8.dp)) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        product.variants.forEach { v ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = listOfNotNull(v.size, v.color).joinToString(" · ").ifEmpty { "—" },
                                    fontSize = 13.sp, color = ColorDMText,
                                )
                                Text(
                                    text = "${v.stock} uds",
                                    fontSize = 13.sp, color = Color(0xFF757575),
                                )
                            }
                        }
                    }
                }
            }

            // Aviso si no hay draft
            if (!product.hasDraft) {
                Surface(
                    color = Color(0xFFFFF8E7),
                    shape = RoundedCornerShape(8.dp),
                ) {
                    Text(
                        text = "⚠ Sin borrador generado. Se usará el título y descripción del catálogo.",
                        fontSize = 12.sp,
                        color = ColorDMGoldDark,
                        modifier = Modifier.padding(10.dp),
                    )
                }
            }

            // Título para publicar
            SectionLabel("TÍTULO PARA FACEBOOK")
            Surface(
                color = Color(0xFFFAFAFA),
                shape = RoundedCornerShape(8.dp),
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(
                        text = product.publishTitle,
                        fontSize = 14.sp,
                        color = ColorDMText,
                        fontWeight = FontWeight.Medium,
                    )
                    Spacer(Modifier.height(8.dp))
                    ActionButton(
                        label = "Copiar título",
                        bgColor = ColorDMGold,
                        textColor = Color.White,
                        onClick = onCopyTitle,
                    )
                }
            }

            // Descripción para publicar
            SectionLabel("DESCRIPCIÓN PARA FACEBOOK")
            Surface(
                color = Color(0xFFFAFAFA),
                shape = RoundedCornerShape(8.dp),
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(
                        text = product.publishDescription,
                        fontSize = 13.sp,
                        color = Color(0xFF555555),
                        lineHeight = 20.sp,
                    )
                    Spacer(Modifier.height(8.dp))
                    ActionButton(
                        label = "Copiar descripción",
                        bgColor = ColorDMGold,
                        textColor = Color.White,
                        onClick = onCopyDescription,
                    )
                }
            }

            // ── Fotografías ───────────────────────────────────────────────────
            if (product.images.isNotEmpty()) {
                SectionLabel("FOTOGRAFÍAS")

                var shareAllState by remember { mutableStateOf<ShareAllState>(ShareAllState.Idle) }
                var shareMessage by remember { mutableStateOf<String?>(null) }
                var isSharingCurrent by remember { mutableStateOf(false) }
                var isSavingGallery by remember { mutableStateOf(false) }
                val anySharing = shareAllState !is ShareAllState.Idle
                        || isSharingCurrent || isSavingGallery || isCopyingImage

                // Copiar imagen al portapapeles (mismo mecanismo que el toque en la imagen)
                ActionButton(
                    label = if (isCopyingImage) "Copiando…" else "Copiar imagen",
                    bgColor = Color(0xFF0084FF),
                    textColor = Color.White,
                    enabled = !anySharing,
                    onClick = {
                        scope.launch {
                            isCopyingImage = true
                            shareMessage = null
                            try {
                                val img = product.images[pagerState.currentPage]
                                val galleryUri = saveImageToGallery(context, img.url, product.publishTitle)
                                shareMessage = if (galleryUri != null) {
                                    copyImageToClipboard(context, galleryUri)
                                    "✓ Imagen copiada — pégala en Messenger"
                                } else {
                                    "No se pudo copiar la imagen. Verifica tu conexión."
                                }
                            } finally {
                                isCopyingImage = false
                            }
                        }
                    },
                )

                Spacer(Modifier.height(6.dp))

                // Guardar en galería
                ActionButton(
                    label = if (isSavingGallery) "Guardando…" else "Guardar en galería",
                    bgColor = Color(0xFF4CAF50),
                    textColor = Color.White,
                    enabled = !anySharing,
                    onClick = {
                        scope.launch {
                            isSavingGallery = true
                            shareMessage = null
                            try {
                                val currentPage = pagerState.currentPage
                                val img = product.images[currentPage]
                                val saved = saveImageToGallery(context, img.url, product.publishTitle) != null
                                shareMessage = if (saved)
                                    "Guardada en Galería › DM-Catalog"
                                else
                                    "No se pudo guardar la imagen."
                            } finally {
                                isSavingGallery = false
                            }
                        }
                    },
                )

                Spacer(Modifier.height(6.dp))

                // Mejora D — Compartir esta foto (la visible en el pager)
                ActionButton(
                    label = when {
                        isSharingCurrent -> "Compartiendo…"
                        product.images.size > 1 ->
                            "Compartir esta foto (${pagerState.currentPage + 1}/${product.images.size})"
                        else -> "Compartir foto"
                    },
                    bgColor = Color(0xFF555555),
                    textColor = Color.White,
                    enabled = !anySharing,
                    onClick = {
                        scope.launch {
                            isSharingCurrent = true
                            shareMessage = null
                            try {
                                val currentPage = pagerState.currentPage
                                val img = product.images[currentPage]
                                val ok = shareSingleImage(context, img.url, currentPage + 1)
                                if (!ok) {
                                    shareMessage = "No se pudo descargar la foto. Verifica tu conexión."
                                }
                            } finally {
                                isSharingCurrent = false
                            }
                        }
                    },
                )

                // Compartir todas (solo cuando hay más de una imagen)
                if (product.images.size > 1) {
                    Spacer(Modifier.height(6.dp))

                    // Mejora B — Progreso real y manejo de errores parciales
                    ActionButton(
                        label = when (val s = shareAllState) {
                            is ShareAllState.Idle -> "Compartir todas (${product.images.size})"
                            is ShareAllState.Preparing -> "Preparando: ${s.done}/${s.total}"
                        },
                        bgColor = Color(0xFF2C2C2C),
                        textColor = Color.White,
                        enabled = !anySharing,
                        onClick = {
                            scope.launch {
                                shareAllState = ShareAllState.Preparing(0, product.images.size)
                                shareMessage = null
                                try {
                                    val (uris, failed) = downloadImages(
                                        context = context,
                                        images = product.images,
                                        onProgress = { done, total ->
                                            shareAllState = ShareAllState.Preparing(done, total)
                                        },
                                    )
                                    when {
                                        uris.isEmpty() -> {
                                            // Todas fallaron — no abrir el chooser
                                            shareMessage = "No se pudo descargar ninguna foto. Verifica tu conexión."
                                        }
                                        failed > 0 -> {
                                            // Parcial — compartir las disponibles e informar
                                            launchShareIntent(context, uris, product.publishTitle)
                                            shareMessage =
                                                "${uris.size} de ${product.images.size} fotos disponibles ($failed no descargó)."
                                        }
                                        else -> {
                                            // Éxito total
                                            launchShareIntent(context, uris, product.publishTitle)
                                        }
                                    }
                                } finally {
                                    shareAllState = ShareAllState.Idle
                                }
                            }
                        },
                    )
                }

                // Mensaje de error o advertencia parcial
                shareMessage?.let { msg ->
                    LaunchedEffect(msg) {
                        kotlinx.coroutines.delay(5000)
                        shareMessage = null
                    }
                    Text(
                        text = msg,
                        fontSize = 12.sp,
                        color = if (msg.startsWith("No se pudo")) Color(0xFFE53935) else Color(0xFFB88A44),
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }

            Spacer(Modifier.height(4.dp))
            HorizontalDivider(color = Color(0xFFEEEEEE))
            Spacer(Modifier.height(4.dp))

            // Abrir Facebook Marketplace
            ActionButton(
                label = "Abrir Facebook Marketplace",
                bgColor = Color(0xFF1877F2),
                textColor = Color.White,
                onClick = onOpenMarketplace,
            )

            // Volver al catálogo
            ActionButton(
                label = "← Volver al catálogo",
                bgColor = Color(0xFFF5F5F5),
                textColor = Color(0xFF757575),
                onClick = onBack,
            )

            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        fontSize = 10.sp,
        color = Color(0xFF9E9E9E),
        letterSpacing = 0.5.sp,
        fontWeight = FontWeight.Medium,
    )
}

@Composable
private fun ActionButton(
    label: String,
    bgColor: Color,
    textColor: Color,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier
            .fillMaxWidth()
            .height(44.dp),
        shape = RoundedCornerShape(10.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = bgColor,
            contentColor = textColor,
            disabledContainerColor = bgColor.copy(alpha = 0.5f),
        ),
        contentPadding = PaddingValues(horizontal = 16.dp),
    ) {
        Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

private fun copyToClipboard(context: Context, label: String, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
}

private fun openUrl(context: Context, url: String) {
    try {
        context.startActivity(
            Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                setPackage("com.facebook.katana")
            }
        )
    } catch (_: Exception) {
        context.startActivity(
            Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
        )
    }
}

/**
 * Descarga las imágenes una a una, reportando progreso tras cada intento.
 * Devuelve (URIs descargadas, cantidad de fallos).
 * Las imágenes que fallan se omiten — el caller decide si compartir las disponibles.
 */
private suspend fun downloadImages(
    context: Context,
    images: List<ProductImage>,
    onProgress: (done: Int, total: Int) -> Unit,
): Pair<List<Uri>, Int> = withContext(Dispatchers.IO) {
    var done = 0
    var failed = 0
    val uris = images.mapIndexedNotNull { index, img ->
        val uri = try {
            val bytes = URL(img.url).readBytes()
            val ext = img.url.substringAfterLast('.', "jpg").take(4)
            val file = File(context.cacheDir, "dm-foto-${index + 1}.$ext")
            file.writeBytes(bytes)
            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        } catch (_: Exception) {
            failed++
            null
        }
        done++
        withContext(Dispatchers.Main) { onProgress(done, images.size) }
        uri
    }
    Pair(uris, failed)
}

/**
 * Descarga y comparte una sola imagen (la foto actualmente visible en el pager).
 * Devuelve true si tuvo éxito, false si falló la descarga.
 */
private suspend fun shareSingleImage(
    context: Context,
    imageUrl: String,
    index: Int,
): Boolean = withContext(Dispatchers.IO) {
    try {
        val bytes = URL(imageUrl).readBytes()
        val ext = imageUrl.substringAfterLast('.', "jpg").take(4)
        val file = File(context.cacheDir, "dm-foto-current.$ext")
        file.writeBytes(bytes)
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        launchShareIntent(context, listOf(uri), "Foto $index")
        true
    } catch (_: Exception) {
        false
    }
}

/**
 * Copia la URI de una imagen al portapapeles del sistema.
 * El usuario puede pegarla directamente en Messenger u otras apps.
 */
private fun copyImageToClipboard(context: Context, uri: Uri) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    val clip = ClipData.newUri(context.contentResolver, "DM producto", uri)
    clipboard.setPrimaryClip(clip)
}

/**
 * Descarga la imagen y la envía directamente a Messenger via ACTION_SEND con
 * setPackage("com.facebook.orca"). No muestra el chooser de Android — abre
 * Messenger directamente con la imagen adjunta. El usuario elige la conversación
 * y toca Enviar.
 * Devuelve true si el intent se lanzó, false si la descarga o el launch falló.
 */
private suspend fun sendDirectToMessenger(context: Context, imageUrl: String): Boolean =
    withContext(Dispatchers.IO) {
        try {
            val bytes = URL(imageUrl).readBytes()
            val ext = imageUrl.substringAfterLast('.', "jpg").take(4)
            val file = File(context.cacheDir, "dm-messenger-share.$ext")
            file.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(
                context, "${context.packageName}.fileprovider", file
            )
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "image/*"
                putExtra(Intent.EXTRA_STREAM, uri)
                setPackage(MessengerAutopasteService.MESSENGER_PACKAGE)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            // Si Messenger no está instalado, lanzar el chooser normal como fallback
            if (context.packageManager.resolveActivity(intent, 0) != null) {
                context.startActivity(intent)
            } else {
                launchShareIntent(context, listOf(uri), "Foto")
            }
            true
        } catch (_: Exception) {
            false
        }
    }

/**
 * Guarda una imagen (URL remota) en la galería del dispositivo usando MediaStore.
 * Carpeta: Imágenes / DM-Catalog
 * No requiere permisos en Android 10+ (minSdk = 29).
 * Devuelve la URI pública del archivo o null si falló.
 */
private suspend fun saveImageToGallery(context: Context, imageUrl: String, productTitle: String): Uri? =
    withContext(Dispatchers.IO) {
        try {
            val bytes = URL(imageUrl).readBytes()
            val filename = "${productTitle.take(30).replace(Regex("[^a-zA-Z0-9_\\-]"), "_")}" +
                    "_${System.currentTimeMillis()}.jpg"
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, filename)
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                put(MediaStore.Images.Media.RELATIVE_PATH,
                    "${Environment.DIRECTORY_PICTURES}/DM-Catalog")
            }
            val uri = context.contentResolver.insert(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values
            ) ?: return@withContext null
            context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
            uri
        } catch (_: Exception) {
            null
        }
    }

/**
 * Lanza el chooser de Android para compartir una o varias imágenes.
 * Una imagen → ACTION_SEND. Varias → ACTION_SEND_MULTIPLE.
 */
private fun launchShareIntent(context: Context, uris: List<Uri>, title: String) {
    val intent = if (uris.size == 1) {
        Intent(Intent.ACTION_SEND).apply {
            type = "image/*"
            putExtra(Intent.EXTRA_STREAM, uris[0])
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    } else {
        Intent(Intent.ACTION_SEND_MULTIPLE).apply {
            type = "image/*"
            putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
            putExtra(Intent.EXTRA_SUBJECT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }
    context.startActivity(
        Intent.createChooser(
            intent,
            if (uris.size == 1) "Compartir foto" else "Compartir fotos",
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    )
}
