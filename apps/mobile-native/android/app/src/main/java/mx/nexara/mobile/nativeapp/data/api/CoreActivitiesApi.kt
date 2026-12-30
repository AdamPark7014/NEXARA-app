package mx.nexara.mobile.nativeapp.data.api

import com.squareup.moshi.Json
import com.squareup.moshi.JsonAdapter
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.ResponseBody
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.PUT
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/*
 * Core (/erp): Mis actividades, pizarra del equipo, evidencias del equipo y el
 * flujo de captura de quien ejecuta.
 *
 * Espejo de apps/web/lib/my-activities-api.ts y team-board-api.ts, contra
 * apps/api/src/me/me.controller.ts y activity-evidence.controller.ts.
 *
 * Todo campo es opcional a propósito: un campo nuevo o nulo del lado del API no
 * debe tumbar la pantalla. Latitudes y `evidencePhotosGeo` van como `Any?`
 * porque Prisma serializa `Decimal` como texto y los `snapshot` de revisiones
 * son JSON libre; se leen con `CoreActivityRules.anyToDouble`.
 */

// ── Mis actividades (GET me/activities) ─────────────────────────────────────

data class MyActivityRefDto(
    val id: Long? = null,
    val nombre: String? = null,
)

/** Registro de despacho: a quién se pasó después de este usuario. */
data class MyActivityPasadaDto(
    val nombre: String? = null,
    val rol: String? = null,
    val at: String? = null,
    val por: String? = null,
    val evidenceStatus: String? = null,
)

/**
 * Periodo de una actividad de varios días (regla del 18-09): sigue en la lista cada día
 * hasta su fin. La frase ya viene hecha por la API con el «hoy» de México
 * («Día 3 de 10 · termina vie 25 sep»); la app solo la pinta. Ausente en APIs viejas.
 */
data class ActivityPeriodoDto(
    /** Primer y último día, `AAAA-MM-DD`. */
    val inicio: String? = null,
    val fin: String? = null,
    val dias: Int? = null,
    /** N en «Día N de M»; null si todavía no empieza o ya terminó. */
    val dia: Int? = null,
    /** programada | en_curso | vencida | cerrada */
    val estado: String? = null,
    val etiqueta: String? = null,
    val multiDia: Boolean? = null,
)

/** Última reprogramación de día y hora (quién, cuándo, de → a). */
data class MyActivityReprogramacionDto(
    val at: String? = null,
    val por: String? = null,
    val de: String? = null,
    val a: String? = null,
    val motivo: String? = null,
)

data class MyActivityItemDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val descripcion: String? = null,
    val estatus: String? = null,
    val prioridad: String? = null,
    val coreKind: String? = null,
    val ticketTypeCustom: String? = null,
    /** «Sistema» del trabajo (20-12-2026); las filas viejas no lo traen. */
    val sistema: String? = null,
    val assignmentCharge: String? = null,
    val fechaInicio: String? = null,
    val fechaMaxima: String? = null,
    val fechaAsignacion: String? = null,
    val fechaFinalizacion: String? = null,
    val tiempoEstimadoMin: Double? = null,
    val tiempoMaximoMin: Double? = null,
    val rol: String? = null,
    /** Indicaciones personales de esta persona en la actividad. */
    val indicaciones: String? = null,
    val asignadaPor: MyActivityRefDto? = null,
    val autoAsignada: Boolean? = null,
    val proyecto: String? = null,
    val cliente: String? = null,
    val evidenceStatus: String? = null,
    /** De escritorio no se pide foto de inicio ni de salida; null si la API todavía no lo manda. */
    val deEscritorio: Boolean? = null,
    val orden: Double? = null,
    val ordenJustificacion: String? = null,
    val ordenActualizadoAt: String? = null,
    /** En despacho, este usuario solo reparte (no sube evidencia). */
    val despachador: Boolean? = null,
    /** Despachador que todavía no la pasa a nadie. */
    val porRepartir: Boolean? = null,
    val pasadaA: List<MyActivityPasadaDto>? = null,
    val ultimaReprogramacion: MyActivityReprogramacionDto? = null,
    // ── Contrato B (aceptación y tiempos); todo opcional: la API vieja no lo manda.
    /** PENDIENTE | ACEPTADA | RECHAZADA. */
    val aceptacion: String? = null,
    val motivoRechazo: String? = null,
    /** rojo | amarillo | verde (lo calcula el servidor). */
    val semaforo: String? = null,
    /** Tiempo planeado en minutos (`horasPlan` × 60). */
    val minutosPlan: Double? = null,
    /** Tiempo real: inicio → fin, o inicio → ahora si sigue en curso. */
    val minutosReales: Double? = null,
    val excedida: Boolean? = null,
    val inicioRealAt: String? = null,
    val finRealAt: String? = null,
    /** Quién se la asignó (nombre del contrato; `asignadaPor` es el campo viejo). */
    val asignadoPor: MyActivityRefDto? = null,
    /** La empezó habiendo otra de más prioridad sin terminar. */
    val saltoPrioridad: Boolean? = null,
    val justificacionOrden: String? = null,
    /** Actividad de varios días: «Día 3 de 10 · termina vie 25 sep». */
    val periodo: ActivityPeriodoDto? = null,
    // ── Sesión de trabajo (reloj por sesiones); opcional: la API vieja no la manda.
    /** Su reloj corre ahora mismo. */
    val enCurso: Boolean? = null,
    /** Ya la inició, no la ha entregado y su reloj está detenido. */
    val enPausa: Boolean? = null,
    /** FIN | PAUSA | SALIDA | TOPE_12H | CORTE_DIA */
    val pausaTipo: String? = null,
    val pausadaAt: String? = null,
    val pausadaPor: MyActivityRefDto? = null,
    val motivoPausa: String? = null,
    val sesionAbiertaDesde: String? = null,
) {
    /** El contrato dice `asignadoPor`; las respuestas de hoy traen `asignadaPor`. */
    val quienAsigno: MyActivityRefDto? get() = asignadoPor ?: asignadaPor
}

/** Respuesta de pausar / reanudar: cómo quedó el reloj de esa persona en la actividad. */
data class EstadoSesionDto(
    val ok: Boolean? = null,
    val enCurso: Boolean? = null,
    val enPausa: Boolean? = null,
    val pausaTipo: String? = null,
    val pausadaAt: String? = null,
    val pausadaPor: MyActivityRefDto? = null,
    val motivoPausa: String? = null,
    val sesionAbiertaDesde: String? = null,
    val minutosReales: Double? = null,
)

/** Cuerpo de pausar: el motivo es opcional en la propia y obligatorio (≥ 10) para el jefe. */
data class PausarActividadRequest(
    val motivo: String? = null,
)

data class MyActivitiesResponseDto(
    /** Encargados de área: pueden reordenar su cola (con justificación). */
    val canReorder: Boolean? = null,
    /** Encargados de área: pueden auto-asignarse actividades. */
    val canSelfAssign: Boolean? = null,
    val open: List<MyActivityItemDto>? = null,
    /** Ya repartidas por este usuario: da seguimiento. */
    val seguimiento: List<MyActivityItemDto>? = null,
    val doneToday: List<MyActivityItemDto>? = null,
    /** Solo con `from`/`to`: las que ya terminaron en ese rango, paginadas (tanda 2 de «funciones que faltan»). */
    val anteriores: MyActivitiesAnterioresDto? = null,
)

/**
 * «Anteriores» de `GET me/activities?from&to&page&limit`. `from`/`to` son AAAA-MM-DD en hora de México. Sin ellos el servidor no manda
 * este bloque y la respuesta es la de siempre (la cola de hoy).
 */
data class MyActivitiesAnterioresDto(
    val from: String? = null,
    val to: String? = null,
    val page: Int? = null,
    val limit: Int? = null,
    val total: Int? = null,
    val totalPages: Int? = null,
    val data: List<MyActivityItemDto>? = null,
)

data class ReorderMyActivitiesRequest(
    /** Cola completa en el nuevo orden. */
    val activityIds: List<Long>,
    val movedActivityId: Long,
    val justificacion: String,
)

data class DispatchMyActivityRequest(
    val userIds: List<Long>,
    val indicaciones: String? = null,
    /** Tiempo estimado en horas (contrato B); el API viejo lo ignora. */
    val horasPlan: Double? = null,
)

data class ReprogramarDespachoRequest(
    /** Día y hora nuevos en ISO-8601 (UTC). */
    val fecha: String,
    val motivo: String? = null,
)

// ── Pizarra del equipo (GET me/board) ───────────────────────────────────────

data class TeamBoardActivityDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val fechaMaxima: String? = null,
    val bucket: String? = null,
    val periodo: ActivityPeriodoDto? = null,
)

data class TeamBoardOpenActivityDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    /** De campo o administrativa (6.2): `campo` | `administrativa`. API vieja: no viene. */
    val clase: String? = null,
    /** Dónde vive (6.3): `PROYECTO` | `SERVICIO` | `OPERATIVO`. */
    val vertiente: String? = null,
    /**
     * De qué es (Adam 16-12, API 83c3819): `PROYECTO` | `SERVICIO` | `TRASLADO` | `TAREA`. Un traslado es TRASLADO
     * aunque viva en su proyecto. API vieja: no viene (se deduce de [vertiente]).
     */
    val deQueEs: String? = null,
    /** El lugar en palabras: «Proyecto IPADE», «Servicio de TaskUs», «Operativo». */
    val lugar: String? = null,
    /** De qué proyecto y cliente es (API 0f4d2ef, Adam 17-12-2026). `clienteClave`: `op:<id>` o `cf:<id>`. */
    val proyectoId: Long? = null,
    val proyecto: String? = null,
    val clienteClave: String? = null,
    val cliente: String? = null,
    val estatus: String? = null,
    val evidenceStatus: String? = null,
    val progressPct: Double? = null,
    val coreKind: String? = null,
    /** «Sistema» del trabajo (20-12-2026); null si el tipo no lo pide. */
    val sistema: String? = null,
    val assignmentCharge: String? = null,
    val fechaFinalizacion: String? = null,
    val indicaciones: String? = null,
    // ── Contrato C (pizarra con semáforo); opcionales.
    val prioridad: String? = null,
    /** rojo | amarillo | verde */
    val semaforo: String? = null,
    val asignadoPor: MyActivityRefDto? = null,
    val minutosPlan: Double? = null,
    val minutosReales: Double? = null,
    val excedida: Boolean? = null,
    /** Pasó la hora de inicio sin arrancar, o el tope sin terminarse. */
    val atrasada: Boolean? = null,
    /** Minutos de ese atraso, para «Atrasada · 2 h 15 min». */
    val minutosAtraso: Double? = null,
    /** Emails del equipo activo: dice si un despacho ya se repartió. */
    val teamEmails: List<String>? = null,
    /** En despacho esta persona (LEAD) solo reparte. */
    val reparte: Boolean? = null,
    /** Día y hora programados (reprogramable por quien reparte). */
    val fechaInicio: String? = null,
    /** Actividad de varios días: sigue en la pizarra cada día hasta su fin. */
    val periodo: ActivityPeriodoDto? = null,
    // ── Sesión de trabajo de esta persona en la actividad (opcional).
    val enCurso: Boolean? = null,
    val enPausa: Boolean? = null,
    val pausaTipo: String? = null,
    val pausadaAt: String? = null,
    val pausadaPor: MyActivityRefDto? = null,
    val motivoPausa: String? = null,
    val sesionAbiertaDesde: String? = null,
)

/**
 * Última actividad que la persona terminó: en «libre», la de hoy; en
 * «sin_actividad», la última de cualquier día (desde el 07-10; antes solo venía en «libre»).
 */
data class TeamBoardLastFinishedDto(
    val id: Long? = null,
    val anNumber: String? = null,
    val titulo: String? = null,
    val finishedAt: String? = null,
    /** Minutos de atraso con que la entregó (0 = a tiempo); null = no tenía límite. */
    val lateMinutes: Double? = null,
)

data class TeamBoardUserDto(
    val id: Long,
    val nombre: String? = null,
    val email: String? = null,
    val avatarUrl: String? = null,
    /** Para «Llamar» (tanda 2 de «funciones que faltan»); `null` si no tiene o no se puede ver. */
    val telefono: String? = null,
    val puesto: String? = null,
    /** activo | atrasado | libre | sin_actividad (inactivo solo en APIs viejas). */
    val status: String? = null,
    val currentActivity: TeamBoardActivityDto? = null,
    val openActivities: List<TeamBoardOpenActivityDto>? = null,
    val clockInAt: String? = null,
    val workedMinutes: Double? = null,
    val activityStartedAt: String? = null,
    val activityElapsedMinutes: Double? = null,
    /** Atrasado: minutos pasados de la fecha máxima de lo que está haciendo. */
    val currentLateMinutes: Double? = null,
    /** Atrasado: por qué. `inicio` (no la ha iniciado) · `tope` (pasó su límite) · `plan` (pasó su tiempo planeado). */
    val currentLateReason: String? = null,
    /**
     * Desde cuándo HOY no tiene nada abierto. En «libre», desde que terminó lo
     * último; en «sin_actividad» (desde el 07-10), lo más tarde entre su entrada
     * de hoy y lo último que terminó hoy. `null` si no checó hoy o ya salió.
     */
    val idleSinceAt: String? = null,
    val lastFinished: TeamBoardLastFinishedDto? = null,
    /** Actividades suyas entregadas que nadie ha aprobado. */
    val enEsperaAprobacion: Int? = null,
    /** Actividades con evidencia devuelta que está corrigiendo. */
    val enCorreccion: Int? = null,
    /** Contrato C: números del rango que se está viendo; ausente en APIs viejas. */
    val kpis: TeamBoardKpisDto? = null,
    /** Solo en `me/board/:userId`: quien mira es su jefe (o el CEO) y puede pausarle una actividad. */
    val puedePausar: Boolean? = null,
    /**
     * `entradaHoyAt` tal como vino: primera entrada de HOY (hora de México), sin
     * importar el rango. Se lee con [entradaHoyAt] y [jornadaHoyConocida].
     *
     * La API nueva lo manda siempre (`null` = no checó hoy); la vieja no lo
     * manda. Moshi no distingue un campo ausente de un `null`, salvo por el valor
     * por omisión: si el campo no vino, aquí queda [NO_VINO]. Sin esa diferencia,
     * a las 8 de la mañana —nadie ha checado— la API nueva se leería como la vieja.
     */
    @Json(name = "entradaHoyAt") val entradaHoyAtJson: String? = NO_VINO,
    /** Última salida de hoy; `null` = sigue en jornada (o no checó). */
    val salidaHoyAt: String? = null,
) {
    /** Primera entrada de hoy; `null` si no checó o si la API es vieja (ver [jornadaHoyConocida]). */
    val entradaHoyAt: String? get() = entradaHoyAtJson.takeUnless { it == NO_VINO }

    /**
     * `false` con la API vieja: no hay cómo separar «sin entrada» ni «ya salió»
     * de «sin nada asignado», y la pantalla se queda como antes.
     */
    val jornadaHoyConocida: Boolean get() = entradaHoyAtJson != NO_VINO

    companion object {
        /** Marca de «el campo no vino»: nunca es una fecha que mande el API. */
        const val NO_VINO = "\u0000sin-campo"
    }
}

/**
 * KPI de una persona en el rango (`me/board?desde&hasta`).
 *
 * `eficienciaPct` = plan/real × 100 (solo lo terminado con plan);
 * `productividadPct` = minutos en actividad / minutos asistidos × 100.
 */
data class TeamBoardKpisDto(
    val asignadas: Int? = null,
    val cerradas: Int? = null,
    val aTiempo: Int? = null,
    val aTiempoPct: Double? = null,
    val minutosPlan: Double? = null,
    val minutosReales: Double? = null,
    val eficienciaPct: Double? = null,
    val minutosAsistidos: Double? = null,
    val minutosEnActividad: Double? = null,
    val productividadPct: Double? = null,
    val rechazadas: Int? = null,
)

/** `GET me/board/asignadas-por-mi`: lo que asignó quien consulta, con persona y semáforo. */
data class BoardAsignadaPorMiDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val prioridad: String? = null,
    /** rojo | amarillo | verde */
    val semaforo: String? = null,
    /** PENDIENTE | ACEPTADA | RECHAZADA */
    val aceptacion: String? = null,
    /** Solo histórico: rechazos de antes del 18-09 (ya no se puede rechazar). */
    val motivoRechazo: String? = null,
    /** Hora real en que la inició; null = sin iniciar. */
    val inicioRealAt: String? = null,
    val fechaMaxima: String? = null,
    val minutosPlan: Double? = null,
    val minutosReales: Double? = null,
    val excedida: Boolean? = null,
    /** A quién se la asignó. */
    val persona: MyActivityRefDto? = null,
    val usuario: MyActivityRefDto? = null,
) {
    /** El contrato dice «con persona»; se acepta `usuario` por si el API lo nombra así. */
    val quien: MyActivityRefDto? get() = persona ?: usuario
}

data class TeamBoardResponseDto(
    /** company (CEO) | subtree (encargados). */
    val scope: String? = null,
    val users: List<TeamBoardUserDto>? = null,
)

data class TeamBoardHistoryEvidenceDto(
    val status: String? = null,
    val progressPct: Double? = null,
    val entryPhotoUrl: String? = null,
    val evidencePhotos: List<String>? = null,
    val exitPhotoUrl: String? = null,
    val serviceSheetPdfUrl: String? = null,
    val serviceSheetData: Any? = null,
)

data class TeamBoardHistoryItemDto(
    val id: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val coreKind: String? = null,
    val ticketTypeCustom: String? = null,
    val assignmentCharge: String? = null,
    val fechaAsignacion: String? = null,
    val fechaFinalizacion: String? = null,
    val evidence: TeamBoardHistoryEvidenceDto? = null,
    /** Contrato C: la persona fue retirada de esta actividad (sigue en su historial). */
    val retirado: Boolean? = null,
    /** rojo | amarillo | verde */
    val semaforo: String? = null,
    val minutosPlan: Double? = null,
    val minutosReales: Double? = null,
    val excedida: Boolean? = null,
)

// ── Evidencias del equipo (GET me/activities/:id/evidencias) ────────────────

/**
 * Lo que subió una persona. La misma forma sirve para la copia (`snapshot`)
 * que se guarda al devolverla; ahí los campos de revisión llegan nulos.
 */
data class TeamEvidenceDto(
    /** Trabajo de escritorio: sin foto de entrada ni de salida. */
    val deEscritorio: Boolean? = null,
    val status: String? = null,
    val completedAt: String? = null,
    val entryPhotoUrl: String? = null,
    val entryLatitude: Any? = null,
    val entryLongitude: Any? = null,
    val entryPhotoUploadedAt: String? = null,
    val evidencePhotos: List<String>? = null,
    /** `[{latitude, longitude, capturedAt} | null]`, alineado con evidencePhotos. */
    val evidencePhotosGeo: Any? = null,
    val evidencePhotosUploadedAt: String? = null,
    val serviceSheetPdfUrl: String? = null,
    val serviceSheetUploadedAt: String? = null,
    val serviceSheetData: Any? = null,
    val serviceSheetCompletedAt: String? = null,
    val exitPhotoUrl: String? = null,
    val exitLatitude: Any? = null,
    val exitLongitude: Any? = null,
    val exitPhotoUploadedAt: String? = null,
    val reviewStatus: String? = null,
    val reviewNotes: String? = null,
    val reviewedAt: String? = null,
    val reviewedBy: String? = null,
    /** Cuándo envió la corrección de lo que se le devolvió. */
    val correctionSubmittedAt: String? = null,
)

