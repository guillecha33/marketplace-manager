package com.disfracesmary.floatingpublisher.ui.product

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.disfracesmary.floatingpublisher.data.repository.ApiResult
import com.disfracesmary.floatingpublisher.data.repository.ProductRepository
import com.disfracesmary.floatingpublisher.model.ProductDetail
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed class ProductDetailUiState {
    data object Loading : ProductDetailUiState()
    data class Success(val product: ProductDetail) : ProductDetailUiState()
    data class Error(val message: String) : ProductDetailUiState()
    data object Unauthorized : ProductDetailUiState()
}

class ProductDetailViewModel(private val repository: ProductRepository) : ViewModel() {

    private val _state = MutableStateFlow<ProductDetailUiState>(ProductDetailUiState.Loading)
    val state: StateFlow<ProductDetailUiState> = _state.asStateFlow()

    private val _copyToast = MutableStateFlow<String?>(null)
    val copyToast: StateFlow<String?> = _copyToast.asStateFlow()

    fun load(productId: String) {
        viewModelScope.launch {
            _state.value = ProductDetailUiState.Loading
            when (val result = repository.getProduct(productId)) {
                is ApiResult.Success     -> _state.value = ProductDetailUiState.Success(result.data)
                is ApiResult.Error       -> _state.value = ProductDetailUiState.Error(result.message)
                is ApiResult.Unauthorized -> _state.value = ProductDetailUiState.Unauthorized
            }
        }
    }

    fun notifyCopied(what: String) {
        _copyToast.value = "$what copiado"
    }

    fun clearCopyToast() {
        _copyToast.value = null
    }
}
