package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Chat
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Ronda 3 del capataz: los componentes únicos pintados en la JVM (claro y oscuro). Solo con
 * `-Pcapturas=true`; deja los PNG en `app/build/capturas/ronda3-*.png`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h900dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasRonda3Test {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun pantalla(oscuro: Boolean, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) { contenido() }
            }
        }
        repeat(6) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(400)
    }

    @Composable
    private fun Muestra() {
        NxTopBar(title = "Almacén", unreadCount = 4, onBell = {})
        NxTabs(options = listOf("Bajo mínimo", "Inventario", "Movimientos"), selectedIndex = 0, onSelect = {}, conteos = listOf(0, 0, null))
        Column(Modifier.padding(NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSegmented(options = listOf("Hoy", "Semana", "Mes"), selectedIndex = 0, onSelect = {})
            NxChipCarousel(modifier = Modifier.nxSangrado(NxMedidas.MargenLateral)) {
                listOf("Todos", "Trabajando", "Por atender", "Libres", "Sin actividad").forEachIndexed { i, t ->
                    NxFilterChip(selected = i == 0, onClick = {}, label = { Text(t) })
                }
            }
            NxPeriodNavigator(
                etiqueta = "Diciembre 2026",
                detalle = "Lo que cuesta la flotilla",
                onAnterior = {},
                onSiguiente = {},
                siguienteHabilitado = false,
                motivoSiguiente = "este es el mes actual",
            )
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxStatusChip("Atrasada · 45 min", NxTone.Danger)
                NxStatusChip("Sin salida desde el 5 oct", NxTone.Warning)
                NxStatusChip("Por aprobar", NxTone.Neutral)
            }
            NxEmptyState(
                title = "Nada bajo mínimo",
                subtitle = "Todavía no hay productos dados de alta.",
                icon = Icons.Outlined.Inventory2,
                nota = "Aquí solo consultas. Las altas y los movimientos los hace quien opera el almacén.",
            )
        }
    }

    @Test
    fun componentesClaro() {
        pantalla(oscuro = false) { Muestra() }
        guardar("ronda3-componentes.png")
    }

    @Test
    fun componentesOscuro() {
        pantalla(oscuro = true) { Muestra() }
        guardar("ronda3-componentes-oscuro.png")
    }

    @Test
    fun barraInferior() {
        pantalla(oscuro = false) {
            val tabs = listOf(
                NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
                NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox),
                NxBottomTab("chat", Icons.Outlined.Chat, "Chat", selectedIcon = Icons.Filled.Chat, badge = 4),
                NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
                NxBottomTab("mas", Icons.Outlined.GridView, "Más", selectedIcon = Icons.Filled.GridView),
            )
            NxBottomTabBar(tabs = tabs, isSelected = { it == "mas" }, onTabSelected = {})
            NxBottomTabBar(tabs = tabs, isSelected = { it == "act" }, onTabSelected = {})
        }
        guardar("ronda3-barra.png")
    }

    private fun guardar(nombre: String) {
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas").apply { mkdirs() }
        File(dir, nombre).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