data class TeamEvidenceReviewDto(
    val id: Long,
    /** APROBADA | DEVUELTA_PASOS | DEVUELTA_TODO */
    val decision: String? = null,
    val pasos: List<String>? = null,
    val observaciones: String? = null,
    val calificacion: Double? = null,
    val at: String? = null,
    val revisor: String? = null,
    /** Copia de lo devuelto (null en aprobaciones). */
    val snapshot: TeamEvidenceDto? = null,
)

data class TeamEvidencePasoDto(
    val nombre: String? = null,
    val at: String? = null,
)

data class TeamEvidenceMemberDto(
    val userId: Long,
    val nombre: String? = null,
    val puesto: String? = null,
    val avatarUrl: String? = null,
    val rol: String? = null,
    /** En despacho solo reparte (no sube evidencias). */
    val reparte: Boolean? = null,
    val asignadoAt: String? = null,
    val asignadoPor: String? = null,
    val retiradoAt: String? = null,
    val indicaciones: String? = null,
    val pasoA: List<TeamEvidencePasoDto>? = null,
    val progressPct: Double? = null,
    /** Puedo aprobarla o devolverla (ya la envió y soy su superior en la cadena). */
    val puedoRevisar: Boolean? = null,
    /** Puedo decidirla, pero le toca a este jefe. */
    val leTocaA: String? = null,
    /** Pasos que le devolvieron y está corrigiendo. */
    val rejectedSteps: List<String>? = null,
    /** Eficiencia (1–5) de su última revisión. */
    val eficienciaScore: Double? = null,
    /** Más reciente primero. */
    val revisiones: List<TeamEvidenceReviewDto>? = null,
    val evidence: TeamEvidenceDto? = null,
    /** Salidas de la zona de 100 m alrededor de su punto de inicio (la más reciente primero). */
    val alertasZona: List<GeocercaAlertaDto>? = null,
)

// ── Geocerca de la actividad (GET activity-evidence/:id/geocerca) ───────────

data class GeocercaPuntoDto(
    val latitude: Double? = null,
    val longitude: Double? = null,
    val at: String? = null,
    val distanciaM: Int? = null,
)

data class GeocercaOrigenDto(
    val latitude: Double? = null,
    val longitude: Double? = null,
    val at: String? = null,
)

data class GeocercaAlertaDto(
    val id: Long,
    val detectedAt: String? = null,
    val returnedAt: String? = null,
    val distanciaM: Int? = null,
    val maxDistanciaM: Int? = null,
    val radioM: Int? = null,
    /** ABIERTA | JUSTIFICADA */
    val status: String? = null,
    /** Sigue fuera (no ha vuelto al radio). */
    val abierta: Boolean? = null,
    val justificacion: String? = null,
    val fotoUrl: String? = null,
    val justificadaAt: String? = null,
    /** Revisión del jefe: `pendiente` | `aceptada` | `objetada`; null si aún no justifica (o es de antes). */
    val revision: String? = null,
    val notaRevision: String? = null,
)

/** `decision`: `aceptar` | `objetar` (objetar exige nota de 5 letras o más). */
data class RevisarZonaRequest(
    val decision: String,
    val nota: String? = null,
)

data class GeocercaDto(
    val activityId: Long? = null,
    /** Solo Servicios: la foto de salida tiene que coincidir con el inicio. Ausente = no bloquear en el cliente. */
    val exigeMismaUbicacion: Boolean? = null,
    val radioM: Int? = null,
    val origen: GeocercaOrigenDto? = null,
    val seguimientoActivo: Boolean? = null,
    val dentro: Boolean? = null,
    val ultimo: GeocercaPuntoDto? = null,
    val puntos: List<GeocercaPuntoDto>? = null,
    val alertas: List<GeocercaAlertaDto>? = null,
)

data class JustificarZonaRequest(
    val motivo: String,
    val fotoBase64: String? = null,
)

data class TeamEvidenceActivityDto(
    val id: Long? = null,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val coreKind: String? = null,
    val assignmentCharge: String? = null,
    val evidencePhotoRequired: Int? = null,
    val fechaFinalizacion: String? = null,
)

data class TeamEvidenceResumenDto(
    val ejecutores: Int? = null,
    val terminaron: Int? = null,
    val aprobadas: Int? = null,
    val porRevisarMias: Int? = null,
)

data class TeamEvidenceResponseDto(
    val activity: TeamEvidenceActivityDto? = null,
    /** todo: toda la cadena · equipo: de ti hacia abajo · propio: solo lo tuyo. */
    val alcance: String? = null,
    val creador: String? = null,
    val responsable: String? = null,
    /** No puedes revisar a nadie de lo que ves (p. ej. quien la creó). */
    val soloLectura: Boolean? = null,
    val resumen: TeamEvidenceResumenDto? = null,
    val members: List<TeamEvidenceMemberDto>? = null,
)

data class RevisarEvidenciaRequest(
    /** aprobar | devolver */
    val decision: String,
    val pasos: List<String>? = null,
    /** Devolver todo: rehace sus evidencias desde cero. */
    val todo: Boolean? = null,
    val observaciones: String,
    /** Eficiencia de 1 a 5. */
    val calificacion: Int,
)

// ── Flujo de captura de quien ejecuta (activity-evidence/:id) ───────────────

data class EvidenceFlowActivityDto(
    val id: Long? = null,
    val indicaciones: String? = null,
    val coreKind: String? = null,
    val evidencePhotoRequired: Int? = null,
    val responsableId: Long? = null,
    val estatus: String? = null,
)

/**
 * `GET activity-evidence/:id` y la fila que devuelven los POST de cada paso.
 * Los POST no traen `activity`: se conserva la del GET.
 */
data class EvidenceFlowDto(
    val id: Long? = null,
    val activityId: Long? = null,
    val userId: Long? = null,
    /** Paso actual: ENTRY_PHOTO … EXIT_PHOTO | COMPLETED. */
    val status: String? = null,
    /** APPROVED | REJECTED | null */
    val reviewStatus: String? = null,
    val rejectedStep: String? = null,
    val rejectedSteps: Any? = null,
    val reviewNotes: String? = null,
    val entryPhotoUrl: String? = null,
    val entryLatitude: Any? = null,
    val entryLongitude: Any? = null,
    /** Hora de inicio. Llega sin foto cuando es trabajo de escritorio empezado con el botón. */
    val entryPhotoUploadedAt: String? = null,
    val evidencePhotos: List<String>? = null,
    val evidencePhotosGeo: Any? = null,
    val serviceSheetPdfUrl: String? = null,
    val serviceSheetData: Any? = null,
    val exitPhotoUrl: String? = null,
    val exitLatitude: Any? = null,
    val exitLongitude: Any? = null,
    /** Hora de cierre; igual que la entrada, puede llegar sin foto. */
    val exitPhotoUploadedAt: String? = null,
    val completedAt: String? = null,
    val activity: EvidenceFlowActivityDto? = null,
    val assigneeIndicaciones: String? = null,
    val progressPct: Double? = null,
    val stepsForKind: List<String>? = null,
    /** Lo que dejó quien la tenía antes de que te la pasaran (solo lectura). Solo en el GET. */
    val avancesAnteriores: List<AvanceAnteriorDto>? = null,
    /**
     * Evidencia por campos. Vacío cuando la actividad no pide campos: entonces
     * la captura sigue siendo la de siempre (fotos libres). Solo en el GET.
     *
     * El GET también trae `camposProgreso`; no se lee a propósito: la app lo
     * recalcula de `campos` (CoreActivityRules), que se actualiza tras cada foto.
     */
    val campos: List<EvidenceCampoDto>? = null,
    /** De escritorio (Adam, 18-12-2026): la evidencia puede ser un archivo (PDF, Excel, Word) o una foto. */
    val deEscritorio: Boolean? = null,
    /** Archivos ya adjuntos a la actividad. */
    val archivos: Int? = null,
    /** Campos del paso «Formulario» de su tipo; sin ellos, el formulario de antes por clase. */
    val formulario: List<CampoFormularioDto>? = null,
    val tipoClave: String? = null,
)

/**
 * Un «campo» es una cosa concreta que hay que fotografiar («Cámara 1»,
 * «Rack»). `momentos` dice en qué momentos pide foto — antes, en progreso,
 * después — en cualquier combinación.
 *
 * Espejo de `CampoDto` en apps/api/src/activities/evidence/activity-evidence-fields.service.ts.
 */
data class EvidenceCampoDto(
    val id: Long? = null,
    val nombre: String? = null,
    val orden: Int? = null,
    /** ANTES | EN_PROGRESO | DESPUES (se lee con `CoreActivityRules.normMomento`). */
    val momentos: List<String>? = null,
    val notas: String? = null,
    val fotos: EvidenceCampoFotosDto? = null,
    /** Momentos que le faltan según el API (la app los recalcula con `fotos`). */
    val pendientes: List<String>? = null,
    val completo: Boolean? = null,
)

