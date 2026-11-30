package com.disfracesmary.floatingpublisher.ui.overlay

import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import coil.compose.AsyncImage
import com.disfracesmary.floatingpublisher.ColorDMGold
import com.disfracesmary.floatingpublisher.R
import com.disfracesmary.floatingpublisher.data.local.DeviceTokenStore
import com.disfracesmary.floatingpublisher.data.repository.ProductRepository
import com.disfracesmary.floatingpublisher.ui.catalog.CatalogScreen
import com.disfracesmary.floatingpublisher.ui.catalog.CatalogViewModel
import com.disfracesmary.floatingpublisher.ui.pair.PairScreen
import com.disfracesmary.floatingpublisher.ui.pair.PairViewModel
import com.disfracesmary.floatingpublisher.ui.newproduct.openNewProductInChrome
import com.disfracesmary.floatingpublisher.ui.product.ProductDetailScreen
import com.disfracesmary.floatingpublisher.ui.product.ProductDetailViewModel

/**
 * Contenedor principal del panel flotante.
 * Gestiona la navegación entre: Emparejamiento → Catálogo → Detalle de producto.
 */
@Composable
fun OverlayContainer(
    context: Context,
    onClose: () -> Unit,
    onResizeDrag: (dx: Float, dy: Float) -> Unit = { _, _ -> },
) {
    val tokenStore = remember { DeviceTokenStore(context) }
    val repository = remember { ProductRepository(tokenStore) }

    // ViewModels (creados manualmente — no hay Hilt en el overlay)
    val pairViewModel = remember { PairViewModel(repository) }
    val catalogViewModel = remember { CatalogViewModel(repository) }
    val productDetailViewModel = remember { ProductDetailViewModel(repository) }

    // Estado de navegación — restaurado desde SharedPreferences
    val prefs = remember { context.getSharedPreferences("panel_prefs", Context.MODE_PRIVATE) }
    var selectedProductId by remember {
        mutableStateOf(prefs.getString("last_product_id", null))
    }
    var screen by remember {
        val saved = prefs.getString("last_screen", null)
        mutableStateOf(
            when {
                !repository.isPaired -> Screen.Pair
                saved == "Detail" && selectedProductId != null -> Screen.Detail
                else -> Screen.Catalog
            }
        )
    }

    // Persistir navegación al cambiar
    LaunchedEffect(screen, selectedProductId) {
        prefs.edit()
            .putString("last_screen", screen.name)
            .also { if (selectedProductId != null) it.putString("last_product_id", selectedProductId) }
            .apply()
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .fillMaxHeight()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Barra de título del panel
            val scope = rememberCoroutineScope()
            PanelHeader(
                screen = screen,
                deviceName = repository.deviceName,
                onClose = onClose,
                onNewProduct = {
                    openNewProductInChrome(context)
                    onClose()
                },
                onUbicacion = { scope.launch { copyAssetToClipboard(context, "ubicacion.png") } },
                onDeposito  = { scope.launch { copyAssetToClipboard(context, "deposito.png") } },
            )

            // Contenido según pantalla activa
            AnimatedContent(
                targetState = screen,
                transitionSpec = {
                    slideInHorizontally { it } togetherWith slideOutHorizontally { -it }
                },
                label = "overlay_nav",
                modifier = Modifier.weight(1f),
            ) { currentScreen ->
                when (currentScreen) {
                    Screen.Pair -> {
                        PairScreen(
                            viewModel = pairViewModel,
                            onPaired = {
                                // Reiniciar catálogo con nuevo token
                                catalogViewModel.loadProducts()
                                screen = Screen.Catalog
                            },
                        )
                    }

                    Screen.Catalog -> {
                        CatalogScreen(
                            viewModel = catalogViewModel,
                            onProductClick = { productId ->
                                selectedProductId = productId
                                screen = Screen.Detail
                            },
                            onUnauthorized = {
                                // Token revocado — volver a emparejar
                                tokenStore.clearCredentials()
                                screen = Screen.Pair
                            },
                        )
                    }

                    Screen.Detail -> {
                        val productId = selectedProductId
                        if (productId != null) {
                            ProductDetailScreen(
                                productId = productId,
                                viewModel = productDetailViewModel,
                                onBack = { screen = Screen.Catalog },
                            )
                        }
                    }


                }
            }
        }

        // Handle de redimensionamiento (esquina inferior derecha)
        val handleColor = Color(0xFFBBBBBB)
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .size(32.dp)
                .pointerInput(Unit) {
                    detectDragGestures { change, dragAmount ->
                        change.consume()
                        onResizeDrag(dragAmount.x, dragAmount.y)
                    }
                }
                .drawBehind {
                    val stroke = 1.8.dp.toPx()
                    val offsets = listOf(6.dp.toPx(), 11.dp.toPx(), 16.dp.toPx())
                    offsets.forEach { o ->
                        drawLine(
                            color = handleColor,
                            start = Offset(size.width - o, size.height - 2.dp.toPx()),
                            end = Offset(size.width - 2.dp.toPx(), size.height - o),
                            strokeWidth = stroke,
                            cap = StrokeCap.Round,
                        )
                    }
                },
        )
    }
}

