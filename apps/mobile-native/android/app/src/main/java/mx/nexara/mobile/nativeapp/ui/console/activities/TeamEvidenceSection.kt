package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta
import androidx.compose.foundation.layout.systemBarsPadding
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.RevisarEvidenciaRequest
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceDto
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceMemberDto
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceResponseDto
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceReviewDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.common.ProtectedPdfButton
import mx.nexara.mobile.nativeapp.ui.common.openMapsAt
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.EvidencePhoto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.AZUL
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.NARANJA
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.ROJO
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_COMPLETED
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_DATA
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_ENTRY
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_EXIT
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_PDF
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.STEP_PHOTOS
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules.VERDE
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material3.IconButton
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

/** «Aprobar» y «Devolver» para la barra fija del detalle, cuando solo falta revisar a una persona. */
data class RevisionEnDock(val aprobar: () -> Unit, val devolver: () -> Unit, val leTocaA: String? = null)

private fun esperaMiRevision(m: TeamEvidenceMemberDto): Boolean = m.puedoRevisar == true && m.evidence?.status == STEP_COMPLETED &&
    m.evidence.reviewStatus != "APPROVED" && m.evidence.reviewStatus != "REJECTED"

/** Con qué se abre la hoja de revisión (desde «Aprobar», «Devolver» o «Devolver este paso»). */
private data class RevisionInicial(val aprobar: Boolean, val pasos: List<String> = emptyList())

