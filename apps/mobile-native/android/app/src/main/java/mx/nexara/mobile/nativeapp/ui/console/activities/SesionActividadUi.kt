package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ActivityAssigneeRefDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton

fun ActivityAssigneeRefDto.sesion(): SesionActividad = SesionActividad(
    enCurso = enCurso,
    enPausa = enPausa,
    pausaTipo = pausaTipo,
    pausadaAt = pausadaAt,
    pausadaPor = pausadaPor,
    motivoPausa = motivoPausa,
    sesionAbiertaDesde = sesionAbiertaDesde,
)

fun TeamBoardOpenActivityDto.sesion(): SesionActividad = SesionActividad(
    enCurso = enCurso,
    enPausa = enPausa,
    pausaTipo = pausaTipo,
    pausadaAt = pausadaAt,
    pausadaPor = pausadaPor,
    motivoPausa = motivoPausa,
    sesionAbiertaDesde = sesionAbiertaDesde,
)

private fun horaLocal(iso: String?): String? =
    iso?.let { CoreActivityRules.formatClock(it) }?.takeIf { it != "—" }

/**
 * Reloj propio en el detalle de mi actividad: «En pausa» + «Reanudar actividad», o
 * «Reloj corriendo» + «Pausar». Sin datos de sesión (API vieja) no pinta nada.
 * Subir cualquier evidencia también lo reanuda: eso lo hace el servidor.
 */
@Composable
fun SesionPropiaPanel(
    activityId: Long,
    sesion: SesionActividad,
    miId: Long?,
    despachador: Boolean,
    estatus: String?,
    onDone: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val reanudable = SesionActividadRules.puedeReanudar(sesion, despachador, estatus)
    val pausable = !despachador && SesionActividadRules.puedePausar(sesion, estatus)
    if (!reanudable && !pausable) return

    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()
    var guardando by remember(activityId) { mutableStateOf(false) }
    var error by remember(activityId) { mutableStateOf<String?>(null) }
    var pidiendoMotivo by remember(activityId) { mutableStateOf(false) }

    val tono = if (reanudable) nxTinta(CoreActivityRules.NARANJA) else nxTinta(CoreActivityRules.VERDE)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(tono.copy(alpha = 0.07f))
            .border(1.dp, tono.copy(alpha = 0.3f), RoundedCornerShape(16.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (reanudable) {
            Text("En pausa", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
            SesionActividadRules.textoPausa(sesion, miId = miId, propia = true)?.let {
                Text(it, fontSize = 13.sp, color = NxColors.Muted)
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = nxTinta(CoreActivityRules.ROJO)) }
            NxPrimaryButton(
                text = if (guardando) "Reanudando…" else "Reanudar actividad",
                onClick = {
                    scope.launch {
                        guardando = true
                        error = null
                        try {
                            withContext(Dispatchers.IO) { repo.reanudarActividad(activityId) }
                            onDone("Tu reloj volvió a correr")
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo reanudar la actividad")
                        } finally {
                            guardando = false
                        }
                    }
                },
                enabled = !guardando,
                modifier = Modifier,
            )
            Text(SesionActividadRules.AYUDA_REANUDAR, fontSize = 12.sp, color = NxColors.Muted)
        } else {
            Text(
                SesionActividadRules.textoCorriendo(horaLocal(sesion.sesionAbiertaDesde)),
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = NxColors.Slate,
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = nxTinta(CoreActivityRules.ROJO)) }
            NxSecondaryButton(
                text = if (guardando) "Pausando…" else "Pausar",
                onClick = { error = null; pidiendoMotivo = true },
                enabled = !guardando,
            )
        }
    }

    if (pidiendoMotivo) {
        PausarPropiaDialog(
            activityId = activityId,
            onDismiss = { pidiendoMotivo = false },
            onDone = { mensaje ->
                pidiendoMotivo = false
                onDone(mensaje)
            },
        )
    }
}

/**
 * Diálogo de «Pausar actividad» (motivo opcional) con la llamada a
 * `me/activities/:id/pausar`. Lo comparten el panel del detalle, el dock del
 * detalle y la tarjeta «Ahora» de Inicio: una sola implementación.
 */
