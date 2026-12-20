package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.POST
import retrofit2.http.Part

/**
 * «Asignar con IA y por voz» (Adam, 04-12-2026). Espejo de `apps/api/src/ai/ai.controller.ts` y de
 * `apps/web/lib/asistente-ia-api.ts`: la IA solo PROPONE; cada propuesta trae el cuerpo listo para
 * `POST activities`, que es quien crea, notifica y revisa permisos como en el alta manual.
 *
 * Todo pasa por NUESTRA API (que a su vez usa la puerta única): la app nunca habla con Anthropic.
 * Reglas de los DTO, como en el resto del árbol: todo anulable con valor por omisión, para que un
 * campo que el servidor deje de mandar no tumbe la pantalla.
 */
data class EstadoAsistenteDto(
    val disponible: Boolean = false,
    /**
     * Punto 3.17: quien no tiene gente a cargo solo se autoasigna. Llega con `disponible: false` (así una app vieja no
     * le enseña el panel de repartir) y `paraMi: true`.
     */
    val paraMi: Boolean? = null,
    val modelo: String? = null,
    /** Frase en español para mostrar tal cual cuando la IA no está. */
    val mensaje: String? = null,
)

data class EstadoVozDto(val disponible: Boolean = false)

data class InterpretarRequest(val texto: String)

data class TranscripcionDto(val texto: String? = null)

data class ReferenciaDto(val id: Long = 0L, val nombre: String = "")

data class AgendaDto(
    /** AAAA-MM-DD en hora de México. */
    val dia: String? = null,
    /** HH:MM */
    val hora: String? = null,
    val hasta: String? = null,
    val horaDicha: Boolean? = null,
    val horaPorEntrada: Boolean? = null,
    val diaDicho: Boolean? = null,
    val compromiso: String? = null,
)

data class HerramientaPropuestaDto(val descripcion: String = "", val cantidad: Int = 1)

data class CampoEvidenciaPropuestaDto(val nombre: String = "", val momentos: List<String> = emptyList(), val notas: String? = null)

data class ProyectoOpcionDto(val id: Long = 0L, val nombre: String = "", val clientId: Long = 0L)

data class OpcionesAsistenteDto(
    val clientes: List<ReferenciaDto>? = null,
    val proyectos: List<ProyectoOpcionDto>? = null,
)

data class PropuestaActividadDto(
    /** `tarea` · `servicio` · `obra` · `proyecto` · `comercial` · `administrativa`. */
    val tipo: String? = null,
    val tipoEtiqueta: String? = null,
    val razonTipo: String? = null,
    val resumen: String? = null,
    val titulo: String? = null,
    val textoResponsable: String? = null,
    val responsable: ReferenciaDto? = null,
    val responsableCandidatos: List<ReferenciaDto>? = null,
    val textoCliente: String? = null,
    val cliente: ReferenciaDto? = null,
    val clienteCandidatos: List<ReferenciaDto>? = null,
    val sucursal: ReferenciaDto? = null,
    val proyecto: ReferenciaDto? = null,
    val proyectoCandidatos: List<ReferenciaDto>? = null,
    val fechaInicio: String? = null,
    val agenda: AgendaDto? = null,
    val duracionMin: Double? = null,
    /** `Alta` · `Media` · `Baja`. */
    val prioridad: String? = null,
    val encargo: String? = null,
    val indicaciones: String? = null,
    val responsableOrigen: String? = null,
    val clienteNuevo: String? = null,
    /** Cliente comercial (cliente final) cuando lo dicho no es cliente de servicio ni proyecto: se liga al crear. */
    val clienteComercial: ReferenciaDto? = null,
    /** `PROYECTO` · `SERVICIO` · `COMERCIAL` · `INTERNO` (las cuatro áreas de Nexara). */
    val destino: String? = null,
    /** `dicha` · `estimada`. */
    val duracionOrigen: String? = null,
    val duracionDetalle: String? = null,
    /** `baja` · `media` · `alta` (como la manda el API). */
    val complejidad: String? = null,
    val ayudantes: List<ReferenciaDto>? = null,
    /** Cuántas personas pide el despacho (Luis/Antonio + servicio). */
    val cupo: Double? = null,
    val herramientas: List<HerramientaPropuestaDto>? = null,
    /** Qué fotografiar por elemento (Cámara 1 × antes/después…): se guarda al crear, como en la web. */
    val camposEvidencia: List<CampoEvidenciaPropuestaDto>? = null,
    val notaResponsable: String? = null,
    val notaCliente: String? = null,
    val faltantes: List<String>? = null,
    val avisos: List<String>? = null,
    /** Pregunta cuando la actividad es ambigua (API del 18-12-2026); null en una API anterior. */
    val duda: String? = null,
    /** Cuerpo listo para `POST activities`; se reenvía con lo que la persona corrigió. */
    val payload: Map<String, Any?>? = null,
)

data class RespuestaAsistenteIaDto(
    val propuestas: List<PropuestaActividadDto>? = null,
    val aclaracion: String? = null,
    val opciones: OpcionesAsistenteDto? = null,
    /** Solo en la autoasignación (3.17): quién escribe y a qué hora entra. */
    val yo: PersonaAsignableDto? = null,
)

/** `GET users/assignable`: la web ya lo usa con nombre; la app solo lo leía para la hora de entrada. */
data class PersonaAsignableDto(
    val id: Long = 0L,
    val nombre: String = "",
    val email: String? = null,
    val horaEntrada: String? = null,
    /** El API ya la manda en `users/assignable`: la propuesta enseña la cara de a quién se asigna. */
    val avatarUrl: String? = null,
)

interface AsistenteIaApi {
    /** `{ disponible: false }` si la cuenta no puede usarlo (el API decide con `puedeUsar`; 403 también = no). */
    @GET("ai/asistente/estado")
    suspend fun estado(): EstadoAsistenteDto

    @GET("ai/voz/estado")
    suspend fun estadoVoz(): EstadoVozDto

    /** No crea nada: devuelve propuestas. */
    @POST("ai/asistente/interpretar")
    suspend fun interpretar(@Body body: InterpretarRequest): RespuestaAsistenteIaDto

    /** Dictado: sube el audio (multipart `audio`), devuelve el texto. El API no guarda el audio. */
    @Multipart
    @POST("ai/voz/transcribir")
    suspend fun transcribir(@Part audio: MultipartBody.Part): TranscripcionDto

    @GET("users/assignable")
    suspend fun personas(): List<PersonaAsignableDto>

    /** Crea la actividad con el cuerpo de la propuesta ya corregido. */
    @POST("activities")
    suspend fun crearActividad(@Body payload: Map<String, @JvmSuppressWildcards Any?>): ResponseBody

    /** Autoasignación (3.17): la API pone responsable y creador = quien la pide, y fija tiempo y entrega del título. */
    @POST("me/activities")
    suspend fun crearMiActividad(@Body payload: Map<String, @JvmSuppressWildcards Any?>): ResponseBody
}
