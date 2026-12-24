package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.PersonOutline
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFilaInterruptor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRelleno

/** Lo que se le hace a los acuerdos del borrador. Cada uno se nombra por su lugar en la lista. */
internal class AccionesPorAprobar(
    val cambiar: (Int, (MinutaRules.Propuesta) -> MinutaRules.Propuesta) -> Unit,
    /** Elegir a quién le toca, de un toque. */
    val asignar: (Int) -> Unit,
    val corregir: (Int) -> Unit,
    /** Uno que NEXARA no encontró, en el asunto que se está viendo. */
    val agregar: (asunto: String?) -> Unit,
)

/**
 * Los acuerdos que propone la IA (`PorAprobar.tsx`): qué, a quién le toca, para cuándo y si será actividad. Se corrigen aquí
 * mismo; nada se guarda hasta «Aprobar y repartir».
 */
@Composable
internal fun AcuerdosPorAprobar(propuestas: List<MinutaRules.Propuesta>, asunto: String?, falta: Int?, persona: (Long?) -> PersonaBreveDto?, acciones: AccionesPorAprobar) {
    val acuerdos = propuestas.withIndex().filter { it.value.tipo == "ACUERDO" }
    val enLista = acuerdos.filter { it.value.incluir }
    val visibles = if (asunto == null) enLista else enLista.filter { PanelReunion.mismoAsunto(it.value.asunto, asunto) }
    val quitados = acuerdos.filter { !it.value.incluir && it.value.descripcion.isNotBlank() }
    val otros = propuestas.withIndex().filter { it.value.tipo != "ACUERDO" }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxGrupo(titulo = "Acuerdos", pie = "Cada acuerdo se vuelve actividad de un día.") {
            if (visibles.isEmpty()) {
                Text(
                    if (asunto == null) "NEXARA no encontró compromisos en la reunión." else "Nada quedó acordado de $asunto.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(NxMedidas.MargenLateral),
                )
            }
            visibles.forEachIndexed { n, (i, p) ->
                FilaPropuesta(p, persona(p.responsableId), marcada = falta == i, separador = n < visibles.lastIndex, onAsignar = { acciones.asignar(i) }, onCorregir = { acciones.corregir(i) }) { v ->
                    acciones.cambiar(i) { it.copy(crearActividad = v) }
                }
            }
        }
        NxTextButton(text = "Agregar acuerdo", onClick = { acciones.agregar(asunto) }, icon = Icons.Filled.Add)
        if (quitados.isNotEmpty()) {
            Plegable(if (quitados.size == 1) "1 acuerdo quitado" else "${quitados.size} acuerdos quitados") {
                quitados.forEach { (i, p) ->
                    Row(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(p.descripcion, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2, modifier = Modifier.weight(1f).padding(vertical = 8.dp))
                        NxTextButton(text = "Regresar", onClick = { acciones.cambiar(i) { it.copy(incluir = true) } })
                    }
                }
            }
        }
        if (otros.isNotEmpty()) {
            Plegable("Guardar también lecciones y riesgos · ${otros.count { it.value.incluir }} de ${otros.size}") {
                otros.forEach { (i, p) ->
                    CasillaDeReunion(p.descripcion, MinutaRules.TIPO_ETIQUETA[p.tipo], p.incluir) { v -> acciones.cambiar(i) { it.copy(incluir = v) } }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilaPropuesta(
    p: MinutaRules.Propuesta,
    quien: PersonaBreveDto?,
    /** Es lo que impide aprobar. */
    marcada: Boolean,
    separador: Boolean,
    onAsignar: () -> Unit,
    onCorregir: () -> Unit,
    onActividad: (Boolean) -> Unit,
) {
    Column(Modifier.fillMaxWidth().then(if (marcada) Modifier.background(NxColors.DangerSoft) else Modifier)) {
        Row(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = 4.dp, top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f).padding(end = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(p.descripcion.ifBlank { "Acuerdo sin texto" }, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val linea = MinutaRules.lineaDe(p, quien?.nombre)
                    if (linea != null) {
                        NxAvatar(nombre = quien?.nombre, fotoUrl = quien?.avatarUrl, lado = 24.dp)
                        Text(linea, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                    } else {
                        Icon(Icons.Outlined.PersonOutline, contentDescription = null, tint = NxColors.DangerText, modifier = Modifier.size(20.dp))
                        Text("Sin responsable", style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
                    }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (p.responsableId == null) {
                        NxPrimaryButton(text = "Asignar", onClick = onAsignar, compacto = true, modifier = Modifier)
                    } else {
                        ChipDeActividad(encendido = p.crearActividad) { onActividad(!p.crearActividad) }
                    }
                }
            }
            IconButton(onClick = onCorregir, modifier = Modifier.size(NxMedidas.Tactil)) {
                Icon(Icons.Outlined.Edit, contentDescription = "Corregir: ${p.descripcion.ifBlank { "acuerdo sin texto" }}", tint = NxColors.Fg2, modifier = Modifier.size(20.dp))
            }
        }
        if (separador) HorizontalDivider(Modifier.padding(start = NxMedidas.MargenLateral), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    }
}

/** «Será actividad» con su paloma, o «Crear actividad». En tono suave, como en la web: lleno se confundía con «Asignar», que sí falta hacer. */
@Composable
private fun ChipDeActividad(encendido: Boolean, onTocar: () -> Unit) {
    val tinta = if (encendido) NxColors.BrandDark else NxColors.Slate
    Box(Modifier.heightIn(min = NxMedidas.Tactil).clip(NxShapes.Pill).toggleable(value = encendido, role = Role.Switch) { onTocar() }, contentAlignment = Alignment.Center) {
        Row(
            Modifier.height(NxMedidas.AltoChip).clip(NxShapes.Pill).background(if (encendido) NxColors.BrandSoft else nxRelleno()).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (encendido) Icon(Icons.Filled.Check, contentDescription = null, tint = tinta, modifier = Modifier.size(16.dp))
            Text(if (encendido) "Será actividad" else "Crear actividad", style = MaterialTheme.typography.labelLarge, color = tinta)
        }
    }
}

/** A quién le llega y si va el PDF por correo. */
@Composable
internal fun ComoSeReparte(correo: Boolean, onCorreo: (Boolean) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.padding(horizontal = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(Icons.Outlined.Visibility, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
            Text(
                "La ven quienes estuvieron, sus jefes y Dirección. Si fue con un cliente, a él solo le llega el resumen corto y sus acuerdos.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
                modifier = Modifier.weight(1f),
            )
        }
        NxGrupo { PerfilFilaInterruptor(titulo = "Mandarles el PDF por correo", checked = correo, onChange = onCorreo) }
    }
}

/** El botón fijo de abajo: aprobar, o los segundos para arrepentirse. */
@Composable
internal fun DockAprobar(
    quedan: Int?,
    tardada: Boolean,
    falta: String?,
    aprobando: Boolean,
    deshaciendo: Boolean,
    ocupado: Boolean,
    /** Un servidor anterior solo guarda los acuerdos: el botón dice eso. */
    guardarEnVezDeAprobar: String?,
    onAprobar: () -> Unit,
    onDeshacer: () -> Unit,
) {
    HorizontalDivider(color = NxTheme.colors.border, thickness = 0.5.dp)
    Column(Modifier.fillMaxWidth().background(NxTheme.colors.card).padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (quedan != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f)) {
                    Text("Minuta aprobada", style = MaterialTheme.typography.titleSmall, color = NxColors.SuccessText, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                    Text(PanelReunion.textoReparto(quedan, tardada), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                }
                if (quedan > 0) NxSecondaryButton(text = "Deshacer", onClick = onDeshacer, loading = deshaciendo, enabled = !ocupado)
            }
            return@Column
        }
        Text(
            falta ?: if (guardarEnVezDeAprobar == null) "Nada se reparte hasta que la apruebas. Se puede deshacer ${PanelReunion.SEGUNDOS_PARA_DESHACER} segundos." else "Los acuerdos se guardan en la reunión.",
            style = MaterialTheme.typography.bodySmall,
            color = if (falta == null) NxColors.Muted else NxColors.DangerText,
            modifier = Modifier.semantics { if (falta != null) liveRegion = LiveRegionMode.Polite },
        )
        NxPrimaryButton(text = guardarEnVezDeAprobar ?: "Aprobar y repartir", onClick = onAprobar, loading = aprobando, enabled = !ocupado, icon = Icons.Filled.Check, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
    }
}

/** Corregir un acuerdo del borrador, o agregar uno que NEXARA no encontró. Nada cambia hasta «Listo». */
@Composable
internal fun HojaAcuerdoPropuesto(
    inicial: MinutaRules.Propuesta,
    nuevo: Boolean,
    persona: (Long?) -> PersonaBreveDto?,
    s: ReunionDetalleUiState,
    onCargarPersonas: () -> Unit,
    onDismiss: () -> Unit,
    onQuitar: () -> Unit,
    onListo: (MinutaRules.Propuesta) -> Unit,
) {
    var p by remember { mutableStateOf(inicial) }
    var eligiendo by remember { mutableStateOf(false) }
    NxSheet(
        onDismiss = onDismiss,
        titulo = if (nuevo) "Agregar acuerdo" else "Corregir el acuerdo",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Listo",
        onAccion = { onListo(p.copy(descripcion = p.descripcion.trim())) },
        accionHabilitada = p.descripcion.isNotBlank(),
        motivoDeshabilitada = "Escribe qué se acordó.",
        etiquetaDestructiva = "Quitar este acuerdo".takeIf { !nuevo },
        onDestructiva = onQuitar.takeIf { !nuevo },
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            NxFormTextField(value = p.descripcion, onValueChange = { p = p.copy(descripcion = it.take(600)) }, label = "Qué se acordó", singleLine = false, minLines = 2)
            CampoPersona("A quién le toca", persona(p.responsableId), nota = MinutaRules.loQueDijeron(p)) { onCargarPersonas(); eligiendo = true }
            CampoDia(etiqueta = "Para cuándo", valor = p.fechaCompromiso, onChange = { p = p.copy(fechaCompromiso = it) })
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Prioridad", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MinutaRules.PRIORIDADES.forEach { x -> NxFilterChip(selected = p.prioridad == x, onClick = { p = p.copy(prioridad = x) }, label = { Text(MinutaRules.PRIORIDAD_ETIQUETA[x].orEmpty()) }) }
                }
            }
        }
    }
    if (eligiendo) {
        HojaResponsable(p, s, onCargarPersonas, onDismiss = { eligiendo = false }) { id -> p = p.copy(responsableId = id); eligiendo = false }
    }
}

/** A quién le toca: entre quienes dudó la IA, primero. */
@Composable
internal fun HojaResponsable(p: MinutaRules.Propuesta, s: ReunionDetalleUiState, onCargarPersonas: () -> Unit, onDismiss: () -> Unit, onElegir: (Long) -> Unit) {
    val quiza = MinutaRules.quiza(p)
    HojaPersonas(
        titulo = "A quién le toca",
        subtitulo = p.descripcion.trim().ifEmpty { null },
        personas = s.personas,
        elegidas = setOfNotNull(p.responsableId),
        varias = false,
        onDismiss = onDismiss,
        onConfirmar = { ids -> ids.firstOrNull()?.let(onElegir) },
        cargando = s.cargandoPersonas,
        error = s.errorPersonas,
        onReintentar = onCargarPersonas,
        nota = MinutaRules.loQueDijeron(p),
        quiza = p.candidatos.filter { it.id in quiza }.map { c -> s.personas.find { it.id == c.id } ?: PersonaBreveDto(id = c.id, nombre = c.nombre) },
    )
}

/** Una persona ya elegida, o por elegir, en un campo que abre la lista del equipo. */
@Composable
internal fun CampoPersona(etiqueta: String, quien: PersonaBreveDto?, nota: String? = null, error: String? = null, onClick: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(etiqueta, style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
        NxGrupo(color = NxColors.Sunken) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(role = Role.Button, onClick = onClick).padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (quien != null) NxAvatar(nombre = quien.nombre, fotoUrl = quien.avatarUrl, lado = 32.dp)
                Text(quien?.nombre ?: "Elige a la persona", style = MaterialTheme.typography.bodyLarge, color = if (quien == null) NxColors.Muted else NxColors.Slate, modifier = Modifier.weight(1f))
                Icon(Icons.Outlined.ExpandMore, contentDescription = null, tint = NxColors.Muted)
            }
        }
        (error ?: nota)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = if (error == null) NxColors.Muted else NxColors.DangerText) }
    }
}

/** Lo que se abre solo si hace falta. */
@Composable
internal fun Plegable(titulo: String, abiertoAlInicio: Boolean = false, contenido: @Composable ColumnScope.() -> Unit) {
    var abierto by rememberSaveable { mutableStateOf(abiertoAlInicio) }
    NxGrupo {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp)
                .clickable(role = Role.Button) { abierto = !abierto }
                .semantics { stateDescription = if (abierto) "Abierto" else "Cerrado" }
                .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(titulo, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
            Icon(Icons.Outlined.ExpandMore, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.rotate(if (abierto) 180f else 0f))
        }
        if (abierto) {
            contenido()
            Box(Modifier.padding(bottom = 4.dp))
        }
    }
}

@Composable
internal fun CasillaDeReunion(texto: String, apoyo: String?, marcada: Boolean, onCambio: (Boolean) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clickable(role = Role.Checkbox) { onCambio(!marcada) }
            .semantics(mergeDescendants = true) { stateDescription = if (marcada) "Marcada" else "Sin marcar" }
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Checkbox(checked = marcada, onCheckedChange = null, colors = CheckboxDefaults.colors(checkedColor = NxColors.Brand))
        Column(Modifier.weight(1f)) {
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            apoyo?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        }
    }
}
