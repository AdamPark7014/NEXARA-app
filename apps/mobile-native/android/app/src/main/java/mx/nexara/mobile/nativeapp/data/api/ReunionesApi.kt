package mx.nexara.mobile.nativeapp.data.api

import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.Path
import retrofit2.http.Streaming

/**
 * Reuniones en el teléfono (Adam, 12-12-2026: «el tema de reuniones no existe en la app»). Espejo de
 * `meetings/meetings.controller.ts`:
 *
 * | Pantalla      | Endpoint                                   |
 * |---------------|--------------------------------------------|
 * | Reuniones     | `GET reuniones`                            |
 * | Detalle       | `GET reuniones/{id}` · `GET reuniones/{id}/pdf` |
 * | Mis acuerdos  | `GET reuniones/mis-acuerdos` · `PATCH reuniones/mis-acuerdos/{id}` |
 *
 * Todo anulable: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface ReunionesApi {
    @GET("reuniones")
    suspend fun reuniones(): List<ReunionDto>

    @GET("reuniones/{id}")
    suspend fun reunion(@Path("id") id: Long): ReunionDetalleDto

    @Streaming
    @GET("reuniones/{id}/pdf")
    suspend fun acta(@Path("id") id: Long): ResponseBody

    @GET("reuniones/mis-acuerdos")
    suspend fun misAcuerdos(): MisAcuerdosDto

    /** Solo el responsable: PENDIENTE → EN_PROCESO → CUMPLIDO. */
    @PATCH("reuniones/mis-acuerdos/{id}")
    suspend fun cambiarMiAcuerdo(@Path("id") id: Long, @Body cuerpo: EstadoAcuerdoRequest): AcuerdoDto
}

/** De qué es la reunión (10.2, 18-12-2026): PROYECTO · SERVICIO · COMERCIAL · INTERNA, con su etiqueta lista. */
data class DeQueEsDto(val destino: String? = null, val id: Long? = null, val nombre: String? = null, val etiqueta: String? = null)

data class PersonaBreveDto(val id: Long? = null, val nombre: String? = null)

data class ReunionDto(
    val id: Long? = null,
    val tipo: String? = null,
    val titulo: String? = null,
    val fecha: String? = null,
    val horaInicio: String? = null,
    val estado: String? = null,
    val agenda: String? = null,
    val facilitador: PersonaBreveDto? = null,
    val asistentes: Int? = null,
    val acuerdos: Int? = null,
    val deQueEs: DeQueEsDto? = null,
)

data class AsistenteDto(val id: Long? = null, val userId: Long? = null, val asistio: Boolean? = null, val user: PersonaBreveDto? = null)

data class InvitadoExternoDto(val nombre: String? = null, val empresa: String? = null, val puesto: String? = null)

data class ReunionBreveDto(val id: Long? = null, val titulo: String? = null, val tipo: String? = null, val fecha: String? = null)

data class AcuerdoDto(
    val id: Long? = null,
    val meetingId: Long? = null,
    val tipo: String? = null,
    val descripcion: String? = null,
    val estado: String? = null,
    val responsable: PersonaBreveDto? = null,
    val fechaCompromiso: String? = null,
    val vencido: Boolean? = null,
    val diasVencido: Int? = null,
    val meeting: ReunionBreveDto? = null,
)

data class ReunionDetalleDto(
    val id: Long? = null,
    val tipo: String? = null,
    val titulo: String? = null,
    val fecha: String? = null,
    val horaInicio: String? = null,
    val estado: String? = null,
    val agenda: String? = null,
    val notas: String? = null,
    val facilitador: PersonaBreveDto? = null,
    val asistentes: List<AsistenteDto>? = null,
    val invitadosExternos: List<InvitadoExternoDto>? = null,
    val acuerdos: List<AcuerdoDto>? = null,
    /** Reunión con videollamada (llamadas, 16-12-2026): se entra desde aquí. */
    val videollamada: Boolean? = null,
    val deQueEs: DeQueEsDto? = null,
)

data class MisAcuerdosDto(val total: Int? = null, val vencidos: Int? = null, val acuerdos: List<AcuerdoDto>? = null)

data class EstadoAcuerdoRequest(val estado: String)
