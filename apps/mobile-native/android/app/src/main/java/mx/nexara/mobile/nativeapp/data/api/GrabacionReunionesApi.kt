package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Grabación de juntas con notas en vivo y minuta con IA. Espejo de `meetings/grabacion.controller.ts` y de
 * `apps/web/lib/grabacion-api.ts`:
 *
 * | Qué                              | Endpoint                                          |
 * |----------------------------------|---------------------------------------------------|
 * | Subir una parte (~20 s de audio) | `POST grabaciones-reuniones/{id}/partes` (multipart `audio`, `parte`, `inicioMs`, `duracionMs`) |
 * | Estado, notas y texto nuevos     | `GET grabaciones-reuniones/{id}?notasDesde&textoDesde` |
 * | Concluir y escribir la minuta    | `POST …/concluir` · `POST …/regenerar` · `POST …/texto` |
 * | Corregir la minuta a mano        | `PUT …/minuta`                                    |
 * | Acuerdos → actividades           | `POST …/acuerdos`                                 |
 * | Aprobar y repartir               | `POST …/aprobar` · `POST …/aprobar/deshacer` (10 s) |
 * | Mandar la minuta por correo      | `POST …/enviar`                                   |
 * | Transcripción y borrar           | `GET …/transcripcion` · `DELETE …`                |
 *
 * Todo el audio y la IA son solo de quien conduce (`MEETINGS_LEAD_URL_RULES`): el servidor decide. Todo anulable.
 */
interface GrabacionReunionesApi {
    @Multipart
    @POST("grabaciones-reuniones/{id}/partes")
    suspend fun subirParte(@Path("id") id: Long, @Part partes: List<MultipartBody.Part>): ParteSubidaDto

    @GET("grabaciones-reuniones/{id}")
    suspend fun estado(
        @Path("id") id: Long,
        @Query("notasDesde") notasDesde: Int? = null,
        @Query("textoDesde") textoDesde: Int? = null,
    ): EstadoGrabacionDto

    @POST("grabaciones-reuniones/{id}/concluir")
    suspend fun concluir(@Path("id") id: Long): EstadoGrabacionDto

    @POST("grabaciones-reuniones/{id}/regenerar")
    suspend fun regenerar(@Path("id") id: Long): EstadoGrabacionDto

    /** Correcciones a mano sobre el borrador de la IA (no vuelve a llamarla). */
    @PUT("grabaciones-reuniones/{id}/minuta")
    suspend fun editarMinuta(@Path("id") id: Long, @Body cuerpo: EdicionMinutaRequest): EstadoGrabacionDto

    /** Transcripción o notas pegadas o dictadas: mismo camino que una grabación, sin audio. */
    @POST("grabaciones-reuniones/{id}/texto")
    suspend fun desdeTexto(@Path("id") id: Long, @Body cuerpo: TextoRequest): EstadoGrabacionDto

    @GET("grabaciones-reuniones/{id}/transcripcion")
    suspend fun transcripcion(@Path("id") id: Long): TranscripcionReunionDto

    /** Guarda los acuerdos confirmados (y, si se pide, su actividad para el responsable). */
    @POST("grabaciones-reuniones/{id}/acuerdos")
    suspend fun confirmarAcuerdos(@Path("id") id: Long, @Body cuerpo: ConfirmarAcuerdosRequest): AcuerdosGuardadosDto

    /** «Aprobar y repartir»: el servidor reparte 10 segundos después; mientras, se puede deshacer. */
    @POST("grabaciones-reuniones/{id}/aprobar")
    suspend fun aprobar(@Path("id") id: Long, @Body cuerpo: AprobarMinutaRequest): EstadoGrabacionDto

    @POST("grabaciones-reuniones/{id}/aprobar/deshacer")
    suspend fun deshacerAprobacion(@Path("id") id: Long): EstadoGrabacionDto

    /** Manda el PDF de la minuta por correo a los convocados que tienen correo. */
    @POST("grabaciones-reuniones/{id}/enviar")
    suspend fun enviar(@Path("id") id: Long): EnviadosDto

    @DELETE("grabaciones-reuniones/{id}")
    suspend fun borrar(@Path("id") id: Long): OkDto
}

data class ParteSubidaDto(val ok: Boolean? = null, val parte: Int? = null)

data class OkDto(val ok: Boolean? = null)

data class EnviadosDto(val enviados: Int? = null)

data class TranscripcionReunionDto(val texto: String? = null)

data class TextoRequest(val texto: String)

// ── Estado de la grabación ──────────────────────────────────────────────────────────────────────

data class NotaTemaDto(val titulo: String? = null, val puntos: List<String>? = null)

data class NotaAcuerdoDto(val que: String? = null, val responsable: String? = null, val fecha: String? = null, val prioridad: String? = null)

data class NotasTramoDto(
    val temas: List<NotaTemaDto>? = null,
    val decisiones: List<String>? = null,
    val acuerdos: List<NotaAcuerdoDto>? = null,
    val pendientes: List<String>? = null,
    val preguntas: List<String>? = null,
    val riesgos: List<String>? = null,
)

data class NotasGuardadasDto(
    val desde: Int? = null,
    val hasta: Int? = null,
    val inicioMs: Long? = null,
    val finMs: Long? = null,
    val palabras: Int? = null,
    val notas: NotasTramoDto? = null,
)

data class TextoParteDto(val parte: Int? = null, val inicioMs: Long? = null, val duracionMs: Long? = null, val texto: String? = null)

data class ReferenciaMinutaDto(val id: Long? = null, val nombre: String? = null)

data class ParticipanteMinutaDto(
    val nombre: String? = null,
    val organizacion: String? = null,
    val rol: String? = null,
    val persona: ReferenciaMinutaDto? = null,
)