/**
 * Evidencias del equipo por persona y en orden de la cadena — paridad con
 * apps/web/components/ops/EquipoEvidencias.tsx. La API decide qué ve cada
 * quien (`alcance`) y a quién puede aprobar o devolver (`puedoRevisar`).
 *
 * @param compact resumen para la pestaña Detalle, con enlace a la vista completa.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TeamEvidenceSection(
    activityId: Long,
    refreshKey: Int = 0,
    compact: Boolean = false,
    onOpenFull: (() -> Unit)? = null,
    /** Se aprobó o devolvió: aprobar puede cerrar la actividad, y el estado del encabezado debe cambiar con ella. */
    onRevisada: () -> Unit = {},
    /** Lo que decide la barra fija; `null` = nada por revisar, o hay varias personas y cada una lleva sus botones. */
    onRevisionEnDock: (RevisionEnDock?) -> Unit = {},
    /** La barra fija ya enseña la decisión: la tarjeta no la repite. */
    decideEnDock: Boolean = false,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    var data by remember(activityId) { mutableStateOf<TeamEvidenceResponseDto?>(null) }
    var loading by remember(activityId) { mutableStateOf(true) }
    var error by remember(activityId) { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var visor by remember { mutableStateOf<Pair<List<EvidencePhoto>, Int>?>(null) }
    var revisando by remember { mutableStateOf<Pair<TeamEvidenceMemberDto, RevisionInicial>?>(null) }
    var ajena by remember(activityId) { mutableStateOf(false) }
    var aviso by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(activityId, refreshKey, reload) {
        loading = true
        try {
            data = withContext(Dispatchers.IO) { repo.teamEvidence(activityId) }
            error = null
        } catch (e: Exception) {
            ajena = (e as? retrofit2.HttpException)?.code() == 403
            error = e.toUserMessage("No se pudieron cargar las evidencias del equipo")
        } finally {
            loading = false
        }
    }

    val unica = data?.members.orEmpty().filter(::esperaMiRevision).singleOrNull()
    LaunchedEffect(unica) {
        onRevisionEnDock(
            unica?.let { m ->
                RevisionEnDock(
                    aprobar = { revisando = m to RevisionInicial(aprobar = true) },
                    devolver = { revisando = m to RevisionInicial(aprobar = false) },
                    leTocaA = m.leTocaA,
                )
            },
        )
    }

    LaunchedEffect(aviso) {
        if (aviso != null) {
            delay(6_000)
            aviso = null
        }
    }

    // Quien no participa no puede verlas: «Reintentar» nunca iba a servir, así que se dice y ya.
    val current = data
    if (current == null && ajena) {
        Text("Las ven quien la hace y su jefe.", fontSize = 13.sp, color = NxColors.Fg2)
        return
    }
    if (current == null) {
        if (loading) {
            NxSkeletonList(itemCount = 2, itemHeight = 72.dp)
        } else if (error != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(error!!, fontSize = 13.sp, color = NxColors.Fg2, modifier = Modifier.weight(1f))
                NxSecondaryButton(text = "Reintentar", onClick = { reload++ })
            }
        }
        return
    }

    val members = current.members.orEmpty()
    val ejecutores = current.resumen?.ejecutores ?: 0
    val terminaron = current.resumen?.terminaron ?: 0
    val aprobadas = current.resumen?.aprobadas ?: 0
    val porRevisarMias = current.resumen?.porRevisarMias ?: 0
    val coreKind = current.activity?.coreKind
    val cadena = CoreActivityRules.cadena(members.firstOrNull()?.asignadoPor, members.map { it.nombre })
    val estado = CoreActivityRules.teamActivityState(ejecutores, terminaron, aprobadas)

    // Una sola persona por revisar: lo que importa son sus fotos; las cuentas del equipo solo las empujaban hacia abajo.
    val alGrano = decideEnDock && unica != null && ejecutores == 1

    if (compact) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                ToneChip(estado)
                if (ejecutores > 0) ToneChip("Aprobadas $aprobadas de $ejecutores")
                if (porRevisarMias > 0) ToneChip("$porRevisarMias por revisar", NARANJA, icon = NxGlyph.TO_REVIEW.icon)
            }
            if (cadena.size > 1) {
                NxIconText(
                    text = cadena.joinToString(" › "),
                    icon = Icons.Outlined.Link,
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
            }
            if (members.isEmpty()) {
                Text("Nadie en el equipo todavía.", fontSize = 13.sp, color = NxColors.Muted)
            }
            members.forEach { m -> key(m.userId) { CompactMemberRow(m) } }
            if (onOpenFull != null) {
                NxSecondaryButton(
                    text = if (porRevisarMias > 0) "Revisar evidencias" else "Ver fotos, PDF y formularios",
                    onClick = onOpenFull,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Evidencias del equipo", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
                TextButton(onClick = { reload++ }, enabled = !loading) {
                    Text(if (loading) "Actualizando…" else "Actualizar", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (loading) NxColors.Muted else NxColors.BrandDark)
                }
            }
            if (cadena.size > 1 && !alGrano) Text(cadena.joinToString(" › "), fontSize = 13.sp, color = NxColors.Fg2)
            val alcanceTexto = when (current.alcance) {
                "todo" -> ""
                "equipo" -> "Ves lo que hizo tu equipo a partir de ti."
                else -> "Estas son tus evidencias."
            }
            val soloLectura = if (current.soloLectura == true && current.alcance != "propio") " Solo lectura: puedes ver todo, no revisar." else ""
            val aviso = "$alcanceTexto$soloLectura".trim()
            if (aviso.isNotEmpty()) Text(aviso, fontSize = 13.sp, color = NxColors.Muted)
            // Un chip de estado y una sola línea con las cuentas, igual que en iPhone.
            if (ejecutores > 0 && !alGrano) {
                val cerrada = current.activity?.fechaFinalizacion
                    ?.takeIf { CoreActivityRules.isTeamFinalizada(ejecutores, aprobadas) }
                    ?.let { CoreActivityRules.formatWhen(it) }
                Text(
                    "Enviaron $terminaron de $ejecutores · aprobadas $aprobadas de $ejecutores" + (cerrada?.let { " · cerrada $it" } ?: ""),
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
            }
            if (!alGrano) Box(Modifier.padding(top = 4.dp)) { ToneChip(estado) }
        }

        if (porRevisarMias > 0 && !alGrano) {
            SoftNote(
                text = "$porRevisarMias evidencia${if (porRevisarMias == 1) "" else "s"} por revisar en esta actividad. " +
                    "La actividad queda finalizada cuando se aprueba la de todos.",
                color = NARANJA,
                icon = NxGlyph.TO_REVIEW.icon,
            )
        }
        aviso?.let { SoftNote(text = it, color = VERDE, icon = NxGlyph.DONE.icon) }
        error?.let { NxIconText(text = it, icon = Icons.Outlined.ErrorOutline, fontSize = 13.sp, color = NxColors.DangerText) }

        if (members.isEmpty()) {
            Text("Nadie en el equipo todavía.", fontSize = 13.sp, color = NxColors.Muted)
        }
        members.forEach { m ->
            key(m.userId) {
                TeamMemberCard(
                    m = m,
                    coreKind = coreKind,
                    onOpenVisor = { fotos, index -> if (index in fotos.indices) visor = fotos to index },
                    onRevisar = { member, inicial -> revisando = member to inicial },
                    activityId = activityId,
                    decideEnDock = decideEnDock && m == unica,
                    onZonaRevisada = { texto ->
                        aviso = texto
                        reload++
                    },
                )
            }
        }
    }

    visor?.let { (fotos, index) ->
        EvidencePhotoViewer(fotos = fotos, startIndex = index, onClose = { visor = null })
    }

    revisando?.let { (member, inicial) ->
        ReviewSheet(
            activityId = activityId,
            m = member,
            coreKind = coreKind,
            inicial = inicial,
            onDismiss = { revisando = null },
            onDone = { nuevo, texto ->
                data = nuevo
                revisando = null
                aviso = texto
                onRevisada()
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CompactMemberRow(m: TeamEvidenceMemberDto) {
    val ev = m.evidence
    val reparte = m.reparte == true
    val fotos = if (ev == null) 0 else {
        (if (ev.entryPhotoUrl.isNullOrBlank()) 0 else 1) + ev.evidencePhotos.orEmpty().size +
            (if (ev.exitPhotoUrl.isNullOrBlank()) 0 else 1)
    }
    val subtitle: String
    val subtitleIcon: ImageVector
    if (reparte) {
        val pasoA = m.pasoA.orEmpty()
        subtitle = if (pasoA.isNotEmpty()) {
            "La pasó a ${pasoA.joinToString(", ") { CoreActivityRules.shortName(it.nombre) }}"
        } else {
            "La reparte"
        }
        subtitleIcon = NxGlyph.DISPATCH.icon
    } else {
        subtitle = listOfNotNull(
            if (fotos > 0) "$fotos foto${if (fotos == 1) "" else "s"}" else "Sin fotos aún",
            if (!ev?.serviceSheetPdfUrl.isNullOrBlank()) "PDF" else null,
            if (!ev?.serviceSheetCompletedAt.isNullOrBlank()) "Formulario" else null,
        ).joinToString(" · ")
        subtitleIcon = if (fotos > 0) NxGlyph.PHOTO.icon else NxGlyph.WAITING.icon
    }
    NxCard(contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp)) {
      Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PersonAvatar(m.nombre, m.avatarUrl, 40.dp, userId = m.userId)
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        CoreActivityRules.shortName(m.nombre),
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = NxColors.Slate,
                    )
                    m.eficienciaScore?.takeIf { it > 0 }?.let { StarsText(it, 12.sp) }
                }
                NxIconText(text = subtitle, icon = subtitleIcon, fontSize = 12.sp, color = NxColors.Muted)
            }
            if (!reparte && ev != null) {
                ToneChip(CoreActivityRules.memberEstadoUi(ev.status, ev.reviewStatus, ev.correctionSubmittedAt))
            }
        }
        if (!reparte) ProgressWithPct(m.progressPct)
      }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TeamMemberCard(
    m: TeamEvidenceMemberDto,
    coreKind: String?,
    onOpenVisor: (List<EvidencePhoto>, Int) -> Unit,
    onRevisar: (TeamEvidenceMemberDto, RevisionInicial) -> Unit,
    activityId: Long,
    decideEnDock: Boolean,
    onZonaRevisada: (String) -> Unit,
) {
    val ev = m.evidence
    val reparte = m.reparte == true
    val puedoRevisar = m.puedoRevisar == true
    val estado = if (reparte || ev == null) {
        null
    } else {
        CoreActivityRules.memberEstadoUi(ev.status, ev.reviewStatus, ev.correctionSubmittedAt)
    }
    val revisiones = m.revisiones.orEmpty()
    // Tras corregir, la última devolución dice qué rehizo: se resalta para revisar eso primero.
    val esCorreccion = CoreActivityRules.esCorreccion(ev, revisiones)
    val corregidos = CoreActivityRules.pasosCorregidos(ev, revisiones)
    val porRevisar = esperaMiRevision(m)
    var abierta by remember(m.userId) { mutableStateOf(!reparte) }
    val corrigiendo = if (ev?.reviewStatus == "REJECTED") m.rejectedSteps.orEmpty() else emptyList()
    val nombre = m.nombre ?: "—"

    NxCard(borderColor = if (porRevisar) NxColors.Warning.copy(alpha = 0.45f) else NxColors.Border) {
        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PersonAvatar(m.nombre, m.avatarUrl, 40.dp, userId = m.userId)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(nombre, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        ToneChip(CoreActivityRules.memberRolUi(reparte, m.rol))
                        estado?.let { ToneChip(it) }
                        m.eficienciaScore?.takeIf { it > 0 }?.let { StarsText(it) }
                        if (m.retiradoAt != null) ToneChip("Salió del equipo")
                    }
                }
            }

            if (!reparte && !decideEnDock) ProgressWithPct(m.progressPct)

            val meta = buildList {
                val recibio = CoreActivityRules.formatWhen(m.asignadoAt).orEmpty()
                val de = m.asignadoPor?.takeIf { it.isNotBlank() && it != m.nombre }
                    ?.let { " de ${CoreActivityRules.shortName(it)}" }
                    .orEmpty()
                add("Recibió $recibio$de".trim() to NxGlyph.ENTRY.icon)
                m.pasoA.orEmpty().forEach { p ->
                    add(
                        "La pasó a ${CoreActivityRules.shortName(p.nombre)} · ${CoreActivityRules.formatWhen(p.at).orEmpty()}" to
                            NxGlyph.DISPATCH.icon,
                    )
                }
                if (ev?.status == STEP_COMPLETED && !ev.completedAt.isNullOrBlank()) {
                    add("Envió ${CoreActivityRules.formatWhen(ev.completedAt).orEmpty()}" to NxGlyph.PICKUP.icon)
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                meta.forEach { (text, icon) -> NxIconText(text = text, icon = icon, fontSize = 13.sp, color = NxColors.Muted) }
            }

            // Primero la evidencia y después la decisión: los botones tapaban las fotos y se aprobaba sin verlas.
            val cajaDeRevision: @Composable () -> Unit = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(NxShapes.Card)
                        .background(NxColors.WarningSoft)
                        .border(1.dp, NxColors.Warning.copy(alpha = 0.35f), NxShapes.Card)
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    NxIconText(
                        text = if (esCorreccion) {
                            CoreActivityRules.correccionTexto(ev?.correctionSubmittedAt, revisiones)
                        } else {
                            "Ya envió su evidencia: revísala, califícala y apruébala o devuélvela."
                        },
                        icon = NxGlyph.TO_REVIEW.icon,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = NxColors.Slate,
                    )
                    CoreActivityRules.leTocaATexto(m.leTocaA)?.let { Text(it, fontSize = 13.sp, color = NxColors.Slate) }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxPrimaryButton(
                            text = "Aprobar",
                            onClick = { onRevisar(m, RevisionInicial(aprobar = true)) },
                            icon = NxGlyph.APPROVED.icon,
                            modifier = Modifier.weight(1f),
                        )
                        NxSecondaryButton(
                            text = "Devolver",
                            onClick = { onRevisar(m, RevisionInicial(aprobar = false)) },
                            icon = NxGlyph.RETURNED.icon,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
            if (porRevisar && !abierta && !decideEnDock) cajaDeRevision()
            if (decideEnDock && esCorreccion) {
                SoftNote(text = CoreActivityRules.correccionTexto(ev?.correctionSubmittedAt, revisiones), color = NARANJA, icon = NxGlyph.TO_REVIEW.icon)
            }

            if (puedoRevisar && ev?.reviewStatus == "APPROVED") {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val por = ev.reviewedBy?.let { " por ${CoreActivityRules.shortName(it)}" }.orEmpty()
                    val cuando = CoreActivityRules.formatWhen(ev.reviewedAt)?.let { " · $it" }.orEmpty()
                    NxIconText(
                        text = "Aprobada$por$cuando. ¿Encontraste algo mal?",
                        icon = NxGlyph.APPROVED.icon,
                        fontSize = 13.sp,
                        color = NxColors.Muted,
                        modifier = Modifier.weight(1f),
                    )
                    NxSecondaryButton(
                        text = "Devolver",
                        onClick = { onRevisar(m, RevisionInicial(aprobar = false)) },
                        icon = NxGlyph.RETURNED.icon,
                    )
                }
            }

            if (corrigiendo.isNotEmpty()) {
                SoftNote(
                    text = CoreActivityRules.corrigiendoTexto(
                        pasos = corrigiendo,
                        reviewNotes = ev?.reviewNotes,
                        avisarReenvio = puedoRevisar || revisiones.isNotEmpty(),
                    ),
                    color = NARANJA,
                    icon = NxGlyph.CORRECTION.icon,
                )
            }

            if (!decideEnDock) {
                TextButton(onClick = { abierta = !abierta }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text(if (abierta) "Ocultar" else "Ver detalle", color = NxColors.BrandDark, fontWeight = FontWeight.SemiBold)
                }
            }

            if (abierta || decideEnDock) {
                m.indicaciones?.takeIf { it.isNotBlank() }?.let { SoftNote(text = it, icon = NxGlyph.CHAT.icon) }
                when {
                    reparte -> Text(
                        "Su parte fue repartirla" +
                            (if (m.pasoA.isNullOrEmpty()) " (todavía no la pasa a nadie)" else "") +
                            "; no sube evidencias.",
                        fontSize = 13.sp,
                        color = NxColors.Muted,
                    )
                    ev == null -> Text("Aún no empieza a subir evidencias.", fontSize = 13.sp, color = NxColors.Muted)
                    else -> EvidenceContent(
                        ev = ev,
                        coreKind = coreKind,
                        nombre = m.nombre,
                        porCorregir = corrigiendo,
                        corregidos = corregidos,
                        onOpenVisor = onOpenVisor,
                        onDevolverPaso = if (puedoRevisar && ev.status == STEP_COMPLETED) {
                            { step -> onRevisar(m, RevisionInicial(aprobar = false, pasos = listOf(step))) }
                        } else {
                            null
                        },
                    )
                }
                ReviewHistory(
                    revisiones = m.revisiones.orEmpty(),
                    coreKind = coreKind,
                    nombre = m.nombre,
                    onOpenVisor = onOpenVisor,
                )
                val salidas = m.alertasZona.orEmpty()
                if (salidas.isNotEmpty()) {
                    Text(
                        "Salidas de zona (${salidas.size})",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = NxColors.DangerText,
                    )
                    salidas.forEach { salida ->
                        AlertaZonaFila(
                            salida,
                            revisar = if (puedoRevisar && ActivityGeofence.porRevisar(salida.status, salida.revision)) {
                                { RevisarSalidaDeZona(activityId, salida, onHecho = onZonaRevisada) }
                            } else {
                                null
                            },
                        )
                    }
                }
                if (porRevisar && !decideEnDock) cajaDeRevision()
            }
        }
    }
}

