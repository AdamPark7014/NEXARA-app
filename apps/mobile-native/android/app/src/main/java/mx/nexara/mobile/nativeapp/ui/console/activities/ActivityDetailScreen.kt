package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceFlowDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialRules
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl

/** Pestañas del detalle en Core (/erp/actividades/:id). */
const val ACTIVITY_TAB_DETALLE = 0
const val ACTIVITY_TAB_EVIDENCIAS = 1
const val ACTIVITY_TAB_HISTORIAL = 2

private val ACTIVITY_TABS = listOf("Detalle", "Evidencias", "Historial")

/**
 * Detalle de actividad de Core: Detalle · Evidencias · Historial, igual que
 * ActivityDetailShell en la web con `core`. Operación, viáticos, equipo,
 * materiales y aprobaciones ya no son pestañas de Core; las incidencias van al final del Detalle.
 *
 * Rediseño v2 (`.ai/ui-maquetas/movil-actividad.html`): cabecera con tipo,
 * estado y folio; tarjeta del sitio y tira de datos; lista de pasos de evidencia
 * (hecho · actual · pendiente) y un dock inferior fijo con la acción principal
 * grande al alcance del pulgar. Toda la lógica de captura sigue en
 * `EvidenceCaptureFlow`; el dock solo lleva ahí o repite su botón.
 */
