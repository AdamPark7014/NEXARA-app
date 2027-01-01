package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import okhttp3.RequestBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

data class ActivityShortDto(
    val id: Long? = null,
    val anNumber: String? = null,
    /** Solo en la ficha del viático; las listas mandan nada más el folio. */
    val titulo: String? = null,
)

data class ActivityClientDto(
    val id: Long? = null,
    val name: String? = null,
    /** El API manda el cliente completo en el detalle; con estos dos la ficha ofrece «Llamar» y «WhatsApp» al contacto en sitio. */
    val contactPhone: String? = null,
    val contactEmail: String? = null,
    val contactName: String? = null,
    /** Su ficha en el padrón (la que abre «Cliente»): no es el mismo id que [id]. Solo viene en el detalle. */
    val salesClients: List<FichaDeClienteRefDto>? = null,
)

data class ActivityEvidenceSummaryDto(
    val reviewStatus: String? = null,
    val entryLatitude: Double? = null,
    val entryLongitude: Double? = null,
    val exitLatitude: Double? = null,
    val exitLongitude: Double? = null,
)

data class ActivityDto(
    val id: Long,
    val estatus: String,
    val titulo: String? = null,
    val anNumber: String? = null,
    val descripcion: String? = null,
    val indicaciones: String? = null,
    val prioridad: String? = null,
    val ticketType: String? = null,
    val branchName: String? = null,
    val branchAddress: String? = null,
    val branchCity: String? = null,
    val branchState: String? = null,
    val fechaAsignacion: String? = null,
    val fechaInicio: String? = null,
    val fechaEntregaEsperada: String? = null,
    val fechaMaxima: String? = null,
    val fechaFinalizacion: String? = null,
    val tiempoEstimadoMin: Int? = null,
    val tiempoMaximoMin: Int? = null,
    val slaAlertedAt: String? = null,
    val branchLatitude: Double? = null,
    val branchLongitude: Double? = null,
    val creador: SimpleUserDto? = null,
    val responsableId: Long? = null,
    val responsable: SimpleUserDto? = null,
    val client: ActivityClientDto? = null,
    val activityEvidence: ActivityEvidenceSummaryDto? = null,
    /** Tipo Core: tarea | proyecto | obra | servicio | comercial. */
    val coreKind: String? = null,
    /** Encargo: ejecucion | despacho (en despacho el LEAD solo reparte). */
    val assignmentCharge: String? = null,
    val ticketTypeCustom: String? = null,
    /** Sobre qué sistema se trabaja (Cámaras, Control de acceso… u «Otro: texto», 20-12-2026); null en lo anterior. */
    val sistema: String? = null,
    /** Fotos de evidencia que pide la actividad (mínimo). */
    val evidencePhotoRequired: Int? = null,
    val assignees: List<ActivityAssigneeRefDto>? = null,
    /** Cancelada por un superior: motivo, cuándo y quién. */
    val cancelReason: String? = null,
    val cancelledAt: String? = null,
    val cancelledBy: ActivityPersonRefDto? = null,
    /**
     * Último registro de «No cumplida» (cierre de jornada o un superior). Sigue llegando
     * aunque se haya reprogramado: entonces es historial, no el estado actual.
     */
    val incumplimiento: ActivityIncumplimientoDto? = null,
    // ── Contrato B en el detalle; opcionales (la API vieja no los manda).
    /** PENDIENTE | ACEPTADA | RECHAZADA — lo de quien consulta. */
    val aceptacion: String? = null,
    val motivoRechazo: String? = null,
    /** rojo | amarillo | verde */
    val semaforo: String? = null,
    val minutosPlan: Double? = null,
    val minutosReales: Double? = null,
    /** Cuánto dijo quien la ejecutó que tomó de verdad. */
    val tiempoDichoMin: Int? = null,
    /** Se le pregunta a quien la ejecutó: ya terminó y su reloj es largo o no cuadra con el plan. */
    val preguntarTiempo: Boolean? = null,
    /** Se hace en escritorio (lo dice la API desde antes de iniciar): sin fotos de entrada, en sitio ni de salida. */
    val deEscritorio: Boolean? = null,
    val excedida: Boolean? = null,
    val asignadoPor: ActivityPersonRefDto? = null,
    /** Actividad de varios días (la frase la arma la API). */
    val periodo: ActivityPeriodoDto? = null,
    /** BASICA | ESTANDAR | COMPLEJA | CRITICA al asignar, y la que sugirió la IA. */
    val complejidad: String? = null,
    val complejidadSugerida: String? = null,
    // ── Tiempo estándar (29-10): lo guardado al asignar. Opcionales (la API vieja no los manda).
    val tiempoEstandarMin: Double? = null,
    /** Base, unidades, ida, vuelta…; las líneas «Supuesto: …» llegan con 0 minutos. */
    val estandarDesglose: List<DesgloseTiempoDto>? = null,
    val unidades: UnidadesDto? = null,
    val destino: ActivityDestinoDto? = null,
    val trasladoMin: Double? = null,
    /** AUTO | TRANSPORTE */
    val trasladoModo: String? = null,
    /** Quien asignó puso otro tiempo: por qué. */
    val estandarCambiadoMotivo: String? = null,
    /** Actividad comercial: su cotización ligada. */
    val cotizacion: ActivityCotizacionDto? = null,
    /** El proyecto del que es, si es de uno. */
    val project: ActivityProyectoDto? = null,
    /** De esta actividad sale un plano del proyecto (reestructura 3.16). */
    val cctvDisenoId: Long? = null,
)

