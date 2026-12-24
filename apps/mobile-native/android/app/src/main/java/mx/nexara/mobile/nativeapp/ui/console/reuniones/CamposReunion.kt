package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.TimeInput
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

private val ES_MX: Locale = Locale.forLanguageTag("es-MX")

/** «jue 11 dic 2026» para el campo; vacío si no hay día. */
internal fun diaLegible(fecha: String): String =
    runCatching { LocalDate.parse(fecha.trim()).format(DateTimeFormatter.ofPattern("EEE d MMM yyyy", ES_MX)).replace(".", "") }.getOrDefault("")

/** Campo de solo lectura que abre el calendario del sistema. El día se guarda como AAAA-MM-DD. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CampoDia(
    etiqueta: String,
    valor: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    error: String? = null,
) {
    var abierto by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedTextField(
            value = diaLegible(valor),
            onValueChange = {},
            readOnly = true,
            label = { Text(etiqueta) },
            placeholder = { Text("Elegir día") },
            trailingIcon = { Icon(Icons.Default.DateRange, contentDescription = null) },
            singleLine = true,
            isError = error != null,
            supportingText = error?.let { { Text(it, color = MaterialTheme.colorScheme.error) } },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(
            Modifier
                .matchParentSize()
                .clickable(role = Role.Button) { abierto = true }
                .semantics { contentDescription = "$etiqueta: ${diaLegible(valor).ifEmpty { "sin elegir" }}. Toca para cambiar" },
        )
    }
    if (abierto) {
        val estado = rememberDatePickerState(
            initialSelectedDateMillis = CoreActivityKinds.dateToPickerMillis(valor.ifBlank { CoreActivityKinds.todayInMexico() }),
        )
        DatePickerDialog(
            onDismissRequest = { abierto = false },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                    onClick = {
                        estado.selectedDateMillis?.let { onChange(CoreActivityKinds.pickerMillisToDate(it)) }
                        abierto = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = { abierto = false }) { Text("Cancelar") }
            },
        ) { DatePicker(state = estado) }
    }
}

/** Campo de solo lectura que abre la hora en formato de 24 horas. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun CampoHora(
    etiqueta: String,
    valor: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    error: String? = null,
) {
    var abierto by remember { mutableStateOf(false) }
    Box(modifier) {
        OutlinedTextField(
            value = valor,
            onValueChange = {},
            readOnly = true,
            label = { Text(etiqueta) },
            trailingIcon = { Icon(Icons.Default.Schedule, contentDescription = null) },
            singleLine = true,
            isError = error != null,
            supportingText = error?.let { { Text(it, color = MaterialTheme.colorScheme.error) } },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(
            Modifier
                .matchParentSize()
                .clickable(role = Role.Button) { abierto = true }
                .semantics { contentDescription = "$etiqueta: $valor. Toca para cambiar" },
        )
    }
    if (abierto) {
        val (h, m) = CoreActivityKinds.parseHora(valor.ifBlank { ConvocarRules.HORA_POR_OMISION })
        val estado = rememberTimePickerState(initialHour = h, initialMinute = m, is24Hour = true)
        AlertDialog(
            onDismissRequest = { abierto = false },
            title = { Text(etiqueta) },
            text = { TimeInput(state = estado) },
            confirmButton = {
                TextButton(
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                    onClick = {
                        onChange(CoreActivityKinds.formatHora(estado.hour, estado.minute))
                        abierto = false
                    },
                ) { Text("Aceptar") }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = NxMedidas.Tactil), onClick = { abierto = false }) { Text("Cancelar") }
            },
        )
    }
}

/**
 * Hoja para elegir personas del equipo: buscador, una fila por persona con palomita. [varias] = false cierra al
 * tocar a alguien (elegir un responsable); true deja marcar varias y se confirma con el botón.
 */
