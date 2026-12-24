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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.disfracesmary.floatingpublisher.ColorDMGold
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

    var showFilterDialog by remember { mutableStateOf(false) }
    var showStatusDialog by remember { mutableStateOf(false) }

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

    LaunchedEffect(showFilterDialog) {
        if (showFilterDialog) viewModel.refreshSeasons()
    }

    // Box raíz: permite superponer los diálogos inline sin crear ventanas Android
    // (Dialog{} de Compose necesita token de Activity — no disponible en un Service)
    Box(modifier = Modifier.fillMaxSize()) {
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

            // Barra de filtros: botones Filtro / Estado + indicador de filtros activos
            FilterBar(
                hasActiveFilters = state.hasActiveFilters,
                activeFilterLabel = buildActiveFilterLabel(state),
                condition = state.condition,
                onFilterClick = { showFilterDialog = true },
                onStatusClick = { showStatusDialog = true },
                onConditionToggle = {
                    val next = when (state.condition) {
                        ""     -> "new"
                        "new"  -> "used"
                        "used" -> ""
                        else   -> ""
                    }
                    viewModel.onConditionFilter(next)
                },
                onClearFilters = viewModel::onClearAllFilters,
            )

            HorizontalDivider(color = Color(0xFFEBDFC4), thickness = 0.5.dp)

            Box(modifier = Modifier.fillMaxWidth()) {
                when {
                    state.isLoading -> {
                        Box(
                            modifier = Modifier.fillMaxWidth().height(200.dp),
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
                        EmptyState(query = state.query, hasFilters = state.hasActiveFilters)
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
                                        modifier = Modifier.fillMaxWidth().padding(12.dp),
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

        // Overlay inline: Filtro (categoría + temporada)
        if (showFilterDialog) {
            FilterDialog(
                categories = state.availableCategories,
                selectedCategory = state.category,
                seasons = state.availableSeasons,
                selectedSeason = state.season,
                isLoadingSeasons = state.isLoadingSeasons,
                onCategorySelect = viewModel::onCategoryFilter,
                onSeasonSelect = viewModel::onSeasonFilter,
                onDismiss = { showFilterDialog = false },
            )
        }

        // Overlay inline: Estado (multiselección)
        if (showStatusDialog) {
            StatusDialog(
                availableStatuses = state.availableStatuses,
                selectedStatuses = state.selectedStatuses,
                onToggle = viewModel::onStatusToggle,
                onClearAll = viewModel::onClearStatuses,
                onDismiss = { showStatusDialog = false },
            )
        }
    }
}

// ── Barra de búsqueda ─────────────────────────────────────────────────────────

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
                Icon(Icons.Default.Search, contentDescription = null, tint = ColorGoldMuted, modifier = Modifier.size(18.dp))
            },
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = onClearQuery, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.Default.Clear, contentDescription = "Limpiar", tint = ColorGoldMuted, modifier = Modifier.size(16.dp))
                    }
                }
            },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = ColorDMGold,
                unfocusedBorderColor = Color(0xFFDDC98A),
                cursorColor = ColorDMGold,
                unfocusedContainerColor = Color.White,
                focusedContainerColor = Color.White,
            ),
            shape = RoundedCornerShape(10.dp),
            textStyle = androidx.compose.ui.text.TextStyle(fontSize = 13.sp, color = ColorGoldDark),
        )
    }
}

// ── Barra de filtros ──────────────────────────────────────────────────────────