@Composable
private fun PanelHeader(
    screen: Screen,
    deviceName: String?,
    onClose: () -> Unit,
    onNewProduct: () -> Unit,
    onUbicacion: () -> Unit,
    onDeposito: () -> Unit,
) {
    var ubicacionCopied by remember { mutableStateOf(false) }
    var depositoCopied  by remember { mutableStateOf(false) }

    Column {
        // Franja principal del header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFFFAF7F0))
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Logo DM
            AsyncImage(
                model = R.drawable.logo_dm,
                contentDescription = "Disfraces Mary",
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(8.dp)),
                contentScale = androidx.compose.ui.layout.ContentScale.Fit,
            )
            Spacer(Modifier.width(8.dp))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = when (screen) {
                        Screen.Pair    -> "Vincular dispositivo"
                        Screen.Catalog -> "Catálogo"
                        Screen.Detail  -> "Detalle"
                    },
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFF7A5C1E),
                )
                if (deviceName != null && screen != Screen.Pair) {
                    Text(deviceName, fontSize = 10.sp, color = Color(0xFFAA9060))
                }
            }

            // Botón "+" nuevo producto
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .background(Color(0xFF4CAF50), RoundedCornerShape(8.dp))
                    .clickable { onNewProduct() },
                contentAlignment = Alignment.Center,
            ) {
                Text("+", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = Color.White, lineHeight = 20.sp)
            }
            Spacer(Modifier.width(4.dp))

            // Botón cerrar
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .background(Color(0xFFE53935), RoundedCornerShape(8.dp))
                    .clickable { onClose() },
                contentAlignment = Alignment.Center,
            ) {
                Text("✕", fontSize = 14.sp, color = Color.White, lineHeight = 14.sp)
            }
        }

        // Barra secundaria: accesos rápidos
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFFF5EDD8))
                .padding(horizontal = 10.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = "Copiar:",
                fontSize = 10.sp,
                color = Color(0xFFAA9060),
            )
            TextButton(
                onClick = {
                    onUbicacion()
                    ubicacionCopied = true
                    depositoCopied = false
                },
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                modifier = Modifier.height(28.dp),
            ) {
                Text(
                    text = if (ubicacionCopied) "✓ Ubicación" else "📍 Ubicación",
                    fontSize = 10.sp,
                    color = if (ubicacionCopied) Color(0xFF4CAF50) else Color(0xFF7A5C1E),
                )
            }
            TextButton(
                onClick = {
                    onDeposito()
                    depositoCopied = true
                    ubicacionCopied = false
                },
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                modifier = Modifier.height(28.dp),
            ) {
                Text(
                    text = if (depositoCopied) "✓ Depósito" else "💳 Depósito",
                    fontSize = 10.sp,
                    color = if (depositoCopied) Color(0xFF4CAF50) else Color(0xFF7A5C1E),
                )
            }
        }
    }
}

enum class Screen { Pair, Catalog, Detail }

/** Copia una imagen bundled en assets al portapapeles vía MediaStore. */
private suspend fun copyAssetToClipboard(context: Context, assetName: String) =
    withContext(Dispatchers.IO) {
        try {
            val bytes = context.assets.open(assetName).use { it.readBytes() }
            val filename = "dm_${assetName.removeSuffix(".png")}_${System.currentTimeMillis()}.jpg"
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, filename)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/DM-Catalog")
            }
            val uri = context.contentResolver.insert(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values
            ) ?: return@withContext
            context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
            val clip = ClipData.newUri(context.contentResolver, "DM Image", uri)
            (context.getSystemService(ClipboardManager::class.java)).setPrimaryClip(clip)
        } catch (_: Exception) {}
    }
