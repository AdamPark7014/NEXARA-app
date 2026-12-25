package mx.nexara.mobile.nativeapp.ui.console.util

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/**
 * Las dos piezas de pantalla que comparten viático, gasto y solicitud de vehículo para cancelar o corregir lo propio (tanda 2 de «funciones
 * que faltan», 20-12-2026). Las palabras y los avisos de error viven en [SolicitudPropiaRules] (con prueba); aquí solo se dibujan.
 */

/**
 * La confirmación de «Cancelar solicitud»: dice qué pasa, deja escribir un motivo opcional y no cierra sola si el servidor dice que no
 * (la hoja se queda abierta con su motivo y el aviso debajo). [error] ya viene listo para leerse.
 */
@Composable
fun NxCancelarSolicitudHoja(
    tipo: SolicitudPropiaRules.Tipo,
    /** Qué se cancela, para que no quede duda («Hospedaje · $1,200.00»); `null` lo omite. */
    resumen: String?,
    enviando: Boolean,
    error: String?,
    onConfirmar: (motivo: String?) -> Unit,
    onCerrar: () -> Unit,
) {
    var motivo by rememberSaveable { mutableStateOf("") }
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = SolicitudPropiaRules.tituloConfirmar(tipo),
        subtitulo = resumen,
        etiquetaAccion = SolicitudPropiaRules.ETIQUETA_CANCELAR,
        onAccion = { onConfirmar(SolicitudPropiaRules.motivoLimpio(motivo)) },
        accionHabilitada = !enviando,
        accionCargando = enviando,
        etiquetaCancelar = SolicitudPropiaRules.CONSERVAR,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().heightIn(min = 0.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                SolicitudPropiaRules.textoConfirmar(tipo),
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(SolicitudPropiaRules.MOTIVO_MAX) },
                label = SolicitudPropiaRules.MOTIVO_ETIQUETA,
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )
            if (error != null) NxAvisoDeAccion(error)
        }
    }
}

/**
 * El aviso de que una acción no se pudo (el 400/403 del servidor ya en español). A diferencia de `NxErrorBlock`, no dice «No se pudo
 * cargar»: aquí no se cargaba nada.
 */
@Composable
fun NxAvisoDeAccion(mensaje: String, modifier: Modifier = Modifier) {
    Text(
        mensaje,
        style = MaterialTheme.typography.bodySmall,
        color = NxColors.DangerText,
        modifier = modifier.fillMaxWidth().nxSeVe(mensaje),
    )
}

/**
 * Los dos botones de lo propio sin revisar: «Editar» (contorno) y «Cancelar solicitud» (texto en rojo, para que no se confunda con la
 * acción principal). Cada uno se dibuja solo si se puede; sin ninguno no queda nada.
 */
@Composable
fun NxAccionesSolicitudPropia(
    puedeEditar: Boolean,
    puedeCancelar: Boolean,
    enviando: Boolean,
    onEditar: () -> Unit,
    onCancelar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (!puedeEditar && !puedeCancelar) return
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (puedeEditar) {
            NxSecondaryButton(
                text = SolicitudPropiaRules.ETIQUETA_EDITAR,
                onClick = onEditar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
            )
        }
        if (puedeCancelar) {
            NxTextButton(
                text = SolicitudPropiaRules.ETIQUETA_CANCELAR,
                onClick = onCancelar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth(),
                contentColor = NxColors.DangerText,
            )
        }
    }
}
