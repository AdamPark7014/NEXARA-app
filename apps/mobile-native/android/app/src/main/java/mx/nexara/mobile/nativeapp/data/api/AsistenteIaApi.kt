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

/** Un mensaje del pedido: lo que escribió la persona (`persona`) o lo que se le preguntó (`ia`). */
data class MensajeChatIaDto(val de: String, val texto: String)

/**
 * [texto] es lo último que dijo la persona y [conversacion] lo anterior, en orden: la API lo lee todo junto y regresa TODAS
 * las propuestas ya corregidas. Desde `version = 2` las preguntas llegan aparte (`preguntas`) y no dentro de `duda`; con `3`, cada
 * una dice cómo se contesta (`entrada`); con `4`, el área viene fija (`tipoUnico`) y lo que no se puede crear se solicita (`altas`). Los
 * campos en null no viajan: así se le habla también a una API anterior, que rechaza los que no conoce.
 */
data class InterpretarRequest(
    val texto: String,
    val conversacion: List<MensajeChatIaDto>? = null,
    val version: Int? = null,
)

data class TranscripcionDto(val texto: String? = null)

data class ReferenciaDto(
    val id: Long = 0L,
    val nombre: String = "",
    /** Secciones del cliente (`PROYECTO`, `CORPORATIVO`, `COMERCIAL`); solo viene en `opciones.clientes`. */
    val sectores: List<String>? = null,
)

/** El tipo ya casado con su área (27-12-2026): en la tarjeta solo se cambia por otro de la misma área. */
data class TipoUnicoDto(
    val clave: String = "",
    val nombre: String = "",
    /** `proyectos` · `servicios` · `comercial` · `operativo`. */
    val area: String = "",
    val areaNombre: String = "",
    val grupo: String? = null,
)

/** Si quien asigna puede crear clientes y proyectos y, si no, a quién se lo pide en cada área. */
data class AltasDto(val cliente: Boolean = true, val proyecto: Boolean = true, val a: Map<String, ReferenciaDto?>? = null)

/** «Solicitar»: las actividades completas, para que quien da de alta las autorice. */
data class SolicitarAltaBody(
    val actividades: List<Map<String, @JvmSuppressWildcards Any?>>,
    val extras: List<Map<String, @JvmSuppressWildcards Any?>>,
)

data class SolicitudAltaDto(val estado: String? = null, val mensaje: String? = null)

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

data class ProyectoOpcionDto(val id: Long = 0L, val nombre: String = "", val clientId: Long = 0L, val clienteNombre: String? = null)

/** Sucursal registrada: el lugar de la tarjeta se elige de aquí o se escribe. */
data class SucursalOpcionDto(
    val id: Long = 0L,
    val nombre: String = "",
    val clientId: Long = 0L,
    val branchNumber: String? = null,
    val city: String? = null,
    val state: String? = null,
    val address: String? = null,
)

data class OpcionesAsistenteDto(
    val clientes: List<ReferenciaDto>? = null,
    val proyectos: List<ProyectoOpcionDto>? = null,
    val sucursales: List<SucursalOpcionDto>? = null,
    /** Qué tipos puede recibir cada quien, por su id. Manda sobre la lista de la app; null con una API anterior. */
    val recibe: Map<String, List<String>>? = null,
)

/** Lo que falta para dejar bien las propuestas; `indices` son sus posiciones en `propuestas`. */
data class PreguntaIaDto(
    /** `que` · `quien` · `cliente` · `proyecto` · `lugar` · `dias` · `cuando` · `sistema` · `cantidad` · `falla`. */
    val clave: String = "",
    val texto: String = "",
    val opciones: List<String>? = null,
    val obligatoria: Boolean = false,
    val indices: List<Int>? = null,
    /** Nombre corto del dato («Sistema»). */
    val titulo: String? = null,
    /** `opciones` · `numero` · `texto`. */
    val entrada: String? = null,
    val ejemplo: String? = null,
    /** Cómo se dice la respuesta para que se entienda sola; `{r}` es lo contestado. */
    val frase: String? = null,
    /** La pregunta sin las opciones, porque ya se ven abajo. */
    val corta: String? = null,
)

/** A dónde se trasladan. `minutos` = ida y vuelta. */
data class TrasladoIaDto(
    val lugar: String = "",
    val direccion: String? = null,
    val lat: Double? = null,
    val lng: Double? = null,
    val minutos: Double? = null,
)

data class PropuestaActividadDto(
    /** `tarea` · `servicio` · `obra` · `proyecto` · `comercial` · `administrativa`. */
    val tipo: String? = null,
    val tipoEtiqueta: String? = null,
    /** El tipo del catálogo según el cliente: «proyectos.instalacion» y su nombre «Proyectos · Instalación». */
    val tipoClave: String? = null,
    val tipoNombre: String? = null,
    /** «Cámaras (CCTV)», «Control de acceso»… */
    val sistema: String? = null,
    val traslado: TrasladoIaDto? = null,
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
    /** Proyecto que se abre al confirmar; [proyectoNuevoCliente] = el cliente comercial al que se le abre. */
    val proyectoNuevo: String? = null,
    val proyectoNuevoCliente: ReferenciaDto? = null,
    /** Null con una API anterior al 27-12-2026: ahí el tipo se elige como antes. */
    val tipoUnico: TipoUnicoDto? = null,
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
    /** Lo que falta, junto y sin repetir. Null con una API anterior (entonces se contesta la `duda` de cada tarjeta). */
    val preguntas: List<PreguntaIaDto>? = null,
    /** Las mismas preguntas en un solo mensaje. */
    val mensaje: String? = null,
    val opciones: OpcionesAsistenteDto? = null,
    val altas: AltasDto? = null,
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

    /** «Un arquitecto, pero sin diseño de cámaras» → el formulario de alta lleno. No crea nada. */
    @POST("ai/perfil/proponer")
    suspend fun proponerPerfil(@Body cuerpo: ProponerPerfilBody): PerfilPropuestoDto

    @GET("users/assignable")
    suspend fun personas(): List<PersonaAsignableDto>

    /** Crea la actividad con el cuerpo de la propuesta ya corregido. */
    @POST("activities")
    suspend fun crearActividad(@Body payload: Map<String, @JvmSuppressWildcards Any?>): ResponseBody

    @POST("correcciones/altas")
    suspend fun solicitarAlta(@Body cuerpo: SolicitarAltaBody): SolicitudAltaDto

    /** Autoasignación (3.17): la API pone responsable y creador = quien la pide, y fija tiempo y entrega del título. */
    @POST("me/activities")
    suspend fun crearMiActividad(@Body payload: Map<String, @JvmSuppressWildcards Any?>): ResponseBody
}
