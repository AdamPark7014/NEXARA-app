package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import mx.nexara.mobile.nativeapp.data.api.ActivityAccionesDto
import mx.nexara.mobile.nativeapp.data.api.CausaIncumplimientoDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import androidx.compose.material.icons.outlined.MoreHoriz

/**
 * «Cancelar actividad», «Pasar a otro compañero», «Registrar incumplimiento» y
 * «Reprogramar». Solo aparecen si la API dice que quien consulta puede
 * (`GET activities/:id/acciones`); al guardar lo vuelve a validar.
 * [onDone] recibe el mensaje de éxito y recarga el detalle.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ActivitySuperiorActions(
    activityId: Long,
    refreshKey: Int,
    onDone: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val repo = remember(context) { ConsoleRepository(context) }
    val coreRepo = remember(context) { CoreActivitiesRepository(context) }
    var acciones by remember(activityId) { mutableStateOf<ActivityAccionesDto?>(null) }
    var dialogo by remember { mutableStateOf<ActivitySuperiorRules.Accion?>(null) }

    LaunchedEffect(activityId, refreshKey) {
        // Opcional: sin respuesta (403, sin red) no se muestra nada.
        acciones = withContext(Dispatchers.IO) { runCatching { repo.activityActions(activityId) }.getOrNull() }
    }

    val a = acciones ?: return
    if (!ActivitySuperiorRules.muestraAcciones(a)) return
    val minimo = ActivitySuperiorRules.motivoMinimo(a)

    // Todas las acciones en UN menú: cuatro botones de contorno apilados se comían media pantalla
    // antes de ver el trabajo. Lo destructivo va en rojo dentro del menú.
    var menu by remember { mutableStateOf(false) }
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
        TextButton(
            onClick = { menu = true },
            modifier = Modifier.heightIn(min = NxMedidas.Tactil),
        ) {
            Icon(Icons.Outlined.MoreHoriz, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(20.dp))
            Text(
                "Acciones",
                style = androidx.compose.material3.MaterialTheme.typography.labelLarge,
                color = NxColors.BrandDark,
                modifier = Modifier.padding(start = 6.dp),
            )
        }
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            ActivitySuperiorRules.botones(a).forEach { accion ->
                val peligro = accion == ActivitySuperiorRules.Accion.CANCELAR ||
                    accion == ActivitySuperiorRules.Accion.NO_CUMPLIDA
                val tinta = if (peligro) NxColors.DangerText else NxColors.Slate
                DropdownMenuItem(
                    text = {
                        Text(
                            when (accion) {
                                ActivitySuperiorRules.Accion.PASAR -> "Pasar a otro compañero"
                                ActivitySuperiorRules.Accion.NO_CUMPLIDA -> "Registrar incumplimiento"
                                ActivitySuperiorRules.Accion.REPROGRAMAR -> "Reprogramar"
                                ActivitySuperiorRules.Accion.CANCELAR -> "Cancelar actividad"
                            },
                            color = tinta,
                        )
                    },
                    leadingIcon = {
                        Icon(
                            when (accion) {
                                ActivitySuperiorRules.Accion.PASAR -> Icons.Outlined.SwapHoriz
                                ActivitySuperiorRules.Accion.NO_CUMPLIDA -> Icons.Outlined.EventBusy
                                ActivitySuperiorRules.Accion.REPROGRAMAR -> Icons.Outlined.CalendarMonth
                                ActivitySuperiorRules.Accion.CANCELAR -> Icons.Outlined.Block
                            },
                            contentDescription = null,
                            tint = tinta,
                            modifier = Modifier.size(20.dp),
                        )
                    },
                    onClick = {
                        menu = false
                        dialogo = accion
                    },
                )
            }
        }
    }

    when (dialogo) {
        ActivitySuperiorRules.Accion.CANCELAR -> CancelarActividadDialog(
            minimo = minimo,
            onDismiss = { dialogo = null },
            onConfirm = { motivo ->
                withContext(Dispatchers.IO) { repo.cancelActivity(activityId, motivo) }
                dialogo = null
                onDone("La actividad quedó cancelada y se avisó al equipo, a sus jefes y a dirección general.")
            },
        )
        ActivitySuperiorRules.Accion.PASAR -> PasarActividadDialog(
            acciones = a,
            minimo = minimo,
            cargarEquipo = { withContext(Dispatchers.IO) { coreRepo.board() }.users.orEmpty() },
            onDismiss = { dialogo = null },
            onConfirm = { de, para, motivo ->
                withContext(Dispatchers.IO) { repo.reassignActivity(activityId, de, para.id, motivo) }
                dialogo = null
                val quien = CoreActivityRules.shortName(para.nombre).ifBlank { "tu compañero" }
                onDone("La actividad pasó a $quien y continuará donde se quedó con sus propias fotos de entrada y salida.")
            },
        )
        ActivitySuperiorRules.Accion.NO_CUMPLIDA -> NoCumplidaDialog(
            causas = ActivitySuperiorRules.causas(a),
            minimo = minimo,
            onDismiss = { dialogo = null },
            onConfirm = { causa, observaciones ->
                withContext(Dispatchers.IO) { repo.registrarNoCumplida(activityId, causa, observaciones) }
                dialogo = null
                onDone("La actividad quedó como no cumplida y se avisó a quienes la tenían, al responsable y a sus jefes.")
            },
        )
        ActivitySuperiorRules.Accion.REPROGRAMAR -> ReprogramarDialog(
            minimo = minimo,
            onDismiss = { dialogo = null },
            onConfirm = { fechaIso, motivo ->
                withContext(Dispatchers.IO) { repo.reprogramarNoCumplida(activityId, fechaIso, motivo) }
                dialogo = null
                val cuando = CoreActivityRules.formatWhen(fechaIso)?.let { " para $it" }.orEmpty()
                onDone("La actividad se reabrió$cuando y el incumplimiento queda en el historial.")
            },
        )
        null -> Unit
    }
}

@Composable
private fun MotivoField(
    motivo: String,
    onChange: (String) -> Unit,
    minimo: Int,
    placeholder: String,
    enabled: Boolean,
    label: String = "Motivo *",
) {
    val ok = ActivitySuperiorRules.motivoOk(motivo, minimo)
    OutlinedTextField(
        value = motivo,
        onValueChange = { onChange(it.take(ActivitySuperiorRules.TEXTO_MAXIMO)) },
        label = { Text(label) },
        placeholder = { Text(placeholder) },
        minLines = 3,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
    )
    Text(
        "${ActivitySuperiorRules.motivoLimpio(motivo).length}/$minimo caracteres mínimo",
        fontSize = 12.sp,
        color = if (ok) NxColors.Fg2 else NxColors.DangerText,
    )
}

@Composable
private fun CancelarActividadDialog(
    minimo: Int,
    onDismiss: () -> Unit,
    onConfirm: suspend (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var motivo by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val ok = ActivitySuperiorRules.motivoOk(motivo, minimo)

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text("Cancelar actividad", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "La actividad quedará como «Cancelada» con tu motivo en el historial y se avisa a quienes la ejecutan, " +
                        "al responsable, a sus jefes y a dirección general.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
                MotivoField(
                    motivo = motivo,
                    onChange = { motivo = it },
                    minimo = minimo,
                    placeholder = "Ej. El cliente pospuso el servicio hasta nuevo aviso.",
                    enabled = !saving,
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (saving) "Cancelando…" else "Cancelar actividad",
                onClick = {
                    scope.launch {
                        saving = true
                        error = null
                        try {
                            onConfirm(ActivitySuperiorRules.motivoLimpio(motivo))
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo cancelar la actividad")
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = ok && !saving,
                containerColor = NxColors.Danger,
                modifier = Modifier,
            )
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onDismiss, enabled = !saving) { Text("Volver") }
        },
    )
}

@Composable
private fun PasarActividadDialog(
    acciones: ActivityAccionesDto,
    minimo: Int,
    cargarEquipo: suspend () -> List<TeamBoardUserDto>,
    onDismiss: () -> Unit,
    onConfirm: suspend (deUsuarioId: Long, para: TeamBoardUserDto, motivo: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val salen = remember(acciones) { ActivitySuperiorRules.quienesSalen(acciones) }
    var deId by remember { mutableStateOf(salen.singleOrNull()?.userId) }
    var para by remember { mutableStateOf<TeamBoardUserDto?>(null) }
    var equipo by remember { mutableStateOf<List<TeamBoardUserDto>?>(null) }
    var equipoError by remember { mutableStateOf<String?>(null) }
    var motivo by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        try {
            equipo = cargarEquipo()
        } catch (e: Exception) {
            equipo = emptyList()
            equipoError = e.toUserMessage("No se pudo cargar tu equipo")
        }
    }

    val entran = ActivitySuperiorRules.quienesEntran(equipo.orEmpty(), acciones)
    val listo = deId != null && para != null && ActivitySuperiorRules.motivoOk(motivo, minimo)

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text("Pasar a otro compañero", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "Quien la recibe continúa donde se quedó, ve el avance anterior y toma sus propias fotos " +
                        "de entrada y salida, y el avance de quien sale queda guardado.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
                Text("Quién la deja *", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
                salen.forEach { p ->
                    val on = deId == p.userId
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (on) NxColors.BrandSoft.copy(alpha = 0.5f) else NxColors.Card)
                            .border(1.dp, if (on) NxColors.Brand else NxColors.Border, RoundedCornerShape(8.dp))
                            .clickable(enabled = !saving) { deId = p.userId },
                    ) {
                        RadioButton(selected = on, onClick = { deId = p.userId }, enabled = !saving)
                        Text(ActivitySuperiorRules.etiquetaPersona(p), fontSize = 13.sp, color = NxColors.Slate)
                    }
                }

                Text(
                    "Compañero que la continúa *",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Muted,
                )
                CompaneroPicker(
                    opciones = entran,
                    elegido = para,
                    cargando = equipo == null,
                    enabled = !saving,
                    onElegir = { para = it },
                )
                equipoError?.let { Text(it, fontSize = 12.sp, color = NxColors.DangerText) }
                if (equipo != null && equipoError == null && entran.isEmpty()) {
                    Text("No encontramos compañeros disponibles para ti.", fontSize = 12.sp, color = NxColors.Muted)
                }

                MotivoField(
                    motivo = motivo,
                    onChange = { motivo = it },
                    minimo = minimo,
                    placeholder = "Ej. Se enfermó y no puede terminar hoy.",
                    enabled = !saving,
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (saving) "Pasando…" else "Pasar actividad",
                onClick = {
                    val de = deId ?: return@NxPrimaryButton
                    val destino = para ?: return@NxPrimaryButton
                    scope.launch {
                        saving = true
                        error = null
                        try {
                            onConfirm(de, destino, ActivitySuperiorRules.motivoLimpio(motivo))
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo pasar la actividad")
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = listo && !saving,
                containerColor = NxColors.Brand,
                modifier = Modifier,
            )
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onDismiss, enabled = !saving) { Text("Volver") }
        },
    )
}

/** «Registrar incumplimiento»: causa del catálogo y observaciones con el mismo mínimo que cancelar. */
@Composable
private fun NoCumplidaDialog(
    causas: List<CausaIncumplimientoDto>,
    minimo: Int,
    onDismiss: () -> Unit,
    onConfirm: suspend (causa: String, observaciones: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var causa by remember { mutableStateOf<String?>(null) }
    var observaciones by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val listo = ActivitySuperiorRules.incumplimientoListo(causa, observaciones, minimo)

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text("Registrar incumplimiento", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "La actividad se cierra como «No cumplida»: ya no admite evidencia ni se puede iniciar, " +
                        "y cuenta en los KPI de quienes no la entregaron.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
                Text("Causa *", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Muted)
                causas.forEach { opcion ->
                    val clave = opcion.clave.orEmpty()
                    val on = causa == clave
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (on) NxColors.DangerSoft else NxColors.Card)
                            .border(1.dp, if (on) NxColors.Danger else NxColors.Border, RoundedCornerShape(8.dp))
                            .clickable(enabled = !saving) { causa = clave },
                    ) {
                        RadioButton(selected = on, onClick = { causa = clave }, enabled = !saving)
                        Text(
                            opcion.etiqueta.orEmpty().ifBlank { ActivitySuperiorRules.etiquetaCausa(clave) },
                            fontSize = 13.sp,
                            color = NxColors.Slate,
                            modifier = Modifier.padding(end = 10.dp),
                        )
                    }
                }
                MotivoField(
                    motivo = observaciones,
                    onChange = { observaciones = it },
                    minimo = minimo,
                    placeholder = "Ej. El cliente no dio acceso al sitio y no hubo forma de reagendar hoy.",
                    enabled = !saving,
                    label = "Observaciones *",
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (saving) "Registrando…" else "Registrar",
                onClick = {
                    val elegida = causa ?: return@NxPrimaryButton
                    scope.launch {
                        saving = true
                        error = null
                        try {
                            onConfirm(elegida, ActivitySuperiorRules.motivoLimpio(observaciones))
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo registrar el incumplimiento")
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = listo && !saving,
                containerColor = NxColors.Danger,
                modifier = Modifier,
            )
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onDismiss, enabled = !saving) { Text("Volver") }
        },
    )
}

