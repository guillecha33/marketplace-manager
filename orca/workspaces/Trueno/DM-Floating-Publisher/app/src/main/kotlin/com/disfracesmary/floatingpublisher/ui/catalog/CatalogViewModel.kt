package com.disfracesmary.floatingpublisher.ui.catalog

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.disfracesmary.floatingpublisher.data.repository.ApiResult
import com.disfracesmary.floatingpublisher.data.repository.ProductRepository
import com.disfracesmary.floatingpublisher.model.ProductSummary
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class CatalogUiState(
    val products: List<ProductSummary> = emptyList(),
    val isLoading: Boolean = false,
    val isLoadingMore: Boolean = false,
    val error: String? = null,
    val isUnauthorized: Boolean = false,
    // Búsqueda
    val query: String = "",
    // Filtro: categoría
    val category: String = "",
    val availableCategories: List<String> = emptyList(),
    // Filtro: temporada (dependiente de categoría)
    val season: String = "",
    val availableSeasons: List<String> = emptyList(),
    val isLoadingSeasons: Boolean = false,
    // Filtro: condición (nuevo/usado)
    val condition: String = "",
    // Filtro: estados (multiselección)
    val selectedStatuses: List<String> = emptyList(),
    val availableStatuses: List<String> = emptyList(),
    // Paginación
    val page: Int = 1,
    val totalPages: Int = 1,
    val hasMore: Boolean = false,
) {
    val hasActiveFilters: Boolean
        get() = category.isNotEmpty() || season.isNotEmpty() || condition.isNotEmpty() || selectedStatuses.isNotEmpty()
}

@OptIn(FlowPreview::class)
class CatalogViewModel(private val repository: ProductRepository) : ViewModel() {

    private val _state = MutableStateFlow(CatalogUiState())
    val state: StateFlow<CatalogUiState> = _state.asStateFlow()

    private var searchJob: Job? = null
    private val debounceMs = 400L

    init {
        if (repository.isPaired) {
            loadCategories()
            loadStatuses()
            loadProducts()
        }
    }

    private fun loadCategories() {
        viewModelScope.launch {
            val result = repository.getCategories()
            if (result is ApiResult.Success) {
                _state.value = _state.value.copy(availableCategories = result.data.categories)
            }
        }
    }

    private fun loadStatuses() {
        viewModelScope.launch {
            val result = repository.getStatuses()
            if (result is ApiResult.Success) {
                _state.value = _state.value.copy(availableStatuses = result.data.statuses)
            }
        }
    }

    private fun loadSeasons(category: String) {
        viewModelScope.launch {
            _state.value = _state.value.copy(isLoadingSeasons = true)
            val result = repository.getSeasons(category = category)
            _state.value = _state.value.copy(
                isLoadingSeasons = false,
                availableSeasons = if (result is ApiResult.Success) result.data.seasons else emptyList(),
            )
        }
    }

    /** Recarga las temporadas para la categoría actualmente seleccionada. */
    fun refreshSeasons() {
        val category = _state.value.category
        if (category.isNotEmpty()) loadSeasons(category)
    }

    fun onSearchQuery(query: String) {
        _state.value = _state.value.copy(query = query, page = 1)
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(debounceMs)
            loadProducts(reset = true)
        }
    }

    fun onCategoryFilter(category: String) {
        val current = _state.value
        // Limpiar temporada si cambia la categoría
        val newSeason = if (category != current.category) "" else current.season
        _state.value = current.copy(
            category = category,
            season = newSeason,
            availableSeasons = emptyList(),
            page = 1,
        )
        // Cargar temporadas disponibles para la nueva categoría
        loadSeasons(category)
        loadProducts(reset = true)
    }

    fun onSeasonFilter(season: String) {
        _state.value = _state.value.copy(season = season, page = 1)
        loadProducts(reset = true)
    }

    fun onConditionFilter(condition: String) {
        _state.value = _state.value.copy(condition = condition, page = 1)
        loadProducts(reset = true)
    }

    fun onStatusToggle(status: String) {
        val current = _state.value.selectedStatuses.toMutableList()
        if (current.contains(status)) current.remove(status) else current.add(status)
        _state.value = _state.value.copy(selectedStatuses = current, page = 1)
        loadProducts(reset = true)
    }

    fun onClearStatuses() {
        _state.value = _state.value.copy(selectedStatuses = emptyList(), page = 1)
        loadProducts(reset = true)
    }

    fun onClearAllFilters() {
        _state.value = _state.value.copy(
            category = "",
            season = "",
            condition = "",
            availableSeasons = emptyList(),
            selectedStatuses = emptyList(),
            page = 1,
        )
        loadProducts(reset = true)
    }

    fun loadProducts(reset: Boolean = true) {
        val currentState = _state.value
        val page = if (reset) 1 else currentState.page

        if (!reset && currentState.isLoadingMore) return
        if (!reset && !currentState.hasMore) return

        viewModelScope.launch {
            _state.value = if (reset) {
                currentState.copy(isLoading = true, error = null, page = 1)
            } else {
                currentState.copy(isLoadingMore = true, error = null)
            }

            when (val result = repository.getProducts(
                search = currentState.query,
                category = currentState.category,
                season = currentState.season,
                condition = currentState.condition,
                statuses = currentState.selectedStatuses,
                page = page,
                limit = 20,
            )) {
                is ApiResult.Success -> {
                    val newProducts = if (reset) result.data.products
                    else currentState.products + result.data.products

                    _state.value = _state.value.copy(
                        products = newProducts,
                        isLoading = false,
                        isLoadingMore = false,
                        page = result.data.page,
                        totalPages = result.data.pages,
                        hasMore = result.data.page < result.data.pages,
                        error = null,
                    )
                }
                is ApiResult.Error -> {
                    _state.value = _state.value.copy(
                        isLoading = false,
                        isLoadingMore = false,
                        error = result.message,
                    )
                }
                is ApiResult.Unauthorized -> {
                    _state.value = _state.value.copy(
                        isLoading = false,
                        isLoadingMore = false,
                        isUnauthorized = true,
                    )
                }
            }
        }
    }

    fun loadMore() {
        val s = _state.value
        if (!s.isLoadingMore && s.hasMore) {
            _state.value = s.copy(page = s.page + 1)
            loadProducts(reset = false)
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }
}
