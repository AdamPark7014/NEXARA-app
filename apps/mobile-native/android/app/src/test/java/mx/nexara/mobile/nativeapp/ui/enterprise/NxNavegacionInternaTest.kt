package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Navegación interna única: pestañas, segmentado y navegador de periodo (ronda 3). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h800dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class NxNavegacionInternaTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun `las pestanas marcan la elegida y avisan al tocar otra`() {
        var elegida = 0
        compose.setContent {
            NexaraTheme {
                NxTabs(
                    options = listOf("Existencias", "Movimientos"),
                    selectedIndex = elegida,
                    onSelect = { elegida = it },
                    conteos = listOf(3, null),
                )
            }
        }
        compose.onNodeWithText("Existencias 3").assertIsSelected()
        compose.onNodeWithText("Movimientos").assertIsNotSelected()
        compose.onNodeWithText("Movimientos").performClick()
        assertEquals(1, elegida)
    }

    @Test
    fun `el segmentado marca la opcion elegida`() {
        compose.setContent {
            NexaraTheme { NxSegmented(options = listOf("Hoy", "Semana", "Mes"), selectedIndex = 1, onSelect = {}) }
        }
        compose.onNodeWithText("Semana").assertIsSelected()
        compose.onNodeWithText("Hoy").assertIsNotSelected()
    }

    @Test
    fun `la flecha deshabilitada del periodo no actua y dice por que`() {
        var siguiente = 0
        var anterior = 0
        compose.setContent {
            NexaraTheme {
                NxPeriodNavigator(
                    etiqueta = "Diciembre 2026",
                    onAnterior = { anterior++ },
                    onSiguiente = { siguiente++ },
                    siguienteHabilitado = false,
                    motivoSiguiente = "este es el mes actual",
                )
            }
        }
        compose.onNodeWithText("Diciembre 2026").assertExists()
        compose.onNodeWithContentDescription("Periodo siguiente, no disponible: este es el mes actual").performClick()
        compose.onNodeWithContentDescription("Periodo anterior").performClick()
        assertEquals("la flecha deshabilitada no debe disparar nada", 0, siguiente)
        assertEquals(1, anterior)
    }
}