/** Pasos, fotos, PDF y formulario de una evidencia (la actual o la copia de una devolución). */
@Composable
private fun EvidenceContent(
    ev: TeamEvidenceDto,
    coreKind: String?,
    nombre: String?,
    etiqueta: String = "",
    porCorregir: List<String> = emptyList(),
    /** Pasos que ya rehizo tras la última devolución. */
    corregidos: List<String> = emptyList(),
    onOpenVisor: (List<EvidencePhoto>, Int) -> Unit,
    onDevolverPaso: ((String) -> Unit)?,
) {
    val set = remember(ev, nombre, etiqueta) { CoreActivityRules.fotosDe(ev, nombre, etiqueta) }
    val pasos = CoreActivityRules.evidenceStepsForKind(coreKind)

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // Las fotos arriba: es lo que se revisa. Los pasos, con su hora, van debajo.
        val puntas = listOfNotNull(
            set.entrada?.let { Triple(if (CoreActivityRules.esComercial(coreKind)) "Inicio" else "Entrada", ev.entryPhotoUploadedAt, STEP_ENTRY) to it },
            set.salida?.let { Triple(if (CoreActivityRules.esComercial(coreKind)) "Conclusión" else "Salida", ev.exitPhotoUploadedAt, STEP_EXIT) to it },
        )
        if (puntas.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                puntas.forEach { (seccion, idx) ->
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        SectionTitle(seccion.first, seccion.second, seccion.third, null)
                        PhotoThumb(set.fotos[idx], 160.dp, conEtiqueta = false) { onOpenVisor(set.fotos, idx) }
                        // Debajo de la foto: arriba la empujaba detrás de la barra de decidir.
                        onDevolverPaso?.let { DevolverPaso(seccion.third, it) }
                    }
                }
            }
        }

        if (set.sitio.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SectionTitle("Fotos en sitio (${set.sitio.size})", ev.evidencePhotosUploadedAt, STEP_PHOTOS, null)
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val porFila = (maxWidth / 150.dp).toInt().coerceIn(2, 4)
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        set.sitio.chunked(porFila).forEach { fila ->
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                fila.forEach { idx ->
                                    Box(Modifier.weight(1f)) { PhotoThumb(set.fotos[idx], 120.dp) { onOpenVisor(set.fotos, idx) } }
                                }
                                repeat(porFila - fila.size) { Spacer(Modifier.weight(1f)) }
                            }
                        }
                    }
                }
                onDevolverPaso?.let { DevolverPaso(STEP_PHOTOS, it) }
            }
        }

        pasos.forEach { step ->
            val hora = CoreActivityRules.horaPaso(ev, step)
            val hecho = hora != null
            val corregir = step in porCorregir
            val corregido = !corregir && hecho && step in corregidos
            val color = when {
                corregir -> nxTinta(NARANJA)
                corregido -> nxTinta(AZUL)
                hecho -> nxTinta(VERDE)
                else -> null
            }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(color?.copy(alpha = 0.08f) ?: NxColors.Card)
                    .border(1.dp, color?.copy(alpha = 0.35f) ?: NxColors.Border, RoundedCornerShape(12.dp))
                    .padding(horizontal = 10.dp, vertical = 8.dp),
            ) {
                NxIconText(
                    text = CoreActivityRules.stepLabel(step, coreKind, ev.deEscritorio == true),
                    icon = when {
                        corregir -> NxGlyph.RETURNED.icon
                        corregido -> NxGlyph.CORRECTION.icon
                        hecho -> NxGlyph.DONE.icon
                        else -> Icons.Outlined.RadioButtonUnchecked
                    },
                    iconTint = color ?: NxColors.Muted,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = NxColors.Slate,
                )
                Text(
                    when {
                        corregir -> "Por corregir"
                        corregido -> "Corregido · ${CoreActivityRules.formatWhen(hora).orEmpty()}"
                        hecho -> CoreActivityRules.formatWhen(hora) ?: "Hecho"
                        else -> "Pendiente"
                    },
                    fontSize = 12.sp,
                    fontWeight = if (corregido) FontWeight.SemiBold else FontWeight.Normal,
                    color = when {
                        corregir -> nxTinta(NARANJA)
                        corregido -> nxTinta(AZUL)
                        else -> NxColors.Muted
                    },
                )
            }
        }

        ev.serviceSheetPdfUrl?.takeIf { it.isNotBlank() }?.let { url ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SectionTitle("Hoja de servicio", ev.serviceSheetUploadedAt, STEP_PDF, onDevolverPaso)
                ProtectedPdfButton(url = url)
            }
        }

        if (ev.serviceSheetData != null) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SectionTitle("Formulario", ev.serviceSheetCompletedAt, STEP_DATA, onDevolverPaso)
                val entries = CoreActivityRules.formEntries(ev.serviceSheetData, coreKind)
                if (entries.isEmpty()) {
                    Text("Sin datos capturados.", fontSize = 13.sp, color = NxColors.Muted)
                }
                entries.forEach { (label, value) ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(NxColors.Sunken)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(label, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = NxColors.Muted)
                        Text(value, fontSize = 15.sp, color = NxColors.Slate, lineHeight = 20.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionTitle(
    titulo: String,
    hora: String?,
    step: String,
    onDevolverPaso: ((String) -> Unit)?,
) {
    Column {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(titulo, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            CoreActivityRules.formatWhen(hora)?.let { Text(it, fontSize = 12.sp, color = NxColors.Muted) }
        }
        if (onDevolverPaso != null) DevolverPaso(step, onDevolverPaso)
    }
}

@Composable
private fun DevolverPaso(step: String, onDevolverPaso: (String) -> Unit) {
    NxIconText(
        text = "Devolver este paso",
        icon = NxGlyph.RETURNED.icon,
        fontSize = 13.sp,
        fontWeight = FontWeight.SemiBold,
        color = NxColors.BrandDark,
        modifier = Modifier
            .heightIn(min = NxMedidas.Tactil)
            .clickable { onDevolverPaso(step) },
    )
}

@Composable
private fun PhotoThumb(foto: EvidencePhoto, height: Dp, conEtiqueta: Boolean = true, onOpen: () -> Unit) {
    val context = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(height)
                .clip(RoundedCornerShape(12.dp))
                .background(NxColors.Slate)
                .clickable(onClick = onOpen),
        ) {
            ProtectedImage(url = foto.url, contentDescription = foto.titulo, modifier = Modifier.fillMaxSize())
        }
        // Bajo «Entrada» o «Salida» repetía lo mismo.
        if (conEtiqueta) Text(foto.etiqueta, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate, maxLines = 1)
        val lat = foto.lat
        val lng = foto.lng
        if (lat != null && lng != null) {
            NxIconText(
                text = "Ver en mapa",
                icon = Icons.Outlined.LocationOn,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.BrandDark,
                modifier = Modifier.heightIn(min = NxMedidas.Tactil).clickable { openMapsAt(context, lat, lng) },
            )
        }
    }
}

