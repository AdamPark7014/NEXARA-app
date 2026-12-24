package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/** «Por recibir» en Almacén (`apps/api/src/procurement/por-recibir.controller.ts`): órdenes aprobadas que esperan mercancía, sin precios. */
interface PorRecibirApi {
    @GET("stock/por-recibir")
    suspend fun listar(): PorRecibirDto

    @POST("stock/por-recibir/{id}")
    suspend fun recibir(@Path("id") id: Long, @Body body: RecibirOrdenRequest): OrdenRecibidaDto
}

data class PorRecibirDto(
    val puedeRecibir: Boolean? = null,
    val ordenes: List<OrdenPorRecibirDto>? = null,
    val almacenes: List<AlmacenDestinoDto>? = null,
    val recibidas: List<RecepcionRecienteDto>? = null,
)

data class OrdenPorRecibirDto(
    val id: Long = 0,
    val folio: String? = null,
    val proveedor: String? = null,
    /** `AAAA-MM-DD`. */
    val esperada: String? = null,
    val atrasada: Boolean? = null,
    val enParte: Boolean? = null,
    val partidas: List<PartidaPorRecibirDto>? = null,
)

data class PartidaPorRecibirDto(
    val id: Long = 0,
    val descripcion: String? = null,
    val sku: String? = null,
    val unidad: String? = null,
    /** Sin producto del catálogo se da por recibida, pero no suma existencias. */
    val enCatalogo: Boolean? = null,
    val pedido: Double? = null,
    val recibido: Double? = null,
    val falta: Double? = null,
)

/** Lo que se recibió hace poco: de aquí se deshace una recepción equivocada. */
data class RecepcionRecienteDto(
    val id: Long = 0,
    val folio: String? = null,
    val orden: String? = null,
    val proveedor: String? = null,
    /** `AAAA-MM-DD`. */
    val dia: String? = null,
    val quien: String? = null,
    val articulos: List<ArticuloRecibidoDto>? = null,
)

data class ArticuloRecibidoDto(val descripcion: String? = null, val cantidad: Double? = null)

data class AlmacenDestinoDto(val id: Long = 0, val nombre: String? = null)

data class RecibirOrdenRequest(
    val partidas: List<PartidaRecibidaRequest>,
    val almacenId: Long? = null,
    val nota: String? = null,
)

data class PartidaRecibidaRequest(val id: Long, val cantidad: Double)

data class OrdenRecibidaDto(
    val id: Long? = null,
    val folio: String? = null,
    val orden: String? = null,
    val completa: Boolean? = null,
)
