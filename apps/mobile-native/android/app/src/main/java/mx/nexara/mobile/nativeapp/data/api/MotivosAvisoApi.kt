package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/**
 * Motivos de los avisos insistentes (Adam, 03-12-2026). Espejo de `attendance/motivos-aviso.controller.ts`: la lista,
 * el rechazo de excusas y quién decide viven en la API; la app solo pinta y enseña el error tal cual.
 */
data class CategoriaMotivoDto(
    val clave: String = "",
    val etiqueta: String = "",
    val pideAutorizo: Boolean? = null,
    val pausaMaxMin: Int? = null,
    val detalleMinimo: Int? = null,
)

data class MotivoAvisoDto(
    val id: Long = 0,
    val userId: Long = 0,
    val persona: String? = null,
    val fecha: String = "",
    /** sin_entrada | sin_actividad */
    val aviso: String = "",
    val categoria: String = "",
    val etiqueta: String = "",
    val detalle: String = "",
    val hasta: String? = null,
    /** pendiente | aceptado | objetado */
    val estado: String = "",
    val nota: String? = null,
    val creadoAt: String? = null,
)

data class NuevoMotivoRequest(val aviso: String, val categoria: String, val detalle: String)

data class DecidirMotivoRequest(val decision: String, val nota: String? = null)

interface MotivosAvisoApi {
    @GET("attendance/motivos-aviso/catalogo")
    suspend fun catalogo(): Map<String, List<CategoriaMotivoDto>>

    @GET("attendance/motivos-aviso/mios")
    suspend fun mios(): List<MotivoAvisoDto>

    @POST("attendance/motivos-aviso")
    suspend fun registrar(@Body body: NuevoMotivoRequest): MotivoAvisoDto

    @GET("attendance/motivos-aviso/por-decidir")
    suspend fun porDecidir(): List<MotivoAvisoDto>

    @POST("attendance/motivos-aviso/{id}/decidir")
    suspend fun decidir(@Path("id") id: Long, @Body body: DecidirMotivoRequest): MotivoAvisoDto
}
