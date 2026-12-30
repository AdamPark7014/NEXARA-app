package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.material.icons.outlined.AttachFile
import android.content.Context
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlSalirLaCola
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material.icons.outlined.WarningAmber
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.ActivityEvidencePdfStepRequest
import mx.nexara.mobile.nativeapp.data.api.ActivityEvidencePhotoStepRequest
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceFlowDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceFormDataWrapper
import mx.nexara.mobile.nativeapp.data.api.EvidencePhotoGeoRequest
import mx.nexara.mobile.nativeapp.data.api.EvidencePhotosWithGeoRequest
import mx.nexara.mobile.nativeapp.data.api.GeocercaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.common.GPS_REQUIRED_MESSAGE
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhotoPreviewDialog
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.LivePhotoEncoding
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.common.ProtectedPdfButton
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_COMPLETED
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_DATA
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_ENTRY
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_EXIT
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_PDF
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_PHOTOS
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFlotante
import mx.nexara.mobile.nativeapp.util.DeviceLocation
import mx.nexara.mobile.nativeapp.util.JornadaGps
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

private const val KIND_ENTRY = "entry"
private const val KIND_EVIDENCE = "evidence"
private const val KIND_EXIT = "exit"

/** Foto de un campo en un momento (evidencia por campos). */
private const val KIND_CAMPO = "campo"

/** Clave del hueco de un campo: sirve para la miniatura recién tomada. */
private fun campoSlotKey(campoId: Long?, momento: String): String = "${campoId ?: 0L}:$momento"

/** Hoja PDF: el API guarda base64; más de esto no pasa en una red de campo. */
private const val MAX_PDF_BYTES = 15 * 1024 * 1024

/** Imagen adjunta, antes de comprimirla. El JPEG resultante cabe en el tope de 5 MB del API. */
private const val MAX_EVIDENCE_RAW_BYTES = 15 * 1024 * 1024
private const val MAX_EVIDENCE_JPEG_BYTES = 5 * 1024 * 1024

private const val MAX_EVIDENCE_PHOTOS = 12

/** Foto de evidencia en borrador: URL del servidor (corrección) o data URL recién tomada. */
private class DraftPhoto(
    val url: String,
    val geo: EvidencePhotoGeoRequest?,
    val thumb: Bitmap?,
)

/**
 * Captura de evidencias de quien ejecuta — paridad con
 * apps/web/components/ActivityEvidenceFlow.tsx:
 * entrada → fotos en sitio → hoja PDF (solo servicio) → formulario → salida.
 *
 * En corrección (`reviewStatus = REJECTED`) cada paso se manda a
 * `activity-evidence/:id/resubmit` con el mismo payload del paso original y el
 * API avanza al siguiente paso devuelto.
 *
 * **Evidencia por campos.** Si la actividad trae `campos`, las fotos en sitio
 * dejan de ser libres: cada campo («Cámara 1», «Rack») pide foto en los
 * momentos que marque el API — antes, en progreso, después — y la foto de
 * salida no se habilita hasta que no falte ninguna. La actividad sin campos se
 * captura exactamente igual que antes.
 */