/** «Reprogramar» una no cumplida: nuevo día y hora de inicio, y por qué. */
@Composable
private fun ReprogramarDialog(
    minimo: Int,
    onDismiss: () -> Unit,
    onConfirm: suspend (fechaIso: String, motivo: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var fecha by remember { mutableStateOf("") }
    var motivo by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val iso = CoreActivityRules.localInputToIso(fecha)
    val fechaOk = ActivitySuperiorRules.fechaReprogramadaOk(iso)
    val listo = fechaOk && ActivitySuperiorRules.motivoOk(motivo, minimo)

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text("Reprogramar", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "La actividad se reabre con la nueva fecha y el equipo recibe el aviso, pero el incumplimiento " +
                        "no se borra y sigue contando en los KPI.",
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                )
                DateTimePickerField(
                    label = "Nuevo inicio *",
                    value = fecha,
                    onValueChange = { fecha = it },
                )
                if (fecha.isNotBlank() && !fechaOk) {
                    Text(
                        "Elige un día y una hora posteriores a este momento.",
                        fontSize = 12.sp,
                        color = NxColors.DangerText,
                    )
                }
                MotivoField(
                    motivo = motivo,
                    onChange = { motivo = it },
                    minimo = minimo,
                    placeholder = "Ej. El cliente confirmó acceso para el lunes temprano.",
                    enabled = !saving,
                )
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (saving) "Reprogramando…" else "Reprogramar",
                onClick = {
                    val nueva = iso ?: return@NxPrimaryButton
                    scope.launch {
                        saving = true
                        error = null
                        try {
                            onConfirm(nueva, ActivitySuperiorRules.motivoLimpio(motivo))
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo reprogramar la actividad")
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = listo && !saving,
                containerColor = NxColors.Brand,
                modifier = Modifier,
            )
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onDismiss, enabled = !saving) { Text("Volver") }
        },
    )
}