/**
 * Lo ya guardado en cada momento; el hueco que falta viene `null`. El API usa
 * las claves en mayúsculas del enum de momentos.
 */
data class EvidenceCampoFotosDto(
    @Json(name = "ANTES") val antes: EvidenceCampoFotoDto? = null,
    @Json(name = "EN_PROGRESO") val enProgreso: EvidenceCampoFotoDto? = null,
    @Json(name = "DESPUES") val despues: EvidenceCampoFotoDto? = null,
)

/** Una foto de campo (`FotoDeCampoDto` del API). */
data class EvidenceCampoFotoDto(
    val id: Long? = null,
    val momento: String? = null,
    val photoUrl: String? = null,
    val latitude: Any? = null,
    val longitude: Any? = null,
    val capturedAt: String? = null,
    /** Quién la tomó. */
    val por: MyActivityRefDto? = null,
)

/**
 * `POST activity-evidence/:id/campos/:fieldId/foto` — mismo cuerpo que las
 * fotos de entrada y salida: la imagen va como data URL en `photoUrl` y el API
 * la guarda en disco. Responde con la lista COMPLETA de campos de la actividad.
 */
data class EvidenceCampoFotoRequest(
    /** ANTES | EN_PROGRESO | DESPUES */
    val momento: String,
    /** `data:image/jpeg;base64,…` */
    val photoUrl: String,
    val latitude: Double? = null,
    val longitude: Double? = null,
    /** ISO-8601 de cuando se tomó. */
    val capturedAt: String? = null,
)

data class QuitarCampoFotoRequest(val momento: String)

/**
 * Respuesta de `POST activity-evidence/:id/campos/:fieldId/foto` (y de `…/foto/quitar`).
 *
 * El API contesta con la lista completa de campos (`CampoDto[]`). Sin red, el
 * interceptor offline contesta `{"queued":true}` y la foto se manda sola después.
 */
object EvidenceCamposJson {
    private val listAdapter: JsonAdapter<List<EvidenceCampoDto>> by lazy {
        Moshi.Builder()
            .add(KotlinJsonAdapterFactory())
            .build()
            .adapter<List<EvidenceCampoDto>>(
                Types.newParameterizedType(List::class.java, EvidenceCampoDto::class.java),
            )
    }

    /** Los campos que devolvió el API; `null` si la petición quedó en la cola sin red. */
    fun lista(raw: String?): List<EvidenceCampoDto>? {
        val texto = raw?.trim().orEmpty()
        if (!texto.startsWith("[")) return null
        return listAdapter.fromJson(texto).orEmpty()
    }
}

/**
 * «Avance anterior de X»: evidencia parcial de quien dejó la actividad. Quien
 * continúa la ve pero toma su propia foto de entrada y de salida.
 */
data class AvanceAnteriorDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val titulo: String? = null,
    val motivo: String? = null,
    val reasignadaAt: String? = null,
    /** Quién la movió (el superior). */
    val movidaPor: String? = null,
    val progressPct: Double? = null,
    val evidence: TeamEvidenceDto? = null,
)

data class EvidencePhotoGeoRequest(
    val latitude: Double,
    val longitude: Double,
    val capturedAt: String,
)

/** Cada foto viaja con la ubicación donde se tomó (null si no hubo GPS). */
data class EvidencePhotosWithGeoRequest(
    val photoUrls: List<String>,
    val photoGeo: List<EvidencePhotoGeoRequest?>,
)

/** Una foto de evidencia libre en borrador — viaja sola, en cuanto se toma. */
data class EvidencePhotoDraftRequest(
    val photoUrl: String,
    val photoGeo: EvidencePhotoGeoRequest?,
)

/** Corrección de un paso devuelto: mismo payload que el paso original. */
data class EvidenceResubmitRequest(
    val step: String,
    val data: Any,
)

/** `SERVICE_SHEET_DATA` en corrección va envuelto: `{ formData }`. */
data class EvidenceFormDataWrapper(
    val formData: Map<String, Any>,
)

/** Un campo del paso «Formulario» según el tipo de actividad (API `formulario-por-tipo.ts`, 19-12-2026). */
data class CampoFormularioDto(
    val clave: String = "",
    val etiqueta: String = "",
    val obligatorio: Boolean = false,
    val ejemplo: String? = null,
    val largo: Boolean? = null,
)

// ── Alta de actividad (Core) ────────────────────────────────────────────────

/** `POST activities/:id/team` — sumar a alguien al equipo de la actividad. */
data class AddTeamMemberRequest(
    val userId: Long,
    /** LEAD | TECNICO | APOYO */
    val rol: String,
    val indicaciones: String? = null,
    /** Tiempo estimado en horas (contrato B); el API viejo lo ignora. */
    val horasPlan: Double? = null,
)

/** `GET formatos-actividad`: la receta. Lo que cambia (cliente, persona, día) se pide al aplicar. */
data class FormatoActividadDto(
    val id: Long = 0,
    val nombre: String = "",
    val descripcion: String? = null,
    val usos: Int = 0,
    val receta: RecetaFormatoDto = RecetaFormatoDto(),
)

data class RecetaFormatoDto(
    val unidad: String? = null,
    val cantidadPorOmision: Int = 1,
    val renglones: List<RenglonFormatoDto> = emptyList(),
)

data class RenglonFormatoDto(
    val titulo: String = "",
    val coreKind: String = "tarea",
    val tipo: String? = null,
    /** El tipo del catálogo (Área → Tipo) con el que nace la actividad, p. ej. `proyectos.cableado` (20-12-2026). */
    val tipoClave: String? = null,
    /** El sistema del atajo (Cámaras… u «Otro: texto»); null si el atajo no lo fija. */
    val sistema: String? = null,
    val minutosBase: Int = 60,
    val minutosPorUnidad: Int = 0,
    val fotos: Int = 4,
    val indicaciones: String? = null,
    val puntos: List<PuntoFormatoDto> = emptyList(),
    val herramientas: List<HerramientaFormatoDto> = emptyList(),
)

data class PuntoFormatoDto(val nombre: String = "", val momentos: List<String> = emptyList())

data class HerramientaFormatoDto(val descripcion: String = "", val cantidad: Int = 1)

/** `POST formatos-actividad/:id/aplicar`. La `clave` evita duplicar con dos toques. */
data class AplicarFormatoRequest(
    val clave: String,
    val responsableId: Long,
    val equipoIds: List<Long> = emptyList(),
    val fecha: String,
    val clientId: Long? = null,
    val sucursal: String? = null,
    val renglones: List<RenglonAplicarDto>,
)

data class RenglonAplicarDto(
    val titulo: String,
    val coreKind: String,
    val tipo: String?,
    /** Lo que el atajo traía (o lo que se cambió aquí): la API deja la actividad en ese tipo y sistema. */
    val tipoClave: String? = null,
    val sistema: String? = null,
    val minutos: Int,
    val minutosBase: Int,
    val minutosPorUnidad: Int,
    val fotos: Int,
    val indicaciones: String?,
    val puntos: List<PuntoFormatoDto>,
    val herramientas: List<HerramientaFormatoDto>,
)

data class ResultadoAplicarDto(
    val actividades: List<ActividadAplicadaDto> = emptyList(),
    val fallidas: List<FallidaAplicarDto> = emptyList(),
)

data class ActividadAplicadaDto(val id: Long = 0, val anNumber: String? = null, val titulo: String = "")

data class FallidaAplicarDto(val titulo: String = "", val motivo: String = "")

/** `POST proceso-tiempos`: cuánto tardó de verdad (Programa Velocidad Core). */
data class ProcesoTiempoRequest(
    val proceso: String,
    val duracionMs: Long,
    val clics: Int? = null,
    val entidadId: Long? = null,
    val detalle: String? = null,
)

data class ProvisionServiceClientDto(val serviceClient: ServiceClientRefDto? = null)

data class ServiceClientRefDto(val id: Long = 0)

data class ClienteFinalCortoDto(val clienteFinalId: Long = 0, val name: String? = null)

/** Cliente del padrón (`GET ventas/clientes?sector=`). */
data class SalesClientOwnerDto(
    val id: Long? = null,
    val nombre: String? = null,
    val email: String? = null,
)

data class SalesClientDto(
    val id: Long,
    val name: String? = null,
    val legalName: String? = null,
    val taxId: String? = null,
    val fiscalAddress: String? = null,
    val fiscalZipCode: String? = null,
    val fiscalRegime: String? = null,
    val billingEmail: String? = null,
    val billingPhone: String? = null,
    val notes: String? = null,
    val status: String? = null,
    /** Puente al cliente de servicio: es el id que usan actividades y proyectos. */
    val serviceClientId: Long? = null,
    /** `[{sector}]` o `["PROYECTO"]`: se lee con [sectorNames]. */
    val sectors: List<Any?>? = null,
    val owner: SalesClientOwnerDto? = null,
) {
    val sectorNames: List<String>
        get() = sectors.orEmpty().mapNotNull { s ->
            when (s) {
                is String -> s
                is Map<*, *> -> s["sector"]?.toString()
                else -> null
            }
        }
}

// ── Celebraciones del día (GET me/celebraciones/hoy) ────────────────────────

/** Cumpleaños o aniversario de ingreso. La edad nunca viaja: `anios` solo en aniversarios. */
data class CelebracionDto(
    val userId: Long? = null,
    val nombre: String? = null,
    val avatarUrl: String? = null,
    /** cumpleanos | aniversario */
    val tipo: String? = null,
    val anios: Int? = null,
    /** Es quien pregunta: el aviso lo felicita a él. */
    val soyYo: Boolean? = null,
)

