package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.RegresarViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton

/**
 * Regresar la decisión de un viático (plan a 10, correcciones sin código; Adam 20-12-2026): autorizado o rechazado
 * vuelve a «Pendiente» con su cadena; pagado vuelve a «Aprobado» con contrapóliza, y eso solo el dueño. La regla vive
 * en la API (`puedeRegresar` en `GET viatics/:id`); la app solo enseña el botón cuando la API dice que sí.
 */
object RegresarDecisionRules {
    const val MINIMO_MOTIVO = 10

    fun puede(v: ViaticoDto?): Boolean = puede(v?.puedeRegresar)

    fun puede(p: RegresarViaticoDto?): Boolean = p?.regresar == true

    fun esReabrirPago(p: RegresarViaticoDto?): Boolean = p?.reabrirPago == true

    fun boton(reabrirPago: Boolean): String = if (reabrirPago) "Reabrir el pago" else "Regresar la decisión"

    /** [sujeto]: «El viático» o «El gasto». */
    fun descripcion(reabrirPago: Boolean, sujeto: String = "El viático"): String =
        if (reabrirPago) {
            "$sujeto vuelve a «Aprobado» y se revierte su póliza de pago. Queda en la bitácora con tu nombre."
        } else {
            "$sujeto vuelve a «Pendiente» y se decide otra vez. Queda en la bitácora con tu nombre."
        }

    fun confirmar(reabrirPago: Boolean): String = if (reabrirPago) "Reabrir pago" else "Regresar a pendiente"

    fun aviso(reabrirPago: Boolean): String = if (reabrirPago) "Pago reabierto" else "Decisión regresada"

    fun motivoValido(motivo: String): Boolean = motivo.trim().length >= MINIMO_MOTIVO

    /** Cuántas letras faltan, para decirlo bajo el campo en vez de un botón apagado sin explicación. */
    fun faltan(motivo: String): Int = (MINIMO_MOTIVO - motivo.trim().length).coerceAtLeast(0)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaRegresarDecision(
    reabrirPago: Boolean,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (String) -> Unit,
    sujeto: String = "El viático",
) {
    var motivo by rememberSaveable { mutableStateOf("") }
    val faltan = RegresarDecisionRules.faltan(motivo)
    NxModalSheet(onDismissRequest = { if (!enviando) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(RegresarDecisionRules.boton(reabrirPago), style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
            Text(RegresarDecisionRules.descripcion(reabrirPago, sujeto), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(300) },
                label = "Motivo",
                singleLine = false,
                minLines = 3,
                error = error,
                imeAction = ImeAction.Default,
            )
            if (faltan > 0) {
                Text(
                    "Escribe el motivo (faltan $faltan letras).",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            NxPrimaryButton(
                text = RegresarDecisionRules.confirmar(reabrirPago),
                loading = enviando,
                enabled = !enviando && RegresarDecisionRules.motivoValido(motivo),
                onClick = { onConfirmar(motivo.trim()) },
            )
        }
    }
}
