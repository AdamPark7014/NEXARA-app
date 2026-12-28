package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.toggleable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader

/**
 * «¿De qué es?»: proyecto, servicio u operativo (reestructura 14-12), con la liga cuando la lleva y el interruptor
 * «Fuera de la ciudad», que abre hospedaje y casetas. Mismo bloque para pedir y para asignar.
 */
@Composable
fun SeccionDestinoGasto(
    destino: DestinoGasto?,
    onDestino: (DestinoGasto) -> Unit,
    eleccion: Pair<Long, String>?,
    onEleccion: (Pair<Long, String>?) -> Unit,
    foraneo: Boolean,
    onForaneo: (Boolean) -> Unit,
    opciones: OpcionesDestino?,
    error: String?,
    habilitado: Boolean,
    /** Vehículos no lleva «Fuera de la ciudad»: solo lo usan los rubros de viáticos. */
    conForaneo: Boolean = true,
    /** Herramientas pregunta «¿Para qué es?»; viáticos y vehículos, «¿De qué es?». */
    titulo: String = "¿De qué es?",
    /** Vuelve a pedir [opciones] cuando alguna no se pudo leer. */
    onReintentar: () -> Unit = {},
) {
    var eligiendo by remember { mutableStateOf(false) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionHeader(title = titulo)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DestinoGasto.entries.forEach { d ->
                NxFilterChip(
                    selected = destino == d,
                    onClick = {
                        if (destino != d) onEleccion(null)
                        onDestino(d)
                    },
                    enabled = habilitado,
                    label = { Text(d.etiqueta) },
                    modifier = Modifier.heightIn(min = AlturaToque),
                )
            }
        }
        val llevaLiga = destino == DestinoGasto.PROYECTO || destino == DestinoGasto.SERVICIO
        if (llevaLiga || conForaneo) NxGrupo {
            if (llevaLiga) {
                NxFila(
                    principal = if (destino == DestinoGasto.PROYECTO) "Proyecto" else "Cliente de servicio",
                    secundario = eleccion?.second ?: "Elegir",
                    onClick = if (habilitado) ({ eligiendo = true }) else null,
                    separador = conForaneo,
                )
            }
            if (conForaneo) {
                FilaForaneo(foraneo, onForaneo, habilitado)
            }
        }
        val deEste = if (destino == DestinoGasto.PROYECTO) OpcionesDestino.PROYECTOS else OpcionesDestino.CLIENTES
        if (llevaLiga) NxAvisoDeApoyo(opciones?.noCargaron.orEmpty().filter { it == deEste }, onReintentar)
        if (error != null) {
            Text(error, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
        }
    }

    if (eligiendo && destino != null) {
        val lista = when (destino) {
            DestinoGasto.PROYECTO -> opciones?.proyectos
            DestinoGasto.SERVICIO -> opciones?.clientes
            DestinoGasto.OPERATIVO -> emptyList()
        }
        val fallo = (if (destino == DestinoGasto.PROYECTO) OpcionesDestino.PROYECTOS else OpcionesDestino.CLIENTES)
            .takeIf { it in opciones?.noCargaron.orEmpty() }
        HojaDeEleccion(
            titulo = if (destino == DestinoGasto.PROYECTO) "¿De qué proyecto?" else "¿De qué cliente de servicio?",
            opciones = lista,
            vacio = when {
                fallo != null -> "No se pudieron cargar $fallo."
                destino == DestinoGasto.PROYECTO -> "No hay proyectos activos."
                else -> "No hay clientes de servicio."
            },
            onElegir = {
                onEleccion(it)
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
    }
}

/** También se pregunta con actividad: de ella sale a qué se carga, no si se viaja. */
@Composable
internal fun FilaForaneo(foraneo: Boolean, onForaneo: (Boolean) -> Unit, habilitado: Boolean) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .toggleable(value = foraneo, enabled = habilitado, role = Role.Switch, onValueChange = onForaneo)
            .padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text("Fuera de la ciudad", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
            Text("Agrega hospedaje y casetas.", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        }
        Switch(checked = foraneo, onCheckedChange = null, enabled = habilitado)
    }
}

/** Lista para elegir con buscador cuando son muchas. `opciones` nulo = todavía cargando. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaDeEleccion(
    titulo: String,
    opciones: List<Pair<Long, String>>?,
    vacio: String,
    onElegir: (Pair<Long, String>) -> Unit,
    onCerrar: () -> Unit,
) {
    var consulta by remember { mutableStateOf("") }
    NxSheet(onDismiss = onCerrar, titulo = titulo, fraccionDeAlto = 0.8f) {
        if ((opciones?.size ?: 0) > 8) {
            NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar")
        }
        val visibles = DestinoGastoRules.filtrar(opciones.orEmpty(), consulta)
        when {
            opciones == null -> NxSkeletonList(itemCount = 3, itemHeight = 56.dp)
            visibles.isEmpty() -> Text(
                if (opciones.isEmpty()) vacio else "Nada coincide con «${consulta.trim()}».",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(vertical = 16.dp),
            )
            else -> NxGrupo {
                visibles.forEachIndexed { i, op ->
                    NxFila(
                        principal = op.second,
                        negrita = false,
                        flecha = false,
                        separador = i < visibles.lastIndex,
                        onClick = { onElegir(op) },
                    )
                }
            }
        }
    }
}