/** A dónde va la actividad (tiempo estándar con traslado). */
data class ActivityDestinoDto(
    val direccion: String? = null,
    val lat: Double? = null,
    val lng: Double? = null,
)

/** Cotización ligada a una actividad comercial (`GET activities/:id`). `total` llega como Decimal. */
data class ActivityCotizacionDto(
    val id: Long? = null,
    val quoteNumber: String? = null,
    /** DRAFT | SENT | APPROVED | REJECTED | EXPIRED */
    val status: String? = null,
    val total: String? = null,
    val segmento: String? = null,
)

/** `GET activities/:id/materiales`: el material del almacén que consumió la actividad. */
data class ActivityMaterialesDto(
    val movimientos: List<ActivityMaterialMovDto>? = null,
    val costoTotal: Double? = null,
)

data class ActivityMaterialMovDto(
    val id: Long? = null,
    val quantity: String? = null,
    val movementType: String? = null,
    val totalCost: String? = null,
    val createdAt: String? = null,
)

/** `{ id, nombre }` con nombre opcional: una persona borrada no debe tumbar el detalle. */
data class ActivityPersonRefDto(
    val id: Long? = null,
    val nombre: String? = null,
)

/** Registro de «No cumplida»; todo opcional para no tumbar el detalle si falta algo. */
data class ActivityIncumplimientoDto(
    val id: Long? = null,
    /** CIERRE_JORNADA | MANUAL */
    val origen: String? = null,
    val causa: String? = null,
    val causaEtiqueta: String? = null,
    val observaciones: String? = null,
    val limite: String? = null,
    val registradoAt: String? = null,
    /** `null` = lo cerró el sistema al terminar la jornada. */
    val registradoPor: ActivityPersonRefDto? = null,
    /** Quienes no entregaron. */
    val pendientes: List<ActivityPersonRefDto>? = null,
    val reprogramadaAt: String? = null,
    val reprogramadaPara: String? = null,
    val reprogramadaPor: ActivityPersonRefDto? = null,
    val motivoReprogramacion: String? = null,
)

/** Causa del catálogo de incumplimiento: clave para la API, etiqueta para la gente. */
data class CausaIncumplimientoDto(
    val clave: String? = null,
    val etiqueta: String? = null,
)

/** Persona de la actividad que quien consulta puede reemplazar. */
data class ActivityAccionPersonaDto(
    val userId: Long,
    val nombre: String? = null,
    /** LEAD | TECNICO | APOYO */
    val rol: String? = null,
    val responsable: Boolean? = null,
    /** Ejecuta (sube evidencia); en despacho el LEAD solo reparte. */
    val ejecuta: Boolean? = null,
)

/** `GET activities/:id/acciones`: lo que un superior puede hacer con la actividad. */
data class ActivityAccionesDto(
    val puedeCancelar: Boolean? = null,
    val puedePasar: Boolean? = null,
    val personas: List<ActivityAccionPersonaDto>? = null,
    val cerrada: Boolean? = null,
    val estatus: String? = null,
    val motivoMinimo: Int? = null,
    // «No cumplida» y «Reprogramar»; la API vieja no los manda.
    val puedeRegistrarIncumplimiento: Boolean? = null,
    /** Llega `true` con la actividad cerrada como «No cumplida»: reprogramar la reabre. */
    val puedeReprogramar: Boolean? = null,
    val causasIncumplimiento: List<CausaIncumplimientoDto>? = null,
)

/** `POST activities/:id/tiempo-dicho`: cuánto tomó de verdad. */
data class DecirTiempoRequest(val minutos: Int)

data class CancelActivityRequest(
    val motivo: String,
)

/** «Registrar incumplimiento»: clave del catálogo y observaciones. */
data class NoCumplidaRequest(
    val causa: String,
    val observaciones: String,
)

/** «Reprogramar» una no cumplida: nuevo inicio (ISO) y por qué. */
data class ReprogramarActividadRequest(
    val fecha: String,
    val motivo: String,
)

/** «Pasar a otro compañero»: quien la deja, quien la continúa y por qué. */
data class ReassignActivityRequest(
    val aUsuarioId: Long,
    val deUsuarioId: Long,
    val motivo: String,
)

/** Fila de equipo de `GET activities/:id` (quién la reparte, quién la ejecuta). */
data class ActivityAssigneeRefDto(
    val id: Long? = null,
    val rol: String? = null,
    val asignadoAt: String? = null,
    val retiradoAt: String? = null,
    val indicaciones: String? = null,
    val user: ActivityAssigneeUserDto? = null,
    // Contrato B por persona (la API vieja no lo manda): decide si se ofrece «Iniciar actividad».
    /** PENDIENTE | ACEPTADA | RECHAZADA */
    val aceptacion: String? = null,
    val inicioRealAt: String? = null,
    // Sesión de trabajo de esta persona (reloj por sesiones); opcional en APIs viejas.
    val enCurso: Boolean? = null,
    val enPausa: Boolean? = null,
    /** FIN | PAUSA | SALIDA | TOPE_12H | CORTE_DIA */
    val pausaTipo: String? = null,
    val pausadaAt: String? = null,
    val pausadaPor: MyActivityRefDto? = null,
    val motivoPausa: String? = null,
    val sesionAbiertaDesde: String? = null,
    /** Plan y real de esta persona (la tarjeta «Tiempo» usa los de quien consulta). */
    val minutosPlan: Double? = null,
    val minutosReales: Double? = null,
)

data class ActivityProyectoDto(val id: Long? = null, val title: String? = null)

data class ActivityAssigneeUserDto(
    val id: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
)

