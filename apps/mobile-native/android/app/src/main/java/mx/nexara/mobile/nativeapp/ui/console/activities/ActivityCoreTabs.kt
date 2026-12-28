package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialEntrada
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIcons
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTactil
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

/**
 * Pestaña «Evidencias» de Core: quien ejecuta captura aquí; quien reparte ve el
 * aviso; todos ven las evidencias del equipo que la API les deja ver.
 *
 * Va en un Column con scroll (no Lazy) a propósito: el borrador de fotos del
 * flujo de captura vive en el estado del composable y una lista perezosa lo
 * tiraría al salir de pantalla.
 */
@Composable
fun ActivityEvidenciasTab(
    activity: ActivityDto,
    /** Dock inferior del detalle (v2): el flujo publica ahí su botón principal. */
    dockHost: ((EvidenceDockAction?) -> Unit)? = null,
    /** Se envió, se aprobó o se devolvió: cambió el estado de la actividad. */
    onCambioDeEstado: () -> Unit = {},
    onRevisionEnDock: (RevisionEnDock?) -> Unit = {},
    decideEnDock: Boolean = false,
) {
    val context = LocalContext.current
    val user = remember(context) { AuthRepository(context).loadSession() }
    val viewerId = user?.id
    val myRow = viewerId?.let { uid ->
        activity.assignees.orEmpty().firstOrNull { it.user?.id == uid && it.retiradoAt.isNullOrBlank() }
    }
    val role = CoreActivityRules.captureRole(
        viewerId = viewerId,
        viewerEmail = user?.email,
        assignmentCharge = activity.assignmentCharge,
        responsableId = activity.responsable?.id ?: activity.responsableId,
        myActiveRol = myRow?.rol,
        hasActiveRow = myRow != null,
    )
    var refreshKey by remember(activity.id) { mutableIntStateOf(0) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (role == CoreActivityRules.CaptureRole.REPARTE) {
            NxPanelShell {
                NxIconText(
                    text = "Tú repartes esta actividad",
                    icon = NxGlyph.DISPATCH.icon,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                    color = NxColors.Slate,
                )
                Text(
                    "En despacho tu parte es pasarla a quien la ejecuta; no subes evidencias.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
            }
        }
        if (role == CoreActivityRules.CaptureRole.CAPTURA) {
            EvidenceCaptureFlow(activity = activity, onFlowChanged = { refreshKey++ }, onEnviada = onCambioDeEstado, dockHost = dockHost)
        }
        if (!ActivityDockRules.laHaceSolo(activity, viewerId)) {
            NxPanelShell {
                TeamEvidenceSection(
                    activityId = activity.id,
                    refreshKey = refreshKey,
                    onRevisada = onCambioDeEstado,
                    onRevisionEnDock = onRevisionEnDock,
                    decideEnDock = decideEnDock,
                )
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

/**
 * Pestaña «Historial»: línea de tiempo unificada (GET activities/:id/timeline).
 *
 * Arriba lleva la fila que abre el Historial de cambios y notas (quién cambió qué, con su
 * antes y su después), que es una pantalla aparte.
 */
@Composable
fun ActivityHistorialTab(activity: ActivityDto, onOpenHistorial: (() -> Unit)? = null) {
    val context = LocalContext.current
    val repo = remember(context) { ConsoleRepository(context) }
    var events by remember(activity.id) { mutableStateOf<List<Map<String, Any?>>>(emptyList()) }
    var loading by remember(activity.id) { mutableStateOf(true) }
    var error by remember(activity.id) { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }

    LaunchedEffect(activity.id, reload) {
        loading = true
        try {
            events = withContext(Dispatchers.IO) { repo.activityTimelineEvents(activity.id) }
            error = null
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el historial")
        } finally {
            loading = false
        }
    }

    LazyColumn(
        contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (onOpenHistorial != null) {
            item { HistorialEntrada(onAbrir = onOpenHistorial) }
        }
        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "${events.size} evento${if (events.size == 1) "" else "s"}",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                    modifier = Modifier.weight(1f),
                )
                val noCumplida = CoreActivityRules.esNoCumplida(activity.estatus)
                val cerrada = !noCumplida && !activity.fechaFinalizacion.isNullOrBlank()
                // El mismo vocabulario que el resto de la app: «En curso», «Terminada»…
                NxStatusChip(
                    when {
                        noCumplida -> "No cumplida"
                        cerrada -> "Terminada"
                        else -> estatusVisible(activity.estatus)
                    },
                    when {
                        noCumplida -> NxTone.Danger
                        cerrada -> NxTone.Success
                        else -> activStatusTone(activity.estatus)
                    },
                )
                NxTactil(onClick = { if (!loading) reload++ }, descripcion = "Actualizar historial") {
                    Icon(Icons.Outlined.Refresh, contentDescription = null, tint = NxColors.Fg2)
                }
            }
        }
        when {
            loading && events.isEmpty() -> item { NxSkeletonList(itemCount = 3, itemHeight = 96.dp) }
            error != null && events.isEmpty() -> item { NxErrorState(message = error, onRetry = { reload++ }) }
            events.isEmpty() -> item {
                NxEmptyState(
                    title = "Sin eventos",
                    subtitle = "Aún no hay movimientos registrados en esta actividad.",
                    icon = NxIcons.Calendar,
                )
            }
        }
        itemsIndexed(events, key = { index, ev -> "ev-${activityMapStr(ev, "id")}-$index" }) { index, ev ->
            TimelineEventCard(ev = ev, highlighted = index == 0)
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun TimelineEventCard(ev: Map<String, Any?>, highlighted: Boolean) {
    val title = activityMapStr(ev, "title")
    val subtitle = activityMapStr(ev, "subtitle")
    val at = activityMapStr(ev, "at")
    val kind = activityMapStr(ev, "kind")
    val color = when (kind.lowercase()) {
        "enviada", "despacho" -> CoreActivityRules.AZUL
        "reprogramada" -> CoreActivityRules.NARANJA
        "no_cumplida" -> CoreActivityRules.ROJO
        "cumplida" -> CoreActivityRules.VERDE
        "revision", "revisión" -> CoreActivityRules.MORADO
        else -> null
    }
    // Una sola señal de estado: el chip. Sin franja de color ni borde de más.
    NxCard(
        color = if (highlighted) NxColors.BrandSoft else NxColors.Card,
        contentPadding = PaddingValues(16.dp),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            // El ícono es de línea y sale del tipo del evento; el emoji que manda la API no se pinta.
            NxIconText(
                text = title,
                icon = CoreActivityRules.timelineGlyph(kind).icon,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
                iconTint = NxColors.Fg2,
                iconSize = 20.dp,
                spacing = 8.dp,
                verticalAlignment = Alignment.Top,
            )
            NxStatusChip(CoreActivityRules.timelineKindLabel(kind), ActividadesUx.tonoDe(color))
            if (subtitle.isNotBlank()) {
                Text(subtitle, fontSize = 13.sp, color = NxColors.Fg2)
            }
            // UNA hora (24 h, de México): antes salía «hace 2 h» arriba y la fecha completa abajo.
            CoreActivityRules.formatFull(at)?.let { Text(it, fontSize = 12.sp, color = NxColors.Muted) }
        }
    }
}
