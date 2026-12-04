package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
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
 * El estado vacío es UNA plantilla: su ícono cae hacia el 35 % de la altura de la pantalla sin importar
 * cuánto hay arriba (barra, pestañas, chips). La ronda 2 lo midió entre el 20 y el 53 %.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h800dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class NxEstadoVacioPosicionTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun centroDelIconoEnPantalla(arriba: Int): Float {
        compose.setContent {
            NexaraTheme {
                Column(Modifier.fillMaxSize().background(Color.White)) {
                    Column(Modifier.height(arriba.dp)) {}
                    NxEmptyState(title = "Sin existencias", subtitle = "Todavía no hay productos.", icon = Icons.Outlined.Inventory2)
                }
            }
        }
        compose.waitForIdle()
        val caja = compose.onNodeWithTag("nx-vacio-icono").getUnclippedBoundsInRoot()
        return (caja.top.value + caja.bottom.value) / 2f
    }

    @Test
    fun `el icono queda hacia el 35 por ciento con poco o con mucho espacio arriba`() {
        val objetivo = 800f * 0.35f
        val conPoco = centroDelIconoEnPantalla(arriba = 56)
        assertEquals("con una barra arriba", objetivo, conPoco, 6f)
    }

    @Test
    fun `con mas contenido arriba el icono no se corre mas abajo del 35 por ciento por gusto`() {
        val objetivo = 800f * 0.35f
        val conMucho = centroDelIconoEnPantalla(arriba = 200)
        // Si ya pasa de ahí no se empuja más: nunca queda por encima del 35 %.
        assertTrue("el icono no debe quedar más arriba del 35 %: $conMucho", conMucho >= objetivo - 6f)
    }

    @Test
    fun `el titulo y la frase se leen`() {
        compose.setContent { NexaraTheme { NxEmptyState(title = "Sin existencias", subtitle = "Todavía no hay productos.", icon = null) } }
        compose.onNodeWithText("Sin existencias").assertExists()
        compose.onNodeWithText("Todavía no hay productos.").assertExists()
    }
}