data class UpdateActivityRequest(
    val estatus: String? = null,
    val prioridad: String? = null,
    val descripcion: String? = null,
    val indicaciones: String? = null,
    val fechaInicio: String? = null,
    val fechaEntregaEsperada: String? = null,
    val fechaFinalizacion: String? = null,
    /** «Sistema» (20-12-2026): la API valida 3–60 caracteres en «Otro: …»; null no se manda. */
    val sistema: String? = null,
)

data class CreateActivityRequest(
    val titulo: String,
    val indicaciones: String? = null,
    val prioridad: String? = null,
    val activityType: String? = "INTERNAL",
    val ticketType: String? = null,
    val ticketTypeCustom: String? = null,
    val workType: String? = null,
    val clientId: Long? = null,
    val projectId: Long? = null,
    val branchName: String? = null,
    val branchNumber: String? = null,
    val branchCity: String? = null,
    val branchState: String? = null,
    val branchAddress: String? = null,
    val tiempoEstimadoMin: Int? = null,
    val tiempoMaximoMin: Int? = null,
    val creadoPorId: Long,
    val responsableId: Long,
    val estatus: String? = "Pendiente",
    val fechaInicio: String? = null,
    val fechaEntregaEsperada: String? = null,
    val fechaMaxima: String? = null,
    /** Fotos de evidencia por persona (2–8). */
    val evidencePhotoRequired: Int? = null,
    /** tarea | proyecto | obra | servicio | comercial. */
    val coreKind: String? = null,
    /** ejecucion | despacho. */
    val assignmentCharge: String? = null,
    /** BASICA | ESTANDAR | COMPLEJA | CRITICA (al asignar) y la que sugirió la IA (`ai/complejidad`). */
    val complejidad: String? = null,
    val complejidadSugerida: String? = null,
    /** «INTERNO» = traslado de oficina, sin proyecto ni cliente (Adam, 17-12-2026). No se guarda en la base. */
    val trasladoDe: String? = null,
    /** Tipo del modelo único (`proyectos.levantamiento`…, 18-12-2026); la API vieja lo ignora. */
    val tipoClave: String? = null,
    /** Sobre qué sistema se trabaja: uno de `sistemas` de `GET activities/tipos` u «Otro: texto» (20-12-2026). Solo los tipos con `pideSistema`. */
    val sistema: String? = null,
    /** Cotización que respalda el trabajo (ff58df40a): la API valida que sea de la misma empresa. */
    val cotizacionId: Long? = null,
    /** Cliente final de una actividad comercial, elegido por quien no ve el padrón; va en vez de `clientId`. */
    val clienteFinalId: Long? = null,
    /** Fotos a la medida que propuso la IA (`ai/evidencia/sugerir`); la API las guarda al crear (21-12-2026). */
    val camposEvidencia: List<mx.nexara.mobile.nativeapp.data.api.CampoSugeridoDto>? = null,
)

data class ExecuteActivityRequest(
    val estatus: String? = null,
    val fechaInicio: String? = null,
    val fechaFinalizacion: String? = null,
)

data class ActivityIncidentDto(
    val id: Long,
    val activityId: Long,
    val tipo: String,
    val severidad: String,
    val descripcion: String,
    val accionTomada: String? = null,
    val horasPerdidas: Double? = null,
    val reportadoPor: SimpleUserDto? = null,
    val resueltoPor: SimpleUserDto? = null,
    val resueltoAt: String? = null,
    val createdAt: String? = null,
    /** Quien mira la puede resolver o reabrir: su encargado o quien reparte el trabajo. */
    val puedeResolver: Boolean? = null,
)

data class ActivityRecommendationCotizacionDto(
    val id: Long,
    val quoteNumber: String,
    val status: String? = null,
    val total: Double? = null,
)

data class ActivityRecommendationDto(
    val id: Long,
    val activityId: Long,
    val tipo: String,
    val prioridad: String,
    val estado: String,
    val descripcion: String,
    val costoEstimado: Double? = null,
    val cotizacionId: Long? = null,
    val cotizacion: ActivityRecommendationCotizacionDto? = null,
    val creadoPor: SimpleUserDto? = null,
    val cerradoAt: String? = null,
    val createdAt: String? = null,
)

data class AddActivityIncidentRequest(
    val tipo: String,
    val severidad: String? = null,
    val descripcion: String,
    val accionTomada: String? = null,
    val horasPerdidas: Double? = null,
)

data class ResolveActivityIncidentRequest(
    val accionTomada: String? = null,
)

data class AddActivityRecommendationRequest(
    val tipo: String,
    val prioridad: String? = null,
    val descripcion: String,
    val costoEstimado: Double? = null,
)

data class UpdateActivityRecommendationRequest(
    val estado: String? = null,
    val prioridad: String? = null,
    val cotizacionId: Long? = null,
    val costoEstimado: Double? = null,
)

data class SimpleUserDto(
    val id: Long? = null,
    val nombre: String,
    val avatarUrl: String? = null,
)

data class VisibleUserDto(
    val id: Long,
    val nombre: String,
    val email: String? = null,
    val avatarUrl: String? = null,
)

data class AttendanceDayDto(
    val date: String,
    val totalMinutes: Int = 0,
    val isOpen: Boolean? = null,
)

/**
 * Checada suelta. `entry*` / `exit*` llegan como `Decimal` de Prisma: según el
 * serializador salen como número o como cadena, así que se leen con
 * [attendanceCoord] en vez de declararlos `Double`.
 */
