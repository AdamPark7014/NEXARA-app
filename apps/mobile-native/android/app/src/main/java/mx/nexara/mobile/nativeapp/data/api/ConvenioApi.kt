package mx.nexara.mobile.nativeapp.data.api

import okhttp3.RequestBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

/** Lo pactado con un proveedor: crédito, descuento y precios por volumen (`apps/api/src/procurement/wholesale.controller.ts`). */
interface ConvenioApi {
    @GET("procurement/mayoristas")
    suspend fun convenios(): List<ConvenioResumenDto>

    @GET("procurement/mayoristas/{id}")
    suspend fun convenio(@Path("id") proveedor: Long): ConvenioDto

    /** Cuerpo ya escrito: un campo vacío viaja como `null` (sin condición pactada) y Moshi los omite. */
    @PATCH("procurement/mayoristas/{id}")
    suspend fun guardar(@Path("id") proveedor: Long, @Body body: RequestBody): ConvenioDto

    @GET("procurement/mayoristas/{id}/escalones")
    suspend fun precios(@Path("id") proveedor: Long): List<PrecioVolumenDto>

    /** Con el mismo producto y la misma cantidad corrige ese precio; no lo duplica. */
    @PUT("procurement/mayoristas/{id}/escalones")
    suspend fun ponerPrecio(@Path("id") proveedor: Long, @Body body: PrecioVolumenRequest): ResponseBody

    /** No lo borra: lo retira. */
    @DELETE("procurement/mayoristas/{id}/escalones/{precio}")
    suspend fun retirarPrecio(@Path("id") proveedor: Long, @Path("precio") precio: Long): ResponseBody

    /** Solo calcula: no crea nada. */
    @POST("procurement/mayoristas/{id}/cotizar")
    suspend fun calcular(@Path("id") proveedor: Long, @Body body: CalcularCompraRequest): CompraCalculadaDto
}

data class CreditoProveedorDto(
    /** `null` = sin límite pactado. */
    val limite: Double? = null,
    val saldo: Double? = null,
    val disponible: Double? = null,
)

data class ConvenioResumenDto(val id: Long? = null, val creditoDias: Int? = null, val credito: CreditoProveedorDto? = null)

data class ConvenioDto(
    val supplierId: Long? = null,
    val nombre: String? = null,
    val esMayorista: Boolean? = null,
    val creditoDias: Int? = null,
    val limiteCredito: Double? = null,
    val descuentoBase: Double? = null,
    val leadTimeDias: Int? = null,
    val pedidoMinimo: Double? = null,
    val credito: CreditoProveedorDto? = null,
)

data class PrecioVolumenDto(
    val id: Long? = null,
    val productId: Long? = null,
    /** Los decimales viajan como texto. */
    val cantidadMinima: String? = null,
    val unitPrice: String? = null,
    val currency: String? = null,
    val vigenteDesde: String? = null,
    val vigenteHasta: String? = null,
    val activo: Boolean? = null,
    val product: ProductoCodigoDto? = null,
)

data class PrecioVolumenRequest(
    val productId: Long,
    val cantidadMinima: Double,
    val unitPrice: Double,
    val currency: String,
    val vigenteDesde: String? = null,
    val vigenteHasta: String? = null,
)

data class CalcularCompraRequest(val items: List<PartidaPorCalcular>)

/** Sin [listPrice] el servidor usa el del catálogo. */
data class PartidaPorCalcular(val productId: Long, val quantity: Double, val listPrice: Double? = null)

data class CompraCalculadaDto(
    val lineas: List<PartidaCalculadaDto>? = null,
    val importe: Double? = null,
    val ahorro: Double? = null,
    val vencimientoEstimado: String? = null,
    val leadTimeDias: Int? = null,
    val avisos: List<String>? = null,
)

data class PartidaCalculadaDto(
    val nombre: String? = null,
    val sku: String? = null,
    val cantidad: Double? = null,
    val unitPrice: Double? = null,
    /** `ESCALON` · `DESCUENTO_BASE` · `LISTA`. */
    val origen: String? = null,
    val importe: Double? = null,
)
