package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

/**
 * Una sola cotización abierta a quien no tiene el módulo, mientras dure su actividad
 * (`apps/api/src/cotizacion-abierta`). Ni costo ni margen llegan aquí.
 */
interface CotizacionAbiertaApi {
    /** Sin cotización abierta contesta un cuerpo vacío. */
    @GET("activities/{id}/cotizacion-abierta")
    suspend fun leer(@Path("id") activityId: Long): okhttp3.ResponseBody

    @PUT("activities/{id}/cotizacion-abierta")
    suspend fun guardar(@Path("id") activityId: Long, @Body body: GuardarPartidasRequest): CotizacionDeActividadDto

    @POST("activities/{id}/cotizacion-abierta/cerrar")
    suspend fun cerrar(@Path("id") activityId: Long): CotizacionDeActividadDto
}

data class CotizacionDeActividadDto(
    /** `abierto` · `revocado` · `terminada`. */
    val estado: String? = null,
    val folio: String? = null,
    val titulo: String? = null,
    val cliente: String? = null,
    val para: String? = null,
    val otorgadoPor: String? = null,
    val cambios: Int? = null,
    val soyQuienLaTrabaja: Boolean? = null,
    val puedeCerrar: Boolean? = null,
    val puedeEditar: Boolean? = null,
    /** Se regresa al guardar: si alguien más guardó antes, el servidor contesta 409. */
    val version: String? = null,
    val partidas: List<PartidaAbiertaDto>? = null,
)

data class PartidaAbiertaDto(
    val id: Long? = null,
    val name: String? = null,
    val unit: String? = null,
    val qty: Double? = null,
    val unitPrice: Double? = null,
)

data class GuardarPartidasRequest(val version: String, val partidas: List<PartidaAbiertaRequest>)

data class PartidaAbiertaRequest(val id: Long?, val name: String, val unit: String?, val qty: Int, val unitPrice: Double)
