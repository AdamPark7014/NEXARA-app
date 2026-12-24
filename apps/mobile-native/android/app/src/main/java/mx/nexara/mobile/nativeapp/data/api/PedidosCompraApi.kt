package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/** Pedir compra (`apps/api/src/procurement/mis-pedidos-compra.controller.ts`): solo lo propio, sin costos ni proveedores. */
interface PedidosCompraApi {
    @GET("me/pedidos-compra")
    suspend fun mios(): MisPedidosCompraDto

    @POST("me/pedidos-compra")
    suspend fun pedir(@Body body: PedirCompraRequest): PedidoCompraDto

    @POST("me/pedidos-compra/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long): PedidoCompraDto
}

data class MisPedidosCompraDto(
    val puedePedir: Boolean? = null,
    val pedidos: List<PedidoCompraDto>? = null,
)

data class PedidoCompraDto(
    val id: Long? = null,
    val folio: String? = null,
    val titulo: String? = null,
    val detalle: String? = null,
    val urgente: Boolean? = null,
    /** `SUBMITTED` · `APPROVED` · `REJECTED` · `ORDERED` · `CANCELLED`. */
    val estado: String? = null,
    val estadoTexto: String? = null,
    /** `AAAA-MM-DD`. */
    val paraCuando: String? = null,
    val pedidoAt: String? = null,
    val decidio: String? = null,
    val motivoRechazo: String? = null,
    val puedeCancelar: Boolean? = null,
    val materiales: List<MaterialPedidoDto>? = null,
)

data class MaterialPedidoDto(
    val id: Long? = null,
    val descripcion: String? = null,
    val cantidad: Double? = null,
    val notas: String? = null,
)

data class PedirCompraRequest(
    val title: String,
    /** `NORMAL` · `URGENTE`. */
    val priority: String,
    val description: String? = null,
    val requiredDate: String? = null,
    val items: List<MaterialPedidoRequest>,
)

data class MaterialPedidoRequest(val description: String, val quantity: Double)
