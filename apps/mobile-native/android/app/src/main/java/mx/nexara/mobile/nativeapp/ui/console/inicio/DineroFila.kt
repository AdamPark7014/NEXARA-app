package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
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
 * Tres celdas en un renglón con la cifra de 22 en tabulares; con letra grande (desde 1.2×) no caben a lo ancho y pasan a
 * tres filas (etiqueta a la izquierda, cifra a la derecha) para que ninguna cifra pierda un dígito. Si el flujo a 13 semanas
 * se pone en rojo, el servidor lo dice y aquí se lee en ámbar bajo las cifras.
 */
@Composable
internal fun DineroFila(d: DineroInicioRules.Resumen, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    val enFilas = LocalDensity.current.fontScale >= 1.2f
    val celdas = listOf(
        Celda("Caja", DineroInicioRules.compacto(d.cajaCentavos), DineroInicioRules.textoCuentas(d.cuentas), d.cajaCentavos < 0),
        Celda("Por cobrar", DineroInicioRules.compacto(d.porCobrarCentavos), "facturas abiertas", false),
        Celda("Por pagar", DineroInicioRules.compacto(d.porPagarCentavos), DineroInicioRules.textoPorPagar(d.componentesPorPagar), false),
    )
    val alerta = DineroInicioRules.alertaLegible(d.alerta)
    // Una sola medida para las tres cifras: si una no cabe, se achican todas juntas (nunca pierde un dígito ni se ven tres tamaños).
    var tamano by remember(celdas) { mutableStateOf(22f) }
    val descripcion = "Dinero: " + celdas.joinToString(", ") { "${it.etiqueta} ${it.valor}, ${it.pie}" } + (alerta?.let { ". $it" } ?: "")
    Column(modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = descripcion }, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxGrupo(titulo = "Dinero") {
            if (enFilas) {
                celdas.forEachIndexed { i, x ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(x.etiqueta, style = MaterialTheme.typography.bodyMedium, color = c.fg)
                            Text(x.pie, style = MaterialTheme.typography.bodySmall, color = c.muted)
                        }
                        Text(x.valor, style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"), color = if (x.negativa) c.dangerText else c.fg, maxLines = 1)
                    }
                    if (i < celdas.lastIndex) Divisor()
                }
            } else {
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).padding(vertical = 14.dp), verticalAlignment = Alignment.Top) {
                    celdas.forEachIndexed { i, x ->
                        Column(Modifier.weight(1f).fillMaxHeight().padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(x.etiqueta, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                x.valor,
                                style = MaterialTheme.typography.titleLarge.copy(fontSize = tamano.sp, fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                                color = if (x.negativa) c.dangerText else c.fg,
                                maxLines = 1,
                                softWrap = false,
                                onTextLayout = { if (it.hasVisualOverflow && tamano > 13f) tamano -= 1f },
                            )
                            Text(x.pie, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        if (i < celdas.lastIndex) Box1dp()
                    }
                }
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

/** El separador vertical fino entre celdas. */
@Composable
private fun Box1dp() {
    androidx.compose.foundation.layout.Box(Modifier.width(0.5.dp).fillMaxHeight().background(NxTheme.colors.border))
}