data class CelebracionesHoyDto(
    /** AAAA-MM-DD en la zona de la empresa. */
    val fecha: String? = null,
    val celebraciones: List<CelebracionDto>? = null,
)

// ── Checklist de herramientas (GET me/activities/:id/herramientas) ─────────

/**
 * Producto del catálogo que respalda un renglón (material de consumo).
 * Espejo de `RequisitoConCheck.producto` en
 * apps/api/src/activities/tools/herramientas-checklist.helpers.ts.
 */
data class HerramientaProductoDto(
    val id: Long? = null,
    val sku: String? = null,
    val nombre: String? = null,
)

/** Herramienta concreta del inventario (por número de serie). */
data class HerramientaInventarioDto(
    val id: Long? = null,
    val nombre: String? = null,
    val serie: String? = null,
)

/** Último palomeo de un renglón; `null` = nadie lo ha revisado. */
data class HerramientaCheckDto(
    val ok: Boolean? = null,
    val nota: String? = null,
    val fotoUrl: String? = null,
    val at: String? = null,
    val por: MyActivityRefDto? = null,
)

/** Un renglón del checklist: qué hay que llevar y si ya se palomeó. */
data class HerramientaRequisitoDto(
    val id: Long? = null,
    val descripcion: String? = null,
    val cantidad: Double? = null,
    val productId: Long? = null,
    val producto: HerramientaProductoDto? = null,
    val toolId: Long? = null,
    val herramienta: HerramientaInventarioDto? = null,
    val check: HerramientaCheckDto? = null,
)

/**
 * Estado completo del checklist de una OT. Lo devuelven tanto el GET como el
 * POST de palomeo, así que la pantalla no vuelve a pedir la lista.
 */
data class HerramientasChecklistDto(
    val activityId: Long? = null,
    val requisitos: List<HerramientaRequisitoDto>? = null,
    val total: Int? = null,
    val listos: Int? = null,
    val pendientes: List<String>? = null,
    val completo: Boolean? = null,
    /** El responsable lleva su kit personal. */
    val usesPersonalKit: Boolean? = null,
)

/** `POST me/activities/:id/herramientas/:requirementId/check`. */
data class PalomearHerramientaRequest(
    /** true = «lo traigo y sirve»; false = «falta o está dañado». */
    val ok: Boolean,
    val nota: String? = null,
    val fotoUrl: String? = null,
)

/**
 * Un tramo del trayecto (`me/activities/:id/trayectos`): ida al sitio o regreso a la oficina,
 * medido aparte del reloj de la actividad. `estado`: en_tiempo | excedido (ruta + 25 %).
 */
data class TrayectoDto(
    val id: Long,
    val activityId: Long? = null,
    val userId: Long? = null,
    /** IDA | REGRESO */
    val tipo: String? = null,
    /** AUTO | TRANSPORTE */
    val modo: String? = null,
    val startedAt: String? = null,
    /** null = sigue en camino. */
    val endedAt: String? = null,
    /** LLEGADA | INICIO | SALIDA | NUEVO */
    val finMotivo: String? = null,
    val minutos: Double? = null,
    val estimadoMin: Double? = null,
    /** google | osrm | aproximado */
    val estimadoFuente: String? = null,
    val estado: String? = null,
    /** La ruta que se enseñó al salir (16-12-2026). Tramos anteriores: sin pasos ni línea. */
    val km: Double? = null,
    val pasos: List<PasoRutaDto>? = null,
    val polilinea: String? = null,
    /** Pasaje del tramo en transporte y de dónde salió (google | tarifa | aproximado). */
    val pasaje: Double? = null,
    val pasajeFuente: String? = null,
    val pasajeAbordajes: Int? = null,
    /** Se le avisó al menos una vez que se salió de la ruta, y lo más lejos que estuvo. */
    val desviado: Boolean? = null,
    val desvioMaxM: Double? = null,
    /** La solicitud de viáticos que nació de su pasaje. */
    val viaticoId: Long? = null,
)

/** Un paso de la ruta: «Toma L2 hacia CAPU en Paseo Bravo y baja en CAPU (9 paradas, 15 min)». */
data class PasoRutaDto(
    /** CAMINAR | CAMION | AUTO */
    val tipo: String? = null,
    val minutos: Double? = null,
    val metros: Double? = null,
    val texto: String? = null,
    val linea: String? = null,
    val sube: String? = null,
    val baja: String? = null,
    val paradas: Int? = null,
)

data class PasajeDto(
    val monto: Double? = null,
    /** google | tarifa | aproximado */
    val fuente: String? = null,
    val abordajes: Int? = null,
)

data class DestinoRutaDto(val lat: Double? = null, val lng: Double? = null, val nombre: String? = null)

/** `GET me/activities/:id/trayectos/ruta`: la ruta antes de salir. No guarda nada. */
data class RutaTrayectoDto(
    val tipo: String? = null,
    val modo: String? = null,
    val minutos: Double? = null,
    val km: Double? = null,
    /** google | osrm | aproximado */
    val fuente: String? = null,
    /** Sin ruta de Google: tiempo de calles o línea recta, sin pasos ni línea que dibujar. */
    val aproximada: Boolean? = null,
    val pasos: List<PasoRutaDto>? = null,
    val polilinea: String? = null,
    val pasaje: PasajeDto? = null,
    val caminataMin: Double? = null,
    val destino: DestinoRutaDto? = null,
)

data class PuntoTrayectoRequest(val lat: Double, val lng: Double)

/** A cuántos metros va de la ruta y si ya se salió. */
data class DesvioDto(
    val trayectoId: Long? = null,
    val activityId: Long? = null,
    val metros: Double? = null,
    val fuera: Boolean? = null,
    val avisado: Boolean? = null,
)

data class PuntoTrayectoDto(val desvio: DesvioDto? = null)

/** «Iniciar trayecto» (IDA) o «Regreso a la oficina» (REGRESO), con el punto de salida si se tiene. */
data class IniciarTrayectoRequest(
    val tipo: String,
    val lat: Double? = null,
    val lng: Double? = null,
    val modo: String? = null,
)

/** «Llegué». */
data class TerminarTrayectoRequest(
    val lat: Double? = null,
    val lng: Double? = null,
)

/**
 * `POST me/activities/tiempo-calculado` (29-10): lo que el sistema fija en una autoasignación —
 * tiempo estándar con su desglose, complejidad y entrega—, leído del título y el tipo. La API
 * ignora esos campos al autoasignarse y los calcula igual; esto solo los enseña antes de guardar.
 */
data class TiempoCalculadoRequest(
    val titulo: String,
    val indicaciones: String? = null,
    val coreKind: String,
    val ticketType: String? = null,
    val ticketTypeCustom: String? = null,
    val fechaInicio: String? = null,
)

data class DesgloseTiempoDto(
    val concepto: String? = null,
    /** 0 en las líneas «Supuesto: …»: se enseñan sin minutos. */
    val minutos: Double? = null,
)

data class UnidadesDto(
    val clave: String? = null,
    val cantidad: Double? = null,
)

data class TiempoCalculadoDto(
    val tiempoEstandarMin: Double? = null,
    val desglose: List<DesgloseTiempoDto>? = null,
    val supuestos: List<String>? = null,
    val complejidad: String? = null,
    val unidades: UnidadesDto? = null,
    val fechaEntregaEsperada: String? = null,
)

/** `GET users/assignable`: solo lo que usa el alta; `horaEntrada` "HH:MM" o null (sin horario). */
data class AsignableDto(
    val id: Long,
    val horaEntrada: String? = null,
)

/**
 * `GET festivos/mio` (29-10): el festivo de hoy y los próximos 90 días, ya resueltos para quien
 * pregunta (si le toca, con qué horario y si se paga doble). La regla vive en el servidor.
 */
data class FestivosMioDto(
    /** AAAA-MM-DD en México. */
    val hoy: String? = null,
    val festivoHoy: FestivoDto? = null,
    /** Hasta 5, en orden. */
    val proximos: List<FestivoDto>? = null,
)

data class FestivoDto(
    val fecha: String? = null,
    val nombre: String? = null,
    /** LEY | EMPRESA */
    val origen: String? = null,
    val finDeSemana: Boolean? = null,
    val nota: String? = null,
    val como: FestivoComoDto? = null,
)

data class FestivoComoDto(
    val trabaja: Boolean? = null,
    /** null = jornada completa. */
    val horario: FestivoHorarioDto? = null,
    val pagoDoble: Boolean? = null,
)

/** «HH:MM» de México. */
data class FestivoHorarioDto(
    val entrada: String? = null,
    val salida: String? = null,
)

/** Dueño de una evidencia por revisar (`me/revisiones`). */
data class PersonaRevisionDto(
    val id: Long? = null,
    val nombre: String? = null,
    val avatarUrl: String? = null,
    val puesto: String? = null,
)

/** Evidencia enviada que quien mira puede aprobar o devolver. */
data class RevisionPendienteDto(
    val activityId: Long,
    val anNumber: String? = null,
    val titulo: String? = null,
    val estatus: String? = null,
    val coreKind: String? = null,
    val ticketTypeCustom: String? = null,
    val persona: PersonaRevisionDto? = null,
    /** Desde cuándo espera: la corrección reenviada o, si no la hubo, el envío. */
    val enviadaAt: String? = null,
    /** Es una corrección de algo que se le devolvió. */
    val correccion: Boolean? = null,
    /** Le toca a quien mira. `false`: la revisa su jefe directo; dirección la ve para saber que existe. */
    val paraTi: Boolean? = null,
    /** Su jefe directo, para decir a quién le toca. */
    val jefe: String? = null,
    /** Revisión previa (20-12-2026): «Revísalo» o «Se ve bien», con motivos. Null con una API anterior. */
    val prerevision: PrerevisionDto? = null,
)

