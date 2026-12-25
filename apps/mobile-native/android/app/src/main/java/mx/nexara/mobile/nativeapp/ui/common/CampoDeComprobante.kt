package mx.nexara.mobile.nativeapp.ui.common

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi

/**
 * El comprobante de un pago (20-12-2026): «Tomar foto» con la cámara en vivo y «Adjuntar archivo (PDF o imagen)» con el selector
 * del sistema, porque lo que casi siempre llega es el PDF o la captura del banco, no una foto. Pago semanal, Pagos a empleados y
 * el pago de Gastos lo comparten. Viáticos tiene su propio flujo y no lo usa.
 *
 * [onCambio] recibe el comprobante nuevo (o `null` si se quitó). Todo lo que falla (archivo ilegible, de más de 10 MB, que no es PDF
 * ni imagen) se dice aquí debajo del campo, con una frase.
 */
@Composable
fun CampoDeComprobante(
    comprobante: ComprobanteAdjunto?,
    enabled: Boolean,
    onCambio: (ComprobanteAdjunto?) -> Unit,
    modifier: Modifier = Modifier,
    titulo: String = "Comprobante (opcional)",
    hint: String? = null,
    tituloCamara: String = "Comprobante del pago",
    ayudaCamara: String = "Encuadra el comprobante completo y que se lea el importe.",
    quitar: String = "Quitar el comprobante",
) {
    val context = LocalContext.current
    val alcance = rememberCoroutineScope()
    var camara by remember { mutableStateOf(false) }
    var leyendo by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val selector = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        alcance.launch {
            leyendo = true
            error = null
            runCatching { withContext(Dispatchers.IO) { ComprobanteAdjunto.leer(context, uri) } }
                .onSuccess(onCambio)
                .onFailure { error = if (it is IllegalArgumentException) it.message else it.toUserMessage("No se pudo leer el archivo") }
            leyendo = false
        }
    }

    Column(modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        NxDenseSectionHeader(title = titulo, hint = hint)
        comprobante?.let { VistaDelComprobante(it, titulo) }
        MoreBotonContorno(
            onClick = { camara = true },
            enabled = enabled && !leyendo,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) {
            Icon(Icons.Outlined.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.size(8.dp))
            Text(if (comprobante == null) "Tomar foto" else "Tomar otra foto")
        }
        MoreBotonContorno(
            onClick = { selector.launch(ComprobanteReglas.TIPOS_SELECTOR) },
            enabled = enabled && !leyendo,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) {
            Icon(Icons.Outlined.AttachFile, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.size(8.dp))
            Text(if (leyendo) "Leyendo el archivo…" else "Adjuntar archivo (PDF o imagen)")
        }
        if (comprobante != null) {
            mx.nexara.mobile.nativeapp.ui.enterprise.TextButton(
                onClick = {
                    error = null
                    onCambio(null)
                },
                enabled = enabled && !leyendo,
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text(quitar) }
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = tituloCamara,
            requireLocation = false,
            captureLocation = false,
            subtitle = ayudaCamara,
            onCaptured = {
                error = null
                onCambio(ComprobanteAdjunto.deFoto(it))
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

/** La imagen elegida, o la tarjeta del PDF con su nombre y su peso. */
@Composable
private fun VistaDelComprobante(comprobante: ComprobanteAdjunto, titulo: String) {
    val preview = comprobante.preview
    if (!comprobante.esPdf && preview != null) {
        Image(
            bitmap = preview.asImageBitmap(),
            contentDescription = titulo,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxWidth()
                .height(160.dp)
                .clip(RoundedCornerShape(NxUi.RadiusLg)),
        )
        return
    }
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(NxUi.RadiusLg))
            .background(NxColors.Sunken)
            .padding(horizontal = 14.dp, vertical = 12.dp)
            .semantics { contentDescription = "Archivo adjunto: ${comprobante.resumen}" },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.PictureAsPdf, contentDescription = null, tint = NxColors.DangerText, modifier = Modifier.size(28.dp))
        Column(Modifier.weight(1f)) {
            Text(comprobante.nombre, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 1)
            Text(ComprobanteReglas.tamano(comprobante.bytes.size), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}
