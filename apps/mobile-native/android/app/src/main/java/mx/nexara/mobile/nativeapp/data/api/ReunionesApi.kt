package mx.nexara.mobile.nativeapp.data.api

import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query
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
 * | Convocar      | `POST reuniones` · `GET reuniones/de-que-es/opciones` · `PUT reuniones/{id}/invitados` |
 * | Conducir      | `PUT reuniones/{id}/asistencia` · `POST reuniones/{id}/cerrar` · `PATCH reuniones/{id}` |
 * | Acuerdos      | `POST reuniones/{id}/acuerdos` · `PATCH reuniones/{id}/acuerdos/{aid}` |
 * | Videollamada  | `POST llamadas/reuniones/{id}/videollamada` |
 *
 * Quién puede escribir lo decide el servidor (`MEETINGS_LEAD_URL_RULES`): la app solo esconde lo que no toca y enseña
 * su 403 tal cual. Todo anulable: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface ReunionesApi {
    @GET("reuniones")
    suspend fun reuniones(): List<ReunionDto>

    @GET("reuniones/{id}")
    suspend fun reunion(@Path("id") id: Long): ReunionDetalleDto

    @Streaming
    @GET("reuniones/{id}/pdf")
    suspend fun acta(@Path("id") id: Long): ResponseBody

    /** Con [asunto], solo la parte de esa empresa o proyecto de la minuta (una junta que pasó de ARTA a ACROBAT). */
    @Streaming
    @GET("reuniones/{id}/pdf")
    suspend fun actaDeAsunto(@Path("id") id: Long, @Query("asunto") asunto: String): ResponseBody

    @GET("reuniones/mis-acuerdos")
    suspend fun misAcuerdos(): MisAcuerdosDto

    /** Solo el responsable: PENDIENTE → EN_PROCESO → CUMPLIDO. */
    @PATCH("reuniones/mis-acuerdos/{id}")
    suspend fun cambiarMiAcuerdo(@Path("id") id: Long, @Body cuerpo: EstadoAcuerdoRequest): AcuerdoDto

    // ── Convocar y conducir (quien conduce: `canLeadMeetings` de la web) ───────────────────────────

    /** Proyectos, clientes de servicio y clientes finales para «¿De qué es?». Solo nombres e ids. */
    @GET("reuniones/de-que-es/opciones")
    suspend fun opcionesDeQueEs(): OpcionesDeQueEsDto

    @POST("reuniones")
    suspend fun crear(@Body cuerpo: CrearReunionRequest): ReunionDetalleDto

    @PATCH("reuniones/{id}")
    suspend fun actualizar(@Path("id") id: Long, @Body cuerpo: ActualizarReunionRequest): ReunionDto

    /** Reemplaza la lista completa de invitados de fuera. */
    @PUT("reuniones/{id}/invitados")
    suspend fun invitados(@Path("id") id: Long, @Body cuerpo: InvitadosRequest): List<InvitadoExternoDto>

    /** Pasa lista: reemplaza la lista completa de asistentes. */
    @PUT("reuniones/{id}/asistencia")
    suspend fun asistencia(@Path("id") id: Long, @Body cuerpo: AsistenciaRequest): List<AsistenteDto>

    /** «Marcar como realizada»: cierra la junta (y guarda las notas si van). */
    @POST("reuniones/{id}/cerrar")
    suspend fun cerrar(@Path("id") id: Long, @Body cuerpo: CerrarReunionRequest): ReunionDetalleDto

    @POST("reuniones/{id}/acuerdos")
    suspend fun agregarAcuerdo(@Path("id") id: Long, @Body cuerpo: NuevoAcuerdoRequest): AcuerdoDto

    @PATCH("reuniones/{id}/acuerdos/{acuerdoId}")
    suspend fun editarAcuerdo(@Path("id") id: Long, @Path("acuerdoId") acuerdoId: Long, @Body cuerpo: EditarAcuerdoRequest): AcuerdoDto

    /** El equipo para convocar y para elegir responsables (el mismo que usa la web; no incluye a quien pregunta). */
    @GET("chat/colleagues?todos=1")
    suspend fun personas(): List<PersonaBreveDto>

    // ── Videollamada de la reunión ─────────────────────────────────────────────────────────────

    /** Enciende o apaga la videollamada (solo quien conduce o dirección; el servidor contesta 403 si no). */
    @POST("llamadas/reuniones/{id}/videollamada")
    suspend fun videollamada(@Path("id") id: Long, @Body cuerpo: VideollamadaRequest): VideollamadaDto

    @GET("llamadas/estado")
    suspend fun estadoLlamadas(): EstadoLlamadasDto
}