/** Lo que la regla (fotos, salida, hora) y la IA (borrosa o no corresponde) dicen antes que el jefe. Solo sugiere. */
data class PrerevisionDto(
    /** `revisalo` | `bien`. */
    val estado: String? = null,
    val motivos: List<String>? = null,
    val fuente: String? = null,
    /** La IA aún no mira las fotos (pasa cada 10 minutos). */
    val iaPendiente: Boolean? = null,
)

/** Una evidencia del lote: de qué actividad y de quién. */
data class LoteItemDto(
    val activityId: Long,
    val userId: Long,
)

/** `POST me/revisiones/aprobar-lote`: `observaciones` pide al menos 5 letras, igual que la web. */
data class AprobarLoteRequest(
    val items: List<LoteItemDto>,
    val calificacion: Int,
    val observaciones: String,
)

data class LoteFallidaDto(
    val activityId: Long? = null,
    val userId: Long? = null,
    val motivo: String? = null,
)

data class ResultadoLoteDto(
    val aprobadas: List<LoteItemDto>? = null,
    val fallidas: List<LoteFallidaDto>? = null,
)

/** `GET me/revisiones`: lo pendiente (y lo revisado en 30 días, que el teléfono no usa). */
data class RevisionesResponseDto(
    val pendientes: List<RevisionPendienteDto>? = null,
)

/** Un tiempo típico: mediana del reloj de las anteriores (null si aún no junta 3). */
data class TipicoDto(
    val muestras: Int? = null,
    val medianaMin: Int? = null,
)

/** `GET ai/complejidad/tiempos`: en total y por complejidad (`BASICA`…`CRITICA`). */
data class TiemposTipicosDto(
    val clave: String? = null,
    val total: TipicoDto? = null,
    val porComplejidad: Map<String, TipicoDto>? = null,
)

/** `POST ai/evidencia/sugerir` (Adam, 21-12-2026): evidencia a la medida con la descripción. Igual que la web. */
data class SugerirEvidenciaRequest(
    val tipoClave: String? = null,
    val titulo: String,
    val descripcion: String,
)

data class CampoSugeridoDto(
    val nombre: String = "",
    val momentos: List<String> = emptyList(),
    val notas: String? = null,
)

data class EvidenciaSugeridaDto(
    val suficiente: Boolean = false,
    val faltan: List<String> = emptyList(),
    val campos: List<CampoSugeridoDto> = emptyList(),
    val archivo: String? = null,
    /** `ia` o `regla` (sin IA o descripción corta). */
    val origen: String? = null,
)

/** `POST ai/complejidad/sugerir`. */
data class SugerirComplejidadRequest(
    val coreKind: String,
    val tipo: String? = null,
    val titulo: String,
    val indicaciones: String? = null,
)

data class SugerenciaComplejidadDto(
    val complejidad: String? = null,
    val motivo: String? = null,
    /** Para el tiempo estándar: cuántas unidades del tipo dice el título (null si no lo dice). */
    val cantidad: Int? = null,
    /** A dónde hay que ir, si el título lo nombra (texto; no trae coordenadas). */
    val destino: String? = null,
    /** Varios trabajos en el texto, ya sumados por la API con su tabla (pintar 17.5 m², rematar 4 nodos…). */
    val porTrabajos: PorTrabajosDto? = null,
)

/** La suma trabajo por trabajo (Adam, 18-12-2026: «que no les dé 10 minutos para pintar paredes y ponchar nodos»). */
data class PorTrabajosDto(
    val totalMin: Int? = null,
    val desglose: List<DesgloseTiempoDto>? = null,
    val supuestos: List<String>? = null,
)

data class SugerirComplejidadResponse(
    val sugerencia: SugerenciaComplejidadDto? = null,
)

/** `GET ai/estandar/tabla`: la tabla del tiempo estándar (§8); la cuenta la hace `TiempoEstandar`. */
data class TablaEstandarDto(
    val reglas: List<ReglaEstandarDto>? = null,
    val topeMin: Double? = null,
    val origen: OrigenEstandarDto? = null,
)

data class ReglaEstandarDto(
    /** `comercial`, `tarea:Instalación`, `servicio:CORRECTIVO`… */
    val clave: String? = null,
    val nombre: String? = null,
    val baseMin: Double? = null,
    /** Lo que se cuenta; la primera es la de omisión. Vacío = el tipo no tiene cantidad. */
    val unidades: List<UnidadEstandarDto>? = null,
    /** `BASICA`…`CRITICA` → minutos, en los tipos sin cantidad. */
    val porComplejidad: Map<String, Double>? = null,
    val destino: Boolean? = null,
    val enLugarMin: Double? = null,
    val agenda: Boolean? = null,
)

data class UnidadEstandarDto(
    val clave: String? = null,
    val singular: String? = null,
    val plural: String? = null,
    /** «¿Cuántas partidas?» */
    val pregunta: String? = null,
    val porUnidadMin: Double? = null,
    val incluidas: Double? = null,
    /** «Jornadas en sitio» (a8085bb3): con esta unidad no se suma la base del tipo. */
    val sinBase: Boolean? = null,
)

data class OrigenEstandarDto(
    val nombre: String? = null,
)

interface CoreActivitiesApi {
    /** Modelo único Área → Tipo (18-12-2026). */
    /** Catálogo de equipos (b0a9aa3a7): lo de la empresa primero, máximo 40. */
    @GET("equipos-catalogo")
    suspend fun buscarEquipos(@Query("q") q: String?): mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoEquiposDto

    @POST("equipos-catalogo")
    suspend fun agregarEquipo(@Body body: mx.nexara.mobile.nativeapp.ui.console.activities.AgregarEquipoBody): mx.nexara.mobile.nativeapp.ui.console.activities.EquipoCatalogoDto

    @PUT("activities/{id}/equipos")
    suspend fun ponerEquipos(@Path("id") id: Long, @Body body: mx.nexara.mobile.nativeapp.ui.console.activities.EquiposActividadBody): retrofit2.Response<Unit>

    @GET("activities/{id}/equipos")
    suspend fun equiposDeActividad(@Path("id") id: Long): List<mx.nexara.mobile.nativeapp.ui.console.activities.EquipoDeActividadDto>

    @PATCH("activities/{id}/equipos/{filaId}")
    suspend fun guardarDatosDeEquipo(
        @Path("id") id: Long,
        @Path("filaId") filaId: Long,
        @Body body: mx.nexara.mobile.nativeapp.ui.console.activities.ValoresEquipoBody,
    ): retrofit2.Response<Unit>

    @PUT("activities/{id}/evidencia-campos")
    suspend fun definirCamposEvidencia(@Path("id") id: Long, @Body body: mx.nexara.mobile.nativeapp.ui.console.activities.CamposEvidenciaBody): retrofit2.Response<Unit>

    @GET("activities/tipos")
    suspend fun tiposActividad(): mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto

    @GET("me/activities")
    suspend fun myActivities(): MyActivitiesResponseDto

    /** Las anteriores: lo que terminó entre [from] y [to] (AAAA-MM-DD), de [limit] en [limit]. Solo en línea (la lista cambia sola). */
    @GET("me/activities")
    suspend fun myActivitiesAnteriores(
        @Query("from") from: String,
        @Query("to") to: String,
        @Query("page") page: Int,
        @Query("limit") limit: Int,
    ): MyActivitiesResponseDto

    /** Tiempo típico de un tipo de trabajo, en total y por complejidad. */
    @GET("ai/complejidad/tiempos")
    suspend fun tiemposTipicos(
        @retrofit2.http.Query("coreKind") coreKind: String,
        @retrofit2.http.Query("tipo") tipo: String?,
    ): TiemposTipicosDto

    /** Evidencia a la medida al crear (Haiku por la puerta). No guarda nada: viaja en `camposEvidencia` al crear. */
    @POST("ai/evidencia/sugerir")
    suspend fun sugerirEvidencia(@Body body: SugerirEvidenciaRequest): EvidenciaSugeridaDto

    /** Sugerencia de complejidad al asignar (Haiku por la puerta). No guarda nada. */
    @POST("ai/complejidad/sugerir")
    suspend fun sugerirComplejidad(@Body body: SugerirComplejidadRequest): SugerirComplejidadResponse

    /** Vista previa de lo que el sistema fija al autoasignarse (tiempo, desglose, complejidad, entrega). */
    @POST("me/activities/tiempo-calculado")
    suspend fun tiempoCalculado(@Body body: TiempoCalculadoRequest): TiempoCalculadoDto

    /** Tabla del tiempo estándar (tarifas por tipo de trabajo). */
    @GET("ai/estandar/tabla")
    suspend fun tablaEstandar(): TablaEstandarDto

    /** Mis tramos del trayecto (quien la lleva y quien la creó ven los de todos). */
    @GET("me/activities/{id}/trayectos")
    suspend fun trayectos(@Path("id") activityId: Long): List<TrayectoDto>

    /** Empieza un tramo con la hora del servidor; cierra cualquier otro que estuviera abierto. */
    @POST("me/activities/{id}/trayectos")
    suspend fun iniciarTrayecto(@Path("id") activityId: Long, @Body body: IniciarTrayectoRequest): TrayectoDto

    /** La ruta antes de salir, desde donde está el teléfono (sin ubicación, desde la oficina). */
    @GET("me/activities/{id}/trayectos/ruta")
    suspend fun rutaTrayecto(
        @Path("id") activityId: Long,
        @Query("tipo") tipo: String,
        @Query("modo") modo: String?,
        @Query("lat") lat: Double?,
        @Query("lng") lng: Double?,
    ): RutaTrayectoDto

