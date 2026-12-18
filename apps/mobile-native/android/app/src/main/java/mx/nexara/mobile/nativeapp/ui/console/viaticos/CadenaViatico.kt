package mx.nexara.mobile.nativeapp.ui.console.viaticos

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
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ViaticoCadenaRules.EstadoPaso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors

/** Los cinco pasos del viático en una fila: hecho (palomita), el actual (anillo de marca), rechazado (tache). */
@Composable
internal fun CadenaDelViatico(pasos: List<ViaticoCadenaRules.Paso>) {
    val resumen = pasos.joinToString(", ") { p ->
        p.etiqueta + when (p.estado) {
            EstadoPaso.HECHO -> " listo"
            EstadoPaso.ACTUAL -> " en curso"
            EstadoPaso.RECHAZADO -> " rechazado"
            EstadoPaso.PENDIENTE -> " pendiente"
        }
    }
    NxCard(modifier = Modifier.semantics { contentDescription = resumen }) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
            pasos.forEachIndexed { i, p ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Linea(visible = i > 0, hecha = p.estado == EstadoPaso.HECHO || p.estado == EstadoPaso.ACTUAL || p.estado == EstadoPaso.RECHAZADO, modifier = Modifier.weight(1f))
                        Punto(p.estado)
                        Linea(visible = i < pasos.lastIndex, hecha = p.estado == EstadoPaso.HECHO, modifier = Modifier.weight(1f))
                    }
                    Text(
                        p.etiqueta,
                        fontSize = 11.sp,
                        lineHeight = 13.sp,
                        textAlign = TextAlign.Center,
                        fontWeight = if (p.estado == EstadoPaso.ACTUAL) FontWeight.SemiBold else FontWeight.Normal,
                        color = when (p.estado) {
                            EstadoPaso.RECHAZADO -> NxColors.DangerText
                            EstadoPaso.PENDIENTE -> NxColors.Muted
                            else -> NxColors.Slate
                        },
                        maxLines = 2,
                        modifier = Modifier.padding(horizontal = 2.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun Linea(visible: Boolean, hecha: Boolean, modifier: Modifier) {
    Box(modifier.height(2.dp).background(if (!visible) Color.Transparent else if (hecha) NxColors.Success else NxColors.Border))
}

@Composable
private fun Punto(estado: EstadoPaso) {
    val lado = 22.dp
    when (estado) {
        EstadoPaso.HECHO -> Box(Modifier.size(lado).background(NxColors.Success, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
        }
        EstadoPaso.RECHAZADO -> Box(Modifier.size(lado).background(NxColors.Danger, CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Close, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
        }
        EstadoPaso.ACTUAL -> Box(Modifier.size(lado).border(3.dp, NxColors.Brand, CircleShape).background(NxColors.Card, CircleShape))
        EstadoPaso.PENDIENTE -> Box(Modifier.size(lado).border(2.dp, NxColors.Border, CircleShape).background(NxColors.Card, CircleShape))
    }
}
