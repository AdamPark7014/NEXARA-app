package mx.nexara.mobile.nativeapp.ui.servicioportal

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.CajaClienteDto
import mx.nexara.mobile.nativeapp.data.api.CajaPortalVistaDto
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoDto
import mx.nexara.mobile.nativeapp.data.api.CajaSucursalDto
import mx.nexara.mobile.nativeapp.data.api.InvitacionPortalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalEventoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalMensajeDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalSucursalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalYoDto
import mx.nexara.mobile.nativeapp.data.api.ServicioRefDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Portal de servicio pintado en la JVM con datos ficticios, sin sesión ni red. No corre en las pruebas normales:
 * `./gradlew :app:testDebugUnitTest -Pcapturas=true --tests "*CapturasPortalServicioTest*"`. PNG en `app/build/capturas/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasPortalServicioTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val nada = object : PortalAcciones {}
    private val sucursales = listOf(
        ServicioPortalSucursalDto(102, "Angelópolis", "102", "Puebla"),
        ServicioPortalSucursalDto(103, "Cholula", "103", "San Andrés Cholula"),
    )
    private val yo = ServicioPortalYoDto(tipo = "cliente", cliente = ServicioRefDto(7, "Farmacias Aurora"), sucursales = sucursales, abiertos = 3, proveedor = "NEXARA")
    private val hoy = "2026-12-18T16:20:00.000Z"
    private val tickets = listOf(
        ServicioPortalTicketDto(1, "FA-0142", "La caja 2 no enciende", "POS", "ALTA", "RESUELTO", sucursales[0], creado = hoy),
        ServicioPortalTicketDto(2, "FA-0141", "Cámara del almacén sin imagen", "CCTV", "NORMAL", "EN_SITIO", sucursales[1], ServicioRefDto(3, "Christian"), creado = "2026-12-17T15:00:00.000Z"),
        ServicioPortalTicketDto(3, "FA-0139", "Internet lento en mostrador", "RED", "NORMAL", "ABIERTO", sucursales[0], creado = "2026-12-16T18:30:00.000Z"),
    )
    private val base = ServicioPortalUiState(yo = yo, tickets = tickets, aviso = "Listo. Tu folio es FA-0142.")

    @Test fun ticketsClaro() = capturar("portal-tickets-claro.png", false) { PortalTicketsScreen(base, nada, {}, {}) }

    @Test fun ticketsOscuro() = capturar("portal-tickets-oscuro.png", true) { PortalTicketsScreen(base.copy(aviso = null), nada, {}, {}) }

    @Test fun ticketsVacio() = capturar("portal-tickets-vacio.png", false) { PortalTicketsScreen(base.copy(aviso = null, tickets = emptyList()), nada, {}, {}) }

    @Test fun ficha() = capturar("portal-ficha-visto-bueno.png", false) {
        val t = tickets[0].copy(
            descripcion = "No prende desde la mañana; se cobra en la caja 1.",
            resolucion = "Se cambió la fuente de poder de la caja 2.",
            atiende = ServicioRefDto(3, "Christian"),
            eventos = listOf(
                ServicioPortalEventoDto("LEVANTADO", null, "2026-12-18T14:00:00.000Z"),
                ServicioPortalEventoDto("ASIGNADO", null, "2026-12-18T14:10:00.000Z"),
                ServicioPortalEventoDto("ENTRADA", null, "2026-12-18T15:20:00.000Z"),
                ServicioPortalEventoDto("RESUELTO", "Se cambió la fuente de poder de la caja 2.", hoy),
            ),
        )
        PortalTicketScreen(1, base.copy(aviso = null, ticket = t), nada)
    }

    @Test fun nuevo() = capturar("portal-nuevo.png", false) { PortalNuevoScreen(base, nada) {} }

    private val carriles = listOf(
        ServicioPortalCarrilDto(10, "cliente", "Cliente directo"),
        ServicioPortalCarrilDto(11, "sucursal:102", "102 · Angelópolis"),
        ServicioPortalCarrilDto(13, "sucursal:103", "103 · Cholula"),
    )
    private val mensajes = listOf(
        ServicioPortalMensajeDto(1, 10, false, "Farmacias Aurora", "¿Pueden revisar el contrato de mantenimiento de enero?", at = "2026-12-17T17:00:00.000Z"),
        ServicioPortalMensajeDto(2, 10, true, "Luis", "Claro, mañana se lo mando por aquí.", at = "2026-12-17T17:05:00.000Z"),
        ServicioPortalMensajeDto(3, 10, false, "Farmacias Aurora", "Gracias.", at = hoy),
    )

    @Test fun mensajesClaro() = capturar("portal-mensajes-claro.png", false) {
        PortalMensajesScreen(base.copy(aviso = null, carriles = carriles, carrilId = 10, mensajes = mensajes, cargandoSala = false), nada)
    }

    @Test fun mensajesOscuro() = capturar("portal-mensajes-oscuro.png", true) {
        PortalMensajesScreen(base.copy(aviso = null, carriles = carriles, carrilId = 10, mensajes = mensajes, cargandoSala = false), nada)
    }

    /** Con las llamadas encendidas: «Llamar» en el encabezado y las videollamadas de hoy arriba (24-12-2026). */
    @Test fun mensajesConLlamadas() = capturar("portal-mensajes-llamar.png", false) { conLlamadas() }

    @Test fun mensajesConLlamadasOscuro() = capturar("portal-mensajes-llamar-oscuro.png", true) { conLlamadas() }

    @Composable
    private fun conLlamadas() {
        Column(Modifier.fillMaxSize()) {
            InvitacionesPortal(
                listOf(
                    InvitacionPortalDto("K7P42Q", "Avance de obra Clínica Norte", "09:30", empezo = true, termino = false),
                    InvitacionPortalDto("M3X88B", "Revisión de pólizas", "16:00", empezo = false, termino = false),
                ),
            ) {}
            Box(Modifier.weight(1f)) {
                PortalMensajesScreen(base.copy(aviso = null, carriles = carriles.take(1), carrilId = 10, mensajes = mensajes, cargandoSala = false, llamadasActivas = true), nada)
            }
        }
    }

    @Test fun mensajesProyecto() = capturar("portal-mensajes-proyecto.png", false) {
        val suyos = listOf(
            ServicioPortalMensajeDto(1, 20, false, "Plaza Central", "Buenos días, ¿a qué hora llegan mañana a la plaza?", at = hoy),
            ServicioPortalMensajeDto(2, 20, true, "Luis Aguilar", "Buen día. Llegamos a las 9:00, somos dos personas.", at = hoy),
        )
        PortalMensajesScreen(
            ServicioPortalUiState(carriles = listOf(ServicioPortalCarrilDto(20, "cliente", "Cliente")), carrilId = 20, mensajes = suyos, cargandoSala = false),
            nada,
            proyecto = "CCTV Plaza Central, 24 cámaras",
        )
    }

    private val caja = CajaPortalVistaDto(
        tipo = "cliente",
        configurada = true,
        cliente = CajaClienteDto(7, "Farmacias Aurora", listOf(CajaSecretoDto(1, "EQUIPO", "Correo de sistemas", "sistemas@farmaciasaurora.test"))),
        sucursales = listOf(
            CajaSucursalDto(102, "102", "Angelópolis", activa = true, secretos = listOf(CajaSecretoDto(2, "EQUIPO", "DVR Hikvision", "admin"), CajaSecretoDto(3, "EQUIPO", "Router", "TELMEX"))),
        ),
    )

    @Test fun cajaCerrada() = capturar("portal-caja-cerrada.png", false) { PortalCajaScreen(base.copy(aviso = null, caja = caja, cargandoCaja = false), nada) }

    @Test fun cajaSinConfigurar() = capturar("portal-caja-sin-configurar.png", false) {
        PortalCajaScreen(base.copy(aviso = null, caja = caja.copy(configurada = false), cargandoCaja = false), nada)
    }

    @Test fun cajaAbierta() = capturar("portal-caja-abierta-oscuro.png", true) {
        PortalCajaScreen(
            base.copy(aviso = null, caja = caja, cargandoCaja = false, cajaFicha = "x", cajaHasta = System.currentTimeMillis() + 4 * 60 * 1000L + 12_000L, cajaVisible = mapOf(2L to "Aurora#102-dvr")),
            nada,
        )
    }

    private fun capturar(nombre: String, oscuro: Boolean, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Box(Modifier.fillMaxSize().background(NxTheme.colors.surface)) { contenido() }
            }
        }
        compose.mainClock.advanceTimeBy(500)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas").apply { mkdirs() }
        File(dir, nombre).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
