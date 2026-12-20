package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoDto
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoRequest
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.NuevoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/**
 * Pasar lista y cambiar quién va. Cada renglón: la persona, si asistió y quitarla. «Agregar personas» abre el
 * buscador del equipo. Se guarda la lista completa (así lo hace el API: lo que no va en la lista se quita).
 */
@Composable
internal fun HojaAsistencia(
    reunion: ReunionDetalleDto,
    s: ReunionDetalleUiState,
    onCargarPersonas: () -> Unit,
    onDismiss: () -> Unit,
    onGuardar: (Map<Long, Boolean>) -> Unit,
) {
    var lista by remember {
        mutableStateOf(
            reunion.asistentes.orEmpty().mapNotNull { a -> a.userId?.let { it to (a.asistio == true) } }.toMap(),
        )
    }
    var buscando by remember { mutableStateOf(false) }
    val nombres = remember(reunion, s.personas) {
        buildMap<Long, String> {
            s.personas.forEach { p -> p.id?.let { put(it, p.nombre.orEmpty()) } }
            reunion.asistentes.orEmpty().forEach { a -> a.userId?.let { put(it, a.user?.nombre ?: get(it) ?: "Persona $it") } }
        }
    }
    val realizada = reunion.estado == "REALIZADA"
    NxSheet(
        onDismiss = onDismiss,
        titulo = if (realizada) "Pasar lista" else "Quién va",
        subtitulo = if (realizada) "Marca a quien sí estuvo." else "Marca quién asistió y quita a quien no va.",
        fraccionDeAlto = 0.85f,
        etiquetaAccion = "Guardar",
        onAccion = { onGuardar(lista) },
        accionCargando = s.ocupado == AccionReunion.LISTA,
        accionHabilitada = s.ocupado == null,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            if (lista.isEmpty()) NxInfoNote("Nadie convocado todavía. Agrega personas del equipo.")
            lista.forEach { (id, asistio) ->
                Row(Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(nombres[id] ?: "Persona $id", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    Text(if (asistio) "Asistió" else "No marcado", style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                    Switch(checked = asistio, onCheckedChange = { v -> lista = lista + (id to v) })
                    IconButton(onClick = { lista = lista - id }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                        Icon(Icons.Outlined.Close, contentDescription = "Quitar a ${nombres[id] ?: "esta persona"}", tint = NxColors.Muted)
                    }
                }
            }
        }
        NxTextButton(text = "Agregar personas", onClick = { onCargarPersonas(); buscando = true }, icon = Icons.Default.Add, modifier = Modifier.fillMaxWidth())
    }
    if (buscando) {
        HojaPersonas(
            titulo = "Agregar personas",
            personas = s.personas,
            elegidas = lista.keys,
            varias = true,
            onDismiss = { buscando = false },
            onConfirmar = { ids ->
                // Las que ya estaban conservan su marca; las nuevas entran sin marcar; las desmarcadas se quitan.
                lista = ids.associateWith { lista[it] ?: false }
                buscando = false
            },
            cargando = s.cargandoPersonas,
            error = s.errorPersonas,
            onReintentar = onCargarPersonas,
        )
    }
}

/** Registrar a mano un acuerdo, una lección o un riesgo de la junta (sin pasar por la minuta). */
@Composable
internal fun HojaAcuerdoManual(
    s: ReunionDetalleUiState,
    onCargarPersonas: () -> Unit,
    onDismiss: () -> Unit,
    onGuardar: (NuevoAcuerdoRequest) -> Unit,
) {
    var tipo by remember { mutableStateOf("ACUERDO") }
    var descripcion by remember { mutableStateOf("") }
    var responsableId by remember { mutableStateOf<Long?>(null) }
    var fecha by remember { mutableStateOf("") }
    var crear by remember { mutableStateOf(true) }
    var intentado by remember { mutableStateOf(false) }
    var eligiendo by remember { mutableStateOf(false) }
    val error = MinutaRules.errorDeAcuerdoManual(tipo, descripcion, responsableId)
    val responsable = s.personas.firstOrNull { it.id == responsableId }?.nombre
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Registrar",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Guardar",
        onAccion = {
            intentado = true
            if (error == null) onGuardar(MinutaRules.cuerpoDeAcuerdoManual(tipo, descripcion, responsableId, fecha, crear))
        },
        accionCargando = s.ocupado == AccionReunion.ACUERDO,
        accionHabilitada = s.ocupado == null,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("ACUERDO", "LECCION", "RIESGO").forEach { t ->
                    NxFilterChip(selected = tipo == t, onClick = { tipo = t }, label = { Text(MinutaRules.TIPO_ETIQUETA[t].orEmpty()) })
                }
            }
            NxFormTextField(
                value = descripcion,
                onValueChange = { descripcion = it.take(4000) },
                label = when (tipo) { "LECCION" -> "¿Qué se aprendió?"; "RIESGO" -> "¿Qué riesgo hay?"; else -> "¿Qué se acordó?" },
                singleLine = false,
                minLines = 3,
                error = if (intentado && descripcion.isBlank()) "Escribe el texto." else null,
            )
            if (tipo == "ACUERDO") {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).clickable(role = Role.Button) { onCargarPersonas(); eligiendo = true },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text("Responsable", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                        Text(
                            responsable ?: "Elegir responsable",
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (intentado && responsableId == null) NxColors.DangerText else NxColors.Slate,
                        )
                    }
                }
                CampoDia(etiqueta = "Fecha compromiso (opcional)", valor = fecha, onChange = { fecha = it })
                Row(Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil), verticalAlignment = Alignment.CenterVertically) {
                    Text("Crear actividad para el responsable", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    Switch(checked = crear && responsableId != null, enabled = responsableId != null, onCheckedChange = { crear = it })
                }
            }
            if (intentado && error != null) Text(error, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
        }
    }
    if (eligiendo) {
        HojaPersonas(
            titulo = "Responsable",
            personas = s.personas,
            elegidas = setOfNotNull(responsableId),
            varias = false,
            onDismiss = { eligiendo = false },
            onConfirmar = { ids -> responsableId = ids.firstOrNull(); eligiendo = false },
            cargando = s.cargandoPersonas,
            error = s.errorPersonas,
            onReintentar = onCargarPersonas,
        )
    }
}