@Composable
private fun ReviewHistory(
    revisiones: List<TeamEvidenceReviewDto>,
    coreKind: String?,
    nombre: String?,
    onOpenVisor: (List<EvidencePhoto>, Int) -> Unit,
) {
    if (revisiones.isEmpty()) return
    var abierta by remember { mutableStateOf<Long?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Revisiones (${revisiones.size})", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
        revisiones.forEach { r ->
            val tone = CoreActivityRules.reviewDecisionUi(r.decision)
            val color = nxTinta(tone.color ?: NARANJA)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(color.copy(alpha = 0.06f))
                    .border(1.dp, color.copy(alpha = 0.25f), RoundedCornerShape(8.dp))
                    .padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(tone.label, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
                Text(
                    "${CoreActivityRules.shortName(r.revisor).ifBlank { "—" }} · ${CoreActivityRules.formatWhen(r.at).orEmpty()}",
                    fontSize = 12.sp,
                    color = NxColors.Muted,
                )
                r.calificacion?.takeIf { it > 0 }?.let { StarsText(it) }
                if (r.decision == "DEVUELTA_PASOS" && !r.pasos.isNullOrEmpty()) {
                    Text(
                        "Corregir: ${r.pasos.joinToString(", ") { CoreActivityRules.stepLabel(it, coreKind) }}",
                        fontSize = 13.sp,
                        color = NxColors.Muted,
                    )
                }
                r.observaciones?.takeIf { it.isNotBlank() }?.let {
                    Text(it, fontSize = 13.sp, color = NxColors.Slate, lineHeight = 19.sp)
                }
                val snapshot = r.snapshot
                if (snapshot != null) {
                    Text(
                        if (abierta == r.id) "Ocultar lo que se devolvió" else "Ver lo que se devolvió",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = NxColors.BrandDark,
                        modifier = Modifier
                            .heightIn(min = NxMedidas.Tactil)
                            .clickable { abierta = if (abierta == r.id) null else r.id },
                    )
                    if (abierta == r.id) {
                        EvidenceContent(
                            ev = snapshot,
                            coreKind = coreKind,
                            nombre = nombre,
                            etiqueta = " (devuelta)",
                            onOpenVisor = onOpenVisor,
                            onDevolverPaso = null,
                        )
                    }
                }
            }
        }
    }
}