@Composable
private fun FilterBar(
    hasActiveFilters: Boolean,
    activeFilterLabel: String,
    condition: String,
    onFilterClick: () -> Unit,
    onStatusClick: () -> Unit,
    onConditionToggle: () -> Unit,
    onClearFilters: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(ColorGoldLight)
            .padding(horizontal = 10.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Botón Filtro
        OutlinedButton(
            onClick = onFilterClick,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
            modifier = Modifier.height(32.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = ColorGoldDark,
            ),
            border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFDDC98A)),
            shape = RoundedCornerShape(8.dp),
        ) {
            Text("Filtro", fontSize = 12.sp, fontWeight = FontWeight.Medium)
        }

        // Botón Estado
        OutlinedButton(
            onClick = onStatusClick,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
            modifier = Modifier.height(32.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                contentColor = ColorGoldDark,
            ),
            border = androidx.compose.foundation.BorderStroke(1.dp, Color(0xFFDDC98A)),
            shape = RoundedCornerShape(8.dp),
        ) {
            Text("Estado", fontSize = 12.sp, fontWeight = FontWeight.Medium)
        }

        // Botón Condición (cicla: Todos → Nuevo → Usado)
        val condLabel = when (condition) {
            "new"  -> "Nuevo"
            "used" -> "Usado"
            else   -> "Cond."
        }
        val condActive = condition.isNotEmpty()
        OutlinedButton(
            onClick = onConditionToggle,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
            modifier = Modifier.height(32.dp),
            colors = ButtonDefaults.outlinedButtonColors(
                containerColor = if (condActive) Color(0xFFF5EDD8) else Color.Transparent,
                contentColor = if (condActive) ColorDMGold else ColorGoldDark,
            ),
            border = androidx.compose.foundation.BorderStroke(1.dp, if (condActive) ColorDMGold else Color(0xFFDDC98A)),
            shape = RoundedCornerShape(8.dp),
        ) {
            Text(condLabel, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        }

        // Indicador de filtros activos
        if (hasActiveFilters) {
            Spacer(Modifier.weight(1f))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = activeFilterLabel,
                    fontSize = 10.sp,
                    color = ColorDMGold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = 120.dp),
                )
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .background(Color(0xFFE53935), RoundedCornerShape(4.dp))
                        .clickable { onClearFilters() },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("✕", fontSize = 10.sp, color = Color.White, lineHeight = 10.sp)
                }
            }
        }
    }
}

private fun buildActiveFilterLabel(state: CatalogUiState): String {
    val parts = mutableListOf<String>()
    if (state.category.isNotEmpty()) parts.add(state.category)
    if (state.season.isNotEmpty()) parts.add(state.season)
    if (state.condition == "new") parts.add("Nuevo")
    if (state.condition == "used") parts.add("Usado")
    if (state.selectedStatuses.isNotEmpty()) parts.add("${state.selectedStatuses.size} estado(s)")
    return parts.joinToString(" · ")
}

// ── Dialog: Filtro de categoría y temporada ───────────────────────────────────