data class AttendanceEventDto(
    val type: String,
    val timestamp: String,
    val deviceInfo: String? = null,
    val photoUrl: String? = null,
    val entryLatitude: Any? = null,
    val entryLongitude: Any? = null,
    val exitLatitude: Any? = null,
    val exitLongitude: Any? = null,
    // ── Contrato A (asistencia confiable); todo opcional: la API vieja no los manda.
    /** OK | PENDIENTE | REVISAR */
    val validacion: String? = null,
    val motivoValidacion: String? = null,
    val fueraDeSitio: Boolean? = null,
    val distanciaSitioM: Int? = null,
    val sitioNombre: String? = null,
    /** Se capturó sin conexión y se mandó después. */
    val offline: Boolean? = null,
    /** La salida la puso la tarea de las 23:30, no la persona. */
    val cierreAutomatico: Boolean? = null,
    val accuracyM: Double? = null,
    val correcciones: List<AttendanceCorreccionDto>? = null,
    /** Id de la checada: con él se corrige, se deshace o se quita (la API del equipo lo manda; `history` propio, no siempre). */
    val id: Long? = null,
    /** Uniforme en la foto de entrada: sí, no o sin revisar (null). */
    val uniformeOk: Boolean? = null,
)

/** Corrección de una checada (solo dirección y RH): antes → después, con motivo. */
data class AttendanceCorreccionDto(
    val antes: String? = null,
    val despues: String? = null,
    val motivo: String? = null,
    val por: ActivityPersonRefDto? = null,
    val at: String? = null,
)

/** `null` cuando el valor no es una coordenada real (espejo de `toCoord` en la web). */
fun attendanceCoord(value: Any?): Double? = when (value) {
    null -> null
    is Double -> value.takeIf { it.isFinite() }
    is Float -> value.toDouble().takeIf { it.isFinite() }
    is Number -> value.toDouble().takeIf { it.isFinite() }
    is String -> value.trim().toDoubleOrNull()?.takeIf { it.isFinite() }
    else -> null
}

data class AttendanceRangeUserDto(
    val userId: Long,
    val userName: String? = null,
    val email: String? = null,
    /** Foto de la persona (la API ya la manda en el rango del equipo). */
    val avatarUrl: String? = null,
    /** Para «Llamar» (tanda 2 de «funciones que faltan»); `null` si no tiene o no se puede ver. */
    val telefono: String? = null,
    val department: String? = null,
    val roleName: String? = null,
    val totalMinutes: Int? = null,
    val days: List<AttendanceDayDto>? = null,
    val attendances: List<AttendanceEventDto>? = null,
    /** Minutos tarde de su entrada de ese día, contra la hora a la que se le citó; `null` = a tiempo o servidor viejo. */
    val minutosTarde: Int? = null,
    /** Días sin checada que Christian justificó. */
    val justificaciones: List<AttendanceJustificacionDto>? = null,
)

data class AttendanceRangeDto(
    val rangeStart: String? = null,
    val rangeEnd: String? = null,
    val totalMinutesAll: Int? = null,
    val totalUsers: Int? = null,
    val users: List<AttendanceRangeUserDto>? = null,
    /** `attendance/range` (lo propio): las faltas justificadas vienen arriba, sin `users`. */
    val justificaciones: List<AttendanceJustificacionDto>? = null,
)

/**
 * Falta justificada: ese día se lee «Falta justificada · motivo», ni ausente ni
 * asistió. No es checada ni suma horas.
 */
data class AttendanceJustificacionDto(
    val id: Long? = null,
    val userId: Long? = null,
    /** AAAA-MM-DD */
    val fecha: String? = null,
    val motivo: String? = null,
    /** FALTA_JUSTIFICADA */
    val estado: String? = null,
    val etiqueta: String? = null,
    val justificadaPor: ActivityPersonRefDto? = null,
    val justificadaAt: String? = null,
)

/** `POST attendance/justificaciones` (solo Christian). */
data class JustificarFaltaRequest(
    val userId: Long,
    /** AAAA-MM-DD */
    val fecha: String,
    val motivo: String,
)

/**
 * `GET attendance/correccion/permisos`: qué correcciones de asistencia puede hacer quien pregunta. La lista vive
 * en la API; la app solo enseña los botones que digan estos valores (todo opcional: una API vieja no lo manda).
 */
data class CorreccionPermisosDto(
    /** Poner una entrada o salida que faltó (a su equipo). */
    val registrar: Boolean? = null,
    /** Deshacer la salida de hoy y dejar la jornada abierta. */
    val deshacerSalida: Boolean? = null,
    /** Cambiar la hora de una checada de cualquier día. */
    val corregirHora: Boolean? = null,
    /** Quitar una entrada mal puesta (con su salida si la tiene). */
    val quitarEntrada: Boolean? = null,
    /** Hasta cuántos días atrás se puede quitar una entrada. */
    val diasAtras: Int? = null,
)

/** `POST attendance/registro-asistido`: un jefe pone la checada que faltó. `timestamp` en ISO-8601. */
data class RegistroAsistidoRequest(
    val userId: Long,
    /** "entrada" | "salida" */
    val type: String,
    val timestamp: String,
    val motivo: String,
)

/** `PATCH attendance/{id}/correccion`: la hora nueva de una checada, con motivo. */
data class CorregirChecadaRequest(
    val timestamp: String,
    val motivo: String,
)

/** `POST attendance/{id}/deshacer-salida`. */
data class DeshacerSalidaDeRequest(
    val motivo: String,
)

/** `POST attendance/{id}/quitar-entrada`; `conSalida` solo tras confirmar que también se quita su salida. */
data class QuitarEntradaRequest(
    val motivo: String,
    val conSalida: Boolean? = null,
)

