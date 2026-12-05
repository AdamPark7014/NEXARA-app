package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PriorityHigh
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * Las etapas de la cotización (la ficha v2 de la web, `etapasDe`): Borrador › Enviada › Ganada › Proyecto › Facturada, con la que toca marcada.
 * Una perdida, descartada o vencida se queda en tres y la última se pinta en rojo o ámbar. Cada nodo dice su estado con forma y color (hecha =
 * relleno con palomita, en curso = aro grueso, pendiente = aro fino, sin cerrar = relleno rojo o ámbar con marca), y TalkBack lee la fila entera.
 */
@Composable
internal fun EtapasDeCotizacion(etapas: List<CotizacionesRules.Etapa>, modifier: Modifier = Modifier) {
    if (etapas.isEmpty()) return
    val c = NxTheme.colors
    // Una sola medida para las cinco etiquetas: con letra grande «Facturada» no cabe y se achican todas juntas (nunca se corta).
    var tamano by androidx.compose.runtime.remember(etapas) { androidx.compose.runtime.mutableStateOf(11f) }
    val descripcion = "Etapas: " + etapas.joinToString(", ") { "${it.etiqueta}, ${it.estado.texto}" }
    Row(modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = descripcion }) {
        etapas.forEachIndexed { i, e ->
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    // El tramo que llega al nodo va en la marca si lo anterior ya está hecho; el que sale, si este lo está.
                    Box(Modifier.weight(1f).height(2.dp).background(if (i == 0) Color.Transparent else tramo(etapas[i - 1], c)))
                    Nodo(e)
                    Box(Modifier.weight(1f).height(2.dp).background(if (i == etapas.lastIndex) Color.Transparent else tramo(e, c)))
                }
                Text(
                    e.etiqueta,
                    style = MaterialTheme.typography.labelSmall.copy(fontSize = tamano.sp),
                    fontWeight = if (e.estado == CotizacionesRules.EstadoEtapa.ACTUAL) FontWeight.Bold else FontWeight.Normal,
                    color = when (e.estado) {
                        CotizacionesRules.EstadoEtapa.ACTUAL -> c.fg
                        CotizacionesRules.EstadoEtapa.MALA -> c.dangerText
                        CotizacionesRules.EstadoEtapa.HECHA -> c.fg2
                        CotizacionesRules.EstadoEtapa.PENDIENTE -> c.muted
                    },
                    maxLines = 1,
                    softWrap = false,
                    onTextLayout = { if (it.hasVisualOverflow && tamano > 8f) tamano -= 0.5f },
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

private fun tramo(anterior: CotizacionesRules.Etapa, c: mx.nexara.mobile.nativeapp.ui.enterprise.NxPalette): Color =
    if (anterior.estado == CotizacionesRules.EstadoEtapa.HECHA) c.brand else c.borderStrong

@Composable
private fun Nodo(e: CotizacionesRules.Etapa) {
    val c = NxTheme.colors
    val lado = 24.dp
    when (e.estado) {
        CotizacionesRules.EstadoEtapa.HECHA -> Box(Modifier.size(lado).clip(CircleShape).background(c.brand), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
        }
        CotizacionesRules.EstadoEtapa.ACTUAL -> Box(Modifier.size(lado).clip(CircleShape).background(c.card).border(3.dp, c.brand, CircleShape), contentAlignment = Alignment.Center) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(c.brand))
        }
        CotizacionesRules.EstadoEtapa.PENDIENTE -> Box(Modifier.size(lado).clip(CircleShape).background(c.card).border(1.5.dp, c.borderStrong, CircleShape))
        CotizacionesRules.EstadoEtapa.MALA -> {
            val perdida = e.etiqueta != "Vencida"
            Box(Modifier.size(lado).clip(CircleShape).background(if (perdida) c.danger else c.warning), contentAlignment = Alignment.Center) {
                Icon(if (perdida) Icons.Filled.Close else Icons.Filled.PriorityHigh, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
            }
        }
    }
}