/** De qué es la reunión (10.2, 18-12-2026): PROYECTO · SERVICIO · COMERCIAL · INTERNA, con su etiqueta lista. */
data class DeQueEsDto(val destino: String? = null, val id: Long? = null, val nombre: String? = null, val etiqueta: String? = null)

data class PersonaBreveDto(val id: Long? = null, val nombre: String? = null, val email: String? = null, val avatarUrl: String? = null)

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

data class InvitadoExternoDto(
    val nombre: String? = null,
    val empresa: String? = null,
    val puesto: String? = null,
    val correo: String? = null,
    /** Cliente invitado con su cuenta (lo pone el servidor): no se puede quitar ni inventar desde aquí. */
    val clienteId: Long? = null,
)

data class ReunionBreveDto(val id: Long? = null, val titulo: String? = null, val tipo: String? = null, val fecha: String? = null)

data class ActividadBreveDto(val id: Long? = null, val anNumber: String? = null, val titulo: String? = null)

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
    /** La actividad que se creó para el responsable (si se pidió). */
    val activity: ActividadBreveDto? = null,
    /** El acuerdo se guardó pero su actividad no se pudo crear. */
    val avisoActividad: String? = null,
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
    /** Código del enlace para los invitados de fuera (`https://nexara.com.mx/sala/{código}`). */
    val salaCodigo: String? = null,
    val deQueEs: DeQueEsDto? = null,
)

data class MisAcuerdosDto(val total: Int? = null, val vencidos: Int? = null, val acuerdos: List<AcuerdoDto>? = null)

data class EstadoAcuerdoRequest(val estado: String)

// ── Pedidos y respuestas de convocar y conducir ─────────────────────────────────────────────────

data class PedidoDeQueEsDto(val destino: String, val id: Long? = null)

data class CrearReunionRequest(
    val tipo: String,
    val titulo: String? = null,
    /** AAAA-MM-DD. */
    val fecha: String,
    /** HH:MM. */
    val horaInicio: String? = null,
    val agenda: String? = null,
    val asistentes: List<Long>? = null,
    val deQueEs: PedidoDeQueEsDto? = null,
)

data class ActualizarReunionRequest(
    val titulo: String? = null,
    val fecha: String? = null,
    val horaInicio: String? = null,
    val agenda: String? = null,
    val notas: String? = null,
    val estado: String? = null,
    val deQueEs: PedidoDeQueEsDto? = null,
)

data class InvitadoExternoRequest(
    val nombre: String,
    val empresa: String? = null,
    val puesto: String? = null,
    val correo: String? = null,
)

data class InvitadosRequest(val invitados: List<InvitadoExternoRequest>)

data class AsistenciaItemRequest(val userId: Long, val asistio: Boolean)

data class AsistenciaRequest(val asistentes: List<AsistenciaItemRequest>)

data class CerrarReunionRequest(val notas: String? = null)

data class NuevoAcuerdoRequest(
    /** ACUERDO · LECCION · RIESGO */
    val tipo: String,
    val descripcion: String,
    val responsableId: Long? = null,
    /** AAAA-MM-DD */
    val fechaCompromiso: String? = null,
    val crearActividad: Boolean? = null,
)

data class EditarAcuerdoRequest(
    val estado: String? = null,
    val descripcion: String? = null,
    val responsableId: Long? = null,
    val fechaCompromiso: String? = null,
)

data class ProyectoDeQueEsDto(val id: Long? = null, val nombre: String? = null, val cliente: String? = null)

data class NombreDeQueEsDto(val id: Long? = null, val nombre: String? = null)

data class OpcionesDeQueEsDto(
    val proyectos: List<ProyectoDeQueEsDto>? = null,
    val clientesServicio: List<NombreDeQueEsDto>? = null,
    val clientesFinales: List<NombreDeQueEsDto>? = null,
)

data class VideollamadaRequest(val activa: Boolean)

data class VideollamadaDto(val id: Long? = null, val videollamada: Boolean? = null, val salaCodigo: String? = null, val link: String? = null)