/** Cambiar el estado de un acuerdo (quien conduce). */
@Composable
internal fun HojaEstadoAcuerdo(
    actual: String?,
    onDismiss: () -> Unit,
    onElegir: (String) -> Unit,
) {
    NxSheet(onDismiss = onDismiss, titulo = "Estado del acuerdo") {
        MinutaRules.ESTADOS_ACUERDO.forEach { e ->
            Row(
                Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.RadioButton) { onElegir(e) },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(ReunionesRules.ESTADO_ACUERDO[e].orEmpty(), style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
                if (e == actual) Icon(Icons.Default.Check, contentDescription = "Estado actual", tint = NxColors.Brand)
            }
        }
    }
}

/** Invitados de fuera de una reunión que ya existe (la lista completa se reemplaza al guardar). */
@Composable
internal fun HojaInvitados(
    actuales: List<InvitadoExternoDto>,
    s: ReunionDetalleUiState,
    onDismiss: () -> Unit,
    onGuardar: (List<InvitadoExternoRequest>) -> Unit,
) {
    var lista by remember {
        mutableStateOf(actuales.map { ConvocarRules.InvitadoEditable(it.nombre.orEmpty(), it.empresa.orEmpty(), it.puesto.orEmpty(), it.correo.orEmpty()) })
    }
    var intentado by remember { mutableStateOf(false) }
    val error = lista.filterNot { it.vacio }.firstNotNullOfOrNull(ConvocarRules::errorDeInvitado)
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Invitados de fuera",
        subtitulo = "Gente de otra empresa. No necesita cuenta; sale en la minuta.",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Guardar",
        onAccion = {
            intentado = true
            if (error == null) onGuardar(ConvocarRules.invitadosParaEnviar(lista))
        },
        accionCargando = s.ocupado == AccionReunion.INVITADOS,
        accionHabilitada = s.ocupado == null,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            InvitadosEditor(lista = lista, onCambio = { lista = it }, mostrarErrores = intentado)
        }
    }
}

/** Pegar o dictar la transcripción de una junta que no se grabó (≥ 15 palabras). */
@Composable
internal fun HojaPegarTexto(
    s: ReunionDetalleUiState,
    onDismiss: () -> Unit,
    onEnviar: (String) -> Unit,
) {
    var texto by remember { mutableStateOf("") }
    var intentado by remember { mutableStateOf(false) }
    val error = MinutaRules.errorDeTexto(texto)
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Pegar la transcripción",
        subtitulo = "Pega lo que se habló (o tus notas). La IA escribe la minuta igual que con una grabación.",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Escribir la minuta",
        onAccion = {
            intentado = true
            if (error == null) onEnviar(texto)
        },
        accionCargando = s.ocupado == AccionReunion.TEXTO,
        accionHabilitada = s.ocupado == null,
    ) {
        NxFormTextField(
            value = texto,
            onValueChange = { texto = it },
            label = "Texto de la reunión",
            singleLine = false,
            minLines = 8,
            error = if (intentado) error else null,
        )
        Text("${MinutaRules.contarPalabras(texto)} palabras", style = MaterialTheme.typography.labelSmall, color = NxColors.Muted, modifier = Modifier.padding(top = 4.dp))
    }
}

