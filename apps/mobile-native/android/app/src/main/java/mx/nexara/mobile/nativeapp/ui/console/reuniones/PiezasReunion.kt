package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.AhoraReunionDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.texto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.bg
import mx.nexara.mobile.nativeapp.ui.enterprise.fg

/** Cuadro de color de la reunión: morado si es junta, verde si fue una llamada (el `Sello` de la web). */
@Composable
internal fun SelloReunion(medio: String?, lado: Dp = 36.dp) {
    val color = if (medio == "LLAMADA") Color(0xFF2F9A5C) else Color(0xFF7C62C9)
    Box(Modifier.size(lado).background(color.copy(alpha = 0.14f), RoundedCornerShape(lado * 0.31f)), contentAlignment = Alignment.Center) {
        Icon(
            when (medio) {
                "LLAMADA" -> Icons.Outlined.Call
                "VIDEO" -> Icons.Outlined.Videocam
                else -> Icons.Outlined.Groups
            },
            contentDescription = null,
            tint = color,
            modifier = Modifier.size(lado * 0.56f),
        )
    }
}

@Composable
internal fun ChipDeReunion(i: ReunionesTablero.Insignia) {
    if (i.texto.isNotEmpty()) NxStatusChip(i.texto, i.tono)
}

/** Quiénes, encimados; los que no caben, en número. Se leen por nombre en TalkBack. */
@Composable
internal fun CarasReunion(personas: List<PersonaBreveDto>, modifier: Modifier = Modifier, total: Int? = null, max: Int = 6, lado: Dp = 28.dp) {
    val cuantos = maxOf(total ?: 0, personas.size)
    if (cuantos == 0) return
    val visibles = personas.take(if (cuantos > max) max - 1 else max)
    val resto = cuantos - visibles.size
    val nombres = personas.mapNotNull { it.nombre }.joinToString(", ") + if (cuantos > personas.size) " y ${cuantos - personas.size} más" else ""
    Row(modifier.clearAndSetSemantics { contentDescription = nombres }, horizontalArrangement = Arrangement.spacedBy((-8).dp), verticalAlignment = Alignment.CenterVertically) {
        visibles.forEach { p ->
            Box(Modifier.border(2.dp, NxColors.Card, CircleShape).padding(2.dp)) { NxAvatar(nombre = p.nombre, fotoUrl = p.avatarUrl, lado = lado) }
        }
        if (resto > 0) {
            Box(
                Modifier.border(2.dp, NxColors.Card, CircleShape).padding(2.dp).size(lado).background(NxColors.Sunken, CircleShape),
                contentAlignment = Alignment.Center,
            ) { Text("+$resto", style = MaterialTheme.typography.labelSmall, color = NxColors.Fg2) }
        }
    }
}

/** Las reuniones de un día: «Hoy», «Mañana», «Jueves 17 dic». */
@Composable
internal fun DiaDeReuniones(
    titulo: String,
    filas: List<ReunionDto>,
    hoy: String,
    ahora: Map<Long?, AhoraReunionDto> = emptyMap(),
    onAbrir: (Long) -> Unit,
) {
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val yo = androidx.compose.runtime.remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession()?.id }
    NxGrupo(titulo = titulo) {
        filas.forEachIndexed { i, r ->
            NxFila(
                principal = ReunionesRules.titulo(r),
                modifier = Modifier.nxRenglonAbierto(r.id),
                secundario = ReunionesTablero.lineaDeFila(r, hoy, ahora[r.id], yo),
                inicio = { SelloReunion(r.medio) },
                fin = { HoraDeFila(ReunionesTablero.horaCorta(r.horaInicio)) },
                onClick = r.id?.let { id -> { onAbrir(id) } },
                separador = i < filas.lastIndex,
                // «Mañana» o «Programada» ya lo dice el título del día y la hora.
                extra = ReunionesTablero.insigniaDeFila(r, hoy).takeUnless { it.texto in ReunionesTablero.SOBRAN_EN_AGENDA }?.let { i -> { ChipDeFila(i) } },
            )
        }
    }
}

