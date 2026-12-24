package mx.nexara.mobile.nativeapp.ui.console.recibos

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.io.File
import mx.nexara.mobile.nativeapp.ui.common.PdfViewerScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors

/** El PDF completo en pantalla completa, con su visor de siempre (cada hoja se pinta al entrar en pantalla). */
@Composable
fun ReciboPdfPantallaCompleta(archivo: File, titulo: String, onCerrar: () -> Unit, onCompartir: () -> Unit) {
    Dialog(
        onDismissRequest = onCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Surface(Modifier.fillMaxSize(), color = NxColors.Surface) {
            PdfViewerScreen(
                file = archivo,
                title = titulo,
                onClose = onCerrar,
                onCompartir = onCompartir,
                modifier = Modifier.systemBarsPadding(),
            )
        }
    }
}
