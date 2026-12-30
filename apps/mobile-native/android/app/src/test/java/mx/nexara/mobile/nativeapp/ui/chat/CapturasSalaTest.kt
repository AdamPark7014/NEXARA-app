package mx.nexara.mobile.nativeapp.ui.chat

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.CajaClienteDto
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoDto
import mx.nexara.mobile.nativeapp.data.api.CajaSucursalDto
import mx.nexara.mobile.nativeapp.data.api.CajaVistaDto
import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.ui.console.servicios.CajaAcciones
import mx.nexara.mobile.nativeapp.ui.console.servicios.CajaDelTicket
import mx.nexara.mobile.nativeapp.ui.console.servicios.PasoCaja
import mx.nexara.mobile.nativeapp.ui.console.servicios.ServiciosUiState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Sala del cliente y caja fuerte pintadas en la JVM, sin sesión ni servidor. No corre en las pruebas normales:
 * `./gradlew :app:testDebugUnitTest -Pcapturas=true --tests "*CapturasSalaTest*"`. Deja los PNG en `app/build/capturas/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasSalaTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val carriles = listOf(
        ChatCarrilDto(id = 10, clave = "cliente", nombre = "Cliente directo", externa = true),
        ChatCarrilDto(id = 11, clave = "sucursal:102", nombre = "102 · Angelópolis", externa = true),
        ChatCarrilDto(id = 13, clave = "sucursal:103", nombre = "103 · Cholula", externa = true),
        ChatCarrilDto(id = 12, clave = "campo", nombre = "Campo"),
        ChatCarrilDto(id = 14, clave = "administracion", nombre = "Administración"),
    )

    private val caja = CajaVistaDto(
        puedeAbrir = true,
        llaveLista = true,
        cliente = CajaClienteDto(
            id = 7,
            nombre = "Farmacias Aurora",
            secretos = listOf(CajaSecretoDto(id = 1, tipo = "PORTAL", etiqueta = "Portal del cliente", usuario = "sistemas@farmaciasaurora.test")),
        ),
        sucursales = listOf(
            CajaSucursalDto(
                id = 102, clave = "102", nombre = "Angelópolis",
                secretos = listOf(
                    CajaSecretoDto(id = 2, tipo = "EQUIPO", etiqueta = "DVR Hikvision", usuario = "admin"),
                    CajaSecretoDto(id = 3, tipo = "EQUIPO", etiqueta = "Router Totalplay", usuario = "TELMEX"),
                ),
            ),
        ),
    )

    private val ticket = ServicioTicketDto(id = 5, sucursal = ServicioSucursalDto(id = 102, nombre = "Angelópolis", clave = "102"))

    @Test
    fun salaClaro() = sala("sala-carriles-claro.png", oscuro = false)

    @Test
    fun salaOscuro() = sala("sala-carriles-oscuro.png", oscuro = true)

    @Test
    fun cajaCerrada() = capturar("caja-cerrada.png", oscuro = false) {
        Column(Modifier.padding(horizontal = 16.dp)) { CajaDelTicket(ServiciosUiState(ticket = ticket, caja = caja), CajaAcciones()) }
    }

    @Test
    fun cajaCodigo() = capturar("caja-codigo.png", oscuro = false) {
        Column(Modifier.padding(horizontal = 16.dp)) { CajaDelTicket(ServiciosUiState(ticket = ticket, caja = caja, cajaPaso = PasoCaja.CODIGO, cajaEnviadoA = "l***@nexara.com.mx"), CajaAcciones()) }
    }

    @Test
    fun cajaAbierta() = capturar("caja-abierta-oscuro.png", oscuro = true) {
        Column(Modifier.padding(horizontal = 16.dp)) { CajaDelTicket(
            ServiciosUiState(
                ticket = ticket,
                caja = caja,
                cajaFicha = "x",
                cajaHasta = System.currentTimeMillis() + 4 * 60 * 1000L + 12_000L,
                cajaVisible = mapOf(2L to "Aurora#102-dvr"),
            ),
            CajaAcciones(),
        ) }
    }

    private fun sala(nombre: String, oscuro: Boolean) = capturar(nombre, oscuro) {
        Text("Sala · Farmacias Aurora", fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = NxTheme.colors.fg, modifier = Modifier.padding(horizontal = 16.dp))
        ChatSalaBarra(carriles, activo = 10) {}
        ChatSalaDondeEscribes(carriles[0])
        ChatSalaBarra(carriles, activo = 12) {}
        ChatSalaDondeEscribes(carriles[3])
        ChatSalaBarra(carriles, activo = 11) {}
        ChatSalaDondeEscribes(carriles[1])
        ChatSalaElegirDestino(carriles, elegido = null, falta = false) {}
        ChatSalaElegirDestino(carriles, elegido = null, falta = true) {}
        ChatSalaElegirDestino(carriles, elegido = 12, falta = false) {}
        val g = ChatGuardiaPendiente(
            "Te quedan $4,500 más IVA",
            null,
            carriles[0],
            listOf(mx.nexara.mobile.nativeapp.data.api.ChatMotivoGuardiaDto("monto", "Lleva un monto.", "$4,500")),
        )
        Text("Aviso del guardia: «Esto lo ve el cliente»", fontWeight = FontWeight.SemiBold, color = NxTheme.colors.fg, modifier = Modifier.padding(horizontal = 16.dp))
        Text(g.mensaje, color = NxTheme.colors.fg, modifier = Modifier.padding(horizontal = 16.dp))
    }

    private fun capturar(nombre: String, oscuro: Boolean, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(
                    Modifier
                        .fillMaxSize()
                        .background(NxTheme.colors.surface)
                        .padding(vertical = 24.dp, horizontal = 0.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    contenido()
                }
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