@Composable
fun PausarPropiaDialog(
    activityId: Long,
    onDismiss: () -> Unit,
    onDone: (String) -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()
    var guardando by remember(activityId) { mutableStateOf(false) }
    var error by remember(activityId) { mutableStateOf<String?>(null) }
    var motivo by remember(activityId) { mutableStateOf("") }
    val errorMotivo = SesionActividadRules.errorMotivoPropio(motivo)
    AlertDialog(
        onDismissRequest = { if (!guardando) onDismiss() },
        title = { Text(SesionActividadRules.TITULO_PAUSA_PROPIA) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(SesionActividadRules.TEXTO_PAUSA_PROPIA, fontSize = 13.sp)
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it.take(SesionActividadRules.MOTIVO_PAUSA_MAX + 20) },
                    label = { Text("Motivo (opcional)") },
                    isError = errorMotivo != null,
                    supportingText = errorMotivo?.let { { Text(it) } },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = nxTinta(CoreActivityRules.ROJO)) }
            }
        },
        confirmButton = {
            TextButton(
                modifier = Modifier.heightIn(min = 48.dp),
                enabled = !guardando && errorMotivo == null,
                onClick = {
                    scope.launch {
                        guardando = true
                        error = null
                        try {
                            withContext(Dispatchers.IO) { repo.pausarActividad(activityId, motivo) }
                            onDone("Actividad en pausa")
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo pausar la actividad")
                        } finally {
                            guardando = false
                        }
                    }
                },
            ) { Text(if (guardando) "Pausando…" else "Pausar") }
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), enabled = !guardando, onClick = onDismiss) { Text("Cancelar") }
        },
    )
}

/**
 * En el día de una persona: su jefe (o el CEO) le pausa una actividad con el reloj
 * corriendo, siempre con motivo. Las que ya están en pausa solo se muestran.
 * Quién lo ve lo decide `puedePausar` de `me/board/:userId`; el API vuelve a validar.
 */
@Composable
fun PausarDeEquipoPanel(
    userId: Long,
    nombre: String?,
    actividades: List<TeamBoardOpenActivityDto>,
    onDone: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val conReloj = actividades.filter { it.enCurso == true || it.enPausa == true }
    if (conReloj.isEmpty()) return

    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()
    var objetivo by remember(userId) { mutableStateOf<TeamBoardOpenActivityDto?>(null) }
    var motivo by remember(userId) { mutableStateOf("") }
    var intento by remember(userId) { mutableStateOf(false) }
    var guardando by remember(userId) { mutableStateOf(false) }
    var error by remember(userId) { mutableStateOf<String?>(null) }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        conReloj.forEach { a ->
            val s = a.sesion()
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(NxColors.Surface)
                    .border(1.dp, NxUi.Border, RoundedCornerShape(12.dp))
                    .padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val encabezado = listOfNotNull(
                        a.anNumber?.takeIf { it.isNotBlank() },
                        a.titulo?.takeIf { it.isNotBlank() },
                    )
                    Text(
                        encabezado.joinToString("\n").ifBlank { "Actividad #${a.id}" },
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = NxColors.Slate,
                        modifier = Modifier.weight(1f),
                        maxLines = if (encabezado.size > 1) 3 else 2,
                    )
                    if (a.enPausa == true) {
                        ToneChip("En pausa", CoreActivityRules.NARANJA)
                    } else {
                        ToneChip("Reloj corriendo", CoreActivityRules.VERDE)
                    }
                }
                SesionActividadRules.textoPausa(s, propia = false)?.let {
                    Text(it, fontSize = 12.sp, color = NxColors.Muted)
                }
                if (SesionActividadRules.puedePausar(s, a.estatus)) {
                    NxSecondaryButton(
                        text = "Pausar",
                        onClick = { objetivo = a; motivo = ""; intento = false; error = null },
                    )
                }
            }
        }
    }

    objetivo?.let { a ->
        val errorMotivo = SesionActividadRules.errorMotivoPausa(motivo)
        AlertDialog(
            onDismissRequest = { if (!guardando) objetivo = null },
            title = { Text("Pausar actividad") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Se detiene el reloj de ${SesionActividadRules.primerNombre(nombre).ifBlank { "esta persona" }} " +
                            "en «${a.titulo?.takeIf { it.isNotBlank() } ?: "la actividad"}». Le llega un aviso con tu motivo.",
                        fontSize = 13.sp,
                    )
                    OutlinedTextField(
                        value = motivo,
                        onValueChange = { motivo = it.take(SesionActividadRules.MOTIVO_PAUSA_MAX + 20) },
                        label = { Text("¿Por qué la pausas? *") },
                        placeholder = { Text(SesionActividadRules.PLACEHOLDER_MOTIVO_JEFE) },
                        isError = intento && errorMotivo != null,
                        supportingText = if (intento && errorMotivo != null) {
                            { Text(errorMotivo) }
                        } else {
                            null
                        },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = nxTinta(CoreActivityRules.ROJO)) }
                }
            },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = 48.dp),
                    enabled = !guardando,
                    onClick = {
                        intento = true
                        if (errorMotivo != null) return@TextButton
                        scope.launch {
                            guardando = true
                            error = null
                            try {
                                withContext(Dispatchers.IO) {
                                    repo.pausarActividadDeEquipo(userId, a.id, motivo)
                                }
                                objetivo = null
                                onDone(SesionActividadRules.avisoPausaDeEquipo(nombre))
                            } catch (e: Exception) {
                                error = e.toUserMessage("No se pudo pausar la actividad")
                            } finally {
                                guardando = false
                            }
                        }
                    },
                ) { Text(if (guardando) "Pausando…" else "Pausar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), enabled = !guardando, onClick = { objetivo = null }) { Text("Cancelar") }
            },
        )
    }
}
