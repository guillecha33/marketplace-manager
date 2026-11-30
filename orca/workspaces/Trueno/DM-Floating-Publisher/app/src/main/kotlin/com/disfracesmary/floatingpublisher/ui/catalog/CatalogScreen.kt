package com.disfracesmary.floatingpublisher.ui.catalog

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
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

private val ColorBackground = Color(0xFFFAF7F0)
private val ColorGoldLight  = Color(0xFFF5EDD8)
private val ColorGoldDark   = Color(0xFF7A5C1E)
private val ColorGoldMuted  = Color(0xFFAA9060)
private val ColorSurface    = Color.White

@Composable
fun CatalogScreen(
    viewModel: CatalogViewModel,
    onProductClick: (String) -> Unit,
    onUnauthorized: () -> Unit,
) {
    val state by viewModel.state.collectAsState()
    val listState = rememberLazyListState()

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
            .background(ColorBackground)
    ) {
        // Barra de búsqueda
        SearchBar(
            query = state.query,
            onQueryChange = viewModel::onSearchQuery,
            onClearQuery = { viewModel.onSearchQuery("") },
        )

        // Chips de categoría
        if (state.availableCategories.isNotEmpty()) {
            CategoryChips(
                categories = state.availableCategories,
                selected = state.category,
                onSelect = viewModel::onCategoryFilter,
            )
        }

        HorizontalDivider(color = Color(0xFFEBDFC4), thickness = 0.5.dp)

        Box(modifier = Modifier.fillMaxWidth()) {
            when {
                state.isLoading -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(200.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            color = ColorDMGold,
                            modifier = Modifier.size(28.dp),
                            strokeWidth = 2.5.dp,
                        )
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
                        contentPadding = PaddingValues(bottom = 8.dp, top = 4.dp),
                    ) {
                        items(state.products, key = { it.id }) { product ->
                            ProductCard(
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
                                        modifier = Modifier.size(20.dp),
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
private fun SearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    onClearQuery: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(ColorGoldLight)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        OutlinedTextField(
            value = query,
            onValueChange = onQueryChange,
            placeholder = { Text("Buscar disfraces…", fontSize = 13.sp, color = ColorGoldMuted) },
            leadingIcon = {
                Icon(
                    Icons.Default.Search,
                    contentDescription = null,
                    tint = ColorGoldMuted,
                    modifier = Modifier.size(18.dp),
                )
            },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = onClearQuery, modifier = Modifier.size(32.dp)) {
                        Icon(
                            Icons.Default.Clear,
                            contentDescription = "Limpiar",
                            tint = ColorGoldMuted,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }
            },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = ColorDMGold,
                unfocusedBorderColor = Color(0xFFDDC98A),
                focusedLabelColor = ColorDMGold,
                cursorColor = ColorDMGold,
                unfocusedContainerColor = Color.White,
                focusedContainerColor = Color.White,
            ),
            shape = RoundedCornerShape(10.dp),
            textStyle = androidx.compose.ui.text.TextStyle(fontSize = 13.sp, color = ColorGoldDark),
        )
    }
}

private const val CHIPS_VISIBLE = 3

@Composable
private fun CategoryChips(
    categories: List<String>,
    selected: String,
    onSelect: (String) -> Unit,
) {
    val visible = categories.take(CHIPS_VISIBLE)
    val overflow = categories.drop(CHIPS_VISIBLE)
    var showDropdown by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(ColorGoldLight)
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 10.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val allSelected = selected.isEmpty()
        FilterChip(
            selected = allSelected,
            onClick = { if (!allSelected) onSelect("") },
            label = { Text("Todos", fontSize = 11.sp) },
            colors = FilterChipDefaults.filterChipColors(
                selectedContainerColor = ColorDMGold,
                selectedLabelColor = Color.White,
                containerColor = Color.White,
                labelColor = ColorGoldDark,
            ),
            border = FilterChipDefaults.filterChipBorder(
                enabled = true,
                selected = allSelected,
                borderColor = Color(0xFFDDC98A),
                selectedBorderColor = ColorDMGold,
            ),
        )

        visible.forEach { cat ->
            val isSelected = selected.equals(cat, ignoreCase = true)
            FilterChip(
                selected = isSelected,
                onClick = { onSelect(if (isSelected) "" else cat) },
                label = { Text(cat, fontSize = 11.sp) },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = ColorDMGold,
                    selectedLabelColor = Color.White,
                    containerColor = Color.White,
                    labelColor = ColorGoldDark,
                ),
                border = FilterChipDefaults.filterChipBorder(
                    enabled = true,
                    selected = isSelected,
                    borderColor = Color(0xFFDDC98A),
                    selectedBorderColor = ColorDMGold,
                ),
            )
        }

        if (overflow.isNotEmpty()) {
            val overflowSelected = overflow.any { it.equals(selected, ignoreCase = true) }
            Box {
                FilterChip(
                    selected = overflowSelected,
                    onClick = { showDropdown = true },
                    label = {
                        Text(
                            text = if (overflowSelected) selected else "Más ▾",
                            fontSize = 11.sp,
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = ColorDMGold,
                        selectedLabelColor = Color.White,
                        containerColor = Color.White,
                        labelColor = ColorGoldDark,
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = overflowSelected,
                        borderColor = Color(0xFFDDC98A),
                        selectedBorderColor = ColorDMGold,
                    ),
                )
                DropdownMenu(
                    expanded = showDropdown,
                    onDismissRequest = { showDropdown = false },
                ) {
                    overflow.forEach { cat ->
                        val isSelected = selected.equals(cat, ignoreCase = true)
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = cat,
                                    fontSize = 13.sp,
                                    color = if (isSelected) ColorDMGold else ColorGoldDark,
                                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            },
                            onClick = {
                                onSelect(if (isSelected) "" else cat)
                                showDropdown = false
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ProductCard(
    product: ProductSummary,
    onClick: () -> Unit,
) {
    val status = ProductStatus.from(product.status)
    val (statusColor, statusBg) = when (product.status) {
        "ACTIVE"       -> Color(0xFF2E7D32) to Color(0xFFE8F5E9)
        "SOLD"         -> Color(0xFFC62828) to Color(0xFFFFEBEE)
        "OUT_OF_STOCK" -> Color(0xFFE65100) to Color(0xFFFFF3E0)
        "PAUSED"       -> Color(0xFF616161) to Color(0xFFF5F5F5)
        else           -> Color(0xFF616161) to Color(0xFFF5F5F5)
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 4.dp)
            .shadow(1.dp, RoundedCornerShape(12.dp), clip = false)
            .background(ColorSurface, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Imagen de portada
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(ColorGoldLight),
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
                Text(
                    "DM",
                    color = ColorGoldMuted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }

        // Texto
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                text = product.title,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = ColorGoldDark,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                lineHeight = 16.sp,
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // Precio con monospace visual
                Text(
                    text = "$${"%.2f".format(product.price)}",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = ColorDMGold,
                    letterSpacing = (-0.3).sp,
                )
                // Pill de estado
                Box(
                    modifier = Modifier
                        .background(statusBg, RoundedCornerShape(4.dp))
                        .padding(horizontal = 5.dp, vertical = 1.dp),
                ) {
                    Text(
                        text = status.label,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = statusColor,
                    )
                }
            }
        }

        // Flecha
        Text("›", fontSize = 18.sp, color = Color(0xFFDDC98A))
    }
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
        Text(
            text = "⚠️",
            fontSize = 32.sp,
        )
        Text(
            message,
            color = ColorGoldMuted,
            fontSize = 13.sp,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        TextButton(onClick = onRetry) {
            Text("Reintentar", color = ColorDMGold, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun EmptyState(query: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("🔍", fontSize = 32.sp)
        Text(
            text = if (query.isEmpty()) "No hay productos disponibles"
            else "Sin resultados para\n\"$query\"",
            color = ColorGoldMuted,
            fontSize = 13.sp,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
    }
}
