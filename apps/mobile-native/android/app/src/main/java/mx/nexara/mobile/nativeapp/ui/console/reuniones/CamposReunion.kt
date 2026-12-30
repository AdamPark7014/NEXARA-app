package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFecha
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoHora

private val ES_MX: Locale = Locale.forLanguageTag("es-MX")

/** «jue 11 dic 2026» para el campo; vacío si no hay día. */
internal fun diaLegible(fecha: String): String =
    runCatching { LocalDate.parse(fecha.trim()).format(DateTimeFormatter.ofPattern("d MMM yyyy", ES_MX)).replace(".", "") }.getOrDefault("")

/** El día (`AAAA-MM-DD`), con el campo de toda la app. */
@Composable
internal fun CampoDia(etiqueta: String, valor: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, error: String? = null) =
    NxCampoFecha(etiqueta, valor, onChange, modifier, error = error)

/** La hora (`HH:mm`), con el campo de toda la app. */
@Composable
internal fun CampoHora(etiqueta: String, valor: String, onChange: (String) -> Unit, modifier: Modifier = Modifier, error: String? = null) =
    NxCampoHora(etiqueta, valor, onChange, modifier, error = error, porOmision = ConvocarRules.HORA_POR_OMISION)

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
    etiqueta: (Int) -> String = { if (it > 0) "Listo ($it)" else "Listo" },
    guardando: Boolean = false,
    /** Por qué no se puede seguir sin nadie elegido; sin texto, sí se puede. */
    motivoSinNadie: String? = null,
    nota: String? = null,
    /** Van primero, bajo «Quizá»: entre quienes se dudó. */
    quiza: List<PersonaBreveDto> = emptyList(),
) {
    var busqueda by remember { mutableStateOf("") }
    var marcadas by remember { mutableStateOf(elegidas) }
    // Si no había nadie y nadie se marcó, no hay nada que confirmar. Quitar a todos los que ya estaban sí se puede.
    val sinNadie = motivoSinNadie ?: "Elige al menos a una persona.".takeIf { elegidas.isEmpty() }
    val lista = remember(personas, busqueda) {
        BuscarRules.filtrar(personas.filter { it.id != null }, busqueda) { listOf(it.nombre, it.puesto) }
    }
    NxSheet(
        onDismiss = onDismiss,
        titulo = titulo,
        fraccionDeAlto = 0.85f,
        desplazable = false,
        etiquetaAccion = if (varias) etiqueta(marcadas.size) else null,
        onAccion = if (varias) ({ onConfirmar(marcadas) }) else null,
        accionHabilitada = marcadas.isNotEmpty() || sinNadie == null,
        accionCargando = guardando,
        motivoDeshabilitada = sinNadie.takeIf { marcadas.isEmpty() },
    ) {
        // La lista ya se desplaza sola: dentro de otra que también se desplaza medía cero de alto y no salía nadie (26-12-2026).
        Column(Modifier.weight(1f).padding(horizontal = NxMedidas.MargenLateral).padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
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
                        items(primero, key = { "q${it.id}" }) { p -> FilaPersona(p, p.id in marcadas, varias, tocar) }
                        item(key = "los-demas") { Rotulo("Todo el equipo") }
                    }
                    items(lista.filter { p -> primero.none { it.id == p.id } }, key = { it.id ?: 0L }) { p -> FilaPersona(p, p.id in marcadas, varias, tocar) }
                }
            }
        }
    }
}

@Composable
private fun Rotulo(texto: String) {
    Text(texto, style = MaterialTheme.typography.labelLarge, color = NxColors.Muted, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp))
}

@Composable
private fun FilaPersona(p: PersonaBreveDto, marcada: Boolean, varias: Boolean, onTocar: (Long) -> Unit) {
    val id = p.id ?: return
    Row(
        Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).clickable(role = Role.Checkbox) { onTocar(id) }.padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        NxAvatar(nombre = p.nombre.orEmpty().removeSuffix(" (tú)"), fotoUrl = p.avatarUrl, lado = 36.dp)
        Column(Modifier.weight(1f)) {
            Text(p.nombre.orEmpty(), style = MaterialTheme.typography.bodyLarge, fontWeight = androidx.compose.ui.text.font.FontWeight.Medium, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
            p.puesto?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        // Con varias se ve desde el principio que cada renglón se marca.
        if (marcada) Icon(if (varias) Icons.Filled.CheckCircle else Icons.Default.Check, contentDescription = "Elegida", tint = NxColors.Brand, modifier = Modifier.size(24.dp))
        else if (varias) Icon(Icons.Outlined.RadioButtonUnchecked, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(24.dp))
    }
}
