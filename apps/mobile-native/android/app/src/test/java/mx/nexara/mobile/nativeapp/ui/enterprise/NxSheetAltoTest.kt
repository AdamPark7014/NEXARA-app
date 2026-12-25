package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Test
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * La hoja se queda a la vista aunque su contenido cambie de alto mientras sube. Pasó al elegir material (25-12-2026): la lista llegaba a
 * media subida, la hoja quedaba escondida abajo sin cerrarse y la pantalla dejaba de responder.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h915dp-xhdpi", application = android.app.Application::class)
class NxSheetAltoTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test fun `la hoja se ve sin importar cuando llegan los datos`() {
        var vuelta by mutableIntStateOf(0)
        var alto by mutableIntStateOf(0)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme {
                key(vuelta) {
                    NxSheet(onDismiss = {}, titulo = "Elige $vuelta", fraccionDeAlto = 0.92f) {
                        Text("Buscar $vuelta")
                        Box(Modifier.height(alto.dp))
                    }
                }
            }
        }
        for (llegan in 16L..400L step 32L) {
            compose.runOnUiThread { alto = 240; vuelta += 1 }
            avanzar(llegan)
            compose.runOnUiThread { alto = 60 }
            avanzar(32)
            compose.runOnUiThread { alto = 600 }
            avanzar(48)
            compose.runOnUiThread { alto = 60 }
            avanzar(1_500)
            compose.onNodeWithText("Elige $vuelta").assertIsDisplayed()
            compose.onNodeWithText("Buscar $vuelta").assertIsDisplayed()
        }
    }

    /** Cuadro por cuadro: Robolectric solo mide al soltar el hilo principal, y sin medir la hoja no sabe a dónde subir. */
    private fun avanzar(ms: Long) = repeat((ms / 16).toInt()) {
        compose.mainClock.advanceTimeByFrame()
        compose.waitForIdle()
    }
}
