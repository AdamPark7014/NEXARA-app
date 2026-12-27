package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.Canvas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.border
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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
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
    // Sin lugar todavía no hay nada que presumir: un renglón, para no empujar la jornada debajo de la barra.
    if (!lectura.conLugar) {
        NxTarjetaVidrio(modifier = modifier, onClick = onAbrir, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp)) {
            Column(Modifier.alpha(if (vigente) 1f else 0.55f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    NxIconoTintado("desempeno", lado = 36.dp)
                    Column(Modifier.weight(1f).clearAndSetSemantics { contentDescription = lectura.lectura; heading() }) {
                        Text("Tu lugar", style = MaterialTheme.typography.labelMedium, color = c.muted, maxLines = 1)
                        Text(lectura.principal, style = MaterialTheme.typography.titleSmall, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    SelectorPeriodo(periodo = periodo, onPeriodo = onPeriodo)
                }
                lectura.motivo?.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = c.fg2, modifier = Modifier.padding(top = 6.dp).clearAndSetSemantics { })
                }
            }
        }
        return
    }
    // Maqueta aprobada 21-12: trofeo, «3.º de 9 en Campo y soporte» grande, chip de tendencia, tres cifras y la frase con
    // «Semana | Mes». Sin nombres de nadie más (la API nunca los manda).
    NxTarjetaVidrio(
        modifier = modifier,
        onClick = onAbrir,
        contentPadding = PaddingValues(16.dp),
    ) {
        Column(Modifier.alpha(if (vigente) 1f else 0.55f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = lectura.lectura; heading() },
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                NxIconoTintado("desempeno", lado = 46.dp)
                Column(Modifier.weight(1f)) {
                    Text(
                        if ((lugar?.periodo ?: MiLugarRules.SEMANA) == MiLugarRules.MES) "Tu lugar este mes" else "Tu lugar esta semana",
                        style = MaterialTheme.typography.labelMedium,
                        color = c.muted,
                        maxLines = 1,
                    )
                    val posicion = lugar?.posicion
                    if (lectura.conLugar && lugar != null && posicion != null) {
                        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                MiLugarRules.ordinal(posicion),
                                style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold, fontSize = 32.sp, fontFeatureSettings = "tnum"),
                                color = c.fg,
                                maxLines = 1,
                            )
                            Text(
                                "de ${lugar.total}",
                                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = c.fg2,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.padding(bottom = 5.dp),
                            )
                        }
                        lugar.tituloGrupo?.takeIf { it.isNotBlank() }?.let { rango ->
                            Text("en $rango", style = MaterialTheme.typography.labelMedium, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    } else {
                        Text(lectura.principal, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold), color = c.fg2, maxLines = 1)
                    }
                }
                lectura.tendencia?.takeIf { it.sentido != MiLugarRules.Sentido.IGUAL }?.let { t ->
                    val color = if (t.sentido == MiLugarRules.Sentido.SUBE) c.successText else c.dangerText
                    Text(
                        t.texto,
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        color = color,
                        maxLines = 1,
                        modifier = Modifier.clip(RoundedCornerShape(50)).background(color.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 5.dp),
                    )
                }
            }
            if (lectura.conLugar && lectura.cifras.isNotEmpty()) {
                Row(Modifier.fillMaxWidth().clearAndSetSemantics { }, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    lectura.cifras.take(3).forEach { cifra ->
                        Column(
                            Modifier.weight(1f).border(1.dp, c.borderSubtle, RoundedCornerShape(14.dp)).padding(horizontal = 12.dp, vertical = 9.dp),
                        ) {
                            Text(
                                cifra.valor,
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
                                color = if (cifra.destaca) c.brandText else c.fg,
                                maxLines = 1,
                            )
                            Text(cifra.etiqueta.lowercase(), style = MaterialTheme.typography.labelMedium, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val frase = if (lectura.conLugar) lectura.mensaje else lectura.motivo
                Text(
                    frase.orEmpty(),
                    style = MaterialTheme.typography.bodySmall,
                    color = c.fg2,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).clearAndSetSemantics { },
                )
                SelectorPeriodo(periodo = periodo, onPeriodo = onPeriodo)
            }
        }
    }
}

/** «Semana | Mes»: dos píldoras, la elegida en tinta como todos los filtros. Zona táctil de 48 dp aunque se vean de 32. */
@Composable
private fun SelectorPeriodo(periodo: String, onPeriodo: (String) -> Unit) {
    val c = NxTheme.colors
    Row(
        Modifier.height(36.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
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
                    .background(if (activo) c.fg else c.card)
                    .border(1.dp, if (activo) c.fg else c.border, NxShapes.Pill)
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    texto,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = if (activo) c.surface else c.fg2,
                    maxLines = 1,
                )
            }
        }
    }
}
