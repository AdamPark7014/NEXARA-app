package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.SimpleUserDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CabezaDeCotizacion
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendanceEstado
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendancePersona
import mx.nexara.mobile.nativeapp.ui.console.screens.PersonaRow
import mx.nexara.mobile.nativeapp.ui.console.util.AbrirChat
import mx.nexara.mobile.nativeapp.ui.console.util.ConAbrirChat
import mx.nexara.mobile.nativeapp.ui.console.activities.EquipoPersonaFila
import mx.nexara.mobile.nativeapp.ui.console.viaticos.ViaticosBandejaRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.PasosViaticos
import mx.nexara.mobile.nativeapp.ui.console.viaticos.PasosViaticosRules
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
 * Capturas de la tanda 1 de funciones que faltan (20-12-2026): contacto accionable en la ficha de una cotización, «Escribir» en las filas de
 * persona (Mi equipo y Sin entrada de Asistencia) y la lupa de Viáticos con una búsqueda en curso. Cada pantalla se pinta «antes» (lo mismo
 * con el dato o la función ausente: la pantalla de antes ya no existe en el código) y «después». Solo con `-Pcapturas=true`; deja los PNG en
 * `app/build/capturas/tanda1/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasTanda1Test {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private fun capturar(nombre: String, oscuro: Boolean = false, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
                    Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                        BarraDeEstadoDeCaptura()
                        Column(
                            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) { contenido() }
                    }
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(500)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val alto = minOf(bitmap.height, (CapturaMarco.PANTALLA_DP * raiz.resources.displayMetrics.density).toInt())
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, alto)
        val dir = File("build/capturas/tanda1").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private val chat = AbrirChat { _, _ -> }

    // ── Cotización: el cliente con Llamar / WhatsApp / Correo / Mapa ─────────

    private fun cotizacion(conContacto: Boolean) = CotizacionDetalleDto(
        id = 10,
        folio = "NEX-0010",
        estado = "BORRADOR",
        estadoEtiqueta = "Borrador",
        clientCompany = "Clínica Santa Elena",
        clientName = "Dra. Elena Rivas",
        clientPhone = if (conContacto) "222 345 6789" else null,
        clientEmail = if (conContacto) "compras@clinicasantaelena.mx" else null,
        clientAddress = if (conContacto) "Av. Juárez 1204, Col. Centro, Puebla" else null,
        projectName = "CCTV y control de acceso",
        total = "51063.20",
        currency = "MXN",
    )

    @Test fun cotizacionDespues() = capturar("1-cotizacion-contacto-despues") { CabezaDeCotizacion(cotizacion(conContacto = true)) }
    @Test fun cotizacionDespuesOscuro() = capturar("1-cotizacion-contacto-despues", oscuro = true) { CabezaDeCotizacion(cotizacion(conContacto = true)) }
    @Test fun cotizacionAntes() = capturar("1-cotizacion-contacto-antes") { CabezaDeCotizacion(cotizacion(conContacto = false)) }

    // ── Mi equipo: «Escribir» en la tarjeta de la persona ───────────────────

    private val persona = TeamBoardUserDto(id = 21, nombre = "Diego Ramírez Soto", puesto = "Técnico", status = "libre")

    @Test fun equipoDespues() = capturar("2-mi-equipo-escribir-despues") {
        ConAbrirChat(chat) { NxGrupo(vidrio = true) { EquipoPersonaFila(user = persona, meId = 7, onClick = {}) } }
    }
    @Test fun equipoDespuesOscuro() = capturar("2-mi-equipo-escribir-despues", oscuro = true) {
        ConAbrirChat(chat) { NxGrupo(vidrio = true) { EquipoPersonaFila(user = persona, meId = 7, onClick = {}) } }
    }
    @Test fun equipoAntes() = capturar("2-mi-equipo-escribir-antes") {
        ConAbrirChat(null) { NxGrupo(vidrio = true) { EquipoPersonaFila(user = persona, meId = 7, onClick = {}) } }
    }

    // ── Asistencia: «Sin entrada» hoy con el mensaje ya escrito ─────────────

    private val sinEntrada = AttendancePersona(
        userId = 21,
        nombre = "Diego Ramírez Soto",
        subtitulo = "Técnico",
        estado = AttendanceEstado.AUSENTE,
        entradaIso = null,
        salidaIso = null,
        fotoEntrada = null,
        fotoSalida = null,
        mapaEntrada = null,
        mapaSalida = null,
    )

    @Test fun asistenciaDespues() = capturar("3-asistencia-sin-entrada-despues") {
        ConAbrirChat(chat) {
            PersonaRow(persona = sinEntrada, ahora = DatosDeCaptura.AHORA, esHoy = true, expandida = false, onToggle = {}, onAbrir = {}, yoId = 7)
        }
    }
    @Test fun asistenciaDespuesOscuro() = capturar("3-asistencia-sin-entrada-despues", oscuro = true) {
        ConAbrirChat(chat) {
            PersonaRow(persona = sinEntrada, ahora = DatosDeCaptura.AHORA, esHoy = true, expandida = false, onToggle = {}, onAbrir = {}, yoId = 7)
        }
    }
    @Test fun asistenciaAntes() = capturar("3-asistencia-sin-entrada-antes") {
        ConAbrirChat(null) {
            PersonaRow(persona = sinEntrada, ahora = DatosDeCaptura.AHORA, esHoy = true, expandida = false, onToggle = {}, onAbrir = {}, yoId = 7)
        }
    }

    // ── Viáticos: la lupa y una búsqueda en curso ───────────────────────────

    private val viaticos = listOf(
        ViaticoDto(id = 1, estatus = "Pendiente", categoria = "GASOLINA", motivo = "Gasolina a Tehuacán", montoSolicitado = 850.0, usuario = SimpleUserDto(21, "Diego Ramírez Soto")),
        ViaticoDto(id = 2, estatus = "Aprobado", categoria = "CASETAS", motivo = "Casetas Puebla–Orizaba", montoSolicitado = 420.0, usuario = SimpleUserDto(22, "Joel Hernández Ruiz")),
        ViaticoDto(id = 3, estatus = "Pagado", categoria = "ALIMENTOS", motivo = "Comida en instalación", montoSolicitado = 310.0, usuario = SimpleUserDto(23, "Brenda López")),
    )

    @Composable
    private fun Viaticos(consulta: String?) {
        val lista = if (consulta.isNullOrBlank()) viaticos else ViaticosBandejaRules.buscar(viaticos, consulta)
        NxEncabezadoDeModulo(
            consulta = consulta,
            placeholderBusqueda = "Buscar por persona, motivo o monto",
        )
        PasosViaticos(
            resumen = PasosViaticosRules.resumen(viaticos, PasosViaticosRules.Quien(id = 1, puedeDepositar = true, revisaTickets = true)),
            elegido = null,
            onElegir = {},
        )
        NxSeccionMaqueta("Todos") {
            NxGrupo(vidrio = true) {
                lista.forEach { TarjetaViatico(viatico = it, mostrarPersona = true, onClick = {}) }
            }
        }
    }

    @Test fun viaticosDespues() = capturar("4-viaticos-busqueda-despues") { Viaticos("gas") }
    @Test fun viaticosDespuesOscuro() = capturar("4-viaticos-busqueda-despues", oscuro = true) { Viaticos("gas") }
    @Test fun viaticosAntes() = capturar("4-viaticos-busqueda-antes") { Viaticos(null) }
}
