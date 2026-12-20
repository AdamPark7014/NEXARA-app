package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.MiLugarDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «Tu lugar» (Adam, 20-12-2026): una tarjeta chica de Inicio con la posición de la persona entre los de su rango: «3.º de 8 · Campo y
 * soporte», su índice contra el promedio y la tendencia, con «Semana | Mes». Las cuentas las hace la API (`GET desempeno/mi-lugar`);
 * aquí solo se pinta lo que decide [MiLugarRules]. Si no se mide (dirección, RH) o no hay respuesta, la tarjeta no sale.
 * Tocarla abre Desempeño solo si la persona tiene esa pantalla ([onAbrir] != null); si no, es informativa.
 */
@Composable
fun TuLugarTarjeta(
    lugar: MiLugarDto?,
    periodo: String,
    onPeriodo: (String) -> Unit,
    modifier: Modifier = Modifier,
    onAbrir: (() -> Unit)? = null,
) {
    val lectura = MiLugarRules.lectura(lugar) ?: return
    val c = NxTheme.colors
    // Mientras llega el otro periodo, lo que se ve es el anterior: se atenúa para que no parezca el nuevo.
    val vigente = (lugar?.periodo ?: MiLugarRules.SEMANA) == periodo
    NxTarjetaVidrio(
        modifier = modifier,
        onClick = onAbrir,
        contentPadding = PaddingValues(start = 14.dp, end = 10.dp, top = 12.dp, bottom = 12.dp),
    ) {
        Column(Modifier.alpha(if (vigente) 1f else 0.55f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    Modifier.weight(1f).clearAndSetSemantics { contentDescription = lectura.lectura; heading() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    NxMosaico(ModulosRules.tintaDe(CoreExtraModule.KPIS_EQUIPO.key, c.isDark), IconosModulo.Desempeno, lado = 40.dp)
                    Column(Modifier.weight(1f)) {
                        Text("Tu lugar", style = MaterialTheme.typography.labelMedium, color = c.fg2, maxLines = 1)
                        Text(
                            lectura.principal,
                            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                            color = c.fg,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                SelectorPeriodo(periodo = periodo, onPeriodo = onPeriodo)
                if (onAbrir != null) {
                    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = "Abrir Desempeño", tint = c.muted)
                }
            }
            Column(Modifier.clearAndSetSemantics { }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                // «Campo y soporte · esta semana»: contra quién se compara y qué periodo se ve.
                Text(lectura.subtitulo, style = MaterialTheme.typography.labelMedium, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (lectura.conLugar) {
                    // Índice contra el promedio de su rango en su propia línea (con la tendencia al lado se cortaba «Promedio»; el mejor
                    // índice sigue en [MiLugarRules] y en la lectura de TalkBack: aquí no cabe sin apretar).
                    Text(
                        lectura.cifras.take(2).joinToString("  ·  ") { "${it.etiqueta} ${it.valor}" },
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = c.fg,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    lectura.tendencia?.let { t ->
                        Text(
                            t.texto,
                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                            color = when (t.sentido) {
                                MiLugarRules.Sentido.SUBE -> c.successText
                                MiLugarRules.Sentido.BAJA -> c.dangerText
                                MiLugarRules.Sentido.IGUAL -> c.fg2
                            },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    lectura.barra?.let { BarraDeLugar(it) }
                    lectura.mensaje?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                } else {
                    lectura.motivo?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.fg2, maxLines = 3, overflow = TextOverflow.Ellipsis) }
                }
            }
        }
    }
}

/** «Semana | Mes»: dos píldoras, la elegida con el verde de marca. Zona táctil de 48 dp aunque se vean de 32. */
@Composable
private fun SelectorPeriodo(periodo: String, onPeriodo: (String) -> Unit) {
    val c = NxTheme.colors
    Row(
        Modifier.height(36.dp).clip(NxShapes.Pill).background(c.sunken).padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        listOf(MiLugarRules.SEMANA to "Semana", MiLugarRules.MES to "Mes").forEach { (clave, texto) ->
            val activo = clave == periodo
            Box(
                // La zona táctil es de 48 dp (sale del renglón); lo que se ve es la píldora de 32.
                Modifier
                    .requiredHeight(NxMedidas.Tactil)
                    .semantics { selected = activo; role = Role.RadioButton; contentDescription = texto }
                    .clickable(role = Role.RadioButton, enabled = !activo) { onPeriodo(clave) }
                    .padding(vertical = 8.dp)
                    .clip(NxShapes.Pill)
                    .background(if (activo) c.brand else androidx.compose.ui.graphics.Color.Transparent)
                    .padding(horizontal = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    texto,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = if (activo) androidx.compose.ui.graphics.Color.White else c.fg2,
                    maxLines = 1,
                )
            }
        }
    }
}

/** Una barra delgada con su índice (verde) y una marca en el promedio de su rango; el índice 100 cae a la mitad (igual que la web). */
@Composable
private fun BarraDeLugar(barra: MiLugarRules.Barra) {
    val c = NxTheme.colors
    val pista = c.border
    val relleno = c.brand
    val marca = c.fg2
    Canvas(Modifier.fillMaxWidth().height(8.dp)) {
        val alto = 6.dp.toPx()
        val y = (size.height - alto) / 2f
        val radio = CornerRadius(alto / 2f)
        drawRoundRect(pista, topLeft = Offset(0f, y), size = Size(size.width, alto), cornerRadius = radio)
        drawRoundRect(relleno, topLeft = Offset(0f, y), size = Size(size.width * barra.indice.coerceIn(0f, 1f), alto), cornerRadius = radio)
        barra.promedio?.let { p ->
            val x = size.width * p.coerceIn(0f, 1f)
            drawLine(marca, Offset(x, 0f), Offset(x, size.height), strokeWidth = 2.dp.toPx())
        }
    }
}