data class TemaMinutaDto(
    val titulo: String? = null,
    val resumen: String? = null,
    val puntos: List<String>? = null,
    val conclusion: String? = null,
    /** decidido · en_seguimiento · abierto · informativo (minutas desde el 23-10-2026). */
    val estado: String? = null,
    val asunto: String? = null,
)

data class AsuntoMinutaDto(val nombre: String? = null, val resumen: String? = null, val minutos: Int? = null)

data class AcuerdoMinutaDto(
    val descripcion: String? = null,
    val textoResponsable: String? = null,
    val responsable: ReferenciaMinutaDto? = null,
    val responsableCandidatos: List<ReferenciaMinutaDto>? = null,
    val fechaCompromiso: String? = null,
    /** alta · media · baja */
    val prioridad: String? = null,
    /** Empresa o proyecto del que salió; ausente en minutas anteriores al 16-12-2026. */
    val asunto: String? = null,
)

data class RiesgoMinutaDto(val riesgo: String? = null, val mitigacion: String? = null)

data class CifraMinutaDto(val dato: String? = null, val contexto: String? = null)

data class SeguimientoMinutaDto(
    val ref: String? = null,
    val acuerdo: String? = null,
    val responsable: String? = null,
    val estado: String? = null,
    val detalle: String? = null,
)

data class ReunionAnteriorDto(val id: Long? = null, val titulo: String? = null, val fecha: String? = null)

/** La minuta que escribe la IA (`Minuta` de `minuta-ia.ts`). */
data class MinutaDto(
    val tituloSugerido: String? = null,
    val descripcion: String? = null,
    val organizaciones: List<String>? = null,
    val participantes: List<ParticipanteMinutaDto>? = null,
    val resumenEjecutivo: String? = null,
    val loMasImportante: List<String>? = null,
    val temas: List<TemaMinutaDto>? = null,
    val asuntos: List<AsuntoMinutaDto>? = null,
    val decisiones: List<String>? = null,
    val acuerdos: List<AcuerdoMinutaDto>? = null,
    val pendientes: List<String>? = null,
    val preguntasAbiertas: List<String>? = null,
    val riesgos: List<RiesgoMinutaDto>? = null,
    val cifras: List<CifraMinutaDto>? = null,
    val proximosPasos: List<String>? = null,
    val lecciones: List<String>? = null,
    val seguimiento: List<SeguimientoMinutaDto>? = null,
    val reunionAnterior: ReunionAnteriorDto? = null,
    val fuente: String? = null,
    /** Cuándo se corrigió a mano el borrador; ausente si nadie lo tocó. */
    val editadaAt: String? = null,
)

/**
 * `{ disponible, existe:false }` si la reunión no tiene grabación; con grabación, el avance y, al terminar, la minuta.
 * `estado`: GRABANDO · CONCLUYENDO · LISTA · ERROR.
 */
data class EstadoGrabacionDto(
    val disponible: Boolean? = null,
    val existe: Boolean? = null,
    val estado: String? = null,
    val iniciadaAt: String? = null,
    val concluidaAt: String? = null,
    val total: Int? = null,
    val listas: Int? = null,
    val pendientes: Int? = null,
    val conError: Int? = null,
    /** Número de la última parte recibida: al retomar se sigue desde la siguiente. */
    val ultima: Int? = null,
    val duracionMs: Long? = null,
    val palabras: Int? = null,
    val totalNotas: Int? = null,
    val notasDesde: Int? = null,
    val notas: List<NotasGuardadasDto>? = null,
    val minuta: MinutaDto? = null,
    val minutaAt: String? = null,
    val error: String? = null,
    val usdIa: Double? = null,
    val acuerdosConfirmadosAt: String? = null,
    /** Aprobada y por repartirse a esta hora. Hasta entonces se puede deshacer. */
    val repartirAt: String? = null,
    val aprobadaPor: ReferenciaMinutaDto? = null,
    val reparto: RepartoDto? = null,
    /** Solo si se pidió `textoDesde`: el texto de las partes ya transcritas. */
    val textos: List<TextoParteDto>? = null,
)

data class ResultadoRepartoDto(val guardados: Int? = null, val actividades: Int? = null, val enviados: Int? = null, val errores: List<String>? = null)

/** Cómo salió «Aprobar y repartir». `incompleto`: el servidor se reinició a la mitad. */
data class RepartoDto(val correo: Boolean? = null, val resultado: ResultadoRepartoDto? = null, val incompleto: Boolean? = null)

// ── Pedidos ─────────────────────────────────────────────────────────────────────────────────────

data class TemaEdicionRequest(val titulo: String, val resumen: String, val puntos: List<String>, val conclusion: String)

/** Lo que se puede corregir del borrador. Los temas van por posición: no se agregan ni se quitan. */
data class EdicionMinutaRequest(
    val resumenEjecutivo: String,
    val loMasImportante: List<String>,
    val decisiones: List<String>,
    val pendientes: List<String>,
    val preguntasAbiertas: List<String>,
    val proximosPasos: List<String>,
    val temas: List<TemaEdicionRequest>,
)

data class AcuerdoParaGuardarRequest(
    /** ACUERDO · LECCION · RIESGO */
    val tipo: String,
    val descripcion: String,
    val responsableId: Long? = null,
    val fechaCompromiso: String? = null,
    /** alta · media · baja */
    val prioridad: String? = null,
    val crearActividad: Boolean = false,
)

data class ConfirmarAcuerdosRequest(val acuerdos: List<AcuerdoParaGuardarRequest>)

data class AprobarMinutaRequest(val acuerdos: List<AcuerdoParaGuardarRequest>, val correo: Boolean)

data class AcuerdosGuardadosDto(val guardados: Int? = null, val actividades: Int? = null, val errores: List<String>? = null)
