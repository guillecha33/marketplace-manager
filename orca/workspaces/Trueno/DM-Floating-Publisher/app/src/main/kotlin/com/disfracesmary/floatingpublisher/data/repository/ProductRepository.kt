package com.disfracesmary.floatingpublisher.data.repository

import com.disfracesmary.floatingpublisher.data.api.ApiClient
import com.disfracesmary.floatingpublisher.data.api.CloudflareBlockedException
import com.disfracesmary.floatingpublisher.data.local.DeviceTokenStore
import com.disfracesmary.floatingpublisher.model.CategoriesResponse
import com.disfracesmary.floatingpublisher.model.PairRequest
import com.disfracesmary.floatingpublisher.model.PairResponse
import com.disfracesmary.floatingpublisher.model.ProductDetail
import com.disfracesmary.floatingpublisher.model.ProductsResponse
import com.disfracesmary.floatingpublisher.model.SeasonsResponse
import com.disfracesmary.floatingpublisher.model.StatusesResponse

sealed class ApiResult<out T> {
    data class Success<T>(val data: T) : ApiResult<T>()
    data class Error(val message: String, val code: Int = 0) : ApiResult<Nothing>()
    data object Unauthorized : ApiResult<Nothing>()
}

class ProductRepository(private val tokenStore: DeviceTokenStore) {

    // ── Emparejamiento ────────────────────────────────────────────────────────

    suspend fun pair(code: String, deviceName: String): ApiResult<PairResponse> {
        return try {
            val service = ApiClient.buildPairService()
            val response = service.pair(PairRequest(code = code, deviceName = deviceName))
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) {
                    // Guardar credenciales de forma segura
                    tokenStore.saveCredentials(
                        token = body.token,
                        deviceId = body.deviceId,
                        deviceName = body.deviceName,
                    )
                    ApiResult.Success(body)
                } else {
                    ApiResult.Error("Respuesta vacía del servidor")
                }
            } else {
                when (response.code()) {
                    400 -> ApiResult.Error("Código inválido o expirado", 400)
                    429 -> ApiResult.Error("Demasiados intentos. Espera un momento.", 429)
                    else -> ApiResult.Error("Error del servidor (${response.code()})", response.code())
                }
            }
        } catch (e: CloudflareBlockedException) {
            ApiResult.Error("Acceso bloqueado. Contacta al administrador.", 403)
        } catch (e: Exception) {
            ApiResult.Error("Sin conexión. Verifica tu red.")
        }
    }

    // ── Catálogo ──────────────────────────────────────────────────────────────

    suspend fun getProducts(
        search: String = "",
        category: String = "",
        season: String = "",
        condition: String = "",
        statuses: List<String> = emptyList(),
        page: Int = 1,
        limit: Int = 20,
    ): ApiResult<ProductsResponse> {
        val token = tokenStore.token ?: return ApiResult.Unauthorized
        return try {
            val service = ApiClient.buildService(token)
            val response = service.getProducts(
                search = search,
                category = category,
                season = season,
                condition = condition,
                status = statuses.joinToString(","),
                page = page,
                limit = limit,
            )
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) ApiResult.Success(body)
                else ApiResult.Error("Respuesta vacía")
            } else {
                when (response.code()) {
                    401 -> ApiResult.Unauthorized
                    else -> ApiResult.Error("Error al cargar catálogo (${response.code()})", response.code())
                }
            }
        } catch (e: CloudflareBlockedException) {
            ApiResult.Error("Acceso bloqueado. Contacta al administrador.", 403)
        } catch (e: Exception) {
            ApiResult.Error("Sin conexión. Verifica tu red.")
        }
    }

    // ── Temporadas ────────────────────────────────────────────────────────────

    suspend fun getSeasons(category: String = ""): ApiResult<SeasonsResponse> {
        val token = tokenStore.token ?: return ApiResult.Unauthorized
        return try {
            val service = ApiClient.buildService(token)
            val response = service.getSeasons(category = category)
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) ApiResult.Success(body)
                else ApiResult.Error("Respuesta vacía")
            } else {
                when (response.code()) {
                    401 -> ApiResult.Unauthorized
                    else -> ApiResult.Error("Error al cargar temporadas (${response.code()})", response.code())
                }
            }
        } catch (e: Exception) {
            ApiResult.Error("Sin conexión")
        }
    }

    // ── Estados ───────────────────────────────────────────────────────────────

    suspend fun getStatuses(): ApiResult<StatusesResponse> {
        val token = tokenStore.token ?: return ApiResult.Unauthorized
        return try {
            val service = ApiClient.buildService(token)
            val response = service.getStatuses()
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) ApiResult.Success(body)
                else ApiResult.Error("Respuesta vacía")
            } else {
                when (response.code()) {
                    401 -> ApiResult.Unauthorized
                    else -> ApiResult.Error("Error al cargar estados (${response.code()})", response.code())
                }
            }
        } catch (e: Exception) {
            ApiResult.Error("Sin conexión")
        }
    }

    // ── Categorías ────────────────────────────────────────────────────────────

    suspend fun getCategories(): ApiResult<CategoriesResponse> {
        val token = tokenStore.token ?: return ApiResult.Unauthorized
        return try {
            val service = ApiClient.buildService(token)
            val response = service.getCategories()
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) ApiResult.Success(body)
                else ApiResult.Error("Respuesta vacía")
            } else {
                when (response.code()) {
                    401 -> ApiResult.Unauthorized
                    else -> ApiResult.Error("Error al cargar categorías (${response.code()})", response.code())
                }
            }
        } catch (e: Exception) {
            ApiResult.Error("Sin conexión")
        }
    }

    // ── Detalle de producto ───────────────────────────────────────────────────

    suspend fun getProduct(id: String): ApiResult<ProductDetail> {
        val token = tokenStore.token ?: return ApiResult.Unauthorized
        return try {
            val service = ApiClient.buildService(token)
            val response = service.getProduct(id)
            if (response.isSuccessful) {
                val body = response.body()
                if (body != null) ApiResult.Success(body)
                else ApiResult.Error("Producto no encontrado")
            } else {
                when (response.code()) {
                    401 -> ApiResult.Unauthorized
                    404 -> ApiResult.Error("Producto no encontrado", 404)
                    else -> ApiResult.Error("Error al cargar producto (${response.code()})", response.code())
                }
            }
        } catch (e: CloudflareBlockedException) {
            ApiResult.Error("Acceso bloqueado. Contacta al administrador.", 403)
        } catch (e: Exception) {
            ApiResult.Error("Sin conexión. Verifica tu red.")
        }
    }

    // ── Estado ────────────────────────────────────────────────────────────────

    fun unpair() = tokenStore.clearCredentials()

    val isPaired: Boolean get() = tokenStore.isPaired
    val deviceName: String? get() = tokenStore.deviceName
}
