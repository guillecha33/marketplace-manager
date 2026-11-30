package com.disfracesmary.floatingpublisher.data.api

import com.disfracesmary.floatingpublisher.model.CategoriesResponse
import com.disfracesmary.floatingpublisher.model.PairRequest
import com.disfracesmary.floatingpublisher.model.PairResponse
import com.disfracesmary.floatingpublisher.model.ProductDetail
import com.disfracesmary.floatingpublisher.model.ProductsResponse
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
        @Query("search")   search: String = "",
        @Query("category") category: String = "",
        @Query("page")     page: Int = 1,
        @Query("limit")    limit: Int = 20,
    ): Response<ProductsResponse>

    @GET("api/mobile/products/{id}")
    suspend fun getProduct(@Path("id") id: String): Response<ProductDetail>

    @GET("api/mobile/categories")
    suspend fun getCategories(): Response<CategoriesResponse>
}
