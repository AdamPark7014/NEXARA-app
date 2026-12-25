package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/**
 * Uniforme en la foto de entrada, como en la web: de aquí sale el KPI «cumplimiento con uniforme». Tocar el que ya está
 * marcado lo regresa a «sin revisar». Quién puede lo decide el servidor (sus jefes, dirección o RH).
 */
@Composable
internal fun UniformeControl(valor: Boolean?, entradaId: Long, marcar: suspend (Boolean?) -> Unit) {
    val alcance = rememberCoroutineScope()
    var actual by remember(entradaId, valor) { mutableStateOf(valor) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Uniforme", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
            listOf(true to "Sí", false to "No").forEach { (ok, texto) ->
                NxFilterChip(
                    selected = actual == ok,
                    enabled = !guardando,
                    onClick = {
                        val nuevo = if (actual == ok) null else ok
                        guardando = true
                        error = null
                        alcance.launch {
                            try {
                                marcar(nuevo)
                                actual = nuevo
                            } catch (e: CancellationException) {
                                throw e
                            } catch (e: Throwable) {
                                error = e.toUserMessage("No se pudo guardar el uniforme")
                            } finally {
                                guardando = false
                            }
                        }
                    },
                    label = { Text(texto) },
                    modifier = Modifier.heightIn(min = 48.dp),
                )
            }
            if (actual == null) Text("Sin revisar", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }
}

/** Quitar una justificación puesta por error. Si el servidor dice que no, se lee aquí. */
@Composable
internal fun QuitarJustificacionDialog(nombre: String, dia: String, onDismiss: () -> Unit, onConfirm: suspend () -> Unit) {
    val alcance = rememberCoroutineScope()
    var quitando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = { if (!quitando) onDismiss() },
        title = { Text("¿Quitar la justificación?", style = MaterialTheme.typography.titleMedium) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("$nombre · ${dia.replaceFirstChar { it.lowercase() }}. El día vuelve a «Sin entrada».", color = NxColors.Fg2)
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            TextButton(
                enabled = !quitando,
                onClick = {
                    quitando = true
                    error = null
                    alcance.launch {
                        try {
                            onConfirm()
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Throwable) {
                            error = e.toUserMessage("No se pudo quitar la justificación")
                        } finally {
                            quitando = false
                        }
                    }
                },
            ) { Text(if (quitando) "Quitando…" else "Quitar", color = NxColors.DangerText) }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !quitando) { Text("Cancelar") } },
    )
}