/** Visor grande: se desliza entre fotos y abre la ubicación en el mapa. */
@Composable
fun EvidencePhotoViewer(fotos: List<EvidencePhoto>, startIndex: Int, onClose: () -> Unit) {
    if (fotos.isEmpty()) return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val pagerState = rememberPagerState(initialPage = startIndex.coerceIn(0, fotos.lastIndex)) { fotos.size }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        NxVentanaCompleta(oscuro = true)
        Surface(modifier = Modifier.fillMaxSize(), color = NxTokens.Dark.Bg.copy(alpha = 0.95f)) {
            Column(Modifier.fillMaxSize().systemBarsPadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val page = pagerState.currentPage
                val foto = fotos.getOrNull(page)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(foto?.titulo.orEmpty(), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Text(
                            listOfNotNull(CoreActivityRules.formatWhen(foto?.at), "${page + 1} de ${fotos.size}")
                                .joinToString(" · "),
                            color = Color.White.copy(alpha = 0.8f),
                            fontSize = 13.sp,
                        )
                    }
                    IconButton(onClick = onClose, modifier = Modifier.size(NxMedidas.Tactil)) {
                        Icon(Icons.Outlined.Close, contentDescription = "Cerrar", tint = Color.White)
                    }
                }
                HorizontalPager(state = pagerState, modifier = Modifier.fillMaxWidth().weight(1f)) { p ->
                    ProtectedImage(
                        url = fotos[p].url,
                        contentDescription = fotos[p].titulo,
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Fit,
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    IconButton(
                        onClick = { scope.launch { pagerState.animateScrollToPage(page - 1) } },
                        enabled = page > 0,
                        modifier = Modifier.size(NxMedidas.Tactil),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Outlined.ArrowBack,
                            contentDescription = "Foto anterior",
                            tint = Color.White.copy(alpha = if (page > 0) 1f else 0.4f),
                        )
                    }
                    Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                        val lat = foto?.lat
                        val lng = foto?.lng
                        if (lat != null && lng != null) {
                            TextButton(onClick = { openMapsAt(context, lat, lng) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                                Icon(Icons.Outlined.LocationOn, contentDescription = null, tint = Color.White)
                                Spacer(Modifier.width(6.dp))
                                Text("Ver en mapa", color = Color.White, fontWeight = FontWeight.SemiBold)
                            }
                        } else {
                            Text("Sin ubicación registrada", color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp)
                        }
                    }
                    IconButton(
                        onClick = { scope.launch { pagerState.animateScrollToPage(page + 1) } },
                        enabled = page < fotos.lastIndex,
                        modifier = Modifier.size(NxMedidas.Tactil),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Outlined.ArrowForward,
                            contentDescription = "Foto siguiente",
                            tint = Color.White.copy(alpha = if (page < fotos.lastIndex) 1f else 0.4f),
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ReviewSheet(
    activityId: Long,
    m: TeamEvidenceMemberDto,
    coreKind: String?,
    inicial: RevisionInicial,
    onDismiss: () -> Unit,
    onDone: (TeamEvidenceResponseDto, String) -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()
    val pasos = CoreActivityRules.evidenceStepsForKind(coreKind)
    var aprobar by remember { mutableStateOf(inicial.aprobar) }
    var todo by remember { mutableStateOf(false) }
    var marcados by remember { mutableStateOf(inicial.pasos.toSet()) }
    // 5★ ya puestas al aprobar; se cambian si hace falta (Adam, 19-12).
    var calificacion by remember { mutableIntStateOf(if (inicial.aprobar) 5 else 0) }
    var observaciones by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val nombre = CoreActivityRules.shortName(m.nombre)

    val faltan = CoreActivityRules.revisionFaltantes(aprobar, todo, marcados.size, calificacion, observaciones)
    val enviar: () -> Unit = enviar@{
        if (faltan.isNotEmpty()) return@enviar
        scope.launch {
            saving = true
            error = null
            try {
                val pasosElegidos = pasos.filter { it in marcados }
                val nuevo = withContext(Dispatchers.IO) {
                    repo.reviewTeamEvidence(
                        activityId,
                        m.userId,
                        RevisarEvidenciaRequest(
                            decision = if (aprobar) "aprobar" else "devolver",
                            pasos = if (!aprobar && !todo) pasosElegidos else null,
                            todo = if (!aprobar) todo else null,
                            observaciones = observaciones.trim(),
                            calificacion = calificacion,
                        ),
                    )
                }
                val texto = when {
                    aprobar -> "Aprobaste la evidencia de $nombre."
                    todo -> "Devolviste toda la evidencia a $nombre: la rehace desde cero."
                    else -> "Devolviste ${pasosElegidos.size} paso${if (pasosElegidos.size == 1) "" else "s"} a $nombre."
                }
                onDone(nuevo, texto)
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo guardar la revisión")
            } finally {
                saving = false
            }
        }
    }

    val n = marcados.size
    NxSheet(
        onDismiss = { if (!saving) onDismiss() },
        titulo = "Revisar a $nombre",
        etiquetaAccion = when {
            aprobar -> "Aprobar"
            todo -> "Devolver todo"
            n > 0 -> "Devolver $n paso${if (n == 1) "" else "s"}"
            else -> "Devolver"
        },
        onAccion = enviar,
        accionHabilitada = faltan.isEmpty(),
        accionCargando = saving,
        motivoDeshabilitada = "Falta: ${faltan.joinToString(", ")}.",
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            PersonAvatar(m.nombre, m.avatarUrl, 40.dp, userId = m.userId)
            Text(
                "Tu decisión, la calificación y tus observaciones le llegan y quedan en el historial.",
                fontSize = 13.sp,
                color = NxColors.Muted,
                modifier = Modifier.weight(1f),
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DecisionToggle("Aprobar", aprobar, VERDE, Modifier.weight(1f), NxGlyph.APPROVED.icon) { aprobar = true }
            DecisionToggle("Devolver", !aprobar, NARANJA, Modifier.weight(1f), NxGlyph.RETURNED.icon) { aprobar = false }
        }

        if (!aprobar) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("¿Qué debe rehacer?", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
                ScopeOption(
                    selected = !todo,
                    color = NARANJA,
                    title = "Solo algunos pasos",
                    subtitle = "Corrige únicamente lo que marques; lo demás se queda.",
                ) { todo = false }
                if (!todo) {
                    Column(Modifier.padding(start = 12.dp)) {
                        pasos.forEach { step ->
                            val checked = step in marcados
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = NxMedidas.Tactil)
                                    .clickable { marcados = if (checked) marcados - step else marcados + step },
                            ) {
                                Checkbox(
                                    checked = checked,
                                    onCheckedChange = { on -> marcados = if (on) marcados + step else marcados - step },
                                )
                                Text(CoreActivityRules.stepLabel(step, coreKind), fontSize = 15.sp, color = NxColors.Slate)
                            }
                        }
                    }
                }
                ScopeOption(
                    selected = todo,
                    color = ROJO,
                    title = "Toda la actividad",
                    subtitle = "Sus evidencias se vacían y las vuelve a subir desde cero. " +
                        "Lo que había queda guardado en el historial.",
                ) { todo = true }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Eficiencia de $nombre", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            Row(verticalAlignment = Alignment.CenterVertically) {
                (1..5).forEach { n ->
                    Box(
                        modifier = Modifier.size(NxMedidas.Tactil).clickable { calificacion = n },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.Rounded.Star,
                            contentDescription = null,
                            tint = if (n <= calificacion) NxColors.WarningText else NxColors.BorderStrong,
                            modifier = Modifier.size(30.dp),
                        )
                    }
                }
                Spacer(Modifier.size(6.dp))
                Text(
                    if (calificacion > 0) CoreActivityRules.califLabel(calificacion) else "Toca una estrella",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (calificacion > 0) NxColors.Slate else NxColors.Muted,
                )
            }
        }

        OutlinedTextField(
            value = observaciones,
            onValueChange = { observaciones = it.take(2000) },
            label = { Text(if (aprobar) "Nota (opcional)" else "¿Qué debe corregir y por qué?") },
            placeholder = {
                Text(
                    if (aprobar) {
                        "Ej. Fotos claras, hoja firmada por el gerente y dejó el sitio limpio."
                    } else {
                        "Ej. La foto de salida no muestra el equipo instalado; tómala de frente."
                    },
                )
            },
            minLines = 4,
            enabled = !saving,
            modifier = Modifier.fillMaxWidth(),
        )

        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
    }
}

@Composable
private fun DecisionToggle(
    label: String,
    selected: Boolean,
    color: Long,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val c = nxTinta(color)
    Box(
        modifier = modifier
            .heightIn(min = 50.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (selected) c.copy(alpha = 0.12f) else NxColors.Card)
            .border(2.dp, if (selected) c else NxColors.Border, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        NxIconText(
            text = label,
            icon = icon,
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
            color = if (selected) c else NxColors.Slate,
        )
    }
}

@Composable
private fun ScopeOption(
    selected: Boolean,
    color: Long,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
) {
    val c = nxTinta(color)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(if (selected) c.copy(alpha = 0.08f) else NxColors.Card)
            .border(1.5.dp, if (selected) c else NxColors.Border, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.Top,
    ) {
        RadioButton(selected = selected, onClick = onClick)
        Column(Modifier.weight(1f).padding(top = 10.dp)) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            Text(subtitle, fontSize = 13.sp, color = NxColors.Muted)
        }
    }
}