@Composable
internal fun HojaPersonas(
    titulo: String,
    personas: List<PersonaBreveDto>,
    elegidas: Set<Long>,
    varias: Boolean,
    onDismiss: () -> Unit,
    onConfirmar: (Set<Long>) -> Unit,
    cargando: Boolean = false,
    error: String? = null,
    onReintentar: (() -> Unit)? = null,
    sinPersonas: String = "No hay a quién elegir.",
    subtitulo: String? = null,
    /** Lo que dice el botón con tantas elegidas. */
    etiqueta: (Int) -> String = { "Listo ($it)" },
    guardando: Boolean = false,
    /** Por qué no se puede seguir sin nadie elegido; sin texto, sí se puede. */
    motivoSinNadie: String? = null,
    nota: String? = null,
    /** Van primero, bajo «Quizá»: entre quienes se dudó. */
    quiza: List<PersonaBreveDto> = emptyList(),
) {
    var busqueda by remember { mutableStateOf("") }
    var marcadas by remember { mutableStateOf(elegidas) }
    val lista = remember(personas, busqueda) {
        BuscarRules.filtrar(personas.filter { it.id != null }, busqueda) { listOf(it.nombre, it.puesto) }
    }
    NxSheet(
        onDismiss = onDismiss,
        titulo = titulo,
        fraccionDeAlto = 0.85f,
        etiquetaAccion = if (varias) etiqueta(marcadas.size) else null,
        onAccion = if (varias) ({ onConfirmar(marcadas) }) else null,
        accionHabilitada = marcadas.isNotEmpty() || motivoSinNadie == null,
        accionCargando = guardando,
        motivoDeshabilitada = motivoSinNadie.takeIf { marcadas.isEmpty() },
    ) {
        val explicacion = listOfNotNull(subtitulo, nota)
        if (explicacion.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                explicacion.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
            }
        }
        NxSearchField(value = busqueda, onValueChange = { busqueda = it }, placeholder = "Buscar por nombre")
        when {
            cargando && personas.isEmpty() -> Text("Cargando al equipo…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(vertical = 16.dp))
            error != null && personas.isEmpty() -> Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 16.dp)) {
                Text(error, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
                if (onReintentar != null) TextButton(onClick = onReintentar) { Text("Reintentar") }
            }
            lista.isEmpty() -> Text(
                if (busqueda.isBlank()) sinPersonas else "Nadie se llama así.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(vertical = 16.dp),
            )
            else -> LazyColumn(Modifier.weight(1f, fill = false)) {
                val tocar: (Long) -> Unit = { id -> if (varias) marcadas = if (id in marcadas) marcadas - id else marcadas + id else onConfirmar(setOf(id)) }
                val primero = quiza.takeIf { busqueda.isBlank() }.orEmpty()
                if (primero.isNotEmpty()) {
                    item(key = "quiza") { Rotulo("Quizá") }
                    items(primero, key = { "q${it.id}" }) { p -> FilaPersona(p, p.id in marcadas, tocar) }
                    item(key = "los-demas") { Rotulo("Todo el equipo") }
                }
                items(lista.filter { p -> primero.none { it.id == p.id } }, key = { it.id ?: 0L }) { p -> FilaPersona(p, p.id in marcadas, tocar) }
            }
        }
    }
}

@Composable
private fun Rotulo(texto: String) {
    Text(texto, style = MaterialTheme.typography.labelLarge, color = NxColors.Muted, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp))
}

@Composable
private fun FilaPersona(p: PersonaBreveDto, marcada: Boolean, onTocar: (Long) -> Unit) {
    val id = p.id ?: return
    Row(
        Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).clickable(role = Role.Checkbox) { onTocar(id) }.padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        NxAvatar(nombre = p.nombre.orEmpty(), fotoUrl = p.avatarUrl, lado = 36.dp)
        Column(Modifier.weight(1f)) {
            Text(p.nombre.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
            p.puesto?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        if (marcada) Icon(Icons.Default.Check, contentDescription = "Elegida", tint = NxColors.Brand, modifier = Modifier.size(22.dp))
    }
}