@Composable
fun EvidenceCaptureFlow(
    activity: ActivityDto,
    onFlowChanged: () -> Unit = {},
    /** Quedó enviada a revisión: el estado de la actividad cambió y el encabezado debe decirlo. */
    onEnviada: () -> Unit = {},
    /**
     * Dock inferior del detalle (v2): si viene, el botón principal de cada paso
     * se publica ahí con [EvidenceDockAction] y no se repite dentro de la tarjeta.
     * Sin él, el flujo pinta sus botones como siempre.
     */
    dockHost: ((EvidenceDockAction?) -> Unit)? = null,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()

    var flow by remember(activity.id) { mutableStateOf<EvidenceFlowDto?>(null) }
    var loading by remember(activity.id) { mutableStateOf(true) }
    var loadError by remember(activity.id) { mutableStateOf<String?>(null) }
    var reloadKey by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var success by remember { mutableStateOf<String?>(null) }
    var successIcon by remember { mutableStateOf<ImageVector>(NxGlyph.DONE.icon) }

    // Al iniciar desde esta misma pestaña el paso avanza en el servidor: se vuelve a leer y no se ofrece «Empezar» otra vez.
    val sinIniciar = activity.estatus.startsWith("pendiente", ignoreCase = true)
    LaunchedEffect(activity.id, sinIniciar, reloadKey) {
        loading = true
        loadError = null
        try {
            flow = withContext(Dispatchers.IO) { repo.evidenceFlowOrNull(activity.id) }
        } catch (e: Exception) {
            loadError = e.toUserMessage("No se pudieron cargar tus evidencias")
        } finally {
            loading = false
        }
    }

    // Ya salió lo guardado sin señal: el aviso de «sin conexión» se quita y se lee lo que quedó en el servidor.
    // Con algo todavía en la cola se espera: el servidor iría un paso atrás de lo que la persona ya hizo.
    NxAlSalirLaCola { quedan ->
        if (quedan == 0 && success?.startsWith("Sin conexión") == true) {
            success = null
            reloadKey++
            onFlowChanged()
            // Pudo salir el último paso: el encabezado de la actividad también cambia de estado.
            onEnviada()
        }
    }

    val coreKind = flow?.activity?.coreKind ?: activity.coreKind
    // Comercial no es trabajo «en sitio»: su entrada y su salida se llaman inicio y conclusión.
    val comercial = CoreActivityRules.esComercial(coreKind)
    val fotosDeCampo = (flow?.activity?.evidencePhotoRequired ?: activity.evidencePhotoRequired ?: 4)
        .coerceAtLeast(1)
    val step = flow?.status ?: STEP_ENTRY
    val reviewStatus = flow?.reviewStatus
    val isCorrection = reviewStatus == "REJECTED"
    val locked = CoreActivityRules.isEvidenceLocked(step, reviewStatus)
    val rejected = CoreActivityRules.rejectedStepsList(flow?.rejectedSteps, flow?.rejectedStep)
    val steps = CoreActivityRules.evidenceStepsForKind(coreKind)
    val needsPdf = CoreActivityRules.requiresServiceSheetPdf(coreKind)

    // Evidencia por campos: vacío contra la API de hoy (el flujo no cambia).
    val campos = CoreActivityRules.camposOrdenados(flow?.campos)
    val porCampos = campos.isNotEmpty()
    /** Miniatura local del hueco recién tomado, mientras no se recarga el GET. */
    var camposThumbs by remember(activity.id) { mutableStateOf<Map<String, Bitmap>>(emptyMap()) }
    /** Campo y momento que se está fotografiando (`campoId to momento`). */
    var campoPendiente by remember(activity.id) { mutableStateOf<Pair<Long, String>?>(null) }

    var drafts by remember(activity.id) { mutableStateOf<List<DraftPhoto>>(emptyList()) }
    // De escritorio (Adam, 18-12-2026: «todo lo que sea en un escritorio debe poder adjuntar archivos… y en campo solo
    // fotos»): basta un archivo (PDF, Excel, Word) o una foto de lo hecho. En campo, las N fotos de siempre.
    val deEscritorio = flow?.deEscritorio == true && !porCampos
    var archivos by remember(activity.id) { mutableStateOf(0) }
    var pedirArchivo by remember(activity.id) { mutableStateOf(false) }
    LaunchedEffect(flow?.archivos) { flow?.archivos?.let { archivos = it } }
    val photoRequired = if (deEscritorio) 1 else fotosDeCampo
    /** De escritorio se empieza y se termina con un botón, sin foto ni GPS (auditoría 19-12, igual que la web). */
    val sinFotoDeEscritorio = deEscritorio && !isCorrection
    val hechas = drafts.size + if (deEscritorio) archivos else 0
    LaunchedEffect(flow?.id, flow?.status, flow?.evidencePhotos) {
        if (step != STEP_PHOTOS) return@LaunchedEffect
        val servidor = flow?.evidencePhotos.orEmpty()
        // Conserva fotos locales (data URL / cola offline) que el GET todavía no trae:
        // si solo pusiéramos la lista del servidor, al refrescar se perdían las que
        // siguen en cola y la gente tenía que volver a tomarlas.
        val localesPendientes = drafts.filter { local ->
            local.url.startsWith("data:", ignoreCase = true) &&
                servidor.none { it == local.url }
        }
        drafts = servidor.mapIndexed { i, url ->
            val geo = CoreActivityRules.geoAt(flow?.evidencePhotosGeo, i)
            val thumb = drafts.firstOrNull { it.url == url }?.thumb
            DraftPhoto(url = url, geo = geo?.toRequest(), thumb = thumb)
        } + localesPendientes
    }

    var formValues by remember(activity.id) { mutableStateOf<Map<String, String>>(emptyMap()) }
    LaunchedEffect(flow?.id, step, coreKind) {
        if (step == STEP_DATA) {
            formValues = CoreActivityRules.initialFormValues(
                coreKind,
                flow?.serviceSheetData,
                CoreActivityRules.camposFormulario(coreKind, flow?.formulario),
            )
        }
    }

    // Geocerca (radio alrededor del punto de inicio): la tarjeta la carga y aquí se usa para la foto de salida.
    var geocerca by remember(activity.id) { mutableStateOf<GeocercaDto?>(null) }
    LaunchedEffect(activity.id, flow?.status) {
        // Con la foto, no con la hora: el trabajo de escritorio empieza sin foto y no lleva seguimiento por GPS.
        val enCurso = !flow?.entryPhotoUrl.isNullOrBlank() && step != STEP_COMPLETED && !locked
        // Si la app se reinició con la actividad a medias, el seguimiento vuelve solo.
        if (enCurso && JornadaGps.actividadActual(context) != activity.id) {
            JornadaGps.iniciarActividad(context, activity.id)
        }
    }

    /**
     * Contrato B: empezar esta teniendo otra de más prioridad sin terminar no
     * bloquea; solo se le pregunta (una vez) si quiere decir por qué.
     */
    var avisoOrden by remember(activity.id) { mutableStateOf<String?>(null) }
    var preguntaOrden by remember(activity.id) { mutableStateOf(false) }
    var ordenResuelto by remember(activity.id) { mutableStateOf(false) }
    LaunchedEffect(activity.id, step, isCorrection) {
        if (step != STEP_ENTRY || isCorrection) {
            avisoOrden = null
            return@LaunchedEffect
        }
        val data = runCatching { withContext(Dispatchers.IO) { repo.myActivities() } }.getOrNull()
            ?: return@LaunchedEffect
        val abiertas = data.open.orEmpty()
        val pendientes = abiertas
            .filter { ActivityPriorityJump.esDelDiaOAntes(it.fechaInicio ?: it.fechaMaxima) }
            .map {
                ActivityPriorityJump.Pendiente(
                    id = it.id,
                    prioridad = it.prioridad,
                    iniciada = it.inicioRealAt != null || !it.evidenceStatus.isNullOrBlank(),
                    terminada = it.finRealAt != null || it.fechaFinalizacion != null,
                )
            }
        val mia = abiertas.firstOrNull { it.id == activity.id }
        val mayor = ActivityPriorityJump.mayorPendiente(
            actualId = activity.id,
            actualPrioridad = mia?.prioridad ?: activity.prioridad,
            otras = pendientes,
        )
        avisoOrden = mayor?.let { m ->
            ActivityPriorityJump.aviso(abiertas.firstOrNull { it.id == m.id }?.titulo, m.prioridad)
        }
    }

    /** Visor de las fotos del avance anterior. */
    var visor by remember { mutableStateOf<Pair<List<CoreActivityRules.EvidencePhoto>, Int>?>(null) }
    var cameraKind by remember { mutableStateOf<String?>(null) }
    var pending by remember { mutableStateOf<GeoPhoto?>(null) }
    var pendingKind by remember { mutableStateOf<String?>(null) }
    var pendingError by remember { mutableStateOf<String?>(null) }
    /** Fotos de la ráfaga que van en camino: la cámara sigue abierta y cuenta con ellas. */
    var fotosEnviando by remember { mutableIntStateOf(0) }
    val envioDeFotos = remember { Mutex() }

    fun correctionMessage(saved: EvidenceFlowDto): String = when {
        saved.status == STEP_COMPLETED -> "¡Corrección enviada! Tu evidencia será revisada nuevamente."
        !saved.status.isNullOrBlank() -> "Paso corregido. Siguiente: ${CoreActivityRules.stepLabel(saved.status, coreKind)}"
        else -> "Corrección enviada."
    }

    fun applySaved(saved: EvidenceFlowDto, message: String) {
        if (saved.status == null) {
            // El interceptor offline respondió «en cola»: no hay fila nueva que pintar.
            successIcon = Icons.Outlined.CloudOff
            success = "Sin conexión: se enviará solo en cuanto vuelva la red."
            // El paso avanza aunque no haya señal: lo encolado llega después, en orden.
            if (!isCorrection) flow = flow?.copy(status = CoreActivityRules.pasoSiguiente(step, coreKind))
            return
        }
        flow = CoreActivityRules.conLoDelGet(saved, flow)
        error = null
        successIcon = if (saved.status == STEP_COMPLETED) NxGlyph.APPROVED.icon else NxGlyph.DONE.icon
        success = message
        onFlowChanged()
        if (saved.status == STEP_COMPLETED) onEnviada()
    }

    suspend fun sendEntryOrExit(kind: String, photo: GeoPhoto, justificacionOrden: String? = null): Boolean {
        val lat = photo.latitude
        val lng = photo.longitude
        val sinFotoAqui = sinFotoDeEscritorio && photo.dataUrl.isEmpty()
        if ((lat == null || lng == null) && !sinFotoAqui) {
            pendingError = GPS_REQUIRED_MESSAGE
            return false
        }
        if (kind == KIND_EXIT && lat != null && lng != null) {
            val cerca = geocerca ?: runCatching { withContext(Dispatchers.IO) { repo.geocerca(activity.id) } }
                .getOrNull()
                ?.also { geocerca = it }
            if (cerca?.exigeMismaUbicacion == true) {
                val distancia = ActivityGeofence.distanciaAlInicio(cerca, lat, lng)
                if (distancia != null && distancia > (cerca.radioM ?: ActivityGeofence.radioM())) {
                    pendingError = ActivityGeofence.mensajeSalida(distancia, cerca.radioM ?: ActivityGeofence.radioM())
                    return false
                }
            }
        }
        busy = true
        pendingError = null
        return try {
            val stepKey = if (kind == KIND_ENTRY) STEP_ENTRY else STEP_EXIT
            val saved = withContext(Dispatchers.IO) {
                when {
                    isCorrection -> repo.resubmit(
                        activity.id,
                        stepKey,
                        ActivityEvidencePhotoStepRequest(
                            photoUrl = photo.dataUrl,
                            latitude = lat!!,
                            longitude = lng!!,
                            mockLocation = photo.mock,
                        ),
                    )
                    kind == KIND_ENTRY -> repo.entryPhoto(
                        activityId = activity.id,
                        photoUrl = photo.dataUrl,
                        lat = lat,
                        lng = lng,
                        justificacionOrden = justificacionOrden,
                        mockLocation = photo.mock,
                    )
                    else -> repo.exitPhoto(
                        activityId = activity.id,
                        photoUrl = photo.dataUrl,
                        lat = lat,
                        lng = lng,
                        mockLocation = photo.mock,
                    )
                }
            }
            val message = when {
                isCorrection -> correctionMessage(saved)
                sinFotoAqui && kind == KIND_ENTRY -> "Actividad empezada. Siguiente: adjunta el archivo de lo que hiciste o una foto."
                sinFotoAqui && saved.status == STEP_COMPLETED -> "¡Listo! Tu actividad quedó enviada a revisión."
                sinFotoAqui -> "Actividad terminada."
                kind == KIND_ENTRY ->
                    (if (comercial) "Inicio de actividad guardado." else "Foto de entrada guardada.") +
                        if (deEscritorio) " Siguiente: adjunta el archivo de lo que hiciste o una foto." else " Siguiente: toma $photoRequired fotos de evidencia."
                saved.status == STEP_COMPLETED -> "¡Listo! Tus evidencias quedaron enviadas a revisión."
                else -> if (comercial) "Conclusión de actividad guardada." else "Foto de salida guardada."
            }
            applySaved(saved, message)
            if (saved.status != null) {
                // Seguimiento de ubicación mientras dura la actividad (se ve en la notificación permanente).
                if (kind == KIND_ENTRY) {
                    if (!sinFotoAqui) JornadaGps.iniciarActividad(context, activity.id)
                } else {
                    JornadaGps.terminarActividad(context)
                }
            }
            true
        } catch (e: Exception) {
            pendingError = e.toUserMessage("No se pudo guardar la foto")
            false
        } finally {
            busy = false
        }
    }

    /** Escritorio: «Empezar» o «Terminar» sin foto ni GPS; la API acepta photoUrl vacío solo en estos tipos. */
    fun sinFotoDeEscritorioFoto(): GeoPhoto = GeoPhoto(
        dataUrl = "",
        preview = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888),
        latitude = null,
        longitude = null,
        capturedAt = java.time.Instant.now().toString(),
    )
    var escritorioPorOrden by remember(activity.id) { mutableStateOf(false) }
    fun empezarOTerminarSinFoto(kind: String) {
        if (busy) return
        success = null
        error = null
        if (kind == KIND_ENTRY && avisoOrden != null && !ordenResuelto) {
            // Hay otra de más prioridad sin empezar: se pregunta igual que con foto.
            escritorioPorOrden = true
            preguntaOrden = true
            return
        }
        scope.launch {
            if (!sendEntryOrExit(kind, sinFotoDeEscritorioFoto())) {
                error = pendingError
                pendingError = null
            }
        }
    }

    /**
     * Evidencia por campos: una foto del campo en un momento. El API responde
     * con la lista completa de campos y esa reemplaza la local (el resto del
     * flujo no cambia). Sin conexión (`null`) el hueco se marca igual para que
     * la persona no vuelva a tomar la misma foto.
     */
    suspend fun sendCampoFoto(campoId: Long, momento: String, photo: GeoPhoto): Boolean {
        busy = true
        pendingError = null
        return try {
            val guardado = withContext(Dispatchers.IO) {
                repo.campoFoto(
                    activityId = activity.id,
                    campoId = campoId,
                    momento = momento,
                    photoUrl = photo.dataUrl,
                    lat = photo.latitude,
                    lng = photo.longitude,
                    capturedAt = photo.capturedAt,
                )
            }
            val actualizados = CoreActivityRules.camposTrasFoto(
                previos = flow?.campos,
                respuesta = guardado,
                campoId = campoId,
                momento = momento,
                urlLocal = photo.dataUrl,
            )
            flow = flow?.copy(campos = actualizados)
            thumbnailOf(photo.preview)?.let { thumb ->
                camposThumbs = camposThumbs + (campoSlotKey(campoId, momento) to thumb)
            }
            error = null
            if (guardado == null) {
                successIcon = Icons.Outlined.CloudOff
                success = "Sin conexión: la foto se enviará sola en cuanto vuelva la red."
            } else {
                successIcon = NxGlyph.PHOTO.icon
                success = "Foto guardada · " + CoreActivityRules.momentoLabel(momento)
            }
            onFlowChanged()
            // Al completarse los campos el API puede haber avanzado el paso solo.
            if (CoreActivityRules.camposListos(actualizados)) reloadKey++
            true
        } catch (e: Exception) {
            pendingError = e.toUserMessage("No se pudo guardar la foto del campo")
            false
        } finally {
            busy = false
        }
    }

    /**
     * Foto de evidencia libre («fotos en sitio», sin campos): se manda de inmediato, igual que
     * [sendCampoFoto]. Antes se acumulaba solo en `drafts` (memoria) y se perdía si la persona
     * salía de la pantalla o la app moría en segundo plano antes de tocar «enviar».
     */
    suspend fun sendEvidencePhoto(photo: GeoPhoto): Boolean {
        busy = true
        pendingError = null
        return try {
            val geo = if (photo.latitude != null && photo.longitude != null) {
                EvidencePhotoGeoRequest(photo.latitude, photo.longitude, photo.capturedAt)
            } else {
                null
            }
            val saved = withContext(Dispatchers.IO) {
                repo.addEvidencePhotoDraft(
                    activityId = activity.id,
                    photoUrl = photo.dataUrl,
                    lat = photo.latitude,
                    lng = photo.longitude,
                    capturedAt = photo.capturedAt,
                )
            }
            if (saved.status == null) {
                // El interceptor offline respondió «en cola»: la foto no está en el GET todavía,
                // pero sí sobrevive un reinicio de la app (queda en la cola persistida en disco).
                drafts = drafts + DraftPhoto(photo.dataUrl, geo, thumbnailOf(photo.preview))
                successIcon = Icons.Outlined.CloudOff
                success = "Sin conexión: se enviará sola en cuanto vuelva la red."
            } else {
                // La url que vuelve es la del archivo ya guardado, no el data URL que se mandó:
                // la miniatura de las fotos que ya estaban se conserva emparejando por url (los
                // índices se recorren si alguien quitó una a medio camino); la nueva usa la vista
                // previa que se acaba de tomar.
                val previas = drafts
                drafts = saved.evidencePhotos.orEmpty().mapIndexed { i, url ->
                    val g = CoreActivityRules.geoAt(saved.evidencePhotosGeo, i)
                    val thumb = previas.firstOrNull { it.url == url }?.thumb ?: thumbnailOf(photo.preview)
                    DraftPhoto(url = url, geo = g?.toRequest(), thumb = thumb)
                }
                successIcon = NxGlyph.PHOTO.icon
                success = "Foto agregada (${drafts.size} de $photoRequired)"
            }
            error = null
            true
        } catch (e: Exception) {
            pendingError = e.toUserMessage("No se pudo guardar la foto")
            false
        } finally {
            busy = false
        }
    }

    /** Quita la foto de un campo: el hueco queda pendiente otra vez. */
    fun quitarCampoFoto(campoId: Long, momento: String) {
        scope.launch {
            busy = true
            error = null
            success = null
            try {
                val campos = withContext(Dispatchers.IO) { repo.quitarCampoFoto(activity.id, campoId, momento) }
                flow = flow?.copy(campos = campos)
                camposThumbs = camposThumbs - campoSlotKey(campoId, momento)
                onFlowChanged()
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo quitar la foto")
            } finally {
                busy = false
            }
        }
    }

    /** Quita una foto en borrador — ya viajó al servidor, hay que avisarle también. */
    fun removeDraftPhoto(index: Int) {
        scope.launch {
            busy = true
            error = null
            try {
                val previas = drafts
                val saved = withContext(Dispatchers.IO) { repo.removeEvidencePhoto(activity.id, index) }
                drafts = if (saved.status != null) {
                    saved.evidencePhotos.orEmpty().mapIndexed { i, url ->
                        val g = CoreActivityRules.geoAt(saved.evidencePhotosGeo, i)
                        DraftPhoto(url = url, geo = g?.toRequest(), thumb = previas.firstOrNull { it.url == url }?.thumb)
                    }
                } else {
                    previas.filterIndexed { i, _ -> i != index }
                }
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo quitar la foto")
            } finally {
                busy = false
            }
        }
    }

    fun savePhotos() {
        // Con campos las fotos ya viajaron una por una: aquí solo se avanza el paso.
        // Se cuenta aquí, no con `hechas`: en ráfaga este cierre nació antes de la última foto y la daba por faltante.
        if (!porCampos && drafts.size + (if (deEscritorio) archivos else 0) < photoRequired) {
            error = if (deEscritorio) {
                "Adjunta lo que hiciste: plano o documento (PDF, Excel, Word) o una imagen."
            } else {
                "Se requieren al menos $photoRequired fotos (tienes ${drafts.size})"
            }
            return
        }
        scope.launch {
            busy = true
            error = null
            try {
                // Con campos se manda la lista vacía: el API ya las tiene por campo, y
                // reenviarlas las guardaba otra vez como fotos libres (salían dobles en el ZIP).
                val urls = if (porCampos) emptyList() else drafts.map { it.url }
                val geo: List<EvidencePhotoGeoRequest?> =
                    if (porCampos) List(urls.size) { null } else drafts.map { it.geo }
                val saved = withContext(Dispatchers.IO) {
                    if (isCorrection) {
                        repo.resubmit(activity.id, STEP_PHOTOS, EvidencePhotosWithGeoRequest(urls, geo))
                    } else {
                        repo.evidencePhotos(activity.id, urls, geo)
                    }
                }
                applySaved(
                    saved,
                    when {
                        isCorrection -> correctionMessage(saved)
                        needsPdf -> "Evidencias guardadas. Siguiente: carga la hoja de servicio (PDF)."
                        else -> "Evidencias guardadas. Siguiente: completa el formulario."
                    },
                )
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudieron guardar las evidencias")
            } finally {
                busy = false
            }
        }
    }

    /**
     * Ráfaga: cada foto se guarda sola y la cámara sigue abierta hasta juntar las que pide el paso,
     * y entonces avanza. De 3 toques por foto y uno por el paso a uno por foto.
     */
    fun tomarEnRafaga(photo: GeoPhoto) {
        val avanzar = drafts.size + fotosEnviando < photoRequired
        fotosEnviando += 1
        if (drafts.size + fotosEnviando >= photoRequired) cameraKind = null
        scope.launch {
            val ok = envioDeFotos.withLock { sendEvidencePhoto(photo) }
            fotosEnviando -= 1
            if (!ok) {
                error = pendingError ?: "No se guardó una foto: tómala otra vez."
                pendingError = null
            } else if (avanzar && fotosEnviando == 0 && drafts.size >= photoRequired) {
                savePhotos()
            }
        }
    }

    /** Se le olvidó una foto o la quiere repetir: nada se borra. */
    fun regresarAFotos() {
        scope.launch {
            busy = true
            error = null
            try {
                val saved = withContext(Dispatchers.IO) { repo.volverPaso(activity.id, STEP_PHOTOS) }
                applySaved(saved, "Regresaste a las fotos. Lo que ya tenías sigue guardado.")
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo regresar a las fotos")
            } finally {
                busy = false
            }
        }
    }

    fun saveForm() {
        val fields = CoreActivityRules.camposFormulario(coreKind, flow?.formulario)
        val porTipo = !flow?.formulario.isNullOrEmpty()
        val missing = fields.filter { it.required && formValues[it.key].isNullOrBlank() }
        if (missing.isNotEmpty()) {
            error = "Falta llenar: ${missing.joinToString(", ") { it.label }}"
            return
        }
        val payload = CoreActivityRules.cuerpoFormulario(fields, formValues, porTipo)
        scope.launch {
            busy = true
            error = null
            try {
                val saved = withContext(Dispatchers.IO) {
                    if (isCorrection) {
                        repo.resubmit(activity.id, STEP_DATA, EvidenceFormDataWrapper(payload))
                    } else {
                        repo.serviceSheetData(activity.id, payload)
                    }
                }
                applySaved(
                    saved,
                    if (isCorrection) correctionMessage(saved)
                    else if (sinFotoDeEscritorio) "Formulario guardado. Siguiente: termina la actividad."
                    else if (comercial) "Formulario guardado. Siguiente: conclusión de actividad."
                    else "Formulario guardado. Siguiente: toma la foto de salida.",
                )
                // Formulario y foto final son un solo toque: al guardar, abre la cámara. De escritorio no hay foto: sigue «Terminar».
                if (!isCorrection && !sinFotoDeEscritorio && CoreActivityRules.camposBloqueoSalida(campos) == null) cameraKind = KIND_EXIT
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo guardar el formulario")
            } finally {
                busy = false
            }
        }
    }

    val pdfPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            error = null
            try {
                val dataUrl = withContext(Dispatchers.IO) { readPdfAsDataUrl(context, uri) }
                val saved = withContext(Dispatchers.IO) {
                    if (isCorrection) {
                        repo.resubmit(activity.id, STEP_PDF, ActivityEvidencePdfStepRequest(dataUrl))
                    } else {
                        repo.serviceSheetPdf(activity.id, dataUrl)
                    }
                }
                applySaved(
                    saved,
                    if (isCorrection) correctionMessage(saved)
                    else "PDF guardado. Siguiente: completa el formulario.",
                )
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo cargar el PDF")
            } finally {
                busy = false
            }
        }
    }

    // Galería / explorador solo para evidencias y fotos de campo. Entrada y salida no lo usan.
    val attachKindRef = remember { mutableStateOf<String?>(null) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        val kind = attachKindRef.value
        attachKindRef.value = null
        if (uri == null) {
            if (kind == KIND_CAMPO) campoPendiente = null
            return@rememberLauncherForActivityResult
        }
        if (kind != KIND_EVIDENCE && kind != KIND_CAMPO) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            error = null
            try {
                val decoded = withContext(Dispatchers.IO) { evidencePhotoFromUri(context, uri) }
                val geo = if (DeviceLocation.hasPermission(context)) {
                    withTimeoutOrNull(2_500) { DeviceLocation.current(context, highAccuracy = false) }
                } else {
                    null
                }
                val usable = geo?.takeUnless { it.lat == 0.0 && it.lng == 0.0 }
                pending = GeoPhoto(
                    dataUrl = decoded.dataUrl,
                    preview = decoded.preview,
                    latitude = usable?.lat,
                    longitude = usable?.lng,
                    capturedAt = decoded.capturedAt,
                    mock = usable?.mock == true,
                    accuracyM = usable?.accuracyM,
                )
                pendingKind = kind
                pendingError = null
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo adjuntar la imagen")
                if (kind == KIND_CAMPO) campoPendiente = null
            } finally {
                busy = false
            }
        }
    }

    fun abrirAdjunto(kind: String) {
        success = null
        error = null
        attachKindRef.value = kind
        imagePicker.launch("image/*")
    }

    // ── Dock inferior (v2): el mismo botón de cada paso, al alcance del pulgar ──
    // Lo pidió «Terminar actividad» o «Iniciar»: abre la cámara del paso en cuanto se sabe cuál es.
    LaunchedEffect(flow?.status, loading) {
        if (flow == null || loading || !EvidenciaApertura.tomar(activity.id) || locked) return@LaunchedEffect
        when {
            // De escritorio, «Iniciar» ya fue el toque: pedir además «Empezar» era iniciar dos veces.
            sinFotoDeEscritorio && step == STEP_ENTRY -> empezarOTerminarSinFoto(KIND_ENTRY)
            sinFotoDeEscritorio && step == STEP_EXIT -> Unit
            step == STEP_ENTRY -> cameraKind = KIND_ENTRY
            step == STEP_PHOTOS && !porCampos && !deEscritorio && flow?.evidencePhotos.orEmpty().size < photoRequired ->
                cameraKind = KIND_EVIDENCE
            step == STEP_EXIT && CoreActivityRules.camposBloqueoSalida(campos) == null -> cameraKind = KIND_EXIT
        }
    }

    if (dockHost != null) {
        val bloqueoSalida = CoreActivityRules.camposBloqueoSalida(campos)
        val dockAction: EvidenceDockAction? = when {
            loading && flow == null -> null
            loadError != null && flow == null -> null
            step == STEP_COMPLETED || locked -> null
            sinFotoDeEscritorio && step == STEP_ENTRY -> EvidenceDockAction(
                label = if (busy) "Empezando…" else "Empezar",
                enabled = !busy,
                icon = null,
                hint = "Es trabajo de escritorio: no hace falta foto ni ubicación.",
                onPrimary = { empezarOTerminarSinFoto(KIND_ENTRY) },
            )
            sinFotoDeEscritorio && step == STEP_EXIT -> EvidenceDockAction(
                label = if (busy) "Terminando…" else "Terminar",
                enabled = !busy && bloqueoSalida == null,
                icon = null,
                hint = bloqueoSalida ?: "Con esto mandas la actividad a revisión. No hace falta foto.",
                onPrimary = { empezarOTerminarSinFoto(KIND_EXIT) },
                secondaryLabel = "Regresar a evidencia",
                onSecondary = { regresarAFotos() },
            )
            step == STEP_ENTRY -> EvidenceDockAction(
                label = if (comercial) "Tomar foto de inicio" else "Tomar foto de entrada",
                enabled = !busy,
                icon = NxGlyph.PHOTO.icon,
                hint = if (comercial) "Se guarda con tu ubicación GPS." else "Tómala al llegar al sitio; se guarda con tu ubicación GPS.",
                onPrimary = {
                    success = null
                    error = null
                    cameraKind = KIND_ENTRY
                },
            )
            step == STEP_PHOTOS && porCampos -> EvidenceDockAction(
                label = if (busy) "Guardando…" else "Siguiente paso",
                enabled = !busy,
                icon = null,
                hint = bloqueoSalida ?: "Ya documentaste todos los campos.",
                onPrimary = { savePhotos() },
            )
            // En la computadora la evidencia es el archivo: ese es el botón principal y la foto, el segundo.
            step == STEP_PHOTOS && deEscritorio && hechas < photoRequired -> EvidenceDockAction(
                label = ActividadAdjuntosRules.BOTON,
                enabled = !busy,
                icon = Icons.Outlined.AttachFile,
                hint = "Adjunta el archivo de lo que hiciste o toma una foto.",
                onPrimary = {
                    success = null
                    error = null
                    pedirArchivo = true
                },
                secondaryLabel = "Tomar foto",
                secondaryIcon = NxGlyph.PHOTO.icon,
                onSecondary = {
                    success = null
                    error = null
                    cameraKind = KIND_EVIDENCE
                },
            )
            step == STEP_PHOTOS && hechas < photoRequired -> EvidenceDockAction(
                label = "Tomar foto · ${drafts.size} de $photoRequired",
                enabled = !busy && drafts.size < MAX_EVIDENCE_PHOTOS,
                icon = NxGlyph.PHOTO.icon,
                hint = (photoRequired - drafts.size).let { if (it == 1) "Falta 1 foto para seguir." else "Faltan $it fotos para seguir." },
                onPrimary = {
                    success = null
                    error = null
                    cameraKind = KIND_EVIDENCE
                },
                secondaryLabel = "Adjuntar",
                onSecondary = { abrirAdjunto(KIND_EVIDENCE) },
            )
            step == STEP_PHOTOS -> EvidenceDockAction(
                label = if (busy) "Guardando…" else if (deEscritorio) "Siguiente paso" else "Siguiente paso · ${drafts.size} de $photoRequired",
                enabled = !busy,
                icon = null,
                hint = if (deEscritorio) "Ya está tu evidencia; puedes agregar más antes de seguir." else "Ya tienes las fotos y puedes tomar más antes de seguir.",
                onPrimary = { savePhotos() },
                secondaryLabel = "Tomar otra",
                secondaryIcon = NxGlyph.PHOTO.icon,
                onSecondary = if (drafts.size < MAX_EVIDENCE_PHOTOS) {
                    {
                        success = null
                        error = null
                        cameraKind = KIND_EVIDENCE
                    }
                } else {
                    null
                },
            )
            step == STEP_PDF -> EvidenceDockAction(
                label = if (busy) "Subiendo…" else "Seleccionar PDF",
                enabled = !busy,
                icon = if (busy) null else NxGlyph.PROCEDURE.icon,
                hint = "Carga solo el PDF de la hoja de servicio firmada.",
                onPrimary = {
                    success = null
                    error = null
                    pdfPicker.launch(arrayOf("application/pdf"))
                },
                secondaryLabel = if (isCorrection) null else "Regresar a fotos",
                onSecondary = if (isCorrection) null else ({ regresarAFotos() }),
            )
            step == STEP_DATA -> EvidenceDockAction(
                label = when {
                    busy -> "Guardando…"
                    isCorrection || sinFotoDeEscritorio -> "Guardar formulario"
                    comercial -> "Tomar foto de conclusión"
                    else -> "Tomar foto de salida"
                },
                enabled = !busy,
                icon = if (isCorrection || sinFotoDeEscritorio) null else NxGlyph.PHOTO.icon,
                hint = when {
                    isCorrection -> "Completa los datos de esta actividad y guarda."
                    sinFotoDeEscritorio -> "Completa los datos; después solo te falta «Terminar»."
                    else -> "Completa los datos y toma la foto final."
                },
                onPrimary = { saveForm() },
                secondaryLabel = if (isCorrection) null else if (sinFotoDeEscritorio) "Regresar a evidencia" else "Regresar a fotos",
                onSecondary = if (isCorrection) null else ({ regresarAFotos() }),
            )
            step == STEP_EXIT -> EvidenceDockAction(
                label = if (comercial) "Tomar foto de conclusión" else "Tomar foto de salida",
                enabled = !busy && bloqueoSalida == null,
                icon = NxGlyph.PHOTO.icon,
                hint = bloqueoSalida ?: "Con esta foto mandas la actividad a revisión.",
                onPrimary = {
                    success = null
                    error = null
                    cameraKind = KIND_EXIT
                },
                secondaryLabel = if (isCorrection) null else "Regresar a fotos",
                onSecondary = if (isCorrection) null else ({ regresarAFotos() }),
            )
            else -> null
        }
        // El detalle solo vuelve a pintar el dock cuando cambia lo que se ve
        // (`sameLook`, para no entrar en un bucle de recomposición). Por eso lo
        // publicado llama siempre al cierre MÁS NUEVO: nunca a uno con datos viejos.
        val primarioActual = rememberUpdatedState(dockAction?.onPrimary)
        val secundarioActual = rememberUpdatedState(dockAction?.onSecondary)
        val publicada = dockAction?.let { a ->
            EvidenceDockAction(
                label = a.label,
                enabled = a.enabled,
                icon = a.icon,
                hint = a.hint,
                onPrimary = { primarioActual.value?.invoke() },
                secondaryLabel = a.secondaryLabel,
                secondaryIcon = a.secondaryIcon,
                onSecondary = if (a.onSecondary != null) {
                    { secundarioActual.value?.invoke() }
                } else {
                    null
                },
                error = error,
            )
        }
        SideEffect { dockHost(publicada) }
        DisposableEffect(dockHost) { onDispose { dockHost(null) } }
    }

    Column(Modifier.fillMaxWidth()) {
        if (loading && flow == null) {
            NxSkeletonList(itemCount = 2, itemHeight = 96.dp)
            return@Column
        }
        if (loadError != null && flow == null) {
            Text(loadError!!, color = NxColors.DangerText, fontSize = 13.sp)
            NxSecondaryButton(text = "Reintentar", onClick = { reloadKey++ })
            return@Column
        }

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            val general = flow?.activity?.indicaciones ?: activity.indicaciones
            if (!general.isNullOrBlank()) SoftNote(title = "Indicaciones generales", text = general)
            val paraTi = flow?.assigneeIndicaciones
            if (!paraTi.isNullOrBlank()) SoftNote(title = "Indicaciones para ti", text = paraTi)

            // Te la pasaron: lo que dejó quien la tenía, solo lectura, antes de tus pasos.
            flow?.avancesAnteriores.orEmpty().forEach { av ->
                AvanceAnteriorCard(
                    av = av,
                    coreKind = coreKind,
                    onOpenVisor = { fotos, index -> if (index in fotos.indices) visor = fotos to index },
                )
            }

            if (isCorrection && (rejected.isNotEmpty() || !flow?.reviewNotes.isNullOrBlank())) {
                CorrectionBanner(rejected = rejected, steps = steps, notes = flow?.reviewNotes, coreKind = coreKind)
            }

            if (porCampos) {
                CamposEvidenciaCard(
                    campos = campos,
                    thumbs = camposThumbs,
                    enabled = !busy && !locked && step != STEP_COMPLETED,
                    onTomar = { campoId, momento ->
                        success = null
                        error = null
                        campoPendiente = campoId to momento
                        cameraKind = KIND_CAMPO
                    },
                    onAdjuntar = { campoId, momento ->
                        campoPendiente = campoId to momento
                        abrirAdjunto(KIND_CAMPO)
                    },
                    onQuitar = ::quitarCampoFoto,
                )
            }

            if (!flow?.entryPhotoUrl.isNullOrBlank()) {
                GeocercaActividadCard(
                    activityId = activity.id,
                    refreshKey = reloadKey + (flow?.status?.hashCode() ?: 0),
                    onEstado = { geocerca = it },
                )
            }

            success?.let {
                NxIconText(
                    text = it,
                    icon = successIcon,
                    fontSize = 13.sp,
                    color = nxTinta(CoreActivityRules.VERDE),
                    fontWeight = FontWeight.SemiBold,
                )
            }
            // Con el dock puesto el aviso va ahí, junto al botón: no se dice dos veces.
            error?.takeIf { dockHost == null || step == STEP_COMPLETED || locked }?.let {
                NxIconText(text = it, icon = Icons.Outlined.ErrorOutline, fontSize = 13.sp, color = NxColors.DangerText)
            }

            val terminada = step == STEP_COMPLETED || locked
            if (terminada) CompletedCard(locked = locked, reviewStatus = reviewStatus)
            // El dock ya dice qué hacer: con él, la ayuda del paso no se repite aquí.
            fun ayuda(texto: String): String? = texto.takeIf { dockHost == null }

            // Los pasos en una sola lista, igual que en iPhone: hecho, el de ahora (con lo que pide) y los que siguen.
            ListaDePasos(
                steps = steps,
                actual = step.takeUnless { terminada },
                hecho = { pasoHecho(it, flow) },
                porCorregir = { isCorrection && it in rejected },
                titulo = { s ->
                    when {
                        sinFotoDeEscritorio && s == STEP_ENTRY -> "Empezar"
                        sinFotoDeEscritorio && s == STEP_EXIT -> "Terminar"
                        s == STEP_PHOTOS && porCampos -> "Fotos por campo"
                        s == STEP_PHOTOS && deEscritorio -> "Evidencia de lo que hiciste"
                        s == STEP_PHOTOS && s == step && !terminada -> "Fotos en sitio · ${drafts.size} de $photoRequired"
                        else -> CoreActivityRules.stepLabel(s, coreKind)
                    }
                },
            ) {
            when {
                sinFotoDeEscritorio && step == STEP_ENTRY -> StepCard(
                    description = ayuda("Es trabajo de escritorio: toca «Empezar» cuando comiences. No hace falta foto."),
                ) {
                    if (dockHost == null) {
                        PrimaryAction(if (busy) "Empezando…" else "Empezar", enabled = !busy) {
                            empezarOTerminarSinFoto(KIND_ENTRY)
                        }
                    }
                }

                sinFotoDeEscritorio && step == STEP_EXIT -> StepCard(
                    description = ayuda("Toca «Terminar» cuando acabes. No hace falta foto."),
                ) {
                    val bloqueoCampos = CoreActivityRules.camposBloqueoSalida(campos)
                    if (dockHost == null) {
                        PrimaryAction(if (busy) "Terminando…" else "Terminar", enabled = !busy && bloqueoCampos == null) {
                            empezarOTerminarSinFoto(KIND_EXIT)
                        }
                    }
                    bloqueoCampos?.let {
                        SoftNote(text = it, color = CoreActivityRules.NARANJA, icon = Icons.Outlined.WarningAmber)
                    }
                }

                step == STEP_ENTRY -> StepCard(
                    description = ayuda(
                        if (comercial) {
                        "Tómala al iniciar la actividad, con tu ubicación GPS obligatoria."
                    } else {
                        "Tómala al llegar al sitio, con tu ubicación GPS obligatoria."
                    },
                    ),
                ) {
                    if (dockHost == null) {
                        PrimaryAction(
                            if (comercial) "Tomar foto de inicio" else "Tomar foto de entrada",
                            icon = NxGlyph.PHOTO.icon,
                            enabled = !busy,
                        ) {
                            success = null
                            error = null
                            cameraKind = KIND_ENTRY
                        }
                    }
                }

                // Con campos las fotos en sitio ya no son libres: van arriba, por campo.
                step == STEP_PHOTOS && porCampos -> StepCard(
                    description = "Toma o adjunta las fotos de cada campo en la lista de arriba " +
                        "(${CoreActivityRules.camposResumen(campos)}), y las de «Después» puedes dejarlas para cuando termines.",
                ) {
                    if (dockHost == null) {
                        PrimaryAction(if (busy) "Guardando…" else "Siguiente paso", enabled = !busy) {
                            savePhotos()
                        }
                    }
                }

                step == STEP_PHOTOS -> StepCard(
                    // De escritorio lo dicen la tarjeta del archivo y el pie de los botones: aquí salía por tercera vez.
                    description = if (deEscritorio) {
                        null
                    } else {
                        "Toma o adjunta al menos $photoRequired fotos del trabajo, con o sin GPS."
                    },
                ) {
                    if (deEscritorio) {
                        ActividadAdjuntosSection(
                            activityId = activity.id,
                            comoEvidencia = true,
                            onCuantos = { archivos = it },
                            sinBoton = dockHost != null && hechas < photoRequired,
                            pedirArchivo = pedirArchivo,
                            onPedido = { pedirArchivo = false },
                        )
                    }
                    DraftGrid(
                        drafts = drafts,
                        enabled = !busy,
                        onRemove = { index -> removeDraftPhoto(index) },
                    )
                    // Con el pie a la vista, «Tomar foto» y «Adjuntar» ya están abajo: aquí solo queda lo que el pie deja de ofrecer.
                    if (dockHost != null && deEscritorio && hechas < photoRequired) {
                        // En oficina el pie ya trae «Adjuntar archivo» y «Tomar foto»: la foto guardada va como enlace, no como tercer botón.
                        TextButton(onClick = { abrirAdjunto(KIND_EVIDENCE) }, enabled = !busy && drafts.size < MAX_EVIDENCE_PHOTOS) {
                            Text("Elegir una foto guardada")
                        }
                    } else if (dockHost != null && hechas >= photoRequired) {
                        NxSecondaryButton(
                            text = if (deEscritorio) "Adjuntar foto" else "Adjuntar",
                            onClick = { abrirAdjunto(KIND_EVIDENCE) },
                            enabled = !busy && drafts.size < MAX_EVIDENCE_PHOTOS,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (dockHost == null) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSecondaryButton(
                            text = "Tomar foto",
                            onClick = {
                                success = null
                                error = null
                                cameraKind = KIND_EVIDENCE
                            },
                            enabled = !busy && drafts.size < MAX_EVIDENCE_PHOTOS,
                            icon = NxGlyph.PHOTO.icon,
                            modifier = Modifier.weight(1f),
                        )
                        NxSecondaryButton(
                            text = "Adjuntar",
                            onClick = { abrirAdjunto(KIND_EVIDENCE) },
                            enabled = !busy && drafts.size < MAX_EVIDENCE_PHOTOS,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (dockHost == null) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NxPrimaryButton(
                                text = if (busy) "Guardando…" else "Siguiente paso",
                                onClick = { savePhotos() },
                                enabled = !busy && hechas >= photoRequired,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                    // Con el pie a la vista, él dice cuántas faltan.
                    if (dockHost == null && !deEscritorio && drafts.size < photoRequired) {
                        Text(
                            if (photoRequired - drafts.size == 1) "Falta 1 foto." else "Faltan ${photoRequired - drafts.size} fotos.",
                            fontSize = 13.sp,
                            color = NxColors.Muted,
                        )
                    }
                }

                step == STEP_PDF -> StepCard(
                    description = ayuda("Carga solo el PDF de la hoja de servicio firmada."),
                ) {
                    if (dockHost == null) {
                        PrimaryAction(
                            if (busy) "Subiendo…" else "Seleccionar PDF",
                            icon = if (busy) null else NxGlyph.PROCEDURE.icon,
                            enabled = !busy,
                        ) {
                            success = null
                            error = null
                            pdfPicker.launch(arrayOf("application/pdf"))
                        }
                    }
                    flow?.serviceSheetPdfUrl?.takeIf { it.isNotBlank() }?.let { url ->
                        ProtectedPdfButton(url = url, label = "Ver PDF cargado")
                    }
                }

                step == STEP_DATA -> StepCard(
                    description = ayuda("Completa los datos de esta actividad."),
                ) {
                    val porTipo = !flow?.formulario.isNullOrEmpty()
                    CoreActivityRules.camposFormulario(coreKind, flow?.formulario).forEach { field ->
                        OutlinedTextField(
                            value = formValues[field.key].orEmpty(),
                            onValueChange = { value -> formValues = formValues + (field.key to value) },
                            label = { Text(if (porTipo && field.required) "${field.label} *" else field.label) },
                            placeholder = field.ejemplo?.let { e -> { Text(e) } },
                            singleLine = !field.multiline,
                            minLines = if (field.multiline) 3 else 1,
                            enabled = !busy,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (dockHost == null) {
                        PrimaryAction(
                            when {
                                busy -> "Guardando…"
                                isCorrection -> "Siguiente paso"
                                sinFotoDeEscritorio -> "Guardar formulario"
                                comercial -> "Tomar foto de conclusión"
                                else -> "Tomar foto de salida"
                            },
                            enabled = !busy,
                        ) {
                            saveForm()
                        }
                    }
                }

                step == STEP_EXIT -> StepCard(
                    description = ayuda(
                        if (comercial) {
                        "Tómala al concluir la actividad, con tu ubicación GPS obligatoria y sin tener que ser donde iniciaste."
                    } else {
                        "Tómala en el sitio al terminar, con tu ubicación GPS obligatoria para cerrar."
                    },
                    ),
                ) {
                    // Con campos no se cierra hasta que no falte ninguna foto obligatoria.
                    val bloqueoCampos = CoreActivityRules.camposBloqueoSalida(campos)
                    if (dockHost == null) {
                        PrimaryAction(
                            if (comercial) "Tomar foto de conclusión" else "Tomar foto de salida",
                            icon = NxGlyph.PHOTO.icon,
                            enabled = !busy && bloqueoCampos == null,
                        ) {
                            success = null
                            error = null
                            cameraKind = KIND_EXIT
                        }
                    }
                    bloqueoCampos?.let {
                        SoftNote(
                            text = it,
                            color = CoreActivityRules.NARANJA,
                            icon = Icons.Outlined.WarningAmber,
                        )
                    }
                }
            }
            }

            if (dockHost == null && !locked && CoreActivityRules.puedeRegresarAFotos(step, isCorrection)) {
                TextButton(onClick = { regresarAFotos() }, enabled = !busy, modifier = Modifier.heightIn(min = 48.dp)) {
                    Text("Regresar a fotos", color = if (busy) NxColors.Muted else NxColors.BrandDark)
                }
            }
        }
    }

    visor?.let { (fotos, index) ->
        EvidencePhotoViewer(fotos = fotos, startIndex = index, onClose = { visor = null })
    }

    /** «Cámara 1 · Antes» — lo que se está fotografiando ahora mismo. */
    val campoTitulo = campoPendiente?.let { (campoId, momento) ->
        val campo = campos.firstOrNull { it.id == campoId }
        val nombre = campo?.let { CoreActivityRules.campoNombre(it) } ?: "Campo"
        "$nombre · ${CoreActivityRules.momentoLabel(momento)}"
    }

    cameraKind?.let { kind ->
        LiveCameraCaptureDialog(
            title = when (kind) {
                KIND_ENTRY -> CoreActivityRules.stepLabel(STEP_ENTRY, coreKind)
                KIND_EXIT -> CoreActivityRules.stepLabel(STEP_EXIT, coreKind)
                KIND_CAMPO -> campoTitulo ?: "Foto del campo"
                else -> "Foto de evidencia ${drafts.size + fotosEnviando + 1} de $photoRequired"
            },
            // El campo se fotografía donde esté; la ubicación viaja si la hay.
            requireLocation = kind == KIND_ENTRY || kind == KIND_EXIT,
            // Las de evidencia se toman de corrido: cada toque guarda una y la cámara sigue abierta.
            subtitle = if (kind == KIND_EVIDENCE) {
                "Toca «Tomar foto» por cada una. Se guardan solas."
            } else {
                "Acomódate o encuadra bien y toca «Tomar foto»."
            },
            onCaptured = { photo ->
                if (kind == KIND_EVIDENCE) {
                    tomarEnRafaga(photo)
                } else {
                    cameraKind = null
                    pending = photo
                    pendingKind = kind
                    pendingError = null
                }
            },
            onDismiss = {
                cameraKind = null
                if (kind == KIND_CAMPO) campoPendiente = null
            },
        )
    }

    val photo = pending
    val kind = pendingKind
    if (photo != null && kind != null) {
        GeoPhotoPreviewDialog(
            title = when (kind) {
                KIND_ENTRY -> if (comercial) "Tu foto de inicio de actividad" else "Tu foto de entrada"
                KIND_EXIT -> if (comercial) "Tu foto de conclusión de actividad" else "Tu foto de salida"
                KIND_CAMPO -> campoTitulo ?: "Tu foto del campo"
                else -> "Tu foto de evidencia ${drafts.size + 1} de $photoRequired"
            },
            photo = photo,
            confirmLabel = if (kind == KIND_EVIDENCE) "Usar esta foto" else "Enviar esta foto",
            autoEnviar = kind != KIND_EVIDENCE,
            sending = busy,
            error = pendingError,
            onConfirm = {
                if (kind == KIND_CAMPO) {
                    val destino = campoPendiente
                    if (destino == null) {
                        pending = null
                        pendingKind = null
                    } else {
                        scope.launch {
                            if (sendCampoFoto(destino.first, destino.second, photo)) {
                                pending = null
                                pendingKind = null
                                campoPendiente = null
                            }
                        }
                    }
                } else if (kind == KIND_EVIDENCE) {
                    scope.launch {
                        if (sendEvidencePhoto(photo)) {
                            pending = null
                            pendingKind = null
                        }
                    }
                } else if (kind == KIND_ENTRY && avisoOrden != null && !ordenResuelto) {
                    // Hay otra de más prioridad sin empezar: se pregunta antes de mandar la foto.
                    preguntaOrden = true
                } else {
                    scope.launch {
                        if (sendEntryOrExit(kind, photo)) {
                            pending = null
                            pendingKind = null
                        }
                    }
                }
            },
            onRetake = {
                pending = null
                pendingError = null
                cameraKind = kind
            },
            onCancel = {
                pending = null
                pendingKind = null
                pendingError = null
                campoPendiente = null
            },
        )
    }

    if (preguntaOrden) {
        JustificarOrdenDialog(
            aviso = avisoOrden.orEmpty(),
            // «Mejor no»: se queda en la foto, por si prefiere ir a la otra actividad.
            onDismiss = {
                preguntaOrden = false
                escritorioPorOrden = false
            },
            onContinuar = { justificacion ->
                preguntaOrden = false
                ordenResuelto = true
                if (escritorioPorOrden) {
                    escritorioPorOrden = false
                    scope.launch {
                        if (!sendEntryOrExit(KIND_ENTRY, sinFotoDeEscritorioFoto(), justificacion)) {
                            error = pendingError
                            pendingError = null
                        }
                    }
                    return@JustificarOrdenDialog
                }
                val foto = pending
                val tipo = pendingKind
                if (foto != null && tipo != null) {
                    scope.launch {
                        if (sendEntryOrExit(tipo, foto, justificacion)) {
                            pending = null
                            pendingKind = null
                        }
                    }
                }
            },
        )
    }
}

private fun CoreActivityRules.Geo.toRequest(): EvidencePhotoGeoRequest? {
    val la = lat ?: return null
    val lo = lng ?: return null
    return EvidencePhotoGeoRequest(la, lo, capturedAt ?: "")
}

private fun thumbnailOf(src: Bitmap, maxEdge: Int = 320): Bitmap? = runCatching {
    val edge = maxOf(src.width, src.height).coerceAtLeast(1)
    if (edge <= maxEdge) return@runCatching src
    val scale = maxEdge.toFloat() / edge
    Bitmap.createScaledBitmap(
        src,
        (src.width * scale).toInt().coerceAtLeast(1),
        (src.height * scale).toInt().coerceAtLeast(1),
        true,
    )
}.getOrNull()

/**
 * Imagen de galería o explorador, comprimida igual que la cámara (lado 1280, JPEG 60).
 * Entrada y salida no pasan por aquí.
 */
private fun evidencePhotoFromUri(context: Context, uri: Uri): GeoPhoto {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri).orEmpty().lowercase()
    if (mime.contains("pdf")) {
        throw IllegalArgumentException(
            "Esta evidencia solo acepta imagen. El PDF se carga en la hoja de servicio.",
        )
    }
    if (mime.isNotBlank() && !mime.startsWith("image/")) {
        throw IllegalArgumentException("Solo se admite una imagen (JPG, PNG, WEBP o GIF).")
    }
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
        ?: throw IllegalStateException("No se pudo leer el archivo")
    if (bytes.isEmpty()) throw IllegalArgumentException("El archivo está vacío.")
    if (bytes.size > MAX_EVIDENCE_RAW_BYTES) {
        throw IllegalArgumentException("La imagen pesa más de 15 MB. Elige una más pequeña.")
    }
    if (bytes.size > 4 &&
        bytes[0] == '%'.code.toByte() && bytes[1] == 'P'.code.toByte() &&
        bytes[2] == 'D'.code.toByte() && bytes[3] == 'F'.code.toByte()
    ) {
        throw IllegalArgumentException(
            "Esta evidencia solo acepta imagen. El PDF se carga en la hoja de servicio.",
        )
    }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        throw IllegalArgumentException("No se pudo leer la imagen: usa JPG o PNG.")
    }
    var sample = 1
    val edge = maxOf(bounds.outWidth, bounds.outHeight)
    while (edge / sample > LivePhotoEncoding.maxEdgePx() * 2) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(
        bytes,
        0,
        bytes.size,
        BitmapFactory.Options().apply { inSampleSize = sample },
    ) ?: throw IllegalArgumentException("No se pudo leer la imagen: usa JPG o PNG.")
    val normalized = LivePhotoEncoding.normalize(decoded, 0)
    var quality = LivePhotoEncoding.calidadJpeg()
    var dataUrl = LivePhotoEncoding.toJpegDataUrl(normalized, quality)
    while (dataUrl.substringAfter(',').length * 3 / 4 > MAX_EVIDENCE_JPEG_BYTES && quality > 35) {
        quality -= 10
        dataUrl = LivePhotoEncoding.toJpegDataUrl(normalized, quality)
    }
    if (dataUrl.substringAfter(',').length * 3 / 4 > MAX_EVIDENCE_JPEG_BYTES) {
        throw IllegalArgumentException("La imagen sigue pesando más de 5 MB después de comprimirla.")
    }
    return GeoPhoto(
        dataUrl = dataUrl,
        preview = normalized,
        latitude = null,
        longitude = null,
        capturedAt = Instant.now().toString(),
    )
}

/** Lee el PDF elegido y lo devuelve como `data:application/pdf;base64,…`. */
private fun readPdfAsDataUrl(context: Context, uri: Uri): String {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri).orEmpty()
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
        ?: throw IllegalStateException("No se pudo leer el archivo")
    val looksPdf = bytes.size > 4 &&
        bytes[0] == '%'.code.toByte() && bytes[1] == 'P'.code.toByte() &&
        bytes[2] == 'D'.code.toByte() && bytes[3] == 'F'.code.toByte()
    if (!mime.contains("pdf", ignoreCase = true) && !looksPdf) {
        throw IllegalArgumentException("Solo se permite PDF")
    }
    if (bytes.size > MAX_PDF_BYTES) {
        throw IllegalArgumentException("El PDF pesa más de 15 MB; reduce su tamaño e intenta de nuevo")
    }
    return "data:application/pdf;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
}

@Composable
private fun StepCard(description: String?, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        description?.let { Text(it, fontSize = 13.sp, color = NxColors.Muted) }
        content()
    }
}

