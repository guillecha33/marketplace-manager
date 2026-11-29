package com.disfracesmary.floatingpublisher.ui.overlay

import android.content.Context
import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.disfracesmary.floatingpublisher.ColorDMGold
import com.disfracesmary.floatingpublisher.data.local.DeviceTokenStore
import com.disfracesmary.floatingpublisher.data.repository.ProductRepository
import com.disfracesmary.floatingpublisher.ui.catalog.CatalogScreen
import com.disfracesmary.floatingpublisher.ui.catalog.CatalogViewModel
import com.disfracesmary.floatingpublisher.ui.pair.PairScreen
import com.disfracesmary.floatingpublisher.ui.pair.PairViewModel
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
) {
    val tokenStore = remember { DeviceTokenStore(context) }
    val repository = remember { ProductRepository(tokenStore) }

    // ViewModels (creados manualmente — no hay Hilt en el overlay)
    val pairViewModel = remember { PairViewModel(repository) }
    val catalogViewModel = remember { CatalogViewModel(repository) }
    val productDetailViewModel = remember { ProductDetailViewModel(repository) }

    // Estado de navegación
    var screen by remember {
        mutableStateOf(if (repository.isPaired) Screen.Catalog else Screen.Pair)
    }
    var selectedProductId by remember { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier
            .width(320.dp)
            .background(Color.White, RoundedCornerShape(16.dp))
    ) {
        Column {
            // Barra de título del panel
            PanelHeader(
                screen = screen,
                deviceName = repository.deviceName,
                onClose = onClose,
            )

            // Contenido según pantalla activa
            AnimatedContent(
                targetState = screen,
                transitionSpec = {
                    slideInHorizontally { it } togetherWith slideOutHorizontally { -it }
                },
                label = "overlay_nav",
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
    }
}

@Composable
private fun PanelHeader(
    screen: Screen,
    deviceName: String?,
    onClose: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Punto dorado
        Box(
            modifier = Modifier
                .size(8.dp)
                .background(ColorDMGold, RoundedCornerShape(4.dp))
        )
        Spacer(Modifier.width(8.dp))

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = when (screen) {
                    Screen.Pair   -> "Vincular dispositivo"
                    Screen.Catalog -> "Catálogo DM"
                    Screen.Detail -> "Detalle del producto"
                },
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = ColorDMGold,
            )
            if (deviceName != null && screen != Screen.Pair) {
                Text(deviceName, fontSize = 10.sp, color = Color(0xFF9E9E9E))
            }
        }

        // Botón cerrar
        androidx.compose.material3.TextButton(
            onClick = onClose,
            contentPadding = PaddingValues(horizontal = 4.dp),
        ) {
            Text("✕", fontSize = 16.sp, color = Color(0xFF9E9E9E))
        }
    }
}

enum class Screen { Pair, Catalog, Detail }
