package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.ChatUploadResponse
import mx.nexara.mobile.nativeapp.data.chat.GrabacionGuardada
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/**
 * Una nota de voz o un mensaje de video que no salió (sin señal en sitio). El archivo se queda en el teléfono con su
 * destino original, para mandarlo de un toque sin volver a grabar, igual que en iPhone.
 */
data class ChatGrabacionSinEnviar(
    val archivo: File,
    val duracionMs: Long?,
    val esVideo: Boolean,
    val canalId: Long,
    val padreId: Long?,
    val carrilId: Long?,
    val motivo: String,
    /** Ya está en el servidor y lo que falló fue el mensaje: reintentar no la sube de nuevo, así el servidor reconoce el mismo envío. */
    val subida: ChatUploadResponse? = null,
)

internal fun ChatGrabacionSinEnviar.paraGuardar() =
    GrabacionGuardada(archivo.name, duracionMs, esVideo, canalId, padreId, carrilId, subida?.url, subida?.name)

internal fun GrabacionGuardada.sinEnviar(carpeta: File) = ChatGrabacionSinEnviar(
    File(carpeta, archivo), duracionMs, esVideo, canalId, padreId, carrilId, "La app se cerró antes de mandarlo.",
    url?.let { ChatUploadResponse(url = it, name = nombre.orEmpty()) },
)

/** Las de esta conversación; dentro de un hilo, solo las de ese hilo. */
internal fun List<ChatGrabacionSinEnviar>.de(canalId: Long, hiloId: Long?): List<ChatGrabacionSinEnviar> =
    filter { it.canalId == canalId && (hiloId == null || it.padreId == hiloId) }

@Composable
internal fun ChatGrabacionesSinEnviar(
    lista: List<ChatGrabacionSinEnviar>,
    ocupado: Boolean,
    onReintentar: (ChatGrabacionSinEnviar) -> Unit,
    onDescartar: (ChatGrabacionSinEnviar) -> Unit,
) {
    val c = NxTheme.colors
    lista.forEach { g ->
        Column(Modifier.fillMaxWidth().background(c.sunken).padding(start = 16.dp, end = 8.dp, top = 8.dp)) {
            Text(
                if (g.esVideo) "Tu mensaje de video no se envió" else "Tu nota de voz no se envió",
                style = MaterialTheme.typography.labelLarge,
                color = c.fg,
            )
            Text(g.motivo, style = MaterialTheme.typography.bodySmall, color = c.fg2)
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { onReintentar(g) }, enabled = !ocupado) { Text("Reintentar") }
                TextButton(onClick = { onDescartar(g) }, enabled = !ocupado) { Text("Descartar") }
            }
        }
    }
}