/** Una línea de «Cambios de este día» (`GET attendance/correccion/bitacora`). */
data class CorreccionBitacoraDto(
    /** registrada | hora | salida_deshecha | entrada_quitada */
    val tipo: String? = null,
    val at: String? = null,
    val por: String? = null,
    val texto: String? = null,
    val motivo: String? = null,
)

data class AttendanceCurrentDto(
    val id: Long? = null,
    val userId: Long? = null,
    val date: String? = null,
    val checkIn: String? = null,
    val checkOut: String? = null,
    val totalMinutes: Int? = null,
    val isOpen: Boolean? = null,
    /** Hora de la última entrada de la jornada abierta (`AttendanceDay.lastEntryAt`). */
    val lastEntryAt: String? = null,
)

/** `GET attendance/estado-jornada` — barrera proactiva del candado (no solo tras 409). */
data class EstadoJornadaDto(
    val debeChecar: Boolean? = null,
    val jornadaAbierta: Boolean? = null,
    val pideBarrera: Boolean? = null,
    val webCheckinAbierta: Boolean? = null,
    val webCheckinHasta: String? = null,
    val mensaje: String? = null,
)

/**
 * `POST attendance` — contrato A (asistencia no manipulable).
 *
 * La hora que vale es la del servidor: ya no se manda `timestamp`. `capturedAt`
 * es informativo (la hora del teléfono al capturar) y solo se respeta cuando la
 * checada viene de la cola sin conexión, que es quien agrega `offline: true` al
 * cuerpo al reenviarla (ver `OfflineQueueBody`).
 */
data class AttendanceRegisterRequest(
    val type: String, // "entrada" | "salida"
    /** Hora del teléfono al capturar (ISO-8601). */
    val capturedAt: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    /** Precisión del GPS en metros; el servidor marca «Ubicación imprecisa» arriba de 200. */
    val accuracyM: Double? = null,
    /** El teléfono detectó ubicación simulada; el servidor contesta 422 y avisa a sus jefes. */
    val mockLocation: Boolean? = null,
    /**
     * De cuándo es la medición, en milisegundos (ver `FixAge`). Se calcula con el reloj
     * monótono, así que cambiar la hora del sistema no la altera. El servidor marca a
     * revisión arriba de 5 min y contesta 422 arriba de 30: una posición guardada no dice
     * dónde está su dueño.
     */
    val fixAgeMs: Long? = null,
    /**
     * Por qué no hay coordenadas (`UbicacionFalla`): PERMISO_NEGADO, UBICACION_APAGADA,
     * SIN_SENAL o ERROR. Solo cuando `latitude/longitude` van null; el servidor lo
     * convierte en el motivo «Sin ubicación: …» que ven los jefes.
     */
    val ubicacionFalla: String? = null,
    /** La persona ya vio qué se detiene en la hoja de «Registrar salida»: no se vuelve a frenar. */
    val confirmada: Boolean? = null,
    val photoBase64: String,
)

/** `GET attendance/salida/riesgo`: qué se detiene si checa salida ahora. No registra nada. */
data class RiesgoSalidaDto(
    val corriendo: List<ActividadEnRiesgoDto> = emptyList(),
    val porCerrar: List<ActividadEnRiesgoDto> = emptyList(),
)

data class ActividadEnRiesgoDto(
    val id: Long = 0,
    val folio: String = "",
    val titulo: String = "",
)

/** `POST attendance/salida/deshacer`: la propia persona, dentro de 10 minutos. */
data class DeshacerSalidaResponse(
    val message: String? = null,
    val noCumplidasRegresadas: List<String?>? = null,
    val relojesReabiertos: Int? = null,
)

data class AttendanceRegisterResponse(
    /** Sin red, la cola contesta `{queued:true}`: todavía no se registró. */
    val queued: Boolean? = null,
    val id: Long? = null,
    val type: String? = null,
    val timestamp: String? = null,
    val message: String? = null,
    /** OK | PENDIENTE | REVISAR (contrato A); ausente en APIs viejas. */
    val validacion: String? = null,
    val motivoValidacion: String? = null,
    val fueraDeSitio: Boolean? = null,
    val distanciaSitioM: Int? = null,
    val sitioNombre: String? = null,
)

/**
 * Endpoints usados por Console/Dashboard en apps/mobile.
 * BaseURL ya incluye /api.
 */
interface ConsoleApi {
    // Los viáticos vivían aquí como cableado muerto —tres métodos que ninguna
    // pantalla llamaba— y con un contrato incompleto (sin reparto, sin
    // comprobación, sin liquidación). Ahora tienen módulo propio: ver
    // `ViaticosApi` y `data/viaticos/ViaticosRepository`.

    @GET("activities")
    suspend fun getActivities(
        @Query("scope") scope: String? = null,
    ): List<ActivityDto>

    @GET("activity-feed")
    suspend fun getActivityFeedRaw(@Query("limit") limit: Int = 40): okhttp3.ResponseBody

    @GET("activities/{id}")
    suspend fun getActivity(
        @Path("id") id: Long,
    ): ActivityDto

    @PATCH("activities/{id}")
    suspend fun patchActivity(
        @Path("id") id: Long,
        @retrofit2.http.Body body: UpdateActivityRequest,
    ): ActivityDto

    @PATCH("activities/{id}/execute")
    suspend fun patchActivityExecute(
        @Path("id") id: Long,
        @retrofit2.http.Body body: ExecuteActivityRequest,
    ): ActivityDto

    @GET("activities/{activityId}/incidencias")
    suspend fun getActivityIncidents(
        @Path("activityId") activityId: Long,
    ): List<ActivityIncidentDto>

