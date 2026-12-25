package mx.nexara.mobile.nativeapp.ui.console.pagos

import androidx.compose.ui.Modifier
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.input.ImeAction
import mx.nexara.mobile.nativeapp.data.api.PagoEmpleadoDto
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** «Corregir pago»: se abre al tocar la fila. Abajo, «Anular pago» con su confirmación. Espejo: `CorregirPagoView.swift`. */
@Composable
internal fun HojaCorregirPago(
    pago: PagoEmpleadoDto,
    enviando: Boolean,
    error: String?,
    onGuardar: (cambios: Map<String, String>, comprobante: ComprobanteAdjunto?) -> Unit,
    onAnular: () -> Unit,
    onCerrar: () -> Unit,
) {
    var b by remember(pago.id) { mutableStateOf(CorregirPagoRules.borrador(pago)) }
    var comprobante by remember(pago.id) { mutableStateOf<ComprobanteAdjunto?>(null) }
    var anulando by remember { mutableStateOf(false) }
    val conImporte = CorregirPagoRules.cambiaImporte(pago)
    val falta = CorregirPagoRules.falta(pago, b, comprobante != null)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Corregir pago",
        subtitulo = "${PagosRules.empleadoTexto(pago)} · ${PagosRules.montoTexto(pago)}",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        onAccion = { if (falta == null && !enviando) onGuardar(CorregirPagoRules.cambios(pago, b), comprobante) },
    ) {
        if (conImporte) {
            CampoImporte(valor = b.importe, onValorChange = { b = b.copy(importe = it) }, label = "¿Cuánto?", enabled = !enviando)
        }
        NxFormTextField(value = b.concepto, onValueChange = { b = b.copy(concepto = it.take(255)) }, label = "Concepto")
        if (conImporte) {
            DatePickerField(label = "Periodo desde", value = b.desde, onValueChange = { b = b.copy(desde = it) })
            DatePickerField(label = "Periodo hasta", value = b.hasta, onValueChange = { b = b.copy(hasta = it) })
        } else {
            Nota("Ya está pagado y en contabilidad: si el importe o el periodo están mal, anúlalo y regístralo otra vez.")
        }
        NxFormTextField(
            value = b.nota,
            onValueChange = { b = b.copy(nota = it.take(500)) },
            label = "Nota (opcional)",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Done,
        )
        CampoDeComprobante(
            comprobante = comprobante,
            enabled = !enviando,
            onCambio = { comprobante = it },
            titulo = "Agregar comprobante (opcional)",
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        if (error == null) falta?.let { Nota(it) }
        NxTextButton("Anular pago", onClick = { anulando = true }, enabled = !enviando, contentColor = NxColors.DangerText)
    }

    if (anulando) {
        AlertDialog(
            onDismissRequest = { anulando = false },
            title = { Text("¿Anular este pago?", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate) },
            text = { Text(CorregirPagoRules.mensajeAnular(pago), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) },
            confirmButton = {
                TextButton(onClick = {
                    anulando = false
                    onAnular()
                }) { Text("Sí, anular", color = NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { anulando = false }) { Text("Mejor no") } },
        )
    }
}

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
