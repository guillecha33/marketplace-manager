package com.disfracesmary.floatingpublisher.ui.product

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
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
import com.disfracesmary.floatingpublisher.model.ProductDetail
import com.disfracesmary.floatingpublisher.model.ProductStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.net.URL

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
                        modifier = Modifier.fillMaxSize(),
                    )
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

            // Compartir fotos
            if (product.images.isNotEmpty()) {
                SectionLabel("FOTOGRAFÍAS")
                var isSharingPhotos by remember { mutableStateOf(false) }

                ActionButton(
                    label = if (isSharingPhotos) "Preparando fotos…" else "Compartir fotos (${product.images.size})",
                    bgColor = Color(0xFF2C2C2C),
                    textColor = Color.White,
                    enabled = !isSharingPhotos,
                    onClick = {
                        scope.launch {
                            isSharingPhotos = true
                            shareImages(context, product)
                            isSharingPhotos = false
                        }
                    },
                )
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

private suspend fun shareImages(context: Context, product: ProductDetail) {
    withContext(Dispatchers.IO) {
        try {
            val files = product.images.mapIndexedNotNull { index, img ->
                try {
                    val bytes = URL(img.url).readBytes()
                    val ext = img.url.substringAfterLast('.', "jpg").take(4)
                    val file = File(context.cacheDir, "dm-foto-${index + 1}.$ext")
                    file.writeBytes(bytes)
                    FileProvider.getUriForFile(
                        context,
                        "${context.packageName}.fileprovider",
                        file,
                    )
                } catch (_: Exception) { null }
            }

            if (files.isEmpty()) return@withContext

            val shareIntent = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = "image/*"
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(files))
                putExtra(Intent.EXTRA_SUBJECT, product.publishTitle)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            context.startActivity(Intent.createChooser(shareIntent, "Compartir fotos").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            })
        } catch (_: Exception) {}
    }
}
