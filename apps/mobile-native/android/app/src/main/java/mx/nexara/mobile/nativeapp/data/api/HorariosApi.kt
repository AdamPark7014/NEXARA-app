package mx.nexara.mobile.nativeapp.data.api

import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Query

/**
 * Horarios por día (`apps/api/src/attendance/horario`). Quién ve y quién cambia a quién lo decide el
 * servidor por jerarquía; aquí solo se ofrece lo que él dice (`puedeProgramar`).
 *
 * Todo anulable con valor por omisión: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface HorariosApi {
    @GET("attendance/horarios/mio")
    suspend fun mio(@Query("from") from: String, @Query("to") to: String): MiHorarioDto

    @GET("attendance/horarios")
    suspend fun equipo(@Query("from") from: String, @Query("to") to: String): HorariosEquipoDto

    /** Pone entrada y salida de esos días. Con avisos y sin `forzarSolapes` no guarda: contesta `requiereConfirmacion`. */
    @POST("attendance/horarios/programar")
    suspend fun programar(@Body body: ProgramarHorarioRequest): ProgramarHorarioDto

    /** Quita lo puesto para ese día: vuelve su horario de siempre. */
    @POST("attendance/horarios/quitar")
    suspend fun quitar(@Body body: QuitarHorarioRequest): AjusteHorarioRespuesta

    /** El horario de siempre de cada persona de su gente; quien no sale lleva el de la plantilla. */
    @GET("me/kpis/horarios")
    suspend fun deSiempre(): List<HorarioDeSiempreDto>

    /** Con todo vacío regresa a la plantilla. */
    @POST("me/kpis/horarios")
    suspend fun guardarDeSiempre(@Body body: HorarioDeSiempreRequest): okhttp3.ResponseBody

    @POST("attendance/horarios/extender")
    suspend fun extender(@Body body: AjusteHorarioRequest): AjusteHorarioRespuesta

    @POST("attendance/horarios/recortar")
    suspend fun recortar(@Body body: AjusteHorarioRequest): AjusteHorarioRespuesta
}

/** Lo nulo es «lo de la plantilla»: 10:00 a 18:00, lunes a viernes, 8 h y 15 min de tolerancia. */
data class HorarioDeSiempreDto(
    val userId: Long? = null,
    val horaEntrada: String? = null,
    val horaSalida: String? = null,
    /** 0 domingo … 6 sábado. */
    val dias: List<Int>? = null,
    val graciaMin: Int? = null,
    val jornadaOrdinariaMin: Int? = null,
)

data class HorarioDeSiempreRequest(
    val userId: Long,
    val horaEntrada: String?,
    val horaSalida: String?,
    val dias: List<Int>,
    val graciaMin: Int?,
    val jornadaOrdinariaMin: Int?,
)

data class HorarioCitadoDto(
    val horaEntrada: String? = null,
    val horaSalida: String? = null,
    val cruzaMedianoche: Boolean? = null,
    val motivo: String? = null,
)

data class DiaHorarioDto(
    /** `AAAA-MM-DD`. */
    val fecha: String? = null,
    val horario: HorarioCitadoDto? = null,
    val programado: Boolean? = null,
    val trabaja: Boolean? = null,
    val extraMin: Int? = null,
    val loPuso: String? = null,
    /** `programar` · `extender` · `recortar`. */
    val ajuste: String? = null,
    /** Vacaciones o permiso autorizado de ese día. Sin horas, el día completo. */
    val ausencia: AusenciaDelDiaDto? = null,
)

data class AusenciaDelDiaDto(val etiqueta: String? = null, val horaDesde: String? = null, val horaHasta: String? = null)

data class MiHorarioDto(
    val hoy: String? = null,
    val entradaHoyAt: String? = null,
    val jornadaAbierta: Boolean? = null,
    val dias: List<DiaHorarioDto>? = null,
)

data class PersonaHorarioDto(
    val id: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val puedeProgramar: Boolean? = null,
    val entradaHoyAt: String? = null,
    val jornadaAbierta: Boolean? = null,
    val extraMin: Int? = null,
    val dias: List<DiaHorarioDto>? = null,
)

data class HorariosEquipoDto(
    val hoy: String? = null,
    val personas: List<PersonaHorarioDto>? = null,
)

data class AjusteHorarioRequest(
    val userId: Long,
    val fecha: String,
    /** `HH:MM`, la nueva salida. */
    val hasta: String,
    val motivo: String? = null,
)

data class AjusteHorarioRespuesta(val ok: Boolean? = null)

data class ProgramarHorarioRequest(
    val userIds: List<Long>,
    val fechas: List<String>,
    val horaEntrada: String,
    val horaSalida: String,
    val motivo: String? = null,
    /** Ya se leyeron los avisos y se decide ponerlo así. */
    val forzarSolapes: Boolean = false,
)

data class QuitarHorarioRequest(val userId: Long, val fecha: String)

data class AvisoHorarioDto(
    val fechaA: String? = null,
    val fechaB: String? = null,
    val desde: String? = null,
    val hasta: String? = null,
    val horasDescanso: Double? = null,
    val dias: Int? = null,
    val minutosExtraEst: Int? = null,
    val tope: Int? = null,
)

data class AvisosHorarioDto(
    val solapes: List<AvisoHorarioDto>? = null,
    val descansoCorto: List<AvisoHorarioDto>? = null,
    val masDe6Seguidos: List<AvisoHorarioDto>? = null,
    val extraSobreTope: List<AvisoHorarioDto>? = null,
)

data class ProgramarHorarioDto(
    val ok: Boolean? = null,
    val requiereConfirmacion: Boolean? = null,
    val avisos: AvisosHorarioDto? = null,
)
