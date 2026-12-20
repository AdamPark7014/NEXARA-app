package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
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
) {
    var eligiendo by remember { mutableStateOf(false) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionHeader(title = titulo)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            DestinoGasto.entries.forEach { d ->
                NxFilterChip(
                    selected = destino == d,
                    onClick = {
                        if (destino != d) onEleccion(null)
                        onDestino(d)
                    },
                    enabled = habilitado,
                    label = { Text(d.etiqueta) },
                    modifier = Modifier.weight(1f).heightIn(min = AlturaToque),
                )
            }
        }
        if (destino == DestinoGasto.PROYECTO || destino == DestinoGasto.SERVICIO) {
            NxPanelShell(onClick = if (habilitado) ({ eligiendo = true }) else null) {
                Column(Modifier.fillMaxWidth().heightIn(min = AlturaToque)) {
                    Text(
                        if (destino == DestinoGasto.PROYECTO) "Proyecto" else "Cliente de servicio",
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Muted,
                    )
                    Text(
                        eleccion?.second ?: "Elegir",
                        style = MaterialTheme.typography.bodyLarge,
                        color = if (eleccion == null) NxColors.BrandDark else NxColors.Slate,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        if (conForaneo) Row(
            modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text("Fuera de la ciudad", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                Text("Abre hospedaje y casetas.", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
            }
            Switch(checked = foraneo, onCheckedChange = onForaneo, enabled = habilitado)
        }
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
        HojaDeEleccion(
            titulo = if (destino == DestinoGasto.PROYECTO) "¿De qué proyecto?" else "¿De qué cliente de servicio?",
            opciones = lista,
            vacio = if (destino == DestinoGasto.PROYECTO) "No hay proyectos activos." else "No hay clientes de servicio.",
            onElegir = {
                onEleccion(it)
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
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
    NxModalSheet(onDismissRequest = onCerrar) {
        Column(Modifier.fillMaxWidth().padding(bottom = 24.dp)) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
            )
            if ((opciones?.size ?: 0) > 8) {
                NxSearchField(
                    value = consulta,
                    onValueChange = { consulta = it },
                    placeholder = "Buscar",
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                )
                Spacer(Modifier.height(8.dp))
            }
            HorizontalDivider()
            val visibles = DestinoGastoRules.filtrar(opciones.orEmpty(), consulta)
            when {
                opciones == null -> Text(
                    "Cargando…",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(24.dp),
                )
                visibles.isEmpty() -> Text(
                    if (opciones.isEmpty()) vacio else "Nada coincide con «${consulta.trim()}».",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(24.dp),
                )
                else -> LazyColumn(Modifier.heightIn(max = 420.dp)) {
                    items(visibles, key = { it.first }) { op ->
                        TextButton(
                            onClick = { onElegir(op) },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                        ) {
                            Text(
                                op.second,
                                style = MaterialTheme.typography.bodyLarge,
                                color = NxColors.Slate,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}