@Composable
private fun CompaneroPicker(
    opciones: List<TeamBoardUserDto>,
    elegido: TeamBoardUserDto?,
    cargando: Boolean,
    enabled: Boolean,
    onElegir: (TeamBoardUserDto) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth()) {
        OutlinedButton(
            onClick = { open = true },
            enabled = enabled && !cargando && opciones.isNotEmpty(),
            modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
        ) {
            Text(
                when {
                    cargando -> "Cargando compañeros…"
                    elegido != null -> elegido.nombre.orEmpty().ifBlank { "Sin nombre" }
                    else -> "Elige al compañero"
                },
                modifier = Modifier.weight(1f),
                fontSize = 13.sp,
                color = if (elegido != null) NxColors.Slate else NxColors.Muted,
            )
            Icon(Icons.Default.KeyboardArrowDown, contentDescription = null)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            opciones.forEach { u ->
                DropdownMenuItem(
                    text = {
                        Column {
                            Text(u.nombre.orEmpty().ifBlank { "Sin nombre" }, fontSize = 15.sp)
                            u.puesto?.takeIf { it.isNotBlank() }?.let {
                                Text(it, fontSize = 12.sp, color = NxColors.Muted)
                            }
                        }
                    },
                    onClick = {
                        open = false
                        onElegir(u)
                    },
                )
            }
        }
    }
}
