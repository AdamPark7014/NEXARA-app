package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla
import mx.nexara.mobile.nativeapp.ui.console.more.MoreSelectorDeVista
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * El degradado del carrusel de chips tiene que PINTARSE de verdad (la ronda 2 no lo veía en ninguna
 * captura): con más chips a la derecha, el borde se vuelve transparente y se ve el fondo que haya detrás; sin
 * más chips, no hay degradado. Se mide en píxeles reales del Robolectric nativo.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h640dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class NxChipCarouselTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun pantalla(chips: Int, anchoDelChip: Modifier = Modifier) {
        compose.setContent {
            NexaraTheme {
                Box(Modifier.fillMaxSize().background(Color.Red).testTag("raiz")) {
                    NxChipCarousel(modifier = Modifier.testTag("carrusel"), contentPadding = PaddingValues(0.dp)) {
                        repeat(chips) { i ->
                            NxFilterChip(selected = i == 0, onClick = {}, modifier = anchoDelChip, label = { Text("Filtro número $i") })
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun captura(): Bitmap {
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        return bitmap
    }

    private fun esRojo(pixel: Int): Boolean {
        val r = (pixel shr 16) and 0xFF
        val g = (pixel shr 8) and 0xFF
        val b = pixel and 0xFF
        return r > 230 && g < 40 && b < 40
    }

    @Test
    fun `con mas chips a la derecha el borde derecho se funde con el fondo`() {
        pantalla(chips = 10)
        val bmp = captura()
        val y = (24 * 3) // centro de la fila (48 dp en xxhdpi)
        assertTrue("el borde derecho debe ser del color de fondo", esRojo(bmp.getPixel(bmp.width - 1, y)))
        // Por franjas y no por un solo píxel: entre chip y chip hay un hueco por donde se ve el fondo.
        fun rojos(desdeDp: Int, hastaDp: Int) = (desdeDp * 3 until hastaDp * 3).count { esRojo(bmp.getPixel(bmp.width - 1 - it, y)) }
        assertTrue("fuera de los 24 dp no se pinta el degradado", rojos(30, 60) < 30 * 3 / 2)
        // Hacia el borde el chip se mezcla cada vez más con el fondo: el verde (que el rojo no tiene) va bajando.
        fun verde(desdeDp: Int, hastaDp: Int) = (desdeDp * 3 until hastaDp * 3).maxOf { (bmp.getPixel(bmp.width - 1 - it, y) shr 8) and 0xFF }
        assertTrue("a media banda el degradado es parcial", verde(0, 6) < verde(10, 16) && verde(10, 16) < verde(30, 60))
    }

    @Test
    fun `al llegar al final no queda degradado`() {
        pantalla(chips = 10)
        repeat(4) { compose.onNodeWithTag("carrusel").performTouchInput { swipeLeft() } }
        compose.waitForIdle()
        val bmp = captura()
        assertTrue("sin más chips el borde derecho no se pinta de fondo", !esRojo(bmp.getPixel(bmp.width - 1, 24 * 3)))
    }

    @Test
    fun `con pocos chips no hay degradado`() {
        // Un solo chip del ancho exacto de la pantalla (360 dp): llega al borde y no hay más a la derecha.
        pantalla(chips = 1, anchoDelChip = Modifier.width(360.dp))
        val bmp = captura()
        assertEquals(false, esRojo(bmp.getPixel(bmp.width - 1, 24 * 3)))
    }

    /** «Material para el personal» desde Almacén abre la última pestaña: la fila tiene que llegar sola hasta ella (25-12-2026). */
    @Test
    fun `la pestana que abre un aviso queda a la vista`() {
        var elegida by mutableIntStateOf(0)
        compose.setContent {
            NexaraTheme {
                Column {
                    MoreSelectorDeVista(List(7) { MorePastilla("Vista número $it", seleccionada = it == elegida, onClick = {}) })
                    NxTabs(options = List(7) { "Pestaña número $it" }, selectedIndex = elegida, onSelect = {})
                }
            }
        }
        compose.onNodeWithText("Vista número 6").assertIsNotDisplayed()
        compose.onNodeWithText("Pestaña número 6").assertIsNotDisplayed()
        compose.runOnUiThread { elegida = 6 }
        compose.waitForIdle()
        compose.onNodeWithText("Vista número 6").assertIsDisplayed()
        compose.onNodeWithText("Pestaña número 6").assertIsDisplayed()
        compose.runOnUiThread { elegida = 0 }
        compose.waitForIdle()
        compose.onNodeWithText("Vista número 0").assertIsDisplayed()
        compose.onNodeWithText("Pestaña número 0").assertIsDisplayed()
    }
}
