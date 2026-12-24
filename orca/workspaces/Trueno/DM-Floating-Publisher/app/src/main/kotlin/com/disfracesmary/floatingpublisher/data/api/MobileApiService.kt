package com.disfracesmary.floatingpublisher.data.api

import com.disfracesmary.floatingpublisher.model.CategoriesResponse
import com.disfracesmary.floatingpublisher.model.PairRequest
import com.disfracesmary.floatingpublisher.model.PairResponse
import com.disfracesmary.floatingpublisher.model.ProductDetail
import com.disfracesmary.floatingpublisher.model.ProductsResponse
import com.disfracesmary.floatingpublisher.model.SeasonsResponse
import com.disfracesmary.floatingpublisher.model.StatusesResponse
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface MobileApiService {

    @POST("api/mobile/pair")
    suspend fun pair(@Body request: PairRequest): Response<PairResponse>

    @GET("api/mobile/products")
    suspend fun getProducts(
        @Query("search")    search: String = "",
        @Query("category")  category: String = "",
        @Query("season")    season: String = "",
        @Query("status")    status: String = "",
        @Query("condition") condition: String = "",
        @Query("page")      page: Int = 1,
        @Query("limit")     limit: Int = 20,
    ): Response<ProductsResponse>

    @GET("api/mobile/products/{id}")
    suspend fun getProduct(@Path("id") id: String): Response<ProductDetail>

    @GET("api/mobile/categories")
    suspend fun getCategories(): Response<CategoriesResponse>

    @GET("api/mobile/seasons")
    suspend fun getSeasons(
        @Query("category") category: String = "",
    ): Response<SeasonsResponse>

    @GET("api/mobile/statuses")
    suspend fun getStatuses(): Response<StatusesResponse>
}
