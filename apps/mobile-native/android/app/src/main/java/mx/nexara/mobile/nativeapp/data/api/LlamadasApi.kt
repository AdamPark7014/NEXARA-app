package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Llamadas y videollamadas (16-12-2026). Espejo de `apps/api/src/llamadas/llamadas.controller.ts`:
 *
 * | Qué                         | Endpoint                                         |
 * |-----------------------------|--------------------------------------------------|
 * | ¿Está encendido?            | `GET llamadas/estado`                            |
 * | Lo que me suena o sigo en   | `GET llamadas/activas`                           |
 * | Historial (30 por tanda)    | `GET llamadas/historial?antesDe=`                |
 * | Llamar                      | `POST llamadas` `{userIds, video}`               |
 * | Contestar · rechazar · colgar | `POST llamadas/{id}/contestar|rechazar|colgar` |
 * | Agregar · pasar             | `POST llamadas/{id}/sumar|pasar`                 |
 * | Pase de video (10 min)      | `GET llamadas/{id}/pase`                         |
 * | Entrar a una reunión        | `POST llamadas/reuniones/{meetingId}/entrar`     |
 * | Timbrarle a quien falta     | `POST llamadas/reuniones/{meetingId}/timbrar` `{userId}` |
 * | Dejar pasar a un invitado   | `POST llamadas/{id}/invitados/{pid}` `{pasa}`    |
 * | Audio y notas de la minuta  | `POST llamadas/{id}/grabacion/partes` · `GET llamadas/{id}/grabacion` |
 * | Invitar cliente             | `POST llamadas/{id}/clientes` · `POST llamadas/reuniones/{meetingId}/clientes` |
 * | Resumen para el cliente     | `GET llamadas/reuniones/{meetingId}/resumen-cliente` · `POST llamadas/{id}/resumen-cliente` |
 *
 * La regla de quién entra, a quién le suena y qué se graba vive en el servidor; la app solo la consume.
 * Todo anulable: un campo que el servidor deje de mandar no tumba la pantalla.
 */
interface LlamadasApi {
    @GET("llamadas/estado")
    suspend fun estado(): EstadoLlamadasDto

    @GET("llamadas/activas")
    suspend fun activas(): List<LlamadaDto>

    /** Las que ya fueron, de la más nueva a la más vieja; [antesDe] es el id de la última que se tiene. */
    @GET("llamadas/historial")
    suspend fun historial(@Query("antesDe") antesDe: Long? = null): List<LlamadaHistorialDto>

    @POST("llamadas")
    suspend fun llamar(@Body cuerpo: LlamarRequest): LlamadaDto

    @POST("llamadas/{id}/contestar")
    suspend fun contestar(@Path("id") id: Long): LlamadaDto

    @POST("llamadas/{id}/rechazar")
    suspend fun rechazar(@Path("id") id: Long): LlamadaDto

    @POST("llamadas/{id}/colgar")
    suspend fun colgar(@Path("id") id: Long): LlamadaDto

    @POST("llamadas/{id}/sumar")
    suspend fun sumar(@Path("id") id: Long, @Body cuerpo: SumarRequest): LlamadaDto

    /** `modo`: «presentar» (sigues hasta colgar) o «directo» (sales cuando contesta). */
    @POST("llamadas/{id}/pasar")
    suspend fun pasar(@Path("id") id: Long, @Body cuerpo: PasarRequest): LlamadaDto

    @GET("llamadas/{id}/pase")
    suspend fun pase(@Path("id") id: Long): PaseDto

    @POST("llamadas/reuniones/{meetingId}/entrar")
    suspend fun entrarReunion(@Path("meetingId") meetingId: Long): LlamadaDto

    /** «Timbrarle otra vez» a un convocado que no ha entrado a la videollamada de su reunión. */
    @POST("llamadas/reuniones/{meetingId}/timbrar")
    suspend fun timbrar(@Path("meetingId") meetingId: Long, @Body cuerpo: SumarRequest): OkDto

    /** La gente para agregar o pasar la llamada: su área de llamadas y si está en otra llamada (desde a90c31a). */
    @GET("llamadas/colegas")
    suspend fun colegas(): List<ColegaDto>

    /** Respaldo para un API anterior a `llamadas/colegas` (404): solo nombre y foto. */
    @GET("chat/colleagues?todos=1")
    suspend fun colegasChat(): List<ColegaDto>

    /** Solo los clientes que quien llama puede invitar (dirección, quien lleva la cuenta o quien lo atiende), 18-12-2026. */
    @GET("llamadas/clientes-invitables")
    suspend fun clientesInvitables(): List<ClienteInvitableDto>

    /** Invita a la cuenta principal del cliente a la llamada en curso: le llega el enlace a su portal y a su correo. */
    @POST("llamadas/{id}/clientes")
    suspend fun invitarCliente(@Path("id") id: Long, @Body cuerpo: InvitarClienteRequest): ClienteInvitadoDto

    /** Lo mismo desde Reuniones: además la vuelve videollamada (sin sala no hay enlace que mandar). */
    @POST("llamadas/reuniones/{meetingId}/clientes")
    suspend fun invitarClienteAReunion(@Path("meetingId") meetingId: Long, @Body cuerpo: InvitarClienteRequest): ClienteInvitadoDto

