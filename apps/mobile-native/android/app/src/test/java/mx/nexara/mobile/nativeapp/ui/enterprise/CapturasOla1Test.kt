package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.data.api.GastoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.SaldoViaticosDto
import mx.nexara.mobile.nativeapp.data.api.SimpleUserDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.gastos.FilaDeGasto
import mx.nexara.mobile.nativeapp.ui.console.gastos.GastosRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SaldoViaticosRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.TarjetaViatico
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Capturas de la Ola 1 de UI/UX de teléfono (19-12-2026): las pantallas de módulo (Gastos, Viáticos) con la
 * cabecera grande, la tinta del módulo, el encabezado compacto (cifras, filtros, lupa) y la barra de pestañas tal como las arma
 * `ConsoleNavHost`. El «antes» de estas dos capturas se tomó con la versión anterior de este archivo (ver `android/antes/`).
 * Solo con `-Pcapturas=true`; deja los PNG en `app/build/capturas/ola1/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasOla1Test {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private fun pestanas() = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = 3, badgeNeutro = true),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = 2),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    private fun capturar(nombre: String, oscuro: Boolean, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
                    Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                        BarraDeEstadoDeCaptura()
                        contenido()
                    }
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(500)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, minOf(bitmap.height, (CapturaMarco.PANTALLA_DP * raiz.resources.displayMetrics.density).toInt()))
        val dir = File("build/capturas/ola1").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // ── Gastos ──────────────────────────────────────────────────────────────

    private val gastos = listOf(
        GastoDto(id = 1, concepto = "Gasolina camioneta de obra", categoria = "Combustible", montoSolicitado = "1850.00", estatusPago = "Pendiente", fechaGasto = "2026-12-04", usuario = GastoPersonaDto(2, DatosDeCaptura.DIEGO), ticketEvidenciaUrl = "t1.jpg"),
        GastoDto(id = 2, concepto = "Café y galletas de la junta", categoria = "Oficina", montoSolicitado = "420.50", estatusPago = "Pendiente", fechaGasto = "2026-12-03", usuario = GastoPersonaDto(3, DatosDeCaptura.MARIANA)),
        GastoDto(id = 3, concepto = "Renta de andamio, 3 días", categoria = "Equipo", montoSolicitado = "6200.00", estatusPago = "Aprobado", fechaGasto = "2026-12-02", usuario = GastoPersonaDto(4, DatosDeCaptura.RODRIGO), ticketEvidenciaUrl = "t3.jpg"),
        GastoDto(id = 4, concepto = "Internet de la bodega", categoria = "Servicios", montoSolicitado = "1190.00", estatusPago = "Pagado", fechaGasto = "2026-12-01", esRecurrente = true, usuario = GastoPersonaDto(5, DatosDeCaptura.VALERIA), ticketEvidenciaUrl = "t4.jpg"),
    )

    /** El marco de una pantalla de módulo tal como lo arma `ConsoleNavHost`: tinta del módulo, cabecera grande con volver y cuadro, y la barra de pestañas. */
    @Composable
    private fun Modulo(clave: String, titulo: String, icono: androidx.compose.ui.graphics.vector.ImageVector, cuerpo: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit) {
        val tinta = ModulosRules.tintaDe(clave, NxTheme.colors.isDark)
        NxModuloProvider(tinta) {
            Column(Modifier.fillMaxSize()) {
                NxLargeTopBar(titulo = titulo, estado = rememberNxCabeceraEstado(), onBack = {}, moduloIcono = icono, moduloColor = tinta.relleno)
                Box(Modifier.weight(1f), content = cuerpo)
                NxBottomTabBar(tabs = pestanas(), isSelected = { it == "mas" }, onTabSelected = {})
            }
        }
    }

    @Composable
    private fun Gastos() = Modulo(CoreExtraModule.GASTOS.key, "Gastos", IconosModulo.Gastos) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
        ) {
            NxEncabezadoDeModulo(
                cifras = GastosRules.cifras(gastos),
                pastillas = GastosRules.Filtro.entries.mapIndexed { i, f -> NxPastilla(etiqueta = f.etiqueta, seleccionada = i == 0, onClick = {}) },
                consulta = "",
                placeholderBusqueda = "Buscar por concepto, persona o categoría",
            )
            androidx.compose.foundation.layout.Spacer(Modifier.height(8.dp))
            NxSectionTitle(title = nxTituloConRecuento("Todos", gastos.size))
            androidx.compose.foundation.layout.Spacer(Modifier.height(4.dp))
            gastos.forEachIndexed { i, g ->
                FilaDeGasto(g, primera = i == 0, ultima = i == gastos.lastIndex, accion = GastosRules.accionVisible(g, true, null), onAbrir = {})
            }
        }
        MoreFab(text = "Registrar gasto", onClick = {})
    }

    @Test fun gastosClaro() = capturar("gastos", false) { Gastos() }
    @Test fun gastosOscuro() = capturar("gastos", true) { Gastos() }

    // ── Viáticos ────────────────────────────────────────────────────────────

    private val viaticos = listOf(
        ViaticoDto(id = 11, estatus = "Pendiente", categoria = "Gasolina", motivo = "Gasolina para el traslado a Atlixco", montoSolicitado = 850.0, fechaSolicitud = "2026-12-04T08:10:00Z", actividad = mx.nexara.mobile.nativeapp.data.api.ActivityShortDto(1, "AN-0407"), usuario = SimpleUserDto(2, DatosDeCaptura.DIEGO)),
        ViaticoDto(id = 12, estatus = "Aprobado", categoria = "Comida", motivo = "Comida de la cuadrilla, 4 personas", montoSolicitado = 640.0, montoAprobado = 560.0, fechaSolicitud = "2026-12-03T13:00:00Z", usuario = SimpleUserDto(2, DatosDeCaptura.DIEGO)),
        ViaticoDto(id = 13, estatus = "Pagado", categoria = "Caseta", motivo = "Casetas Puebla–Orizaba", montoSolicitado = 320.0, fechaSolicitud = "2026-12-01T09:00:00Z", usuario = SimpleUserDto(2, DatosDeCaptura.DIEGO)),
    )

    @Composable
    private fun Viaticos() = Modulo(CoreExtraModule.VIATICOS.key, "Viáticos", IconosModulo.Viaticos) {
        Column(Modifier.fillMaxSize()) {
            NxTabs(options = listOf("Míos", "Del equipo"), conteos = listOf(null, 2), selectedIndex = 0, onSelect = {})
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                NxEncabezadoDeModulo(cifras = SaldoViaticosRules.cifras(SaldoViaticosDto(paraGastar = 1200.0, porComprobar = 2, porRecibir = 560.0, porRecibirCuantos = 1, porAprobar = 850.0, porAprobarCuantos = 1)))
                NxSeccionMaqueta("Todos") {
            NxGrupo(vidrio = true) {
                viaticos.forEach { TarjetaViatico(viatico = it, mostrarPersona = false, onClick = {}) }
            }
        }
            }
        }
        MoreFab(text = "Pedir viático", onClick = {})
    }

    @Test fun viaticosClaro() = capturar("viaticos", false) { Viaticos() }
    @Test fun viaticosOscuro() = capturar("viaticos", true) { Viaticos() }
}