@Composable
internal fun HoraDeFila(hora: String) {
    if (hora.isNotEmpty()) Text(hora, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = NxColors.Fg2)
}

@Composable
internal fun ChipDeFila(i: ReunionesTablero.Insignia) {
    if (i.texto.isNotEmpty()) Text(i.texto, style = MaterialTheme.typography.labelMedium, color = i.tono.texto())
}

/**
 * Un acuerdo ya guardado: qué, a quién y para cuándo, cómo va, y lo que le toca hacer a quien mira. Marcarlo cumplido está a
 * un toque; lo demás, en ⋮. Lo usan la reunión y la lista de los que siguen abiertos.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FilaAcuerdo(
    a: AcuerdoDto,
    /** Es suyo o conduce la reunión. */
    mueve: Boolean,
    conduce: Boolean,
    ocupado: Boolean,
    /** Otra cosa se está guardando. */
    bloqueado: Boolean,
    onMover: (AcuerdosRules.Opcion) -> Unit,
    onActividad: () -> Unit,
    puedeCrear: Boolean = conduce,
    onCorregir: (() -> Unit)? = null,
    onAbrirActividad: ((Long) -> Unit)? = null,
    /** Fuera de su reunión: de cuál salió y cómo abrirla. */
    deReunion: String? = null,
    onAbrirReunion: (() -> Unit)? = null,
    separador: Boolean = true,
) {
    val opciones = AcuerdosRules.opciones(a, mueve = mueve, conduce = conduce, corrige = onCorregir != null)
    var menu by remember { mutableStateOf(false) }
    var cancelar by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = 4.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f).padding(end = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    a.descripcion?.trim().orEmpty().ifEmpty { "Acuerdo sin descripción" },
                    style = MaterialTheme.typography.bodyLarge,
                    color = if (a.tipo != "LECCION" && a.tipo != "RIESGO" && !AcuerdosRules.abierto(a)) NxColors.Muted else NxColors.Slate,
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val alCentro = Modifier.align(Alignment.CenterVertically)
                    a.responsable?.let { NxAvatar(nombre = it.nombre, fotoUrl = it.avatarUrl, lado = 22.dp, modifier = alCentro) }
                    AcuerdosRules.linea(a).takeIf { it.isNotEmpty() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = alCentro) }
                    Box(alCentro) { ChipDeReunion(AcuerdosRules.estado(a)) }
                }
                if (deReunion != null) {
                    if (onAbrirReunion != null) {
                        EnlaceAReunion(deReunion, onAbrirReunion)
                    } else {
                        Text(deReunion, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }
                val crear = AcuerdosRules.puedeSerActividad(a, puedeCrear)
                if (AcuerdosRules.Opcion.CUMPLIDO in opciones || crear) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (AcuerdosRules.Opcion.CUMPLIDO in opciones) {
                            NxSecondaryButton(text = AcuerdosRules.Opcion.CUMPLIDO.etiqueta, onClick = { onMover(AcuerdosRules.Opcion.CUMPLIDO) }, enabled = !bloqueado, loading = ocupado, compacto = true)
                        }
                        if (crear) NxSecondaryButton(text = if (solicitaActividadPara(a.responsableId ?: a.responsable?.id)) "Solicitar actividad" else "Crear actividad", onClick = onActividad, enabled = !bloqueado, compacto = true)
                    }
                }
            }
            val enMenu = opciones - AcuerdosRules.Opcion.CUMPLIDO
            val suActividad = a.activity?.id?.takeIf { onAbrirActividad != null }
            if (enMenu.isNotEmpty() || suActividad != null) {
                Box {
                    IconButton(onClick = { menu = true }, enabled = !bloqueado, modifier = Modifier.size(NxMedidas.Tactil)) {
                        Icon(Icons.Outlined.MoreHoriz, contentDescription = "Opciones de: ${a.descripcion.orEmpty()}", tint = NxColors.Fg2)
                    }
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        if (suActividad != null) {
                            DropdownMenuItem(
                                text = { Text(listOfNotNull("Abrir su actividad", a.activity.anNumber).joinToString(" "), color = NxColors.Slate) },
                                onClick = { menu = false; onAbrirActividad?.invoke(suActividad) },
                            )
                        }
                        enMenu.forEach { o ->
                            DropdownMenuItem(
                                text = { Text(o.etiqueta, color = if (o == AcuerdosRules.Opcion.CANCELAR) NxTone.Danger.fg() else NxColors.Slate) },
                                onClick = {
                                    menu = false
                                    when (o) {
                                        AcuerdosRules.Opcion.CORREGIR -> onCorregir?.invoke()
                                        AcuerdosRules.Opcion.CANCELAR -> cancelar = true
                                        else -> onMover(o)
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }
        if (separador) HorizontalDivider(Modifier.padding(start = NxMedidas.MargenLateral), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    }
    if (cancelar) {
        ConfirmarEnReunion(
            titulo = "¿Cancelar este acuerdo?",
            texto = "Deja de contar como pendiente. ${a.responsable?.nombre?.let { "${ReunionesTablero.primerNombre(it)} ya no lo ve entre lo suyo." }.orEmpty()}".trim(),
            boton = "Cancelar el acuerdo",
            no = "No, dejarlo",
            onNo = { cancelar = false },
            onSi = { cancelar = false; onMover(AcuerdosRules.Opcion.CANCELAR) },
        )
    }
}

/** Una pregunta antes de algo que no se puede deshacer. */
@Composable
internal fun ConfirmarEnReunion(titulo: String, texto: String, boton: String, onNo: () -> Unit, no: String = "Mejor no", onSi: () -> Unit) {
    AlertDialog(
        onDismissRequest = onNo,
        title = { Text(titulo) },
        text = { Text(texto) },
        confirmButton = { TextButton(onClick = onSi) { Text(boton) } },
        dismissButton = { TextButton(onClick = onNo) { Text(no) } },
    )
}

/** Un aviso con lo que se hace al respecto: «2 minutas de otros días siguen por aprobar · Verlas». */
@Composable
internal fun AvisoConAccion(texto: String, accion: String, onAccion: () -> Unit, titulo: String? = null, tono: NxTone = NxTone.Warning, cargando: Boolean = false) {
    NxCard(color = tono.bg(), borderColor = tono.fg().copy(alpha = 0.3f), contentPadding = PaddingValues(start = 16.dp, top = 8.dp, bottom = 8.dp, end = 4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f).padding(vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                titulo?.let { Text(it, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate) }
                Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            }
            if (accion.isNotEmpty()) NxTextButton(text = accion, onClick = onAccion, enabled = !cargando)
        }
    }
}

/** De qué reunión salió, para abrirla: a la izquierda y en un renglón, con su alto de toque. */
@Composable
internal fun EnlaceAReunion(texto: String, onAbrir: () -> Unit) {
    Text(
        texto,
        style = MaterialTheme.typography.labelLarge,
        color = NxTheme.colors.brandText,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier
            .clickable(onClickLabel = "Abrir la reunión", role = Role.Button, onClick = onAbrir)
            .heightIn(min = NxMedidas.Tactil)
            .wrapContentHeight(Alignment.CenterVertically),
    )
}

/** Lizeth, ventas y finanzas no le agregan tareas a otros (Adam, 28-12-2026): se la solicitan a su superior. La API la manda. */
@Composable
internal fun solicitaActividadPara(responsableId: Long?): Boolean {
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val sesion = androidx.compose.runtime.remember(contexto) { mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession() }
    return mx.nexara.mobile.nativeapp.ui.console.PorRol.soloSusTareas(sesion) && responsableId != sesion?.id
}
