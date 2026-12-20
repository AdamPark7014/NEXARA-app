package mx.nexara.mobile.nativeapp.ui.console.recibos

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.unit.dp
import java.io.ByteArrayInputStream
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/**
 * Un correo del recibo, tal como salió, embebido en la app. El HTML se baja con la sesión (el API no se abre sin ella) y se
 * pinta en un WebView **sin JavaScript**, sin acceso a archivos y sin navegar: lo que se ve es una foto del correo, no una página.
 */
@Composable
fun ReciboCorreoVista(correo: CorreoAbiertoUi, onCerrar: () -> Unit) {
    Dialog(
        onDismissRequest = onCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        Surface(Modifier.fillMaxSize(), color = NxColors.Surface) {
            Column(Modifier.systemBarsPadding()) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            RecibosNominaRules.tipoCorreo(correo.correo.tipo),
                            style = MaterialTheme.typography.titleMedium,
                            color = NxColors.Slate,
                            maxLines = 1,
                        )
                        Text(
                            RecibosNominaRules.detalleDeCorreo(correo.correo),
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            maxLines = 2,
                        )
                    }
                    NxTextButton(text = "Cerrar", onClick = onCerrar)
                }
                when {
                    correo.error != null -> Box(Modifier.padding(16.dp)) { NxErrorBlock(correo.error) }
                    correo.html == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    else -> CorreoWebView(correo.html, Modifier.fillMaxSize())
                }
            }
        }
    }
}

/** Solo se cargan imágenes por https (el logo del correo); todo lo demás —http, archivos, esquemas raros— se corta. */
internal fun recursoPermitido(esquema: String?): Boolean = esquema.equals("https", ignoreCase = true) || esquema.equals("data", ignoreCase = true)

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun CorreoWebView(html: String, modifier: Modifier) {
    AndroidView(
        modifier = modifier,
        factory = { context ->
            WebView(context).apply {
                settings.apply {
                    // El correo es una imagen de lo que se mandó: sin scripts, sin archivos, sin almacenamiento, sin ventanas nuevas.
                    javaScriptEnabled = false
                    allowFileAccess = false
                    allowContentAccess = false
                    domStorageEnabled = false
                    databaseEnabled = false
                    javaScriptCanOpenWindowsAutomatically = false
                    setSupportMultipleWindows(false)
                    setGeolocationEnabled(false)
                    mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    cacheMode = WebSettings.LOAD_NO_CACHE
                    builtInZoomControls = true
                    displayZoomControls = false
                    useWideViewPort = true
                    loadWithOverviewMode = true
                    saveFormData = false
                }
                setBackgroundColor(android.graphics.Color.WHITE)
                webViewClient = object : WebViewClient() {
                    // Los botones del correo («Firmar mi recibo») no navegan desde aquí: para firmar está la pantalla del recibo.
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

                    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                        if (recursoPermitido(request.url.scheme)) {
                            null
                        } else {
                            WebResourceResponse("text/plain", "utf-8", 403, "Bloqueado", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                        }

                    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) = Unit
                }
                loadDataWithBaseURL(BASE_URL, html, "text/html", "UTF-8", null)
            }
        },
        onRelease = { it.stopLoading(); it.destroy() },
    )
}

private const val BASE_URL = "https://app.nexara.com.mx/"
