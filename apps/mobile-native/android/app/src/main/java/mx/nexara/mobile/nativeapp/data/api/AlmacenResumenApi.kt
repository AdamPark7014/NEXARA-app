package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/**
 * Lo primero de Almacén (`GET stock/resumen`) y sus conteos físicos. Ver: `stock.view`; contar: `stock.manage`.
 * Lo que cada quien puede hacer lo dice el servidor en `puede`.
 */
interface AlmacenResumenApi {
    @GET("stock/resumen")
    suspend fun resumen(): ResumenAlmacenDto

    @GET("stock/cycle-counts/{id}")
    suspend fun conteo(@Path("id") id: Long): ConteoFisicoDto

    @POST("stock/cycle-counts")
    suspend fun programar(@Body body: ProgramarConteoBody): ConteoFisicoDto

    @POST("stock/cycle-counts/{id}/items")
    suspend fun capturar(@Path("id") id: Long, @Body body: CapturaConteoBody): ConteoFisicoDto

    /** Ajusta en el inventario la diferencia de lo contado; lo que no se contó se queda como está. */
    @POST("stock/cycle-counts/{id}/close")
    suspend fun cerrar(@Path("id") id: Long): okhttp3.ResponseBody

    @POST("stock/cycle-counts/{id}/cancel")
    suspend fun cancelar(@Path("id") id: Long): okhttp3.ResponseBody
}

data class ResumenAlmacenDto(
    /** Día de México, `AAAA-MM-DD`. */
    val hoy: String? = null,
    val articulos: Int? = null,
    val bajoMinimo: List<FaltanteDto>? = null,
    val conteo: ResumenConteoDto? = null,
    /** Solo llega a quien ve precios; `null` para los demás. */
    val valor: ValorAlmacenDto? = null,
    val puede: PuedeEnAlmacenDto? = null,
)

/** [sinCosto]: existencias con piezas y sin costo capturado, que el total no suma. */
data class ValorAlmacenDto(val total: Double? = null, val sinCosto: Int? = null)

data class FaltanteDto(
    val stockLevelId: Long? = null,
    val sku: String? = null,
    val producto: String? = null,
    val unidad: String? = null,
    val lugar: String? = null,
    val existencia: Double? = null,
    val minimo: Double? = null,
    val sugerido: Double? = null,
    val agotado: Boolean? = null,
    val pedido: PedidoDelArticuloDto? = null,
)

/** [estado]: `PEDIDO` · `APROBADO` · `EN_CAMINO`. */
data class PedidoDelArticuloDto(val folio: String? = null, val estado: String? = null)

data class ResumenConteoDto(
    val abiertos: Int? = null,
    /** `null` si nunca se ha contado. */
    val diasDesdeElUltimo: Int? = null,
    val toca: ConteoQueTocaDto? = null,
)

data class ConteoQueTocaDto(
    val id: Long? = null,
    val folio: String? = null,
    val almacen: String? = null,
    val para: String? = null,
    val articulos: Int? = null,
    val empezado: Boolean? = null,
)

data class PuedeEnAlmacenDto(val mover: Boolean? = null)

/** [status]: `SCHEDULED` · `IN_PROGRESS` · `CLOSED` · `CANCELLED`. */
data class ConteoFisicoDto(
    val id: Long? = null,
    val countNumber: String? = null,
    val status: String? = null,
    val warehouse: StockAlmacenDto? = null,
    val items: List<RenglonConteoDto>? = null,
)

/** Las cantidades son `Decimal` de Prisma: viajan como texto. */
data class RenglonConteoDto(
    val id: Long? = null,
    val productId: Long? = null,
    val expectedQty: String? = null,
    val countedQty: String? = null,
    val product: StockProductoDto? = null,
)

data class ProgramarConteoBody(val warehouseId: Long, val scheduledFor: String, val notes: String? = null)

data class CapturaConteoBody(val items: List<CantidadContadaBody>)

data class CantidadContadaBody(val productId: Long, val countedQty: Double)
