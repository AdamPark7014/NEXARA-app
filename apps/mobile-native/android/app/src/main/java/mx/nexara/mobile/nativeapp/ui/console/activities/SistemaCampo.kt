package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/**
 * «Sistema» de la actividad (Adam, 20-12-2026): una lista desplegable con los sistemas que se instalan y se mantienen
 * y, al final, «Otro…», que abre un campo para escribir cuál (3 a 60 caracteres). El valor es el sistema tal cual o
 * `Otro: <texto>` (`SistemaActividadRules`). Mismo comportamiento que `SistemaCampo.tsx` de la web.
 *
 * [sistemas] es la lista que manda la API (`GET activities/tipos`); sin ella, la de respaldo.
 * [intentado]: ya se intentó guardar, así que el error del «Otro» se enseña aunque no se haya escrito nada.
 */
@Composable
fun SistemaCampo(
    value: String,
    onChange: (String) -> Unit,
    sistemas: List<String>?,
    modifier: Modifier = Modifier,
    intentado: Boolean = false,
    etiqueta: String = "Sistema",
) {
    val lista = remember(sistemas) { SistemaActividadRules.lista(sistemas) }
    val opcion = SistemaActividadRules.opcion(value, lista)
    val otro = opcion == SistemaActividadRules.OPCION_OTRO
    val error = SistemaActividadRules.validar(value)
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        PickerField(
            label = etiqueta,
            value = opcion.takeIf { it.isNotEmpty() }?.let(SistemaActividadRules::etiquetaDeOpcion),
            placeholder = "Sin sistema",
            options = lista + SistemaActividadRules.OPCION_OTRO,
            optionText = SistemaActividadRules::etiquetaDeOpcion,
            onPick = { elegido ->
                onChange(
                    when (elegido) {
                        null -> ""
                        SistemaActividadRules.OPCION_OTRO -> SistemaActividadRules.deOtro("")
                        else -> elegido
                    },
                )
            },
        )
        if (otro) {
            val foco = remember { FocusRequester() }
            var yaEnfocado by remember { mutableStateOf(false) }
            LaunchedEffect(Unit) {
                if (!yaEnfocado) {
                    yaEnfocado = true
                    runCatching { foco.requestFocus() }
                }
            }
            val nombre = SistemaActividadRules.nombreOtro(value)
            OutlinedTextField(
                // Con sus espacios del final: si no, el espacio recién tecleado desaparece y no caben dos palabras.
                value = SistemaActividadRules.nombreOtroCrudo(value),
                onValueChange = { onChange(SistemaActividadRules.deOtro(it)) },
                modifier = Modifier
                    .fillMaxWidth()
                    .focusRequester(foco)
                    .semantics { contentDescription = "¿Qué sistema es?" },
                label = { Text("¿Qué sistema es?") },
                placeholder = { Text("Ej. Cercas eléctricas") },
                singleLine = true,
                isError = error != null && (intentado || nombre.isNotEmpty()),
                supportingText = {
                    if (error != null && (intentado || nombre.isNotEmpty())) Text(error)
                },
            )
        }
    }
}
