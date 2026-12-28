package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.background
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.TeamBoardHistoryItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.common.ProtectedPdfButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta

/**
 * El día de una persona del equipo (/erp/pizarra/:userId): entrada, tiempo en
 * sitio, actividad en curso, despachos por repartir (si eres tú) e historial
 * con sus evidencias.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BoardPersonScreen(
    userId: Long,
    onOpenActivity: (Long, String?) -> Unit,
    onAssign: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val me = remember(context) { AuthRepository(context).loadSession() }
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val isSelf = me?.id == userId
    var person by remember(userId) { mutableStateOf<TeamBoardUserDto?>(null) }
    var history by remember(userId) { mutableStateOf<List<TeamBoardHistoryItemDto>>(emptyList()) }
    var loading by remember(userId) { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember(userId) { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var avisoPausa by remember(userId) { mutableStateOf<String?>(null) }
    var expandedId by remember { mutableStateOf<Long?>(null) }
    var visor by remember { mutableStateOf<Pair<List<CoreActivityRules.EvidencePhoto>, Int>?>(null) }
    /** Contrato C: Hoy · Semana · Mes (`me/board?desde&hasta`). */
    var rango by rememberSaveable { mutableStateOf(BoardRange.HOY) }

    LaunchedEffect(userId, reload, rango) {
        val (desde, hasta) = BoardRange.fechas(rango)
        try {
            val (card, hist) = withContext(Dispatchers.IO) {
                val c = repo.boardUser(userId, desde = desde, hasta = hasta)
                val h = runCatching { repo.boardUserHistory(userId, desde = desde, hasta = hasta) }
                    .getOrDefault(emptyList())
                c to h
            }
            person = card
            history = hist
            error = null
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo cargar el perfil")
        } finally {
            loading = false
            refreshing = false
        }
    }

    // Igual que la web: el día de la persona se refresca solo cada 30 s.
    LaunchedEffect(userId) {
        while (true) {
            delay(30_000)
            reload++
        }
    }

    val p = person
    if (p == null) {
        if (loading) {
            NxSkeletonList(itemCount = 4, itemHeight = 96.dp, modifier = Modifier.fillMaxWidth().padding(NxMedidas.MargenLateral))
        } else {
            NxErrorState(message = error ?: "No se encontró a esta persona.", onRetry = { reload++ })
        }
        return
    }

    NxPullToRefreshBox(
        isRefreshing = refreshing,
        onRefresh = {
            refreshing = true
            reload++
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().nxFondoDePantalla(),
            contentPadding = PaddingValues(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            error?.let { msg ->
                item(key = "refresh-error") {
                    NxRefreshErrorBanner(message = msg, onRetry = { reload++ }, onDismiss = { error = null })
                }
            }
            item {
                NxCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        PersonAvatar(p.nombre, p.avatarUrl, 64.dp, userId = p.id)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                p.nombre ?: "—",
                                style = MaterialTheme.typography.titleLarge,
                                color = NxColors.Slate,
                            )
                            Text(
                                p.puesto?.takeIf { it.isNotBlank() } ?: p.email.orEmpty(),
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                    }
                    Spacer(Modifier.height(12.dp))
                    // UNA señal de estado, con palabra: «Atrasado 1 h 20 min», «Activo»…
                    NxStatusChip(
                        CoreActivityRules.boardEstadoTexto(p.status, p.currentLateMinutes, p.idleSinceAt),
                        ActividadesUx.tonoDe(CoreActivityRules.boardStatusColor(p.status).takeIf { it != CoreActivityRules.GRIS }),
                    )
                    BoardStatusExtras(user = p, centered = false)
                }
            }

            item {
                BoardRangeSelector(
                    rango = rango,
                    onRango = { rango = it },
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            // Contrato C: a tiempo, eficiencia, productividad y cerradas del rango.
            val tiles = BoardKpis.tiles(p.kpis)
            if (tiles.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                        tiles.chunked(2).forEach { fila ->
                            Row(horizontalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                                fila.forEach { tile ->
                                    KpiTile(tile = tile, modifier = Modifier.weight(1f))
                                }
                                if (fila.size == 1) Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                }
            }

            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PersonStat(
                        label = "Entrada hoy",
                        value = if (p.clockInAt != null) CoreActivityRules.formatClock(p.clockInAt) else "Sin entrada",
                        hint = if (p.clockInAt != null) "Entrada registrada" else "Sin registro",
                        modifier = Modifier.weight(1f),
                    )
                    PersonStat(
                        label = "Tiempo en sitio",
                        value = CoreActivityRules.formatBoardMinutes(p.workedMinutes),
                        hint = "Desde la entrada",
                        modifier = Modifier.weight(1f),
                    )
                    PersonStat(
                        label = "En actividad",
                        value = CoreActivityRules.formatBoardMinutes(p.activityElapsedMinutes),
                        hint = p.activityStartedAt?.let { "Desde ${CoreActivityRules.formatClock(it)}" } ?: if (p.currentActivity != null) "Sin iniciar" else "Sin actividad",
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            item {
                NxCard {
                    NxSectionTitle(title = if (p.currentActivity != null && p.activityStartedAt == null) "Siguiente, sin iniciar" else "Actividad en curso")
                    Spacer(Modifier.height(8.dp))
                    val act = p.currentActivity
                    if (act != null) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            act.anNumber?.let { Text(it, style = MaterialTheme.typography.labelLarge, color = NxColors.Slate) }
                            Text(act.titulo.orEmpty(), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
                            act.estatus?.takeIf { it.isNotBlank() }?.let { estatus ->
                                Spacer(Modifier.height(4.dp))
                                NxStatusChip(CoreActivityRules.estatusUi(estatus).label, activStatusTone(estatus))
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        NxSecondaryButton(
                            text = "Abrir actividad",
                            onClick = { onOpenActivity(act.id, null) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        Text(
                            "Sin actividad abierta en este momento.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = NxColors.Muted,
                        )
                    }
                }
            }

            // Su jefe (o el CEO) le pausa una actividad con el reloj corriendo, con motivo.
            val conReloj = p.openActivities.orEmpty().filter { it.enCurso == true || it.enPausa == true }
            if (!isSelf && p.puedePausar == true && (conReloj.isNotEmpty() || avisoPausa != null)) {
                item(key = "pausar-equipo") {
                    NxCard {
                        NxSectionTitle(title = "Reloj de sus actividades")
                        Spacer(Modifier.height(8.dp))
                        avisoPausa?.let {
                            Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.SuccessText)
                            Spacer(Modifier.height(6.dp))
                        }
                        PausarDeEquipoPanel(
                            userId = p.id,
                            nombre = p.nombre,
                            actividades = conReloj,
                            onDone = { mensaje ->
                                avisoPausa = mensaje
                                reload++
                            },
                        )
                    }
                }
            }

            if (isSelf) {
                item {
                    DespachoPendingPanel(
                        managerEmail = me?.email ?: p.email,
                        managerUserId = p.id,
                        pending = p.openActivities.orEmpty(),
                        onDone = { reload++ },
                    )
                }
            }

            item {
                NxSectionTitle(
                    title = "Historial de actividades",
                    subtitle = BoardRange.descripcion(rango),
                    modifier = Modifier.padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
                )
            }
            if (history.isEmpty()) {
                item {
                    Text(
                        "Sin historial todavía.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Muted,
                    )
                }
            }
            items(history, key = { "h-${it.id}" }) { h ->
                HistoryCard(
                    h = h,
                    nombre = p.nombre,
                    open = expandedId == h.id,
                    onToggle = { expandedId = if (expandedId == h.id) null else h.id },
                    onOpenActivity = { onOpenActivity(h.id, null) },
                    onOpenPhoto = { fotos, index -> visor = fotos to index },
                )
            }

            if (!isSelf && onAssign != null) {
                item {
                    NxPrimaryButton(
                        text = "Asignar actividad",
                        onClick = onAssign,
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    )
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }

    visor?.let { (fotos, index) ->
        EvidencePhotoViewer(fotos = fotos, startIndex = index, onClose = { visor = null })
    }
}

/** Hoy · Semana · Mes (contrato C); lo que se elige va como `desde`/`hasta`. */
@Composable
fun BoardRangeSelector(
    rango: BoardRange,
    onRango: (BoardRange) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        NxSegmented(
            options = BoardRange.entries.map { it.etiqueta },
            selectedIndex = BoardRange.entries.indexOf(rango),
            onSelect = { onRango(BoardRange.entries[it]) },
        )
        Text(BoardRange.descripcion(rango), style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
    }
}

/** Un número de la tira de KPI (a tiempo, eficiencia, productividad, cerradas). */
@Composable
fun KpiTile(tile: BoardKpis.Tile, modifier: Modifier = Modifier) {
    NxCard(modifier = modifier, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(tile.etiqueta, style = MaterialTheme.typography.labelSmall, color = NxColors.Fg2, maxLines = 1)
            // El color tiñe solo la cifra, y solo cuando el número dice algo (bueno, justo o malo).
            Text(tile.valor, style = MaterialTheme.typography.titleLarge, color = nxTinta(tile.color), maxLines = 1)
            Text(tile.pie, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted, maxLines = 2)
        }
    }
}

@Composable
private fun PersonStat(label: String, value: String, hint: String, modifier: Modifier = Modifier) {
    NxCard(modifier = modifier, contentPadding = PaddingValues(horizontal = 12.dp, vertical = 12.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = NxColors.Fg2, maxLines = 2)
            Text(value, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, maxLines = 1)
            Text(hint, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted, maxLines = 2)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HistoryCard(
    h: TeamBoardHistoryItemDto,
    nombre: String?,
    open: Boolean,
    onToggle: () -> Unit,
    onOpenActivity: () -> Unit,
    onOpenPhoto: (List<CoreActivityRules.EvidencePhoto>, Int) -> Unit,
) {
    val ev = h.evidence
    val charge = EquipoEstado.cargaTexto(h.assignmentCharge)
    val subtitle = listOfNotNull(
        h.estatus?.let { CoreActivityRules.estatusUi(it).label },
        ev?.progressPct?.let { "avance ${it.roundToInt()} %" },
        h.coreKind?.let { CoreActivityRules.kindLabel(it, h.ticketTypeCustom) },
        charge,
    ).joinToString(" · ")

    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                Modifier.fillMaxWidth().clickable(onClick = onToggle),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        listOfNotNull(h.anNumber, h.titulo).joinToString(" · "),
                        style = MaterialTheme.typography.titleSmall,
                        color = NxColors.Slate,
                    )
                    if (subtitle.isNotBlank()) {
                        Text(subtitle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }
                Icon(
                    Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                    contentDescription = if (open) "Ocultar detalle" else "Ver detalle",
                    tint = NxColors.Muted,
                    modifier = Modifier.size(22.dp),
                )
            }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                // Contrato C: sigue en su historial aunque la hayan sacado de la actividad.
                if (h.retirado == true) {
                    NxStatusChip("Retirado", NxTone.Neutral)
                }
                ActivitySemaforo.luz(h.semaforo)?.let { luz ->
                    NxStatusChip(luz.etiqueta, ActividadesUx.tonoDe(luz.color))
                }
                ActivitySemaforo.planRealTexto(h.minutosPlan, h.minutosReales)?.let { texto ->
                    NxStatusChip(
                        texto,
                        if (h.excedida == true) NxTone.Danger else NxTone.Neutral,
                    )
                }
            }
            if (open) {
                if (ev != null) {
                    val fotos = CoreActivityRules.fotosEtiquetadas(
                        ev.entryPhotoUrl,
                        ev.evidencePhotos,
                        ev.exitPhotoUrl,
                        nombre,
                    )
                    if (fotos.isNotEmpty()) {
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            fotos.forEachIndexed { i, foto ->
                                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Box(
                                        Modifier
                                            .size(88.dp)
                                            .clip(NxShapes.Field)
                                            .border(1.dp, NxColors.Border, NxShapes.Field)
                                            .clickable { onOpenPhoto(fotos, i) },
                                    ) {
                                        ProtectedImage(url = foto.url, contentDescription = foto.titulo, modifier = Modifier.fillMaxSize())
                                    }
                                    Text(foto.etiqueta, style = MaterialTheme.typography.labelSmall, color = NxColors.Slate)
                                }
                            }
                        }
                    }
                    CoreActivityRules.formEntries(ev.serviceSheetData, h.coreKind).forEach { (label, value) ->
                        Text(
                            buildAnnotatedString {
                                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append("$label: ") }
                                append(value)
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Slate,
                        )
                    }
                    ev.serviceSheetPdfUrl?.takeIf { it.isNotBlank() }?.let {
                        ProtectedPdfButton(url = it, label = "Ver hoja de servicio (PDF)")
                    }
                } else {
                    Text("Sin evidencia de esta persona.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                TextButton(onClick = onOpenActivity, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text("Abrir actividad", style = MaterialTheme.typography.labelLarge, color = NxColors.BrandDark)
                }
            }
        }
    }
}