/** Los pasos en una sola tarjeta: su indicador, su nombre y, bajo el de ahora, lo que pide ([contenido]). */
@Composable
private fun ListaDePasos(
    steps: List<String>,
    actual: String?,
    hecho: (String) -> Boolean,
    porCorregir: (String) -> Boolean,
    titulo: (String) -> String,
    contenido: @Composable () -> Unit,
) {
    val c = NxTheme.colors
    NxCard(contentPadding = PaddingValues(0.dp)) {
        steps.forEachIndexed { i, s ->
            val esActual = s == actual
            val listo = !esActual && hecho(s)
            val devuelto = porCorregir(s)
            if (i > 0) HorizontalDivider(color = c.borderSubtle)
            Row(
                Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = if (esActual) 4.dp else 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    Modifier.size(28.dp).clip(CircleShape).background(if (listo) c.successSoft else if (esActual) c.brand else c.sunken),
                    contentAlignment = Alignment.Center,
                ) {
                    if (listo) {
                        Icon(Icons.Outlined.Check, contentDescription = "Hecho", tint = c.successText, modifier = Modifier.size(16.dp))
                    } else {
                        Text("${i + 1}", style = MaterialTheme.typography.labelMedium, color = if (esActual) Color.White else c.fg2)
                    }
                }
                Text(
                    titulo(s),
                    style = MaterialTheme.typography.titleSmall,
                    color = if (esActual || listo || devuelto) c.fg else c.fg2,
                    modifier = Modifier.weight(1f),
                )
                if (devuelto) Text("Por corregir", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = c.warningText)
            }
            if (esActual) Box(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 12.dp)) { contenido() }
        }
    }
}

