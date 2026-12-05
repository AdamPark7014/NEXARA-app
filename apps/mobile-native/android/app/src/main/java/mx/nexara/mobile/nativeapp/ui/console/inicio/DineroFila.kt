package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.console.DineroInicioRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * La fila de dinero del Inicio del director (FIN-11): caja, por cobrar y por pagar, tal como las cuenta el servidor
 * (`GET accounting/dinero`). Solo sale con permiso de contabilidad y cuando la API contestó; sin dato no se pinta.
 *
 * Tres filas (etiqueta y de qué se compone a la izquierda, la cifra de 22 en tabulares a la derecha): en columnas angostas el texto se
 * partía en dos renglones y la cifra perdía espacio con letra grande. Si el flujo a 13 semanas se pone en rojo, el servidor lo dice y
 * aquí se lee en ámbar bajo las cifras.
 */
@Composable
internal fun DineroFila(d: DineroInicioRules.Resumen, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val celdas = listOf(
        Celda("Caja", DineroInicioRules.compacto(d.cajaCentavos), DineroInicioRules.textoCuentas(d.cuentas), d.cajaCentavos < 0),
        Celda("Por cobrar", DineroInicioRules.compacto(d.porCobrarCentavos), "facturas abiertas", false),
        Celda("Por pagar", DineroInicioRules.compacto(d.porPagarCentavos), DineroInicioRules.textoPorPagar(d.componentesPorPagar), false),
    )
    val alerta = DineroInicioRules.alertaLegible(d.alerta)
    val descripcion = "Dinero: " + celdas.joinToString(", ") { "${it.etiqueta} ${it.valor}, ${it.pie}" } + (alerta?.let { ". $it" } ?: "")
    Column(modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = descripcion }, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxGrupo(titulo = "Dinero") {
            // Tres filas (etiqueta y de qué se compone a la izquierda, la cifra a la derecha): ninguna cifra ni frase se parte en columnas angostas.
            celdas.forEachIndexed { i, x ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(x.etiqueta, style = MaterialTheme.typography.bodyLarge, color = c.fg)
                        Text(x.pie, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    Text(x.valor, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"), color = if (x.negativa) c.dangerText else c.fg, maxLines = 1)
                }
                if (i < celdas.lastIndex) Divisor()
            }
            if (alerta != null) {
                Divisor()
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = c.warningText, modifier = Modifier.size(20.dp))
                    Text(alerta, style = MaterialTheme.typography.bodyMedium, color = c.warningText, modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

private data class Celda(val etiqueta: String, val valor: String, val pie: String, val negativa: Boolean)

@Composable
private fun Divisor() {
    androidx.compose.material3.HorizontalDivider(modifier = Modifier.padding(start = 16.dp), color = NxTheme.colors.border, thickness = 0.5.dp)
}