    /** Sala de espera: deja pasar (o no) a quien llegó con el enlace. */
    @POST("llamadas/{id}/invitados/{pid}")
    suspend fun admitir(@Path("id") id: Long, @Path("pid") participanteId: Long, @Body cuerpo: AdmitirRequest): LlamadaDto

    /** Una parte (~1 min) del audio de la llamada, para su minuta (multipart `audio`, `parte`, `inicioMs`, `duracionMs`). */
    @Multipart
    @POST("llamadas/{id}/grabacion/partes")
    suspend fun subirParte(@Path("id") id: Long, @Part partes: List<MultipartBody.Part>): ParteSubidaDto

    /** Las notas que la IA va tomando mientras hablan. */
    @GET("llamadas/{id}/grabacion")
    suspend fun notas(@Path("id") id: Long): EstadoGrabacionDto

    /** Resumen corto para el cliente; 404 si la reunión no es una llamada de cliente, 403 si no la atendiste. */
    @GET("llamadas/reuniones/{meetingId}/resumen-cliente")
    suspend fun resumenDeReunion(@Path("meetingId") meetingId: Long): ResumenClienteDto

    @POST("llamadas/{id}/resumen-cliente")
    suspend fun enviarResumen(@Path("id") id: Long, @Body cuerpo: EnviarResumenRequest): ResumenEnviadoDto
}

data class AdmitirRequest(val pasa: Boolean)

data class ResumenClienteDto(
    val llamadaId: Long? = null,
    val meetingId: Long? = null,
    val terminada: Boolean? = null,
    /** GRABANDO · CONCLUYENDO · LISTA · ERROR, o nada si no hubo grabación. */
    val minuta: String? = null,
    val enviadoAt: String? = null,
    val borrador: String? = null,
)

data class EnviarResumenRequest(val texto: String, val confirmarGuardia: Boolean)

data class ResumenEnviadoDto(val enviadoAt: String? = null, val carril: String? = null)

data class ClienteInvitableDto(
    val clienteId: Long = 0L,
    val nombre: String? = null,
    val contacto: String? = null,
    val conPortal: Boolean? = null,
    val conCorreo: Boolean? = null,
)

data class InvitarClienteRequest(val clienteId: Long)

data class ClienteInvitadoDto(
    val cliente: String? = null,
    val link: String? = null,
    val codigo: String? = null,
    val enSala: Boolean? = null,
    val porCorreo: Boolean? = null,
)

data class EstadoLlamadasDto(
    val activo: Boolean? = null,
    val video: Boolean? = null,
    val minuta: Boolean? = null,
)

data class PaseDto(val url: String? = null, val token: String? = null)

data class TurnoDto(val rol: String? = null, val texto: String? = null)

data class YoEnLlamadaDto(val estado: String? = null, val rol: String? = null, val nota: String? = null)

data class ParticipanteDto(
    val id: Long? = null,
    val userId: Long? = null,
    val nombre: String? = null,
    val puesto: String? = null,
    val foto: String? = null,
    val empresa: String? = null,
    val rol: String? = null,
    val estado: String? = null,
)

data class LlamadaDto(
    val id: Long? = null,
    /** INTERNA · CLIENTE · REUNION */
    val origen: String? = null,
    /** SOPORTE · COMERCIAL · DIRECCION */
    val carril: String? = null,
    /** RECEPCION · SONANDO · EN_CURSO · TERMINADA · PERDIDA */
    val estado: String? = null,
    val video: Boolean? = null,
    val motivo: String? = null,
    val ticketFolio: String? = null,
    val cliente: String? = null,
    val meetingId: Long? = null,
    val contestadaAt: String? = null,
    val yo: YoEnLlamadaDto? = null,
    val recepcion: List<TurnoDto>? = null,
    val participantes: List<ParticipanteDto>? = null,
    val pase: PaseDto? = null,
)

data class LlamarRequest(val userIds: List<Long>, val video: Boolean)

data class SumarRequest(val userId: Long)

data class PasarRequest(val userId: Long, val modo: String, val nota: String? = null)

data class ColegaDto(
    val id: Long? = null,
    val nombre: String? = null,
    val avatarUrl: String? = null,
    val puesto: String? = null,
    /** SOPORTE, COMERCIAL, DIRECCION o null (resto del equipo). */
    val area: String? = null,
    val areaNombre: String? = null,
    val enLlamada: Boolean? = null,
)

data class PersonaHistorialDto(
    val userId: Long? = null,
    val foto: String? = null,
    val nombre: String? = null,
    /** CLIENTE si es el cliente que llamó. */
    val rol: String? = null,
    val estado: String? = null,
)

/** Una llamada del historial, con quién estuvo y en qué va su minuta. */
data class LlamadaHistorialDto(
    val id: Long? = null,
    /** INTERNA · CLIENTE · REUNION */
    val origen: String? = null,
    val carril: String? = null,
    val estado: String? = null,
    val video: Boolean? = null,
    val motivo: String? = null,
    val ticketFolio: String? = null,
    val cliente: String? = null,
    val meetingId: Long? = null,
    val inicio: String? = null,
    val contestadaAt: String? = null,
    val terminadaAt: String? = null,
    val duracionSeg: Int? = null,
    /** Si fue la videollamada de una reunión, su título. */
    val reunion: String? = null,
    val minuta: String? = null,
    /** Quien mira estuvo en ella (o le sonó). */
    val yo: Boolean? = null,
    val personas: List<PersonaHistorialDto>? = null,
)