@Composable
private fun PrimaryAction(label: String, enabled: Boolean, icon: ImageVector? = null, onClick: () -> Unit) {
    NxPrimaryButton(text = label, onClick = onClick, enabled = enabled, icon = icon)
}

private fun pasoHecho(s: String, flow: EvidenceFlowDto?): Boolean =
    when (s) {
        STEP_ENTRY -> CoreActivityRules.pasoDeFotoHecho(flow?.entryPhotoUrl, flow?.entryPhotoUploadedAt)
        STEP_PHOTOS -> !flow?.evidencePhotos.isNullOrEmpty()
        STEP_PDF -> !flow?.serviceSheetPdfUrl.isNullOrBlank()
        STEP_DATA -> flow?.serviceSheetData != null
        else -> CoreActivityRules.pasoDeFotoHecho(flow?.exitPhotoUrl, flow?.exitPhotoUploadedAt)
    }

/** Fotos ya tomadas en rejilla de dos (canvas): miniatura 4:3, «Lista» y su nombre debajo. */
@Composable
private fun DraftGrid(
    drafts: List<DraftPhoto>,
    enabled: Boolean,
    onRemove: (Int) -> Unit,
) {
    if (drafts.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        drafts.withIndex().chunked(2).forEach { par ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                par.forEach { (index, draft) ->
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        val shape = NxShapes.Card
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .aspectRatio(4f / 3f)
                                .clip(shape)
                                .background(NxColors.Sunken)
                                .border(1.dp, NxColors.Border, shape),
                        ) {
                            val thumb = draft.thumb
                            if (thumb != null) {
                                Image(
                                    bitmap = thumb.asImageBitmap(),
                                    contentDescription = CoreActivityRules.fotoEvidenciaLabel(index + 1),
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize(),
                                )
                            } else {
                                ProtectedImage(
                                    url = draft.url,
                                    contentDescription = CoreActivityRules.fotoEvidenciaLabel(index + 1),
                                    modifier = Modifier.fillMaxSize(),
                                )
                            }
                            Box(Modifier.align(Alignment.BottomStart).padding(8.dp)) {
                                NxStatusChip("Lista", NxTone.Success)
                            }
                            // El área táctil es de 48 dp aunque el círculo que se ve sea de 32.
                            Box(
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .size(48.dp)
                                    .clickable(enabled = enabled, role = androidx.compose.ui.semantics.Role.Button) { onRemove(index) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(CircleShape)
                                        .background(NxTokens.Dark.Bg.copy(alpha = 0.8f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Outlined.Close, contentDescription = "Quitar foto", tint = Color.White, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                        Text(
                            CoreActivityRules.fotoEvidenciaLabel(index + 1),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = NxColors.Slate,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                if (par.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

/**
 * Evidencia por campos: cada campo con los huecos que pide («Antes», «En
 * progreso», «Después»). En cada hueco, «Tomar foto» abre la cámara y
 * «Adjuntar» abre galería o archivo.
 */
@Composable
private fun CamposEvidenciaCard(
    campos: List<EvidenceCampoDto>,
    thumbs: Map<String, Bitmap>,
    enabled: Boolean,
    onTomar: (campoId: Long, momento: String) -> Unit,
    onAdjuntar: (campoId: Long, momento: String) -> Unit,
    onQuitar: (campoId: Long, momento: String) -> Unit,
) {
    val faltan = CoreActivityRules.camposFaltantes(campos)
    NxCard(color = NxColors.Sunken) {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            NxIconText(
                text = "Fotos por campo",
                icon = NxGlyph.PHOTO.icon,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = NxColors.Slate,
            )
            Text(
                CoreActivityRules.camposResumen(campos) +
                    if (faltan == 0) " · completo" else "",
                fontSize = 13.sp,
                color = if (faltan == 0) nxTinta(CoreActivityRules.VERDE) else NxColors.Muted,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                "En cada punto: Tomar foto (cámara) o Adjuntar (galería o archivo).",
                fontSize = 12.sp,
                color = NxColors.Slate,
            )
        }

        campos.forEach { campo ->
            val momentos = CoreActivityRules.momentosDeCampo(campo)
            if (momentos.isEmpty()) return@forEach
            val listo = CoreActivityRules.campoListo(campo)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        CoreActivityRules.campoNombre(campo),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = NxColors.Slate,
                        modifier = Modifier.weight(1f),
                    )
                    NxStatusChip(
                        if (listo) "Listo" else CoreActivityRules.momentosPendientes(campo).size.let { if (it == 1) "Falta 1" else "Faltan $it" },
                        if (listo) NxTone.Success else NxTone.Warning,
                    )
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    momentos.forEach { momento ->
                        CampoSlot(
                            momento = momento,
                            url = CoreActivityRules.fotoDeCampo(campo, momento),
                            thumb = thumbs[campoSlotKey(campo.id, momento)],
                            enabled = enabled && campo.id != null,
                            onClick = { campo.id?.let { onTomar(it, momento) } },
                            onAdjuntar = { campo.id?.let { onAdjuntar(it, momento) } },
                            onQuitar = { campo.id?.let { onQuitar(it, momento) } },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
      }
    }
}

/** Un hueco: miniatura, y al lado «Tomar foto» y «Adjuntar». */
@Composable
private fun CampoSlot(
    momento: String,
    url: String?,
    thumb: Bitmap?,
    enabled: Boolean,
    onClick: () -> Unit,
    onAdjuntar: () -> Unit,
    onQuitar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tomada = thumb != null || url != null
    var preguntaQuitar by remember { mutableStateOf(false) }
    if (preguntaQuitar) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { preguntaQuitar = false },
            title = { Text("¿Quitar esta foto?") },
            text = { Text("«${CoreActivityRules.momentoLabel(momento)}» queda pendiente otra vez.") },
            confirmButton = {
                NxTextButton("Quitar foto", contentColor = NxColors.DangerText, onClick = {
                    preguntaQuitar = false
                    onQuitar()
                })
            },
            dismissButton = { NxTextButton("Volver", onClick = { preguntaQuitar = false }) },
        )
    }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(96.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(if (tomada) NxColors.Sunken else NxColors.Border)
                .border(
                    1.dp,
                    if (tomada) NxColors.Success else NxColors.BorderStrong,
                    RoundedCornerShape(8.dp),
                )
                .clickable(enabled = enabled, onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            when {
                thumb != null -> Image(
                    bitmap = thumb.asImageBitmap(),
                    contentDescription = CoreActivityRules.momentoLabel(momento),
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                url != null -> ProtectedImage(
                    url = url,
                    contentDescription = CoreActivityRules.momentoLabel(momento),
                    modifier = Modifier.fillMaxSize(),
                )
                else -> Icon(
                    NxGlyph.PHOTO.icon,
                    contentDescription = null,
                    tint = NxColors.Muted,
                    modifier = Modifier.size(22.dp),
                )
            }
            if (tomada) {
                Icon(
                    NxGlyph.DONE.icon,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(4.dp)
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(NxColors.Success)
                        .padding(4.dp),
                )
            }
        }
        Text(
            CoreActivityRules.momentoLabel(momento),
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (tomada) NxColors.Slate else NxColors.Muted,
        )
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSecondaryButton(
                    text = "Tomar foto",
                    onClick = onClick,
                    enabled = enabled,
                    modifier = Modifier.weight(1f),
                )
                NxSecondaryButton(
                    text = "Adjuntar",
                    onClick = onAdjuntar,
                    enabled = enabled,
                    modifier = Modifier.weight(1f),
                )
            }
            if (CoreActivityRules.sePuedeQuitarFoto(url)) {
                NxTextButton("Quitar foto", onClick = { preguntaQuitar = true }, enabled = enabled, contentColor = NxColors.DangerText)
            }
        }
    }
}

@Composable
private fun CorrectionBanner(rejected: List<String>, steps: List<String>, notes: String?, coreKind: String?) {
    val todo = rejected.isNotEmpty() && steps.all { it in rejected }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(NxColors.WarningSoft)
            .border(1.dp, NxColors.Warning.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        NxIconText(
            text = if (todo) "Te devolvieron toda la evidencia" else "Te devolvieron tu evidencia",
            icon = Icons.Outlined.WarningAmber,
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
            color = NxColors.WarningText,
        )
        if (rejected.isNotEmpty()) {
            Text(
                (if (rejected.size > 1) "Pasos a corregir: " else "Paso a corregir: ") +
                    rejected.joinToString(" · ") { CoreActivityRules.stepLabel(it, coreKind) },
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
            )
        }
        Text("Observaciones de quien revisó:", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
        Text(
            notes?.trim()?.takeIf { it.isNotEmpty() } ?: "Sin observaciones registradas.",
            fontSize = 13.sp,
            color = NxColors.Slate,
        )
        NxIconText(
            text = if (rejected.size > 1) {
                "Corrige el paso actual y sigue con los demás pasos indicados."
            } else {
                "Corrige el paso actual para enviarla de nuevo a revisión."
            },
            icon = Icons.Outlined.Lightbulb,
            fontSize = 13.sp,
            color = NxColors.Muted,
        )
    }
}

@Composable
private fun CompletedCard(locked: Boolean, reviewStatus: String?) {
    val (title, text, icon) = when {
        reviewStatus == "APPROVED" ->
            Triple("Evidencia aprobada", "Tu superior ya la revisó y la aprobó.", NxGlyph.APPROVED.icon)
        locked -> Triple(
            "Evidencias enviadas a revisión",
            "Tus pasos están guardados y tu superior la aprueba o te la devuelve con observaciones.",
            NxGlyph.IN_PROGRESS.icon,
        )
        else -> Triple("¡Listo!", "Todos los pasos quedaron guardados.", NxGlyph.APPROVED.icon)
    }
    SoftNote(title = title, text = text, color = CoreActivityRules.VERDE, icon = icon)
}
