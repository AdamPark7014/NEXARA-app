package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AlturaToque
import mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaDeEleccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import androidx.compose.ui.unit.dp

/**
 * «¿Para qué es?» antes de «Marcar como enviada» o «La ganamos» (punto 8.2). Mismas tres opciones que el
 * «Mandar a…» de la web; el diálogo de la acción manda el destino y luego la acción.
 */
@Composable
internal fun SeccionMandarA(
    destino: DestinoCotizacion?,
    onDestino: (DestinoCotizacion) -> Unit,
    eleccion: Pair<Long, String>?,
    onEleccion: (Pair<Long, String>?) -> Unit,
    opciones: OpcionesMandarA?,
    error: String?,
    onReintentar: () -> Unit,
    habilitado: Boolean,
) {
    var eligiendo by remember { mutableStateOf(false) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionHeader(title = "¿Para qué es?")
        Text(
            "Antes de que salga, di a dónde va. Queda dentro de su destino y se sigue viendo en Cotizaciones.",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            DestinoCotizacion.entries.forEach { d ->
                // Servicios es otro módulo: si no contestó, la opción se apaga como en la web.
                val disponible = opciones?.de(d) != null || opciones == null
                NxFilterChip(
                    selected = destino == d,
                    onClick = { onDestino(d) },
                    enabled = habilitado && disponible,
                    label = { Text(if (d == DestinoCotizacion.SERVICIO) "Servicio" else d.etiqueta, maxLines = 1) },
                    modifier = Modifier.weight(1f).heightIn(min = AlturaToque),
                )
            }
        }
        if (destino != null) {
            NxPanelShell(onClick = if (habilitado) ({ eligiendo = true }) else null) {
                Column(Modifier.fillMaxWidth().heightIn(min = AlturaToque)) {
                    Text(destino.etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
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
        if (error != null) {
            Text(error, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
            TextButton(onClick = onReintentar, modifier = Modifier.heightIn(min = AlturaToque)) { Text("Reintentar") }
        }
    }

    if (eligiendo && destino != null) {
        HojaDeEleccion(
            titulo = "¿A qué ${destino.etiqueta.lowercase()}?",
            opciones = if (opciones == null) null else opciones.de(destino).orEmpty(),
            vacio = DestinoCotizacionRules.vacio(destino),
            onElegir = {
                onEleccion(it)
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
    }
}