@Composable
private fun FilterDialog(
    categories: List<String>,
    selectedCategory: String,
    seasons: List<String>,
    selectedSeason: String,
    isLoadingSeasons: Boolean,
    onCategorySelect: (String) -> Unit,
    onSeasonSelect: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    // Overlay inline — no usa Dialog{} para evitar BadTokenException en Service
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.45f))
            .clickable(onClick = onDismiss),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = ColorSurface,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clickable(enabled = false) {},
            tonalElevation = 2.dp,
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    "Filtrar por categoría y temporada",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = ColorGoldDark,
                )
                Spacer(Modifier.height(12.dp))

                // Sección: categoría
                Text("Categoría", fontSize = 11.sp, color = ColorGoldMuted, fontWeight = FontWeight.Medium)
                Spacer(Modifier.height(4.dp))

                FilterOption(
                    label = "Todas las categorías",
                    selected = selectedCategory.isEmpty(),
                    onClick = { onCategorySelect("") },
                )
                categories.forEach { cat ->
                    FilterOption(
                        label = cat,
                        selected = selectedCategory.equals(cat, ignoreCase = true),
                        onClick = { onCategorySelect(cat) },
                    )
                }

                // Sección: temporada (solo si hay categoría seleccionada)
                if (selectedCategory.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider(color = Color(0xFFEBDFC4))
                    Spacer(Modifier.height(12.dp))
                    Text("Temporada", fontSize = 11.sp, color = ColorGoldMuted, fontWeight = FontWeight.Medium)
                    Spacer(Modifier.height(4.dp))

                    when {
                        isLoadingSeasons -> {
                            Box(
                                modifier = Modifier.fillMaxWidth().height(40.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator(
                                    color = ColorDMGold,
                                    modifier = Modifier.size(20.dp),
                                    strokeWidth = 2.dp,
                                )
                            }
                        }
                        seasons.isEmpty() -> {
                            Text(
                                "Sin temporadas asignadas en esta categoría",
                                fontSize = 12.sp,
                                color = ColorGoldMuted,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            )
                        }
                        else -> {
                            FilterOption(
                                label = "Todas las temporadas",
                                selected = selectedSeason.isEmpty(),
                                onClick = { onSeasonSelect("") },
                            )
                            seasons.forEach { season ->
                                FilterOption(
                                    label = season,
                                    selected = selectedSeason.equals(season, ignoreCase = true),
                                    onClick = { onSeasonSelect(season) },
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(12.dp))
                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.align(Alignment.End),
                ) {
                    Text("Listo", color = ColorDMGold, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun FilterOption(label: String, selected: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        RadioButton(
            selected = selected,
            onClick = onClick,
            colors = RadioButtonDefaults.colors(selectedColor = ColorDMGold),
            modifier = Modifier.size(20.dp),
        )
        Text(label, fontSize = 13.sp, color = if (selected) ColorGoldDark else Color(0xFF555555))
    }
}

// ── Dialog: Estado multiselección ─────────────────────────────────────────────

@Composable
private fun StatusDialog(
    availableStatuses: List<String>,
    selectedStatuses: List<String>,
    onToggle: (String) -> Unit,
    onClearAll: () -> Unit,
    onDismiss: () -> Unit,
) {
    val allSelected = selectedStatuses.isEmpty()

    // Overlay inline — no usa Dialog{} para evitar BadTokenException en Service
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.45f))
            .clickable(onClick = onDismiss),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = ColorSurface,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .clickable(enabled = false) {},
            tonalElevation = 2.dp,
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    "Filtrar por estado",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = ColorGoldDark,
                )
                Spacer(Modifier.height(12.dp))

                // Opción "Todos" — exclusiva
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { if (!allSelected) onClearAll() }
                        .padding(horizontal = 4.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Checkbox(
                        checked = allSelected,
                        onCheckedChange = { if (!allSelected) onClearAll() },
                        colors = CheckboxDefaults.colors(checkedColor = ColorDMGold),
                        modifier = Modifier.size(20.dp),
                    )
                    Text("Todos", fontSize = 13.sp, color = if (allSelected) ColorGoldDark else Color(0xFF555555))
                }

                if (availableStatuses.isEmpty()) {
                    Text(
                        "Cargando estados…",
                        fontSize = 12.sp,
                        color = ColorGoldMuted,
                        modifier = Modifier.padding(vertical = 8.dp),
                    )
                } else {
                    availableStatuses.forEach { status ->
                        val isChecked = selectedStatuses.contains(status)
                        val label = ProductStatus.from(status).label
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onToggle(status) }
                                .padding(horizontal = 4.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Checkbox(
                                checked = isChecked,
                                onCheckedChange = { onToggle(status) },
                                colors = CheckboxDefaults.colors(checkedColor = ColorDMGold),
                                modifier = Modifier.size(20.dp),
                            )
                            Text(
                                label,
                                fontSize = 13.sp,
                                color = if (isChecked) ColorGoldDark else Color(0xFF555555),
                            )
                        }
                    }
                }

                Spacer(Modifier.height(12.dp))
                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.align(Alignment.End),
                ) {
                    Text("Listo", color = ColorDMGold, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

// ── Product card ──────────────────────────────────────────────────────────────

@Composable
private fun ProductCard(product: ProductSummary, onClick: () -> Unit) {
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
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(Color(0xFFF5EDD8)),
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
                Text("DM", color = ColorGoldMuted, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }
        }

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
                Text(
                    text = "$${"%.2f".format(product.price)}",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = ColorDMGold,
                    letterSpacing = (-0.3).sp,
                )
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
                // Pill de temporada (si tiene)
                if (!product.season.isNullOrEmpty()) {
                    Box(
                        modifier = Modifier
                            .background(Color(0xFFF5EDD8), RoundedCornerShape(4.dp))
                            .padding(horizontal = 5.dp, vertical = 1.dp),
                    ) {
                        Text(
                            text = product.season,
                            fontSize = 9.sp,
                            color = ColorGoldMuted,
                        )
                    }
                }
                // Badge "Usado"
                if (product.condition == "used") {
                    Box(
                        modifier = Modifier
                            .background(Color(0xFFFCE4EC), RoundedCornerShape(4.dp))
                            .padding(horizontal = 5.dp, vertical = 1.dp),
                    ) {
                        Text("Usado", fontSize = 9.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFC62828))
                    }
                }
            }
        }

        Text("›", fontSize = 18.sp, color = Color(0xFFDDC98A))
    }
}

// ── Estados vacíos y error ────────────────────────────────────────────────────

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("⚠️", fontSize = 32.sp)
        Text(message, color = ColorGoldMuted, fontSize = 13.sp, textAlign = TextAlign.Center)
        TextButton(onClick = onRetry) {
            Text("Reintentar", color = ColorDMGold, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun EmptyState(query: String, hasFilters: Boolean) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("🔍", fontSize = 32.sp)
        Text(
            text = when {
                query.isNotEmpty() -> "Sin resultados para\n\"$query\""
                hasFilters         -> "Sin productos con estos filtros"
                else               -> "No hay productos disponibles"
            },
            color = ColorGoldMuted,
            fontSize = 13.sp,
            textAlign = TextAlign.Center,
        )
    }
}