    /** Dónde voy, mientras hay un trayecto abierto: la API dice si ya me salí de la ruta. */
    @POST("me/activities/{id}/trayectos/punto")
    suspend fun puntoTrayecto(@Path("id") activityId: Long, @Body body: PuntoTrayectoRequest): PuntoTrayectoDto

    /** «Llegué»: cierra el tramo abierto. */
    @POST("me/activities/{id}/trayectos/terminar")
    suspend fun terminarTrayecto(@Path("id") activityId: Long, @Body body: TerminarTrayectoRequest): TrayectoDto

    /** Quien se puede asignar, con su hora de entrada (`AsignableDto`). */
    @GET("users/assignable")
    suspend fun asignables(): List<AsignableDto>

    /** Mi festivo de hoy y los próximos (`FestivosMioDto`). */
    @GET("festivos/mio")
    suspend fun festivosMio(): FestivosMioDto

    /** «En espera de revisión»: la misma regla de quién revisa a quién que `me/activities/:id/evidencias`. */
    @GET("me/revisiones")
    suspend fun revisiones(): RevisionesResponseDto

    /** Varias a la vez, con la misma regla del botón «Aprobar» y un aviso por persona. */
    @POST("me/revisiones/aprobar-lote")
    suspend fun aprobarRevisionesLote(@Body body: AprobarLoteRequest): ResultadoLoteDto

    @GET("me/celebraciones/hoy")
    suspend fun celebracionesHoy(): CelebracionesHoyDto

    /** Asignar a otra persona (mismo cuerpo que `me/activities`). */
    @POST("activities")
    suspend fun createActivity(@Body body: CreateActivityRequest): ResponseBody

    /**
     * El mismo alta con el tiempo estándar (`unidades`, `tiempoEstandarMin`, `estandarDesglose`,
     * `estandarCambiadoMotivo`): `CreateActivityRequest` más esos campos, armado por `TiempoEstandar.cuerpo`.
     */
    @POST("activities")
    suspend fun createActivityConEstandar(@Body body: Map<String, @JvmSuppressWildcards Any?>): ResponseBody

    @POST("activities/{id}/team")
    suspend fun addTeamMember(
        @Path("id") activityId: Long,
        @Body body: AddTeamMemberRequest,
    ): ResponseBody

    @GET("ventas/clientes")
    suspend fun salesClients(@retrofit2.http.Query("sector") sector: String): List<SalesClientDto>

    /** Clientes de Servicios (solo nombre) para quien no ve el padrón: un técnico que registra su correctivo (24-12-2026). */
    @GET("activities/clientes-de-servicio")
    suspend fun clientesDeServicio(): List<SalesClientDto>

    /** Lo mismo para una actividad comercial: clientes finales vigentes, solo nombre. */
    @GET("activities/clientes-comerciales")
    suspend fun clientesComerciales(): List<ClienteFinalCortoDto>

    @GET("operational-projects")
    suspend fun operationalProjects(): List<OperationalProjectDto>

    /** AN sugerido del alta (`{ next }`). */
    @GET("activities/next-an")
    suspend fun nextAnNumber(): ResponseBody

    /** De qué proyecto es un traslado, propuesto por su título («Traslado Tlaxcala»). API 6e03212. */
    @GET("activities/traslado-propuesta")
    suspend fun propuestaDeTraslado(@Query("titulo") titulo: String, @Query("indicaciones") indicaciones: String? = null): PropuestaDeTrasladoDto

    @PATCH("me/activities/order")
    suspend fun reorderMyActivities(@Body body: ReorderMyActivitiesRequest): MyActivitiesResponseDto

    /** Encargados de área: actividad a su propio nombre (mismo cuerpo que POST activities). */
    @POST("me/activities")
    suspend fun selfAssign(@Body body: CreateActivityRequest): ResponseBody

    /**
     * Quien la recibe no la acepta ni la rechaza: la inicia (regla del 18-09).
     * Guarda la hora real de inicio; tocarlo otra vez no la mueve.
     */
    @POST("me/activities/{id}/iniciar")
    suspend fun iniciarActividad(@Path("id") activityId: Long): ResponseBody

    /** Detiene mi reloj en esta actividad; sigue «En Proceso». Motivo opcional. */
    @POST("me/activities/{id}/pausar")
    suspend fun pausarActividad(
        @Path("id") activityId: Long,
        @Body body: PausarActividadRequest,
    ): EstadoSesionDto

    /** Mi reloj vuelve a correr en esta actividad. */
    @POST("me/activities/{id}/reanudar")
    suspend fun reanudarActividad(@Path("id") activityId: Long): EstadoSesionDto

    /** Un jefe (o el CEO) pausa la actividad en curso de alguien de su equipo. Motivo obligatorio. */
    @POST("me/board/{userId}/activities/{id}/pausar")
    suspend fun pausarActividadDeEquipo(
        @Path("userId") userId: Long,
        @Path("id") activityId: Long,
        @Body body: PausarActividadRequest,
    ): EstadoSesionDto

    /**
     * Checklist de herramientas de una OT mía. Solo de quien la tiene asignada:
     * a los demás el API contesta 403.
     */
    /** Lo que la OT pide llevar (quien asigna). Mismo cuerpo que `definirRequisitos` de la web. */
    @PUT("activities/{id}/herramientas")
    suspend fun definirHerramientas(@Path("id") activityId: Long, @Body body: Map<String, @JvmSuppressWildcards Any>): retrofit2.Response<Unit>

    @GET("me/activities/{id}/herramientas")
    suspend fun herramientasChecklist(@Path("id") activityId: Long): HerramientasChecklistDto

    /** Palomear un renglón: «lo traigo» (ok=true) o «falta» (ok=false). */
    @POST("me/activities/{id}/herramientas/{requirementId}/check")
    suspend fun palomearHerramienta(
        @Path("id") activityId: Long,
        @Path("requirementId") requirementId: Long,
        @Body body: PalomearHerramientaRequest,
    ): HerramientasChecklistDto

    @POST("me/activities/{id}/despacho")
    suspend fun dispatch(
        @Path("id") activityId: Long,
        @Body body: DispatchMyActivityRequest,
    ): ResponseBody

    @PATCH("me/activities/{id}/reprogramar")
    suspend fun reprogramar(
        @Path("id") activityId: Long,
        @Body body: ReprogramarDespachoRequest,
    ): ResponseBody

    /** @param desde/@param hasta `AAAA-MM-DD` (contrato C); sin ellos, hoy. */
    @GET("me/board")
    suspend fun board(
        @retrofit2.http.Query("desde") desde: String? = null,
        @retrofit2.http.Query("hasta") hasta: String? = null,
    ): TeamBoardResponseDto

    /** «Ligar» (Adam 17-12-2026): dónde vive hoy la actividad y qué se puede elegir. */
    @GET("activities/{id}/ligar")
    suspend fun opcionesParaLigar(@Path("id") id: Long): LigarOpcionesDto

    /** «Ligar»: de qué proyecto, cliente de servicio o comercial es (o interna) y si es de campo o administrativa. */
    @POST("activities/{id}/ligar")
    suspend fun ligar(@Path("id") id: Long, @Body body: LigarPedidoDto): ResponseBody

    /** Operativo › Traslados (10.8): los traslados de hoy de la gente a cargo; mismo alcance que `me/board`. */
    @GET("me/board/traslados")
    suspend fun trasladosDeHoy(): TrasladosDeHoyDto

    /** «Qué hace cada quien»: quién tiene una actividad corriendo. Solo dirección, Luis y Tere; a los demás, 403. */
    @GET("actividades-panel/en-curso")
    suspend fun actividadesEnCurso(): PanelEnCursoDto

    /** Lo que asignó quien consulta en el rango. Se lee crudo: el API está en obra. */
    @GET("me/board/asignadas-por-mi")
    suspend fun boardAsignadasPorMi(
        @retrofit2.http.Query("desde") desde: String? = null,
        @retrofit2.http.Query("hasta") hasta: String? = null,
    ): ResponseBody

    @GET("me/board/{userId}")
    suspend fun boardUser(
        @Path("userId") userId: Long,
        @retrofit2.http.Query("desde") desde: String? = null,
        @retrofit2.http.Query("hasta") hasta: String? = null,
    ): TeamBoardUserDto

    @GET("me/board/{userId}/history")
    suspend fun boardUserHistory(
        @Path("userId") userId: Long,
        @retrofit2.http.Query("desde") desde: String? = null,
        @retrofit2.http.Query("hasta") hasta: String? = null,
    ): List<TeamBoardHistoryItemDto>

    @GET("me/activities/{id}/evidencias")
    suspend fun teamEvidence(@Path("id") activityId: Long): TeamEvidenceResponseDto

    @POST("me/activities/{id}/evidencias/{userId}/revision")
    suspend fun reviewTeamEvidence(
        @Path("id") activityId: Long,
        @Path("userId") userId: Long,
        @Body body: RevisarEvidenciaRequest,
    ): TeamEvidenceResponseDto

    @GET("activity-evidence/{id}")
    suspend fun evidenceFlow(@Path("id") activityId: Long): EvidenceFlowDto

    @POST("activity-evidence/{id}/entry-photo")
    suspend fun entryPhoto(
        @Path("id") activityId: Long,
        @Body body: ActivityEvidencePhotoStepRequest,
    ): EvidenceFlowDto

    @POST("activity-evidence/{id}/evidence-photos")
    suspend fun evidencePhotos(
        @Path("id") activityId: Long,
        @Body body: EvidencePhotosWithGeoRequest,
    ): EvidenceFlowDto