@Composable
fun ActivityDetailScreen(
    activity: ActivityDto,
    @Suppress("UNUSED_PARAMETER") onBack: () -> Unit,
    @Suppress("UNUSED_PARAMETER") onCaptureEvidence: ((Long) -> Unit)? = null,
    initialTab: Int = ACTIVITY_TAB_DETALLE,
    @Suppress("UNUSED_PARAMETER") onOpenGps: (() -> Unit)? = null,
    /** Abre el Historial (quién cambió qué y notas); recibe «AN-0407 · Título» para ubicarse. */
    onOpenHistorial: ((String?) -> Unit)? = null,
    /** «Registrar regreso» de la unidad de esta actividad (solo a quien responde por ella); null = el rol no abre Vehículos. */
    onRegistrarRegreso: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val c = NxTheme.colors
    val authRepo = remember(context) { AuthRepository(context) }
    val user = remember { authRepo.loadSession() }
    val repo = remember(context) { ConsoleRepository(context) }
    var selectedTab by remember(activity.id) {
        mutableIntStateOf(initialTab.coerceIn(ACTIVITY_TAB_DETALLE, ACTIVITY_TAB_HISTORIAL))
    }
    var detail by remember(activity.id) { mutableStateOf(activity) }
    var loadingDetail by remember(activity.id) { mutableStateOf(true) }
    var editing by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var saveError by remember { mutableStateOf<String?>(null) }
    var editEstatus by remember { mutableStateOf(activity.estatus) }
    var editPrioridad by remember { mutableStateOf(activity.prioridad ?: "") }
    var editDescripcion by remember { mutableStateOf(activity.descripcion ?: "") }
    var editIndicaciones by remember { mutableStateOf(activity.indicaciones ?: "") }
    var editFechaInicio by remember { mutableStateOf(CoreActivityRules.isoToLocalInput(activity.fechaInicio)) }
    var editFechaEntrega by remember { mutableStateOf(activity.fechaEntregaEsperada?.take(10) ?: "") }
    var editFechaFin by remember { mutableStateOf(CoreActivityRules.isoToLocalInput(activity.fechaFinalizacion)) }

    val isSuperAdmin = user?.isSuperAdmin == true
    val perms = user?.permissions ?: emptyList()
    // RH también mueve las actividades (Adam, 24-12-2026); las de dirección se las niega el servidor.
    val canManage = isSuperAdmin || perms.contains("activities.manage") || perms.contains("console.admin") ||
        user?.roleKey.equals("rh", ignoreCase = true)
    val isAssigned = user?.id != null &&
        (detail.responsableId == user.id || detail.responsable?.id == user.id)
    val canExecute = isAssigned && !canManage
    // «Costo directo»: la misma regla de roles que la web (`CostoActividad.tsx`).
    val puedeVerCosto = user != null && ActividadCostoRules.puedeVer(
        isSuperAdmin = user.isSuperAdmin,
        email = user.email,
        roleKey = user.roleKey,
        orgRoleKey = user.orgRoleKey,
        rolVisible = user.role,
    )
    val statusColor = activStatusColor(detail.estatus)
    val scope = rememberCoroutineScope()
    val snackbarHostState = rememberNxSnackbarHostState()
    val abrirHistorial: (() -> Unit)? = onOpenHistorial?.let { abrir ->
        { abrir(HistorialRules.referencia(detail.anNumber, detail.titulo)) }
    }

    fun saveActivityEdits() {
        scope.launch {
            saving = true
            saveError = null
            try {
                // En hora de México y solo si cambió, como la web: antes se leía y se guardaba en hora universal (seis horas de diferencia).
                val isoInicio = CoreActivityRules.fechaHoraEditada(detail.fechaInicio, editFechaInicio)
                // Solo si cambió el día, y a la misma hora de México que tenía: reenviarla igual
                // la movía a las 6:00 y, desde el 29-10, la API rechaza el cambio si no es un superior.
                val isoEntrega = CoreActivityKinds.entregaEditada(detail.fechaEntregaEsperada, editFechaEntrega)
                val isoFin = CoreActivityRules.fechaHoraEditada(detail.fechaFinalizacion, editFechaFin)
                val updated = withContext(Dispatchers.IO) {
                    if (canManage) {
                        repo.updateActivity(
                            id = detail.id,
                            estatus = editEstatus,
                            prioridad = editPrioridad.takeIf { it.isNotBlank() },
                            descripcion = editDescripcion.takeIf { it.isNotBlank() },
                            indicaciones = editIndicaciones.takeIf { it.isNotBlank() },
                            fechaInicio = isoInicio,
                            fechaEntregaEsperada = isoEntrega,
                            fechaFinalizacion = isoFin,
                        )
                    } else {
                        repo.executeActivity(
                            id = detail.id,
                            estatus = editEstatus,
                            fechaInicio = isoInicio,
                            fechaFinalizacion = isoFin,
                        )
                    }
                }
                // PATCH no siempre trae el equipo: se conserva el que ya estaba.
                detail = updated.copy(
                    assignees = updated.assignees ?: detail.assignees,
                    coreKind = updated.coreKind ?: detail.coreKind,
                    assignmentCharge = updated.assignmentCharge ?: detail.assignmentCharge,
                    evidencePhotoRequired = updated.evidencePhotoRequired ?: detail.evidencePhotoRequired,
                )
                editing = false
                snackbarHostState.showSnackbar("Actividad actualizada")
            } catch (e: Exception) {
                saveError = e.toUserMessage("No se pudo guardar")
            } finally {
                saving = false
            }
        }
    }

    /** Sube tras cancelar o pasar la actividad: se vuelve a pedir el detalle y las acciones. */
    var recarga by remember(activity.id) { mutableIntStateOf(0) }
    // Recarga sin esqueleto: quien acaba de mandar o aprobar sigue viendo su confirmación.
    var recargaCallada by remember(activity.id) { mutableStateOf(false) }

    // Regla del 18-09: quien la recibe no la acepta ni la rechaza, únicamente la inicia.
    // Aquí cae el push de «actividad nueva», así que el botón también vive en el detalle (en el dock).
    val coreRepo = remember(context) { CoreActivitiesRepository(context) }
    var iniciando by remember(activity.id) { mutableStateOf(false) }
    var iniciarError by remember(activity.id) { mutableStateOf<String?>(null) }
    var reanudando by remember(activity.id) { mutableStateOf(false) }
    var pausando by remember(activity.id) { mutableStateOf(false) }
    val miFila = detail.assignees?.firstOrNull { it.user?.id == user?.id && it.retiradoAt.isNullOrBlank() }
    val despachador = detail.assignmentCharge == "despacho" && miFila?.rol == "LEAD"
    val puedeIniciar = miFila != null && ActivitySemaforo.puedeIniciar(
        aceptacion = miFila.aceptacion,
        inicioRealAt = miFila.inicioRealAt,
        // El LEAD de un despacho solo reparte: no la ejecuta.
        despachador = despachador,
        estatus = detail.estatus,
    )
    val sesion = miFila?.sesion()
    val role = CoreActivityRules.captureRole(
        viewerId = user?.id,
        viewerEmail = user?.email,
        assignmentCharge = detail.assignmentCharge,
        responsableId = detail.responsable?.id ?: detail.responsableId,
        myActiveRol = miFila?.rol,
        hasActiveRow = miFila != null,
    )
    val captura = role == CoreActivityRules.CaptureRole.CAPTURA
    val photoRequired = (detail.evidencePhotoRequired ?: 4).coerceAtLeast(1)

    LaunchedEffect(activity.id, recarga) {
        loadingDetail = !recargaCallada
        recargaCallada = false
        val recargado = runCatching {
            withContext(Dispatchers.IO) { repo.activityById(activity.id) }
        }
        if (recargado.isFailure) {
            // No hay un estado de error propio en esta pantalla: sin avisar, se queda
            // viendo el resumen de la lista (o lo de antes de la acción) sin saber por qué.
            snackbarHostState.showSnackbar(
                if (recarga == 0) "No se pudo cargar el detalle completo — mostrando lo que ya tenías"
                else "No se pudo actualizar la actividad — sigue viendo lo anterior",
            )
        }
        detail = recargado.getOrElse { detail }
        editEstatus = detail.estatus
        editPrioridad = detail.prioridad ?: ""
        editDescripcion = detail.descripcion ?: ""
        editIndicaciones = detail.indicaciones ?: ""
        editFechaInicio = CoreActivityRules.isoToLocalInput(detail.fechaInicio)
        editFechaEntrega = detail.fechaEntregaEsperada?.take(10) ?: ""
        editFechaFin = CoreActivityRules.isoToLocalInput(detail.fechaFinalizacion)
        loadingDetail = false
    }

    // Pasos de evidencia para la lista del detalle y el dock: solo de quien captura.
    // El 404 del API es «todavía no hay foto de entrada» (null), no un error.
    var flow by remember(activity.id) { mutableStateOf<EvidenceFlowDto?>(null) }
    var flowTick by remember(activity.id) { mutableIntStateOf(0) }
    LaunchedEffect(activity.id, recarga, flowTick, captura, selectedTab) {
        if (!captura) return@LaunchedEffect
        flow = runCatching { withContext(Dispatchers.IO) { coreRepo.evidenceFlowOrNull(activity.id) } }
            .getOrElse { flow }
    }

    /** Lo que publica el flujo de captura mientras la pestaña Evidencias está en pantalla. */
    var dockEvidencias by remember(activity.id) { mutableStateOf<EvidenceDockAction?>(null) }
    val dockHost: (EvidenceDockAction?) -> Unit = remember(activity.id) {
        { accion -> if (accion == null || !accion.sameLook(dockEvidencias)) dockEvidencias = accion }
    }

    var revisionEnDock by remember(activity.id) { mutableStateOf<RevisionEnDock?>(null) }

    fun iniciar() {
        scope.launch {
            iniciando = true
            iniciarError = null
            try {
                withContext(Dispatchers.IO) { coreRepo.iniciarActividad(detail.id) }
                EvidenciaApertura.pedirCamara(detail.id)
                recarga++
                // Lo siguiente es la foto de entrada.
                selectedTab = ACTIVITY_TAB_EVIDENCIAS
                snackbarHostState.showSnackbar("Actividad iniciada")
            } catch (e: Exception) {
                iniciarError = e.toUserMessage("No se pudo iniciar la actividad")
            } finally {
                iniciando = false
            }
        }
    }

    fun reanudar() {
        scope.launch {
            reanudando = true
            iniciarError = null
            try {
                withContext(Dispatchers.IO) { coreRepo.reanudarActividad(detail.id) }
                recarga++
                snackbarHostState.showSnackbar("Tu reloj volvió a correr")
            } catch (e: Exception) {
                iniciarError = e.toUserMessage("No se pudo reanudar la actividad")
            } finally {
                reanudando = false
            }
        }
    }

    // A1 «Obra»: la posición de la persona (la última que el teléfono ya tiene, sin encender el GPS) para el mapa del lugar y los pasos para el anillo.
    var posicionPropia by remember { mutableStateOf<mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa?>(null) }
    LaunchedEffect(activity.id) {
        val coords = withContext(Dispatchers.IO) { mx.nexara.mobile.nativeapp.util.DeviceLocation.ultimaConocida(context.applicationContext) }
        posicionPropia = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules.posicionPropia(coords)
    }
    val pasosFicha = ActivityDockRules.pasos(flow, detail.coreKind, photoRequired, detail.deEscritorio == true, detail.estatus)

    val dockDetalle = ActivityDockRules.principal(
        puedeIniciar = puedeIniciar,
        sesion = sesion,
        despachador = despachador,
        estatus = detail.estatus,
        captura = captura,
        flow = flow,
        coreKind = detail.coreKind,
        fotosRequeridas = photoRequired,
    )
    val pausable = sesion != null && !despachador && SesionActividadRules.puedePausar(sesion, detail.estatus)
    // Quien revisa y no captura decide desde la barra fija, con las fotos a la vista.
    val decideEnDock = !captura && dockDetalle == null && !pausable
    val pausar = DockSecondary(label = "Pausar", icon = Icons.Outlined.Pause, onClick = { pausando = true })

    Scaffold(
        snackbarHost = { NxSnackbarHost(snackbarHostState) },
        containerColor = mx.nexara.mobile.nativeapp.ui.enterprise.nxColorDeFondo(),
        contentColor = MaterialTheme.colorScheme.onSurface,
        bottomBar = {
            // «Iniciar» y «Reanudar» mandan también en Evidencias: sin ellos el reloj
            // no corre. La captura del paso queda a mano como secundaria.
            val dockSesion = dockDetalle?.takeIf {
                it.kind == ActivityDockRules.Kind.INICIAR || it.kind == ActivityDockRules.Kind.REANUDAR
            }
            val revision = revisionEnDock.takeIf { decideEnDock && selectedTab == ACTIVITY_TAB_EVIDENCIAS }
            if (revision != null) {
                ActivityDock(
                    label = CoreActivityRules.rotuloAprobar(revision.leTocaA),
                    icon = NxGlyph.APPROVED.icon,
                    hint = CoreActivityRules.leTocaATexto(revision.leTocaA),
                    onPrimary = revision.aprobar,
                    secondary = listOf(DockSecondary(label = "Devolver", icon = NxGlyph.RETURNED.icon, onClick = revision.devolver)),
                )
            } else if (selectedTab == ACTIVITY_TAB_EVIDENCIAS && dockSesion == null) {
                dockEvidencias?.let { d ->
                    ActivityDock(
                        label = d.label,
                        enabled = d.enabled,
                        icon = d.icon,
                        hint = d.hint,
                        error = d.error,
                        onPrimary = d.onPrimary,
                        secondary = buildList {
                            val sec = d.onSecondary
                            if (d.secondaryLabel != null && sec != null) {
                                add(DockSecondary(label = d.secondaryLabel, icon = d.secondaryIcon, onClick = sec))
                            }
                            if (pausable) add(pausar)
                        },
                    )
                }
            } else {
                dockDetalle?.let { d ->
                    ActivityDock(
                        label = d.label,
                        loading = iniciando || reanudando,
                        hint = d.hint,
                        error = iniciarError,
                        icon = when (d.kind) {
                            ActivityDockRules.Kind.INICIAR -> Icons.Filled.PlayArrow
                            ActivityDockRules.Kind.REANUDAR -> Icons.Filled.PlayArrow
                            ActivityDockRules.Kind.EVIDENCIAS -> iconoDeContinuar(d.label)
                            ActivityDockRules.Kind.VER -> null
                        },
                        onPrimary = {
                            when (d.kind) {
                                ActivityDockRules.Kind.INICIAR -> iniciar()
                                ActivityDockRules.Kind.REANUDAR -> reanudar()
                                ActivityDockRules.Kind.EVIDENCIAS, ActivityDockRules.Kind.VER -> {
                                    // De escritorio el primer paso no pide nada: «Continuar» lo pasa solo.
                                    if (flow?.deEscritorio == true && flow?.status == CoreActivityRules.STEP_ENTRY) EvidenciaApertura.pedirCamara(detail.id)
                                    selectedTab = ACTIVITY_TAB_EVIDENCIAS
                                }
                            }
                        },
                        secondary = buildList {
                            if (d.pausable) add(pausar)
                            val captura = dockEvidencias
                            // Sin iniciar hay un solo botón: la captura sale en cuanto corre el reloj.
                            if (d.kind != ActivityDockRules.Kind.INICIAR && selectedTab == ACTIVITY_TAB_EVIDENCIAS && captura != null && captura.enabled) {
                                add(DockSecondary(label = captura.label, icon = captura.icon, onClick = captura.onPrimary))
                            }
                        },
                    )
                } ?: run {
                    // Con el reloj corriendo pero sin captura propia (p. ej. dirección con fila
                    // activa): el panel viejo ofrecía «Pausar»; el dock lo conserva.
                    if (pausable) {
                        ActivityDock(
                            label = "Pausar actividad",
                            icon = Icons.Outlined.Pause,
                            hint = SesionActividadRules.textoCorriendo(
                                sesion?.sesionAbiertaDesde?.let { CoreActivityRules.formatClock(it) }?.takeIf { it != "—" },
                            ),
                            onPrimary = { pausando = true },
                        )
                    }
                }
            }
        },
        modifier = Modifier.fillMaxSize(),
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            // Sin «← Volver» propio: la barra superior de Core ya trae la flecha.
            // «Acciones» y «Corregir» van junto al título: solos en su renglón, empujaban el trabajo hacia abajo y parecían sueltos.
            Row(
                Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 4.dp),
                verticalAlignment = Alignment.Top,
            ) {
                ActivityHeaderV2(detail = detail, sesion = sesion, modifier = Modifier.weight(1f).padding(end = 12.dp))
                Column(horizontalAlignment = Alignment.End) {
                    ActivitySuperiorActions(
                        activityId = detail.id,
                        refreshKey = recarga,
                        onDone = { mensaje ->
                            recarga++
                            scope.launch { snackbarHostState.showSnackbar(mensaje) }
                        },
                    )
                    CorregirBoton(
                        modulo = ModuloCorreccion.ACTIVIDAD,
                        registro = detail.id.toString(),
                        version = "$recarga-${detail.estatus}",
                        onHecho = { recarga++ },
                    )
                }
            }

            // Cancelada por un superior: quién y por qué, visible en las tres pestañas.
            ActivitySuperiorRules.avisoCancelada(detail)?.let { aviso ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                        .clip(RoundedCornerShape(NxDimens.ControlRadius))
                        .background(c.dangerSoft)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.Block, contentDescription = null, tint = c.dangerText, modifier = Modifier.size(18.dp))
                    Column(Modifier.weight(1f)) {
                        Text(aviso, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.dangerText)
                        CoreActivityRules.formatWhen(detail.cancelledAt)?.let {
                            Text(it, fontSize = 12.sp, color = c.muted)
                        }
                    }
                }
            }

            // «No cumplida»: causa, quién la registró (o el cierre de jornada) y quién no entregó.
            ActivitySuperiorRules.avisoNoCumplida(detail)?.let { aviso ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                        .clip(RoundedCornerShape(NxDimens.ControlRadius))
                        .background(c.dangerSoft)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.EventBusy, contentDescription = null, tint = c.dangerText, modifier = Modifier.size(18.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(aviso.titulo, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.dangerText)
                        Text(
                            listOfNotNull(aviso.origen, CoreActivityRules.formatWhen(aviso.registradoAt)).joinToString(" · "),
                            fontSize = 12.sp,
                            color = c.muted,
                        )
                        aviso.observaciones?.let { Text(it, fontSize = 13.sp, color = c.fg2) }
                        aviso.pendientes?.let { Text(it, fontSize = 12.sp, color = c.dangerText) }
                    }
                }
            }

            // Reprogramada tras no cumplirse: queda como historial, sin alarma.
            ActivitySuperiorRules.notaReprogramada(detail)?.let { nota ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp)
                        .clip(RoundedCornerShape(NxDimens.ControlRadius))
                        .background(c.sunken)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(nota, fontSize = 13.sp, color = c.fg2)
                        detail.incumplimiento?.motivoReprogramacion?.trim()?.takeIf { it.isNotEmpty() }?.let {
                            Text("Motivo: $it", fontSize = 12.sp, color = c.muted)
                        }
                    }
                }
            }

            NxTabs(options = ACTIVITY_TABS, selectedIndex = selectedTab, onSelect = { selectedTab = it })

            when (selectedTab) {
                ACTIVITY_TAB_DETALLE -> {
                    if (loadingDetail) {
                        NxSkeletonList(itemCount = 3, itemHeight = 96.dp, modifier = Modifier.padding(16.dp))
                    } else {
                        ActivityInfoTab(
                            a = detail,
                            statusColor = statusColor,
                            canEdit = canManage || canExecute,
                            editing = editing,
                            saving = saving,
                            saveError = saveError,
                            editEstatus = editEstatus,
                            editPrioridad = editPrioridad,
                            editDescripcion = editDescripcion,
                            editIndicaciones = editIndicaciones,
                            editFechaInicio = editFechaInicio,
                            editFechaEntrega = editFechaEntrega,
                            editFechaFin = editFechaFin,
                            showManagerFields = canManage,
                            showStatusChip = false,
                            onStartEdit = {
                                editEstatus = detail.estatus
                                editPrioridad = detail.prioridad ?: ""
                                editDescripcion = detail.descripcion ?: ""
                                editIndicaciones = detail.indicaciones ?: ""
                                editFechaInicio = CoreActivityRules.isoToLocalInput(detail.fechaInicio)
                                editFechaEntrega = detail.fechaEntregaEsperada?.take(10) ?: ""
                                editFechaFin = CoreActivityRules.isoToLocalInput(detail.fechaFinalizacion)
                                saveError = null
                                editing = true
                            },
                            onCancelEdit = { editing = false; saveError = null },
                            onEstatusChange = { editEstatus = it },
                            onPrioridadChange = { editPrioridad = it },
                            onDescripcionChange = { editDescripcion = it },
                            onIndicacionesChange = { editIndicaciones = it },
                            onFechaInicioChange = { editFechaInicio = it },
                            onFechaEntregaChange = { editFechaEntrega = it },
                            onFechaFinChange = { editFechaFin = it },
                            onSave = { saveActivityEdits() },
                            topContent = {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    ActivityPlaceCard(detail = detail, onOpenMap = { url -> openExternalUrl(context, url) }, posicion = posicionPropia)
                                    // «Tiempo» (28-10): lo trabajado contra el plan y el tope, antes de la tira.
                                    val conTiempo = ActividadTiempoRules.visible(ActividadTiempoRules.medidorDe(detail, miFila))
                                    // En tableta la tira va dentro de la tarjeta: aparte, los pasos quedaban bajo la barra fija.
                                    val tiraAdentro = conTiempo && mx.nexara.mobile.nativeapp.ui.enterprise.nxModoEscritorio()
                                    ActividadTiempoCard(
                                        detail = detail,
                                        miFila = miFila,
                                        soyQuienEjecuta = user?.id != null && (detail.responsable?.id ?: detail.responsableId) == user.id,
                                        onDecirTiempo = { minutos -> withContext(Dispatchers.IO) { repo.decirTiempo(detail.id, minutos) } },
                                        avanceEvidencia = pasosFicha.takeIf { captura && it.isNotEmpty() }
                                            ?.let { l -> l.count { it.estado == ActivityDockRules.PasoEstado.HECHO }.toFloat() / l.size },
                                        pasosTexto = pasosFicha.takeIf { captura && it.isNotEmpty() }
                                            ?.let { l -> "${l.count { it.estado == ActivityDockRules.PasoEstado.HECHO }}/${l.size}" },
                                        datos = if (tiraAdentro) datosDeLaTira(detail, sesion, conTiempo = true) else emptyList(),
                                    )
                                    if (!tiraAdentro) ActivityFactsStrip(detail = detail, sesion = sesion, conTiempo = conTiempo)
                                    // «Pedirle apoyo solo en esta»: la cotización que se trabaja en esta actividad.
                                    CotizacionAbiertaSection(
                                        activityId = detail.id,
                                        refreshKey = recarga,
                                        onAviso = { mensaje -> scope.launch { snackbarHostState.showSnackbar(mensaje) } },
                                    )
                                    // Trayecto (29-10): ida al sitio y regreso a la oficina, medidos aparte del reloj.
                                    if (captura && !despachador) {
                                        TrayectoCard(
                                            activityId = detail.id,
                                            miId = user?.id,
                                            iniciada = !miFila?.inicioRealAt.isNullOrBlank() ||
                                                detail.estatus.contains("proceso", ignoreCase = true),
                                            entregada = TrayectoRules.entregada(detail.estatus, !flow?.exitPhotoUrl.isNullOrBlank()),
                                            cancelada = TrayectoRules.cancelada(detail.estatus),
                                            // La API ya dice qué tipo se hace en la computadora (cotizar, conciliar, planos): ahí no se sale al sitio.
                                            deOficina = (flow?.deEscritorio ?: detail.deEscritorio) == true || TrayectoRules.deOficina(detail.coreKind, detail.ticketTypeCustom),
                                            refreshKey = listOf(recarga, detail.estatus, miFila?.inicioRealAt, flowTick),
                                            onAviso = { mensaje -> scope.launch { snackbarHostState.showSnackbar(mensaje) } },
                                        )
                                    }
                                    // «Iniciar actividad» vive en el dock y se explica solo (capataz 13-12: la nota era relleno).
                                    // El checklist va antes del trabajo: sin palomearlo, `iniciar` da 400.
                                    HerramientasChecklistSection(
                                        activityId = detail.id,
                                        refreshKey = recarga,
                                        puedeGestionar = canManage,
                                        puedeDefinir = canManage && !TrayectoRules.cancelada(detail.estatus) &&
                                            !TrayectoRules.entregada(detail.estatus, !flow?.exitPhotoUrl.isNullOrBlank()),
                                        onAviso = { mensaje -> scope.launch { snackbarHostState.showSnackbar(mensaje) } },
                                    )
                                    // Equipos (modelo único, f228482a4): serie, IP, ubicación… por unidad, en sitio.
                                    DatosDeEquiposSection(activityId = detail.id, puedeLlenar = captura, refreshKey = recarga)
                                    if (captura) {
                                        ActivityStepsCard(
                                            pasos = pasosFicha,
                                            onOpen = { selectedTab = ACTIVITY_TAB_EVIDENCIAS },
                                        )
                                    }
                                }
                            },
                            extraContent = {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    // «¿De qué es?» (17-12): proyecto, servicio, cliente comercial o interna; solo a quien la API deja ligar.
                                    LigarActividadCard(
                                        activityId = detail.id,
                                        titulo = detail.titulo,
                                        refreshKey = recarga,
                                        onCambio = { mensaje ->
                                            recarga++
                                            scope.launch { snackbarHostState.showSnackbar(mensaje) }
                                        },
                                    )
                                    // Costo directo (28-10): solo dirección y coordinación de Admin y Operaciones.
                                    ActividadCostoCard(
                                        activityId = detail.id,
                                        puedeVer = puedeVerCosto,
                                        refreshKey = recarga,
                                    )
                                    // Comercial: la cotización ligada, con su propuesta en PDF (29-10).
                                    val cotizacion = detail.cotizacion
                                    if (cotizacion != null && ActividadCotizacionRules.aplica(detail.coreKind, cotizacion)) {
                                        ActividadCotizacionCard(cotizacion = cotizacion)
                                    }
                                    // Vehículo: la unidad que se usó, de la salida al regreso. Se esconde solo si no hubo unidad.
                                    mx.nexara.mobile.nativeapp.ui.console.vehiculos.VehiculoDeActividadBloque(
                                        activityId = detail.id,
                                        refreshKey = recarga,
                                        onRegistrarRegreso = onRegistrarRegreso,
                                    )
                                    mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarAActividad(
                                        actividad = mx.nexara.mobile.nativeapp.ui.console.asignar.ActividadFija(
                                            id = detail.id,
                                            folio = detail.anNumber,
                                            titulo = detail.titulo,
                                            fecha = detail.fechaEntregaEsperada ?: detail.fechaInicio,
                                            responsableId = detail.responsable?.id ?: detail.responsableId,
                                        ),
                                        estatus = detail.estatus,
                                        onListo = { mensaje ->
                                            recargaCallada = true
                                            recarga++
                                            if (mensaje != null) scope.launch { snackbarHostState.showSnackbar(mensaje) }
                                        },
                                    )
                                    // Documentos en toda actividad (Adam, 29-10): PowerPoint, Excel, Word o PDF; las fotos van en Evidencias.
                                    if (ActividadAdjuntosRules.aplica(detail.coreKind)) {
                                        ActividadAdjuntosSection(
                                            activityId = detail.id,
                                            refreshKey = recarga,
                                            onAviso = { mensaje -> scope.launch { snackbarHostState.showSnackbar(mensaje) } },
                                        )
                                    }
                                    if (!ActivityDockRules.laHaceSolo(detail, user?.id)) {
                                        NxPanelShell {
                                            Text(
                                                "Evidencias del equipo",
                                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                                                color = c.fg,
                                            )
                                            TeamEvidenceSection(
                                                activityId = detail.id,
                                                compact = true,
                                                onOpenFull = { selectedTab = ACTIVITY_TAB_EVIDENCIAS },
                                            )
                                        }
                                    }
                                    IncidenciasSection(
                                        activityId = detail.id,
                                        puedeGestionar = canManage,
                                        puedeRegistrar = canManage || isAssigned || miFila != null,
                                        conCostos = !user?.roleKey.equals("rh", ignoreCase = true),
                                        refreshKey = recarga,
                                        onAviso = { mensaje -> scope.launch { snackbarHostState.showSnackbar(mensaje) } },
                                    )
                                }
                            },
                        )
                    }
                }
                ACTIVITY_TAB_EVIDENCIAS -> {
                    if (loadingDetail) {
                        NxSkeletonList(itemCount = 3, itemHeight = 96.dp, modifier = Modifier.padding(16.dp))
                    } else {
                        ActivityEvidenciasTab(
                            activity = detail,
                            onCambioDeEstado = { recargaCallada = true; recarga++ },
                            dockHost = dockHost,
                            onRevisionEnDock = { revisionEnDock = it },
                            decideEnDock = decideEnDock,
                        )
                        // Al volver a Detalle, la lista de pasos refleja lo capturado aquí.
                        LaunchedEffect(dockEvidencias?.label) { flowTick++ }
                    }
                }
                else -> ActivityHistorialTab(activity = detail, onOpenHistorial = abrirHistorial)
            }
        }
    }

    if (pausando) {
        PausarPropiaDialog(
            activityId = detail.id,
            onDismiss = { pausando = false },
            onDone = { mensaje ->
                pausando = false
                recarga++
                scope.launch { snackbarHostState.showSnackbar(mensaje) }
            },
        )
    }
}
