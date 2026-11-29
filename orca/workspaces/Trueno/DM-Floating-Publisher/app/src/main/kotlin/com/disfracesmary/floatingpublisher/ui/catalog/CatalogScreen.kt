package com.disfracesmary.floatingpublisher.ui.catalog

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.disfracesmary.floatingpublisher.ColorDMGold
import com.disfracesmary.floatingpublisher.ColorDMText
import com.disfracesmary.floatingpublisher.model.ProductStatus
import com.disfracesmary.floatingpublisher.model.ProductSummary

@Composable
fun CatalogScreen(
    viewModel: CatalogViewModel,
    onProductClick: (String) -> Unit,
    onUnauthorized: () -> Unit,
) {
    val state by viewModel.state.collectAsState()
    val listState = rememberLazyListState()

    // Detectar si llegamos al final para cargar más
    val shouldLoadMore by remember {
        derivedStateOf {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            val totalItems = listState.layoutInfo.totalItemsCount
            lastVisible >= totalItems - 3 && state.hasMore && !state.isLoadingMore
        }
    }

    LaunchedEffect(shouldLoadMore) {
        if (shouldLoadMore) viewModel.loadMore()
    }

    LaunchedEffect(state.isUnauthorized) {
        if (state.isUnauthorized) onUnauthorized()
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color.White, RoundedCornerShape(16.dp))
    ) {
        // Encabezado con barra de búsqueda
        CatalogHeader(
            query = state.query,
            onQueryChange = viewModel::onSearchQuery,
            onClearQuery = { viewModel.onSearchQuery("") },
        )

        HorizontalDivider(color = Color(0xFFEEEEEE))

        Box(modifier = Modifier.fillMaxWidth()) {
            when {
                state.isLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(color = ColorDMGold, modifier = Modifier.size(32.dp))
                    }
                }

                state.error != null -> {
                    ErrorState(message = state.error!!, onRetry = viewModel::loadProducts)
                }

                state.products.isEmpty() -> {
                    EmptyState(query = state.query)
                }

                else -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxWidth(),
                        contentPadding = PaddingValues(bottom = 8.dp),
                    ) {
                        items(state.products, key = { it.id }) { product ->
                            ProductRow(
                                product = product,
                                onClick = { onProductClick(product.id) },
                            )
                        }
                        if (state.isLoadingMore) {
                            item {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    CircularProgressIndicator(
                                        color = ColorDMGold,
                                        modifier = Modifier.size(24.dp),
                                        strokeWidth = 2.dp,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CatalogHeader(
    query: String,
    onQueryChange: (String) -> Unit,
    onClearQuery: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("Buscar disfraz…", fontSize = 14.sp) },
            leadingIcon = {
                Icon(Icons.Default.Search, contentDescription = null, tint = Color(0xFF9E9E9E))
            },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = onClearQuery) {
                        Icon(Icons.Default.Clear, contentDescription = "Limpiar", tint = Color(0xFF9E9E9E))
                    }
                }
            },
            singleLine = true,
            modifier = Modifier.weight(1f),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = ColorDMGold,
                focusedLabelColor = ColorDMGold,
                cursorColor = ColorDMGold,
            ),
            shape = RoundedCornerShape(10.dp),
        )
    }
}

@Composable
private fun ProductRow(
    product: ProductSummary,
    onClick: () -> Unit,
) {
    val status = ProductStatus.from(product.status)
    val statusColor = when (product.status) {
        "ACTIVE"       -> Color(0xFF4CAF50)
        "SOLD"         -> Color(0xFFE53935)
        "OUT_OF_STOCK" -> Color(0xFFFF9800)
        "PAUSED"       -> Color(0xFF9E9E9E)
        else           -> Color(0xFF9E9E9E)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Imagen de portada
        Box(
            modifier = Modifier
                .size(56.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(Color(0xFFF5F5F5)),
            contentAlignment = Alignment.Center,
        ) {
            if (product.coverImage != null) {
                AsyncImage(
                    model = product.coverImage.url,
                    contentDescription = product.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Text("DM", color = Color(0xFFCCCCCC), fontSize = 14.sp, fontWeight = FontWeight.Bold)
            }
        }

        // Info
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = product.title,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                color = ColorDMText,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(2.dp))
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "$${"%.2f".format(product.price)}",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = ColorDMGold,
                )
                // Indicador de estado
                Row(
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(6.dp)
                            .background(statusColor, RoundedCornerShape(3.dp))
                    )
                    Text(
                        text = status.label,
                        fontSize = 11.sp,
                        color = statusColor,
                    )
                }
            }
        }

        // Flecha
        Text("›", fontSize = 20.sp, color = Color(0xFFCCCCCC))
    }

    HorizontalDivider(
        modifier = Modifier.padding(start = 80.dp),
        color = Color(0xFFF0F0F0),
    )
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(message, color = Color(0xFF757575), fontSize = 14.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        TextButton(onClick = onRetry) {
            Text("Reintentar", color = ColorDMGold)
        }
    }
}

@Composable
private fun EmptyState(query: String) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = if (query.isEmpty()) "No hay productos disponibles"
            else "Sin resultados para \"$query\"",
            color = Color(0xFF9E9E9E),
            fontSize = 14.sp,
        )
    }
}
