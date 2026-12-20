package mx.nexara.mobile.nativeapp.ui.console.recibos

import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.ui.common.PdfViewerScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors

/** La primera hoja del PDF ya pintada, y cuántas hojas tiene. */
private data class PrimeraHoja(val imagen: Bitmap, val hojas: Int, val proporcion: Float)

/**
 * El recibo a la vista: la primera hoja del PDF al ancho de la pantalla, sin que haga falta abrir nada (un recibo es una hoja).
 * Tocarla lo abre en pantalla completa ([onAbrir]). Usa `PdfRenderer` del sistema, como el visor de la app.
 */
@Composable
fun ReciboPdfPrimeraHoja(archivo: File, onAbrir: () -> Unit, modifier: Modifier = Modifier) {
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val anchoPx = with(LocalDensity.current) { maxWidth.roundToPx() }.coerceIn(320, 1600)
        val hoja by produceState<PrimeraHoja?>(null, archivo.absolutePath, archivo.lastModified(), anchoPx) {
            value = withContext(Dispatchers.IO) { runCatching { pintarPrimeraHoja(archivo, anchoPx) }.getOrNull() }
        }
        val forma = RoundedCornerShape(12.dp)
        val h = hoja
        if (h == null) {
            Box(
                Modifier.fillMaxWidth().aspectRatio(CARTA).clip(forma).background(Color.White).border(1.dp, NxColors.Border, forma),
                contentAlignment = Alignment.Center,
            ) { CircularProgressIndicator(strokeWidth = 2.dp) }
        } else {
            Box(
                Modifier
                    .fillMaxWidth()
                    .clip(forma)
                    .border(1.dp, NxColors.Border, forma)
                    .clickable(onClickLabel = "Abrir el recibo en pantalla completa", role = Role.Button, onClick = onAbrir),
            ) {
                Image(
                    bitmap = h.imagen.asImageBitmap(),
                    contentDescription = "Recibo de nómina en PDF, primera hoja",
                    modifier = Modifier.fillMaxWidth().aspectRatio(h.proporcion),
                )
                if (h.hojas > 1) {
                    Text(
                        "1 de ${h.hojas}",
                        style = MaterialTheme.typography.labelMedium,
                        color = Color.White,
                        modifier = Modifier
                            .align(Alignment.BottomEnd)
                            .padding(8.dp)
                            .clip(RoundedCornerShape(50))
                            .background(Color.Black.copy(alpha = 0.6f))
                            .padding(horizontal = 10.dp, vertical = 4.dp)
                            .semantics { contentDescription = "Tiene ${h.hojas} hojas" },
                    )
                }
            }
        }
    }
}

private const val CARTA = 612f / 792f

/** Pinta la hoja 1 al ancho pedido, sobre blanco (un PDF sin fondo saldría transparente, negro en algunos teléfonos). */
private fun pintarPrimeraHoja(archivo: File, anchoPx: Int): PrimeraHoja {
    ParcelFileDescriptor.open(archivo, ParcelFileDescriptor.MODE_READ_ONLY).use { descriptor ->
        PdfRenderer(descriptor).use { renderer ->
            val hojas = renderer.pageCount
            renderer.openPage(0).use { pagina ->
                val proporcion = if (pagina.height > 0) pagina.width.toFloat() / pagina.height else CARTA
                val alto = (anchoPx / proporcion).toInt().coerceAtLeast(1)
                val bmp = Bitmap.createBitmap(anchoPx, alto, Bitmap.Config.ARGB_8888)
                bmp.eraseColor(android.graphics.Color.WHITE)
                pagina.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                return PrimeraHoja(bmp, hojas, proporcion)
            }
        }
    }
}

/** El PDF completo en pantalla completa, con su visor de siempre (cada hoja se pinta al entrar en pantalla). */
@Composable
fun ReciboPdfPantallaCompleta(archivo: File, titulo: String, onCerrar: () -> Unit) {
    Dialog(
        onDismissRequest = onCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Surface(Modifier.fillMaxSize(), color = NxColors.Surface) {
            PdfViewerScreen(
                file = archivo,
                title = titulo,
                onClose = onCerrar,
                modifier = Modifier.systemBarsPadding(),
            )
        }
    }
}