/** «Marcar como realizada», con notas opcionales. */
@Composable
internal fun HojaCerrar(
    s: ReunionDetalleUiState,
    onDismiss: () -> Unit,
    onCerrar: (String?) -> Unit,
) {
    var notas by remember { mutableStateOf("") }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Marcar como realizada",
        subtitulo = "La reunión pasa a «Realizada». Puedes dejar notas.",
        etiquetaAccion = "Marcar como realizada",
        onAccion = { onCerrar(notas.ifBlank { null }) },
        accionCargando = s.ocupado == AccionReunion.CERRAR,
        accionHabilitada = s.ocupado == null,
    ) {
        NxFormTextField(value = notas, onValueChange = { notas = it.take(4000) }, label = "Notas (opcional)", singleLine = false, minLines = 3)
    }
}

/** La transcripción completa (solo lectura). */
@Composable
internal fun HojaTranscripcion(texto: String, onDismiss: () -> Unit) {
    NxSheet(onDismiss = onDismiss, titulo = "Transcripción", fraccionDeAlto = 0.9f) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        }
    }
}

/** Corregir a mano el borrador de la IA. Los temas van por posición (no se agregan ni se quitan). Un punto por renglón. */
@Composable
internal fun HojaEditarMinuta(
    minuta: MinutaDto,
    s: ReunionDetalleUiState,
    onDismiss: () -> Unit,
    onGuardar: (MinutaRules.MinutaEditable) -> Unit,
) {
    val original = remember(minuta) { MinutaRules.editableDe(minuta) }
    var e by remember(minuta) { mutableStateOf(original) }
    var intentado by remember { mutableStateOf(false) }
    val error = MinutaRules.errorDeEdicion(e)
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Corregir la minuta",
        subtitulo = "Un punto por renglón. Lo que cambies sale en el PDF y en el correo.",
        fraccionDeAlto = 0.95f,
        etiquetaAccion = "Guardar cambios",
        onAccion = {
            intentado = true
            if (error == null) onGuardar(e)
        },
        accionCargando = s.ocupado == AccionReunion.EDITAR_MINUTA,
        accionHabilitada = s.ocupado == null && MinutaRules.hayCambios(original, e),
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxFormTextField(value = e.resumen, onValueChange = { e = e.copy(resumen = it) }, label = "Resumen", singleLine = false, minLines = 3, error = if (intentado && e.resumen.isBlank()) "El resumen no puede quedar vacío." else null)
            Renglones("Lo más importante", e.loMasImportante) { e = e.copy(loMasImportante = it) }
            Renglones("Decisiones", e.decisiones) { e = e.copy(decisiones = it) }
            Renglones("Pendientes", e.pendientes) { e = e.copy(pendientes = it) }
            Renglones("Preguntas abiertas", e.preguntasAbiertas) { e = e.copy(preguntasAbiertas = it) }
            Renglones("Próximos pasos", e.proximosPasos) { e = e.copy(proximosPasos = it) }
            e.temas.forEachIndexed { i, t ->
                Text("Tema ${i + 1}", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
                NxFormTextField(value = t.titulo, onValueChange = { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(titulo = v) else x }) }, label = "Título", error = if (intentado && t.titulo.isBlank()) "Cada tema necesita su título." else null)
                NxFormTextField(value = t.resumen, onValueChange = { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(resumen = v) else x }) }, label = "Resumen del tema", singleLine = false, minLines = 2)
                Renglones("Puntos", t.puntos) { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(puntos = v) else x }) }
                NxFormTextField(value = t.conclusion, onValueChange = { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(conclusion = v) else x }) }, label = "Conclusión", singleLine = false, minLines = 2)
            }
        }
    }
}

@Composable
private fun Renglones(etiqueta: String, valor: String, onChange: (String) -> Unit) {
    NxFormTextField(value = valor, onValueChange = onChange, label = etiqueta, singleLine = false, minLines = 2, keyboardType = KeyboardType.Text)
}
