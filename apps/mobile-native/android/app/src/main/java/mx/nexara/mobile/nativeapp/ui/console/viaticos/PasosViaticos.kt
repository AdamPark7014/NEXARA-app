package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo

/**
 * La secuencia de un viático a la vista: cinco pasos en orden, cuántos hay en cada uno, cuánto suman y de quién es. Se toca un
 * paso para ver solo los suyos; se vuelve a tocar para verlos todos. Espejo de `components/finance/PasosViaticos.tsx`.
 */
@Composable
internal fun PasosViaticos(
    resumen: List<PasosViaticosRules.Resumen>,
    elegido: PasosViaticosRules.Paso?,
    onElegir: (PasosViaticosRules.Paso?) -> Unit,
    pie: String? = null,
) {
    // Sin nada que le toque a quien mira, el hueco del punto parecía un icono que no cargó.
    val conPunto = resumen.any { it.teTocan > 0 }
    NxGrupo(pie = pie, vidrio = true) {
        resumen.forEachIndexed { i, r ->
            val activo = r.paso == elegido
            val toca = r.teTocan > 0
            val dinero = r.centavos.takeIf { it > 0 }?.let { Dinero.pesos(it) }
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(if (activo) NxColors.Brand.copy(alpha = 0.10f) else Color.Transparent)
                    .toggleable(value = activo, role = Role.Button) { onElegir(if (activo) null else r.paso) }
                    .semantics(mergeDescendants = true) {
                        contentDescription = listOfNotNull("${r.paso.titulo}: ${r.cuantos}", dinero, r.detalle).joinToString(". ")
                    }
                    .heightIn(min = 52.dp)
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (conPunto) Box(
                    Modifier.size(24.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    // Un punto, no el número del paso: junto a «1» y «Te toca 1» se leía como otra cantidad. Solo si te toca: gris parecía una opción apagada.
                    Box(Modifier.size(10.dp).background(if (activo || toca) NxColors.BrandDark else Color.Transparent, CircleShape))
                }
                Column(Modifier.weight(1f)) {
                    Text(r.paso.titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 1)
                    Text(
                        r.detalle,
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = if (toca) FontWeight.SemiBold else null,
                        color = if (toca) NxColors.BrandDark else NxColors.Muted,
                        maxLines = 2,
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        r.cuantos.toString(),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = if (r.cuantos == 0) NxColors.Muted else NxColors.Slate,
                    )
                    dinero?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
                }
            }
            if (i < resumen.lastIndex) HorizontalDivider(Modifier.padding(start = 50.dp), thickness = 0.5.dp, color = NxColors.BorderSubtle)
        }
    }
}