    @retrofit2.http.POST("activities/{activityId}/incidencias")
    suspend fun addActivityIncident(
        @Path("activityId") activityId: Long,
        @retrofit2.http.Body body: AddActivityIncidentRequest,
    ): ActivityIncidentDto

    @PATCH("activities/{activityId}/incidencias/{incidentId}/resolver")
    suspend fun resolveActivityIncident(
        @Path("activityId") activityId: Long,
        @Path("incidentId") incidentId: Long,
        @retrofit2.http.Body body: ResolveActivityIncidentRequest = ResolveActivityIncidentRequest(),
    ): ActivityIncidentDto

    @PATCH("activities/{activityId}/incidencias/{incidentId}/reabrir")
    suspend fun reopenActivityIncident(
        @Path("activityId") activityId: Long,
        @Path("incidentId") incidentId: Long,
    ): okhttp3.ResponseBody

    @GET("activities/{activityId}/recomendaciones")
    suspend fun getActivityRecommendations(
        @Path("activityId") activityId: Long,
    ): List<ActivityRecommendationDto>

    @retrofit2.http.POST("activities/{activityId}/recomendaciones")
    suspend fun addActivityRecommendation(
        @Path("activityId") activityId: Long,
        @retrofit2.http.Body body: AddActivityRecommendationRequest,
    ): ActivityRecommendationDto

    @PATCH("activities/{activityId}/recomendaciones/{recommendationId}")
    suspend fun updateActivityRecommendation(
        @Path("activityId") activityId: Long,
        @Path("recommendationId") recommendationId: Long,
        @retrofit2.http.Body body: UpdateActivityRecommendationRequest,
    ): ActivityRecommendationDto

    @GET("users/assignable")
    suspend fun getAssignableUsers(): List<VisibleUserDto>

    @GET("users")
    suspend fun getUsers(): List<VisibleUserDto>

    /**
     * @param scope `subtree` limita al organigrama de quien consulta. Sin él, un
     * usuario con `attendance.manage` recibe la empresa entera (la web solo lo
     * omite para CEO / plataforma).
     */
    @GET("attendance/hierarchy/range")
    suspend fun getAttendanceHierarchyRange(
        @Query("from") from: String,
        @Query("to") to: String,
        @Query("scope") scope: String? = null,
    ): AttendanceRangeDto

    /** Checadas propias del día (`attendance/history?date=`). */
    @GET("attendance/history")
    suspend fun getAttendanceHistory(
        @Query("date") date: String? = null,
    ): List<AttendanceEventDto>

    @GET("attendance/range")
    suspend fun getAttendanceRange(
        @Query("from") from: String,
        @Query("to") to: String,
    ): AttendanceRangeDto

    /** Justificar la falta de un día sin checada. Solo Christian; no crea checadas. */
    @POST("attendance/justificaciones")
    suspend fun justificarFalta(@Body body: JustificarFaltaRequest): okhttp3.ResponseBody

    /** El día vuelve a «Sin entrada». Los mismos que justifican. */
    @retrofit2.http.DELETE("attendance/justificaciones/{id}")
    suspend fun quitarJustificacion(@Path("id") id: Long): okhttp3.ResponseBody

    /** `{ ok: true | false | null }`: cuerpo a mano porque Moshi omite los nulos y aquí null es «sin revisar». */
    @retrofit2.http.PATCH("attendance/{id}/uniforme")
    suspend fun marcarUniforme(@Path("id") attendanceId: Long, @Body body: okhttp3.RequestBody): okhttp3.ResponseBody

    /** Qué correcciones de asistencia puede hacer quien pregunta (web y apps enseñan solo esos botones). */
    @GET("attendance/correccion/permisos")
    suspend fun getCorreccionPermisos(): CorreccionPermisosDto

    /** «Cambios de este día» de una persona: horas cambiadas, checadas puestas, salidas deshechas y entradas quitadas. */
    @GET("attendance/correccion/bitacora")
    suspend fun getCorreccionBitacora(
        @Query("userId") userId: Long,
        @Query("fecha") fecha: String,
    ): List<CorreccionBitacoraDto>

    /** Un jefe pone la entrada o salida que faltó. Solo en línea (ver `OfflineHttpInterceptor`). */
    @POST("attendance/registro-asistido")
    suspend fun registroAsistido(@Body body: RegistroAsistidoRequest): okhttp3.ResponseBody

    /** Cambiar la hora de una checada (dirección y RH). Solo en línea. */
    @retrofit2.http.PATCH("attendance/{id}/correccion")
    suspend fun corregirChecada(
        @retrofit2.http.Path("id") id: Long,
        @Body body: CorregirChecadaRequest,
    ): okhttp3.ResponseBody

    /** Deshacer la salida de HOY de alguien de su equipo: su jornada vuelve a quedar abierta. Solo en línea. */
    @POST("attendance/{id}/deshacer-salida")
    suspend fun deshacerSalidaDe(
        @retrofit2.http.Path("id") id: Long,
        @Body body: DeshacerSalidaDeRequest,
    ): okhttp3.ResponseBody

    /** Quitar una entrada mal puesta; 409 si la jornada tiene salida y falta `conSalida`. Solo en línea. */
    @POST("attendance/{id}/quitar-entrada")
    suspend fun quitarEntrada(
        @retrofit2.http.Path("id") id: Long,
        @Body body: QuitarEntradaRequest,
    ): okhttp3.ResponseBody

    @GET("attendance/salida/riesgo")
    suspend fun getRiesgoSalida(): RiesgoSalidaDto

    @POST("attendance/salida/deshacer")
    suspend fun postDeshacerSalida(): DeshacerSalidaResponse

