package com.disfracesmary.floatingpublisher.model

import com.google.gson.annotations.SerializedName

// ── Respuesta del catálogo ────────────────────────────────────────────────────

data class ProductsResponse(
    @SerializedName("products") val products: List<ProductSummary>,
    @SerializedName("total")    val total: Int,
    @SerializedName("page")     val page: Int,
    @SerializedName("pages")    val pages: Int,
    @SerializedName("limit")    val limit: Int,
)

data class ProductSummary(
    @SerializedName("id")         val id: String,
    @SerializedName("sku")        val sku: String,
    @SerializedName("title")      val title: String,
    @SerializedName("price")      val price: Double,
    @SerializedName("salePrice")  val salePrice: Double?,
    @SerializedName("status")     val status: String,
    @SerializedName("stock")      val stock: Int,
    @SerializedName("condition")  val condition: String? = "new",
    @SerializedName("category")   val category: String? = null,
    @SerializedName("season")     val season: String? = null,
    @SerializedName("coverImage") val coverImage: ProductImageMeta?,
)

data class ProductImageMeta(
    @SerializedName("url")      val url: String,
    @SerializedName("provider") val provider: String?,
    @SerializedName("key")      val key: String?,
)

// ── Detalle de producto ───────────────────────────────────────────────────────

data class ProductDetail(
    @SerializedName("id")          val id: String,
    @SerializedName("sku")         val sku: String,
    @SerializedName("title")       val title: String,
    @SerializedName("description") val description: String,
    @SerializedName("price")       val price: Double,
    @SerializedName("salePrice")   val salePrice: Double?,
    @SerializedName("status")      val status: String,
    @SerializedName("stock")       val stock: Int,
    @SerializedName("condition")   val condition: String? = "new",
    @SerializedName("category")    val category: String,
    @SerializedName("season")      val season: String? = null,
    @SerializedName("tags")        val tags: String,
    @SerializedName("images")      val images: List<ProductImage>,
    @SerializedName("variants")    val variants: List<ProductVariant> = emptyList(),
    @SerializedName("draft")       val draft: ListingDraft?,
    @SerializedName("hasDraft")    val hasDraft: Boolean,
) {
    /** Título que se usará para publicar: draft tiene prioridad sobre catálogo. */
    val publishTitle: String get() = draft?.title?.takeIf { it.isNotBlank() } ?: title

    /** Descripción para publicar: draft tiene prioridad sobre catálogo. */
    val publishDescription: String get() = draft?.description?.takeIf { it.isNotBlank() } ?: description
}

data class ProductImage(
    @SerializedName("id")       val id: String,
    @SerializedName("url")      val url: String,
    @SerializedName("isCover")  val isCover: Boolean,
    @SerializedName("order")    val order: Int,
    @SerializedName("provider") val provider: String?,
    @SerializedName("key")      val key: String?,
)

data class ProductVariant(
    @SerializedName("id")    val id: String,
    @SerializedName("size")  val size: String?,
    @SerializedName("color") val color: String?,
    @SerializedName("stock") val stock: Int,
)

data class ListingDraft(
    @SerializedName("id")          val id: String,
    @SerializedName("title")       val title: String,
    @SerializedName("description") val description: String,
    @SerializedName("generatedAt") val generatedAt: String,
)

// ── Categorías ────────────────────────────────────────────────────────────────

data class CategoriesResponse(
    @SerializedName("categories") val categories: List<String>,
)

// ── Temporadas ────────────────────────────────────────────────────────────────

data class SeasonsResponse(
    @SerializedName("seasons") val seasons: List<String>,
)

// ── Estados ───────────────────────────────────────────────────────────────────

data class StatusesResponse(
    @SerializedName("statuses") val statuses: List<String>,
)

// ── Emparejamiento ────────────────────────────────────────────────────────────

data class PairRequest(
    @SerializedName("code")       val code: String,
    @SerializedName("deviceName") val deviceName: String,
)

data class PairResponse(
    @SerializedName("deviceId")   val deviceId: String,
    @SerializedName("deviceName") val deviceName: String,
    @SerializedName("token")      val token: String,
)

// ── Estado del producto (helper) ──────────────────────────────────────────────

enum class ProductStatus(val label: String) {
    ACTIVE("Disponible"),
    PAUSED("Pausado"),
    SOLD("Vendido"),
    OUT_OF_STOCK("Sin stock"),
    DRAFT("Borrador");

    companion object {
        fun from(value: String): ProductStatus =
            entries.firstOrNull { it.name == value } ?: ACTIVE
    }
}
