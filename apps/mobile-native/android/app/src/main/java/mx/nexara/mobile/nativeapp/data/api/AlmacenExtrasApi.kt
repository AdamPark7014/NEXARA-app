package mx.nexara.mobile.nativeapp.data.api

import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path

/** Lotes, presentaciones y almacenes (`apps/api/src/warehouse`). Ver: `stock.view`; registrar: `stock.manage` y `warehouse.manage`. */
interface AlmacenExtrasApi {
    @GET("stock/lots")
    suspend fun lotes(): List<LoteDto>

    @POST("stock/lots")
    suspend fun nuevoLote(@Body body: LoteRequest): ResponseBody

    @PATCH("stock/lots/{id}")
    suspend fun corregirLote(@Path("id") id: Long, @Body body: LoteRequest): ResponseBody

    @DELETE("stock/lots/{id}")
    suspend fun borrarLote(@Path("id") id: Long): ResponseBody

    @GET("warehouse")
    suspend fun almacenes(): List<AlmacenDto>

    @POST("warehouse")
    suspend fun nuevoAlmacen(@Body body: AlmacenRequest): ResponseBody

    @PATCH("warehouse/{id}")
    suspend fun corregirAlmacen(@Path("id") id: Long, @Body body: AlmacenRequest): ResponseBody

    @GET("stock/products/{id}/empaques")
    suspend fun presentaciones(@Path("id") productId: Long): List<EmpaqueCodigoDto>

    @POST("stock/products/{id}/empaques")
    suspend fun nuevaPresentacion(@Path("id") productId: Long, @Body body: PresentacionRequest): EmpaqueCodigoDto

    /** Con presentación, el servidor convierte a piezas y guarda lo que se tecleó. */
    @POST("stock/movements")
    suspend fun mover(@Body body: MovimientoEnPresentacionRequest): MovimientoCreadoDto
}

data class LoteDto(
    val id: Long? = null,
    val lotNumber: String? = null,
    val expirationDate: String? = null,
    val manufacturingDate: String? = null,
    val notes: String? = null,
    val product: ProductoDeLoteDto? = null,
)

data class ProductoDeLoteDto(val id: Long? = null, val sku: String? = null, val name: String? = null)

data class LoteRequest(
    val lotNumber: String,
    val productId: Long,
    /** AAAA-MM-DD. Al corregir, un texto vacío quita lo que había. */
    val expirationDate: String? = null,
    val manufacturingDate: String? = null,
    val notes: String? = null,
)

data class AlmacenDto(
    val id: Long? = null,
    val code: String? = null,
    val name: String? = null,
    val address: String? = null,
    val city: String? = null,
)

/** Vacío viaja como texto vacío: así se quita una dirección que ya no es. */
data class AlmacenRequest(val name: String, val code: String, val address: String, val city: String)

data class PresentacionRequest(val nombre: String, val piezasPorUnidad: Double)

data class MovimientoEnPresentacionRequest(
    val type: String,
    val productId: Long,
    val quantity: Double,
    val packagingId: Long,
    val cantidadCapturada: Double,
    val fromWarehouseId: Long? = null,
    val toWarehouseId: Long? = null,
    val notes: String? = null,
    val activityId: Long? = null,
    val series: List<String>? = null,
    val recibidoPorId: Long? = null,
)