    @GET("attendance/current")
    suspend fun getAttendanceCurrent(): AttendanceCurrentDto?

    @GET("attendance/estado-jornada")
    suspend fun getEstadoJornada(): EstadoJornadaDto

    @retrofit2.http.POST("attendance")
    suspend fun postAttendance(
        @retrofit2.http.Body body: AttendanceRegisterRequest,
    ): AttendanceRegisterResponse

    // ── Evidences (Activity Evidence) ─────────────────────────────────────────

    @GET("activities/{id}/timeline")
    suspend fun getActivityTimeline(@retrofit2.http.Path("id") id: Long): okhttp3.ResponseBody

    /** Objeto `{ movimientos, costoTotal }`, no arreglo. */
    @GET("activities/{id}/materiales")
    suspend fun getActivityMaterials(@retrofit2.http.Path("id") id: Long): ActivityMaterialesDto

    @GET("activities/{id}/team")
    suspend fun getActivityTeam(@retrofit2.http.Path("id") id: Long): okhttp3.ResponseBody

    @GET("activities/{id}/reasignaciones")
    suspend fun getActivityReassignments(@retrofit2.http.Path("id") id: Long): okhttp3.ResponseBody

    /** Cancelar y «pasar a otro compañero»: qué puede hacer quien consulta. */
    @GET("activities/{id}/acciones")
    suspend fun getActivityActions(@Path("id") id: Long): ActivityAccionesDto

    /** Solo quien la ejecutó. Enseña a los tiempos; no toca reloj, KPI ni nómina. */
    @POST("activities/{id}/tiempo-dicho")
    suspend fun decirTiempo(
        @Path("id") id: Long,
        @Body body: DecirTiempoRequest,
    ): okhttp3.ResponseBody

    /** Solo superiores de quien la ejecuta; motivo de al menos `motivoMinimo` caracteres. */
    @POST("activities/{id}/cancelar")
    suspend fun cancelActivity(
        @Path("id") id: Long,
        @Body body: CancelActivityRequest,
    ): okhttp3.ResponseBody

    @POST("activities/{id}/reasignar")
    suspend fun reassignActivity(
        @Path("id") id: Long,
        @Body body: ReassignActivityRequest,
    ): okhttp3.ResponseBody

    /** Los mismos superiores que pueden cancelar; la cierra como «No cumplida». */
    @POST("activities/{id}/no-cumplida")
    suspend fun registrarNoCumplida(
        @Path("id") id: Long,
        @Body body: NoCumplidaRequest,
    ): okhttp3.ResponseBody

    /** Reabre una «No cumplida» con fecha nueva; el incumplimiento queda registrado. */
    @POST("activities/{id}/reprogramar")
    suspend fun reprogramarActividad(
        @Path("id") id: Long,
        @Body body: ReprogramarActividadRequest,
    ): okhttp3.ResponseBody

    @GET("gps/me")
    suspend fun getGpsMe(): GpsMeResponse

    @GET("gps/team")
    suspend fun getGpsTeam(): List<GpsLocationDto>

    @GET("gps/trajectory")
    suspend fun getGpsTrajectory(
        @Query("date") date: String? = null,
        @Query("userId") userId: Long? = null,
    ): List<GpsLocationDto>

    @retrofit2.http.POST("gps")
    suspend fun postGpsLocation(
        @retrofit2.http.Body body: PostGpsLocationRequest,
    ): okhttp3.ResponseBody

    @PATCH("gps/consent")
    suspend fun patchGpsConsent(
        @retrofit2.http.Body body: GpsConsentRequest,
    ): GpsConsentResponse

    /** Ubicación apagada / sin permiso / encendida durante la jornada (ver `EstadoUbicacion`). */
    @retrofit2.http.POST("attendance/estado-ubicacion")
    suspend fun postEstadoUbicacion(
        @retrofit2.http.Body body: EstadoUbicacionRequest,
    ): EstadoUbicacionResponse

    // ── Tools ────────────────────────────────────────────────────────────────

    @GET("users/profile/me")
    suspend fun getMyProfile(): UserProfileMeDto

    @retrofit2.http.PATCH("users/profile/me")
    suspend fun updateMyProfile(
        @retrofit2.http.Body body: UpdateUserProfileBody,
    ): UserProfileDataDto

    // ── System settings (console.admin) ─────────────────────────────────────

}

data class OperationalProjectDto(
    val id: Long,
    val title: String,
    val description: String? = null,
    val status: String,
    val startDate: String? = null,
    val endDate: String? = null,
    val actualEndDate: String? = null,
    val vendor: VisibleUserDto? = null,
    val client: ServiceClientDto? = null,
    val engineers: List<OperationalProjectEngineerAssignmentDto>? = null,
    val activities: List<OperationalProjectActivityRefDto>? = null,
)

data class OperationalProjectEngineerAssignmentDto(
    val id: Long,
    val engineer: VisibleUserDto,
)

data class OperationalProjectActivityRefDto(
    val id: Long,
)

data class ServiceClientDto(
    val id: Long,
    val name: String? = null,
    val nombre: String? = null,
    val razonSocial: String? = null,
    val rfc: String? = null,
    val email: String? = null,
    val telefono: String? = null,
    val direccion: String? = null,
    val contacto: String? = null,
    val logoUrl: String? = null,
    val logo: String? = null,
    val contactName: String? = null,
    val contactEmail: String? = null,
    val contactPhone: String? = null,
    val address: String? = null,
    val city: String? = null,
    val state: String? = null,
    val country: String? = null,
    val accountCode: String? = null,
    val portalEmail: String? = null,
    val isActive: Boolean? = null,
    val activo: Boolean? = null,
    val createdAt: String? = null,
    val branchCount: Int? = null,
    val branches: Any? = null,
    val _count: Any? = null,
)

