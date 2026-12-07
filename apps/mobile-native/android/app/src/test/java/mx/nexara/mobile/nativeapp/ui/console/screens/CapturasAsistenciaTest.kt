package mx.nexara.mobile.nativeapp.ui.console.screens

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.flow.MutableStateFlow
import mx.nexara.mobile.nativeapp.data.SessionStore
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.AttendanceCurrentDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceEventDto
import mx.nexara.mobile.nativeapp.ui.enterprise.DatosDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTabBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLargeTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxCabeceraEstado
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
 * La pestaña Asistencia (el técnico con su jornada abierta) pintada en la JVM con el MISMO composable de la app. El estado se pone en el
 * `ConsoleAttendanceViewModel` real (sin red) y se captura enseguida. Solo con `-Pcapturas=true`; deja el PNG en `app/build/capturas/v2/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi", application = Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasAsistenciaTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()

    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    @Test fun asistenciaTecnicoClaro() = capturar(oscuro = false)
    @Test fun asistenciaTecnicoOscuro() = capturar(oscuro = true)

    private fun capturar(oscuro: Boolean) {
        val app = compose.activity.application
        SessionStore(app).save(
            SessionUser(
                id = 3, nombre = DatosDeCaptura.DIEGO, email = "diego@ejemplo.test", role = "Técnico", department = "Instalaciones", token = "ejemplo",
                roleKey = "tecnico", permissions = listOf("attendance.view", "attendance.register"),
            ),
        )
        // Con permiso de ubicación y el GPS encendido, como quien ya tiene la jornada abierta con su ubicación compartida.
        org.robolectric.Shadows.shadowOf(app as Application).grantPermissions(android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION)
        runCatching {
            val lm = app.getSystemService(android.content.Context.LOCATION_SERVICE) as android.location.LocationManager
            org.robolectric.Shadows.shadowOf(lm).setProviderEnabled(android.location.LocationManager.GPS_PROVIDER, true)
            org.robolectric.Shadows.shadowOf(lm).setLocationEnabled(true)
        }
        val vm = ViewModelProvider(compose.activity)[ConsoleAttendanceViewModel::class.java]
        // La jornada de Diego en todas las capturas: entró a las 08:52 y son las 09:41 (49 min), con el reloj congelado.
        val entrada = DatosDeCaptura.hace(49).toString()
        val flujo = ConsoleAttendanceViewModel::class.java.getDeclaredField("_state").apply { isAccessible = true }.get(vm) as MutableStateFlow<AttendanceUiState>
        fun poner() {
            flujo.value = AttendanceUiState(
                isLoading = false,
                current = AttendanceCurrentDto(isOpen = true, lastEntryAt = entrada, checkIn = entrada),
                misChecadas = listOf(AttendanceEventDto(type = "entrada", timestamp = entrada)),
                gpsActivo = true,
            )
        }
        poner()
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
                    // La barra de estado del teléfono (09:41), como en las demás capturas, y la cabecera de la pestaña (la pone el shell).
                    mx.nexara.mobile.nativeapp.ui.enterprise.BarraDeEstadoDeCaptura()
                    NxLargeTopBar(titulo = "Asistencia", estado = rememberNxCabeceraEstado(), avatar = { NxAvatar(DatosDeCaptura.DIEGO, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO), lado = 40.dp) }, onAvatar = {})
                    Column(Modifier.fillMaxWidth().height(844.dp - 80.dp - 68.dp - 28.dp)) { ConsoleAttendanceScreen() }
                    NxBottomTabBar(
                        tabs = listOf(
                            NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
                            NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = 3, badgeNeutro = true),
                            NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = 2),
                            NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
                            NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
                        ),
                        isSelected = { it == "asis" },
                        onTabSelected = {},
                    )
                }
            }
        }
        repeat(8) { poner(); compose.mainClock.advanceTimeByFrame() }
        poner()
        compose.mainClock.advanceTimeBy(300)
        poner()
        compose.mainClock.advanceTimeByFrame()
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas/v2").apply { mkdirs() }
        File(dir, "14-asistencia-tecnico${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
