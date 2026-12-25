package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.GeocercaAlertaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

private const val NOTA_MAX = 500

/**
 * El jefe revisa la justificación de una salida de zona, como en la web: aceptar es un toque; objetar pide por qué, la
 * salida vuelve a quedar abierta y la persona recibe la nota. Si no le toca, el servidor lo dice y se lee aquí.
 */
@Composable
fun RevisarSalidaDeZona(activityId: Long, alerta: GeocercaAlertaDto, onHecho: (String) -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val alcance = rememberCoroutineScope()
    var guardando by remember(alerta.id) { mutableStateOf(false) }
    var objetando by remember(alerta.id) { mutableStateOf(false) }
    var nota by remember(alerta.id) { mutableStateOf("") }
    var error by remember(alerta.id) { mutableStateOf<String?>(null) }

    fun decidir(notaObjecion: String?) {
        if (guardando) return
        guardando = true
        error = null
        alcance.launch {
            try {
                withContext(Dispatchers.IO) { repo.revisarZona(activityId, alerta.id, notaObjecion) }
                objetando = false
                onHecho(if (notaObjecion == null) "Justificación aceptada" else "Justificación objetada: ya le avisamos")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error = e.toUserMessage("No se pudo guardar tu revisión")
            } finally {
                guardando = false
            }
        }
    }

    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        NxPrimaryButton(
            text = "Aceptar",
            onClick = { decidir(null) },
            enabled = !guardando,
            loading = guardando && !objetando,
            modifier = Modifier.weight(1f),
        )
        NxSecondaryButton(
            text = "Objetar",
            onClick = {
                error = null
                objetando = true
            },
            enabled = !guardando,
            modifier = Modifier.weight(1f),
        )
    }
    error?.takeIf { !objetando }?.let { Text(it, fontSize = 12.sp, color = NxColors.DangerText) }

    if (objetando) {
        NxSheet(
            onDismiss = { if (!guardando) objetando = false },
            titulo = "Objetar justificación",
            subtitulo = "La salida vuelve a quedar abierta y la persona recibe tu nota.",
            etiquetaAccion = "Objetar",
            onAccion = { decidir(nota) },
            accionHabilitada = ActivityGeofence.notaObjecionLista(nota),
            accionCargando = guardando,
            motivoDeshabilitada = "Escribe por qué, en al menos 5 letras.",
        ) {
            NxFormTextField(
                value = nota,
                onValueChange = { nota = it.take(NOTA_MAX) },
                label = "Por qué la objetas",
                modifier = Modifier.fillMaxWidth(),
                singleLine = false,
                minLines = 3,
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
        }
    }
}
