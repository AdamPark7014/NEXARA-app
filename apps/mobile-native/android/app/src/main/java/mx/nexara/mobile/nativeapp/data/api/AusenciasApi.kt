package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Vacaciones y permisos (`apps/api/src/hr/ausencias`). Quién ve a quién y quién autoriza lo decide el servidor
 * (`puedeAsignar`, `puedeDecidir`); la app solo ofrece lo que él dice.
 */
interface AusenciasApi {
    @GET("ausencias/mias")
    suspend fun mias(): MisAusenciasDto

    /** 403 si quien mira no tiene equipo ni administra. */
    @GET("ausencias/calendario")
    suspend fun calendario(@Query("desde") desde: String, @Query("hasta") hasta: String): CalendarioAusenciasDto

    @POST("ausencias/solicitar")
    suspend fun solicitar(@Body body: SolicitarAusenciaRequest): SolicitudAusenciaDto

    @POST("ausencias/asignar")
    suspend fun asignar(@Body body: AsignarAusenciasRequest): AsignarAusenciasDto

    @POST("ausencias/quitar")
    suspend fun quitar(@Body body: DiasDePersonaRequest): QuitarAusenciasDto

    @POST("ausencias/{id}/decidir")
    suspend fun decidir(@Path("id") id: Long, @Body body: DecidirAusenciaRequest): SolicitudAusenciaDto

    @POST("ausencias/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long): SolicitudAusenciaDto
}

data class AusenciaDto(
    val id: Long? = null,
    val userId: Long? = null,
    /** `VACATION` · `PERSONAL` · `UNPAID` · `SICK` · `BEREAVEMENT` · `MATERNITY` · `PATERNITY`. */
    val tipo: String? = null,
    val etiqueta: String? = null,
    /** `PENDING` · `APPROVED` · `REJECTED` · `CANCELLED`. */
    val estado: String? = null,
    /** `AAAA-MM-DD`. */
    val desde: String? = null,
    val hasta: String? = null,
    val dias: Int? = null,
    /** Con horas es un permiso de una parte del día; sin ellas, el día completo. */
    val horaDesde: String? = null,
    val horaHasta: String? = null,
    val motivo: String? = null,
    val motivoRechazo: String? = null,
    val decidio: String? = null,
    val puedeDecidir: Boolean? = null,
)

data class MisAusenciasDto(
    val hoy: String? = null,
    val vacacionesDelAnio: Int? = null,
    val proximas: List<AusenciaDto>? = null,
    val anteriores: List<AusenciaDto>? = null,
)

data class PersonaAusenciasDto(
    val id: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    val puedeAsignar: Boolean? = null,
)

data class CalendarioAusenciasDto(
    val hoy: String? = null,
    val administra: Boolean? = null,
    val personas: List<PersonaAusenciasDto>? = null,
    val ausencias: List<AusenciaDto>? = null,
    /** Lo contestado hace poco que quien mira todavía puede regresar a pendiente. */
    val decididas: List<AusenciaDto>? = null,
    val pendientes: Int? = null,
)

data class SolicitarAusenciaRequest(
    val tipo: String,
    val desde: String,
    val hasta: String,
    val motivo: String,
    val horaDesde: String? = null,
    val horaHasta: String? = null,
)

data class DiasDePersonaRequest(val userId: Long, val fechas: List<String>)

data class AsignarAusenciasRequest(
    val tipo: String,
    val asignaciones: List<DiasDePersonaRequest>,
    val motivo: String? = null,
    val horaDesde: String? = null,
    val horaHasta: String? = null,
)

data class DecidirAusenciaRequest(val aprobar: Boolean, val motivo: String? = null)

data class SolicitudAusenciaDto(val id: Long? = null)

data class DiaOmitidoDto(val nombre: String? = null, val fecha: String? = null, val motivo: String? = null)

data class AsignarAusenciasDto(val omitidos: List<DiaOmitidoDto>? = null)

data class QuitarAusenciasDto(val quitadas: List<String>? = null)