    /**
     * Una foto de evidencia libre, en cuanto se toma (no cierra el paso). Así nada se pierde
     * si la persona sale de la pantalla antes de tocar «enviar». Ver `evidencePhotos`.
     */
    @POST("activity-evidence/{id}/evidence-photos/draft")
    suspend fun addEvidencePhotoDraft(
        @Path("id") activityId: Long,
        @Body body: EvidencePhotoDraftRequest,
    ): EvidenceFlowDto

    /** Quita una foto de evidencia libre por índice (borrador o, después de enviado, edición). */
    @POST("activity-evidence/{id}/evidence-photo/{index}/remove")
    suspend fun removeEvidencePhoto(
        @Path("id") activityId: Long,
        @Path("index") index: Int,
    ): EvidenceFlowDto

    /**
     * Evidencia por campos: una foto de un campo en un momento. El API devuelve
     * todos los campos (`CampoDto[]`), pero sin red el interceptor contesta
     * `{"queued":true}`: se lee crudo con [EvidenceCamposJson.lista].
     */
    @POST("activity-evidence/{id}/campos/{campoId}/foto")
    suspend fun evidenceCampoFoto(
        @Path("id") activityId: Long,
        @Path("campoId") campoId: Long,
        @Body body: EvidenceCampoFotoRequest,
    ): ResponseBody

    /** Quitar la foto de un campo: el hueco queda pendiente otra vez. Contesta todos los campos. */
    @POST("activity-evidence/{id}/campos/{campoId}/foto/quitar")
    suspend fun quitarCampoFoto(
        @Path("id") activityId: Long,
        @Path("campoId") campoId: Long,
        @Body body: QuitarCampoFotoRequest,
    ): List<EvidenceCampoDto>

    @POST("activity-evidence/{id}/service-sheet-pdf")
    suspend fun serviceSheetPdf(
        @Path("id") activityId: Long,
        @Body body: ActivityEvidencePdfStepRequest,
    ): EvidenceFlowDto

    @GET("formatos-actividad")
    suspend fun formatosActividad(): List<FormatoActividadDto>

    @POST("formatos-actividad/{id}/aplicar")
    suspend fun aplicarFormato(@Path("id") id: Long, @Body body: AplicarFormatoRequest): ResultadoAplicarDto

    @POST("proceso-tiempos")
    suspend fun registrarTiempo(@Body body: ProcesoTiempoRequest): retrofit2.Response<Unit>

    @GET("ventas/clientes")
    suspend fun salesClientsTodos(): List<SalesClientDto>

    @POST("ventas/clientes/{id}/provision-service-client")
    suspend fun provisionServiceClient(@Path("id") id: Long): ProvisionServiceClientDto

    @POST("activity-evidence/{id}/volver-paso")
    suspend fun volverPaso(
        @Path("id") activityId: Long,
        @Body body: Map<String, String>,
    ): EvidenceFlowDto

    /** El cuerpo ES el formulario (claves según coreKind). */
    @POST("activity-evidence/{id}/service-sheet-data")
    suspend fun serviceSheetData(
        @Path("id") activityId: Long,
        @Body body: Any,
    ): EvidenceFlowDto

    @GET("activity-evidence/{id}/geocerca")
    suspend fun geocerca(@Path("id") activityId: Long): GeocercaDto

    @POST("activity-evidence/{id}/geocerca/alertas/{alertId}/justificacion")
    suspend fun justificarZona(
        @Path("id") activityId: Long,
        @Path("alertId") alertId: Long,
        @Body body: JustificarZonaRequest,
    ): GeocercaAlertaDto

    /** El jefe directo (o dirección) acepta u objeta la justificación. */
    @POST("activity-evidence/{id}/geocerca/alertas/{alertId}/revision")
    suspend fun revisarZona(
        @Path("id") activityId: Long,
        @Path("alertId") alertId: Long,
        @Body body: RevisarZonaRequest,
    ): GeocercaAlertaDto

    @POST("activity-evidence/{id}/exit-photo")
    suspend fun exitPhoto(
        @Path("id") activityId: Long,
        @Body body: ActivityEvidencePhotoStepRequest,
    ): EvidenceFlowDto

    @POST("activity-evidence/{id}/resubmit")
    suspend fun resubmit(
        @Path("id") activityId: Long,
        @Body body: EvidenceResubmitRequest,
    ): EvidenceFlowDto
}

/**
 * `GET activities/traslado-propuesta?titulo=` (Adam, 16-12-2026: todo traslado dice de qué proyecto o servicio es).
 * `exigir` = `traslados.exigir_destino`: sin proyecto, la API no lo guarda.
 */
data class PropuestaDeTrasladoDto(
    val esTraslado: Boolean = false,
    val exigir: Boolean = false,
    val propuesta: DestinoPropuestoDto? = null,
)

data class DestinoPropuestoDto(
    val proyectoId: Long? = null,
    val clienteId: Long? = null,
    val cliente: String? = null,
    val porque: String? = null,
    val texto: String? = null,
)

// ── «Qué hace cada quien» (GET actividades-panel/en-curso) ─────────────

data class PanelEnCursoDto(
    val enCurso: List<FilaEnCursoDto>? = null,
    val cuenta: CuentaEnCursoDto? = null,
)

data class CuentaEnCursoDto(val personas: Int = 0, val campo: Int = 0, val administrativas: Int = 0)

/** Una persona con el reloj corriendo. La frase y si ya se pasó del estimado los decide la API. */
data class FilaEnCursoDto(
    val userId: Long,
    val actividadId: Long,
    val nombre: String? = null,
    val frase: String? = null,
    /** PROYECTO · SERVICIO · OPERATIVO */
    val vertiente: String? = null,
    /** campo · administrativa */
    val clase: String? = null,
    val minutos: Double? = null,
    val estimadoMin: Double? = null,
    val pasada: Boolean? = null,
)

// ── Traslados del equipo (GET me/board/traslados, maqueta «Traslados en vivo») ─────────────

/** La API decide estados y cifras; aquí solo se leen. Ordenados por la API (fuera de ruta primero). */
data class TrasladosDeHoyDto(
    val fecha: String? = null,
    val resumen: TrasladosResumenDto? = null,
    val traslados: List<TrasladoEquipoDto>? = null,
    val reglas: TrasladosReglasDto? = null,
)

data class TrasladosResumenDto(
    val todos: Int = 0,
    val enRuta: Int = 0,
    val fueraDeRuta: Int = 0,
    val porSalir: Int = 0,
    val llegaron: Int = 0,
    val pasajesHoy: Double = 0.0,
    /** `null` = aún no hay llegadas este mes: se muestra «—», nunca un cero. */
    val llegadasATiempoMes: Int? = null,
)

data class TrasladosReglasDto(val desvioMetros: Int? = null, val tarifa: Double? = null)

data class TrasladoPersonaDto(val id: Long, val nombre: String? = null, val avatarUrl: String? = null)

data class TrasladoPasoDto(
    val tipo: String? = null,
    val minutos: Int? = null,
    val metros: Int? = null,
    val texto: String? = null,
    val linea: String? = null,
    val paradas: Int? = null,
)

data class TrasladoEquipoDto(
    val activityId: Long,
    val trayectoId: Long? = null,
    val persona: TrasladoPersonaDto,
    val titulo: String? = null,
    val destino: String? = null,
    val proyecto: String? = null,
    val cliente: String? = null,
    /** IDA · REGRESO */
    val tipo: String? = null,
    /** AUTO · TRANSPORTE */
    val modo: String? = null,
    /** por_salir · en_ruta · fuera_de_ruta · llego · termino */
    val estado: String? = null,
    val salioAt: String? = null,
    val llegoAt: String? = null,
    val llegadaEstimadaAt: String? = null,
    val estimadoMin: Int? = null,
    val minutos: Int? = null,
    val aTiempo: Boolean? = null,
    val pasos: List<TrasladoPasoDto>? = null,
    val km: Double? = null,
    val pasaje: Double? = null,
    val desvioMaxM: Int? = null,
)


// ── Ligar (API 0f4d2ef, 17-12-2026) ─────────────────────────────────────────

data class LigarActualDto(
    /** PROYECTO · SERVICIO · COMERCIAL · INTERNO */
    val destino: String? = null,
    val projectId: Long? = null,
    val clientId: Long? = null,
    val clienteFinalId: Long? = null,
    /** campo · administrativa */
    val clase: String? = null,
)

data class LigarProyectoDto(val id: Long, val nombre: String? = null, val cliente: String? = null, val estado: String? = null)

data class LigarClienteDto(val id: Long, val nombre: String? = null)

data class LigarOpcionesDto(
    val actual: LigarActualDto? = null,
    val soloAdministrativa: Boolean? = null,
    val proyectos: List<LigarProyectoDto>? = null,
    val clientesServicio: List<LigarClienteDto>? = null,
    val clientesComerciales: List<LigarClienteDto>? = null,
    /** Comerciales del padrón sin cliente final todavía: se ligan con `salesClientId` (la API lo crea). */
    val clientesDelPadron: List<LigarPadronDto>? = null,
    /** Quien lleva un proyecto pero no está en la actividad: solo la jala a su proyecto o la saca a interna. */
    val soloProyectosPropios: Boolean? = null,
)

data class LigarPadronDto(val salesClientId: Long, val nombre: String? = null)

data class LigarPedidoDto(
    val destino: String,
    val projectId: Long? = null,
    val clientId: Long? = null,
    val clienteFinalId: Long? = null,
    val salesClientId: Long? = null,
    val clase: String? = null,
)