data class ActivityEvidenceActivityDto(
    val id: Long? = null,
    val anNumber: String,
    val titulo: String? = null,
    val indicaciones: String? = null,
    val branchName: String? = null,
    val branchCity: String? = null,
    val branchState: String? = null,
    val branchAddress: String? = null,
    val creador: SimpleUserDto? = null,
    val responsable: SimpleUserDto? = null,
)

data class ActivityEvidenceDetailDto(
    val id: Long,
    val activityId: Long,
    val status: String,
    val reviewStatus: String? = null,
    val rejectedStep: String? = null,
    val reviewNotes: String? = null,
    val entryPhotoUrl: String? = null,
    val entryLatitude: Double? = null,
    val entryLongitude: Double? = null,
    val evidencePhotos: List<String>? = null,
    val serviceSheetPdfUrl: String? = null,
    val serviceSheetData: Any? = null,
    val exitPhotoUrl: String? = null,
    val exitLatitude: Double? = null,
    val exitLongitude: Double? = null,
)

data class ActivityEvidencePhotoStepRequest(
    /** Vacío en trabajo de escritorio: se empieza y se termina con un botón, sin foto ni GPS. */
    val photoUrl: String,
    val latitude: Double?,
    val longitude: Double?,
    /**
     * El teléfono marcó como simulada la ubicación de esta foto. De las fotos de entrada y
     * salida sale el tiempo productivo, así que el servidor lo guarda; no bloquea la foto.
     */
    val mockLocation: Boolean? = null,
    /**
     * Contrato B: por qué empezó esta y no la de más prioridad que sigue
     * pendiente. Es opcional — la foto de entrada nunca se bloquea por esto.
     */
    val justificacionOrden: String? = null,
)

data class ActivityEvidencePdfStepRequest(
    val pdfUrl: String,
)

data class GpsUserDto(
    val id: Long = 0,
    val nombre: String,
    val email: String? = null,
    /** Su foto, para el pin del mapa del equipo (la API ya la mandaba). */
    val avatarUrl: String? = null,
)

data class GpsLocationDto(
    val id: Long = 0,
    val usuarioId: Long = 0,
    val latitud: Any,
    val longitud: Any,
    val velocidadKmh: Any? = null,
    val ultimaActualizacion: String? = null,
    val usuario: GpsUserDto? = null,
    val actividad: ActivityEvidenceActivityDto? = null,
)

data class GpsMeResponse(
    val consent: Boolean? = null,
    val location: GpsLocationDto? = null,
)

data class PostGpsLocationRequest(
    val latitud: Double,
    val longitud: Double,
    val velocidadKmh: Double? = null,
    val estaActivo: Boolean = true,
    val ultimaActualizacion: String,
    val actividadId: Long? = null,
    /**
     * El teléfono marcó este punto como simulado (ver `MockLocation`).
     *
     * Aquí el servidor **no** rechaza nada: el recorrido de la jornada no decide nómina, y
     * tirar el punto solo dejaría un hueco que nadie sabría leer. Se guarda marcado, que es
     * lo que permite ver después que media jornada venía de una app de GPS falso.
     */
    val mockLocation: Boolean? = null,
)

data class GpsConsentRequest(
    val enabled: Boolean,
)

data class GpsConsentResponse(
    val consent: Boolean? = null,
)

/**
 * `POST attendance/estado-ubicacion`: APAGADA | SIN_PERMISO | ENCENDIDA. La hora, el
 * origen y el equipo los pone el servidor (cabeceras de identidad), no el cuerpo.
 */
data class EstadoUbicacionRequest(
    val estado: String,
)

/** `registrado: false` si repetía el último estado. Sin red, la cola contesta `{queued:true}`. */
data class EstadoUbicacionResponse(
    val ok: Boolean? = null,
    val registrado: Boolean? = null,
)

data class UserProfileMeDto(
    val id: Long,
    val nombre: String,
    val email: String,
    /** Nº de empleado ERP; la web lo usa como último recurso para la ficha ACS. */
    val employeeNumber: String? = null,
    val perfil: UserProfileDataDto? = null,
    val puesto: String? = null,
    val role: UserRoleRefDto? = null,
    val department: UserDepartmentRefDto? = null,
)

data class UserProfileDataDto(
    val telefono: String? = null,
    val fechaNacimiento: String? = null,
    val direccion: String? = null,
    val colonia: String? = null,
    val ciudad: String? = null,
    val estado: String? = null,
    val codigoPostal: String? = null,
    val pais: String? = null,
    val curp: String? = null,
    val rfc: String? = null,
    val ineNumero: String? = null,
    val nss: String? = null,
    val contactoEmergenciaNombre: String? = null,
    val contactoEmergenciaTelefono: String? = null,
    val estatus: String? = null,
)

data class UserRoleRefDto(
    val nombre: String? = null,
)

data class UserDepartmentRefDto(
    val nombre: String? = null,
)

data class UpdateUserProfileBody(
    val telefono: String? = null,
    val fechaNacimiento: String? = null,
    val direccion: String? = null,
    val colonia: String? = null,
    val ciudad: String? = null,
    val estado: String? = null,
    val codigoPostal: String? = null,
    val pais: String? = null,
    val curp: String? = null,
    val rfc: String? = null,
    val ineNumero: String? = null,
    val nss: String? = null,
    val contactoEmergenciaNombre: String? = null,
    val contactoEmergenciaTelefono: String? = null,
)
