package mx.nexara.mobile.nativeapp.ui.console.gastos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFecha
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/** De qué días es el reporte: tres rangos de un toque o las dos fechas. Espejo de `ReporteGastosHoja.swift`. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaReporteGastos(estado: ReporteGastosUiState, onVer: (String, String) -> Unit, onCerrar: () -> Unit) {
    val hoy = NxFormat.hoyMexico()
    val inicial = GastosRules.rango(GastosRules.RangoReporte.ESTE_MES, hoy)
    var desde by rememberSaveable { mutableStateOf(inicial.first.toString()) }
    var hasta by rememberSaveable { mutableStateOf(inicial.second.toString()) }
    val falta = GastosRules.faltaParaReporte(desde, hasta)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Reporte de gastos",
        etiquetaAccion = "Ver reporte",
        onAccion = { onVer(desde, hasta) },
        accionHabilitada = falta == null,
        accionCargando = estado.bajando,
        motivoDeshabilitada = falta,
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GastosRules.RangoReporte.entries.forEach { opcion ->
                val (d, h) = GastosRules.rango(opcion, hoy)
                NxFilterPill(opcion.etiqueta, count = null, selected = desde == d.toString() && hasta == h.toString(), onClick = {
                    desde = d.toString()
                    hasta = h.toString()
                })
            }
        }
        NxCampoFecha("Desde", desde, { desde = it }, Modifier.fillMaxWidth(), hasta = hoy)
        NxCampoFecha("Hasta", hasta, { hasta = it }, Modifier.fillMaxWidth(), hasta = hoy)
        estado.error?.let { Text(it, color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }
    }
}
