package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path

/** Los artículos del almacén (`catalog/products`): alta y corrección piden `catalog.manage`. */
interface ArticulosApi {
    @GET("catalog/products/{id}")
    suspend fun articulo(@Path("id") id: Long): ArticuloDto

    @GET("catalog/categories")
    suspend fun categorias(): List<String>

    @POST("catalog/products")
    suspend fun crear(@Body body: ArticuloRequest): ArticuloDto

    @PATCH("catalog/products/{id}")
    suspend fun editar(@Path("id") id: Long, @Body body: ArticuloRequest): ArticuloDto
}

/** `packagings` llega con el empaque de compra primero. */
data class ArticuloDto(
    val id: Long? = null,
    val sku: String? = null,
    val name: String? = null,
    val category: String? = null,
    val tipoArticulo: String? = null,
    val packagings: List<EmpaqueDeArticuloDto>? = null,
)

data class EmpaqueDeArticuloDto(val nombre: String? = null, val piezasPorUnidad: String? = null)

/** Lo nulo no viaja: la API deja como estaba lo que no se manda. */
data class ArticuloRequest(
    val name: String,
    val tipoArticulo: String,
    val sku: String? = null,
    val category: String? = null,
    val unitName: String? = null,
    val empaque: EmpaqueDeArticuloRequest? = null,
)

data class EmpaqueDeArticuloRequest(val nombre: String, val capacidad: Double)
