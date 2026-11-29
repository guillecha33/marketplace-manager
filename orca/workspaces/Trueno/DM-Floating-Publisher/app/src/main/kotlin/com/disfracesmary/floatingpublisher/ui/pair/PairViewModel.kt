package com.disfracesmary.floatingpublisher.ui.pair

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.disfracesmary.floatingpublisher.data.repository.ApiResult
import com.disfracesmary.floatingpublisher.data.repository.ProductRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class PairUiState(
    val code: String = "",
    val deviceName: String = "Samsung de Mary",
    val isLoading: Boolean = false,
    val error: String? = null,
    val isPaired: Boolean = false,
)

class PairViewModel(private val repository: ProductRepository) : ViewModel() {

    private val _state = MutableStateFlow(PairUiState())
    val state: StateFlow<PairUiState> = _state.asStateFlow()

    fun onCodeChange(code: String) {
        // Solo dígitos, máximo 8
        val digits = code.filter { it.isDigit() }.take(8)
        _state.value = _state.value.copy(code = digits, error = null)
    }

    fun onDeviceNameChange(name: String) {
        _state.value = _state.value.copy(deviceName = name)
    }

    fun pair() {
        val s = _state.value
        if (s.code.length != 8) {
            _state.value = s.copy(error = "El código debe tener 8 dígitos")
            return
        }

        viewModelScope.launch {
            _state.value = s.copy(isLoading = true, error = null)
            when (val result = repository.pair(
                code = s.code,
                deviceName = s.deviceName.ifBlank { "Dispositivo móvil" },
            )) {
                is ApiResult.Success -> {
                    _state.value = _state.value.copy(isLoading = false, isPaired = true)
                }
                is ApiResult.Error -> {
                    _state.value = _state.value.copy(isLoading = false, error = result.message)
                }
                is ApiResult.Unauthorized -> {
                    _state.value = _state.value.copy(isLoading = false, error = "No autorizado")
                }
            }
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }
}
