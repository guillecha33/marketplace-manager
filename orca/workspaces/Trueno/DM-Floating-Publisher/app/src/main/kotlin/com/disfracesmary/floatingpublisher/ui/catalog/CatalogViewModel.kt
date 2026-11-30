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
    val query: String = "",
    val category: String = "",
    val availableCategories: List<String> = emptyList(),
    val page: Int = 1,
    val totalPages: Int = 1,
    val hasMore: Boolean = false,
)

@OptIn(FlowPreview::class)
class CatalogViewModel(private val repository: ProductRepository) : ViewModel() {

    private val _state = MutableStateFlow(CatalogUiState())
    val state: StateFlow<CatalogUiState> = _state.asStateFlow()

    private var searchJob: Job? = null
    private val debounceMs = 400L

    init {
        // Solo cargar si ya hay token — evita setear isUnauthorized=true antes
        // del emparejamiento, lo que causaría que CatalogScreen borrara el token
        // recién guardado al navegar a Catalog por primera vez.
        if (repository.isPaired) {
            loadCategories()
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

    fun onSearchQuery(query: String) {
        _state.value = _state.value.copy(query = query, page = 1)
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(debounceMs)
            loadProducts(reset = true)
        }
    }

    fun onCategoryFilter(category: String) {
        _state.value = _state.value.copy(category = category, page = 1)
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
