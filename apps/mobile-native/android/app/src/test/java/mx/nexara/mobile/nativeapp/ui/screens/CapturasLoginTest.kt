package mx.nexara.mobile.nativeapp.ui.screens

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BatteryFull
import androidx.compose.material.icons.filled.SignalCellularAlt
import androidx.compose.material.icons.filled.Wifi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.QuickProfile
import mx.nexara.mobile.nativeapp.security.AppLockScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.CapturaMarco
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Capturas del acceso premium (20-12-2026): el inicio de sesión, «Activa huella o rostro» y el desbloqueo al volver, en claro y en
 * oscuro, a 390 × 844 dp. Cada pantalla es la MISMA que la de la app (`LoginContenido`, `ActivaBiometriaContenido`, `AppLockScreen`);
 * solo se les pasa a mano la barra de estado, que Robolectric no trae. Solo con `-Pcapturas=true`; dejan los PNG en
 * `app/build/capturas/login/`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasLoginTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val barra = 28.dp

    /** La barra de estado del teléfono encima de la pantalla. Sobre el panel marino del login va en blanco; sobre el resto, en la tinta del tema. */
    @Composable
    private fun Barra(blanca: Boolean) {
        val tinta = if (blanca) Color.White else NxTheme.colors.fg
        Row(Modifier.fillMaxWidth().height(barra).padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("09:41", style = MaterialTheme.typography.labelMedium, color = tinta)
            Spacer(Modifier.weight(1f))
            Icon(Icons.Filled.Wifi, null, tint = tinta, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(6.dp))
            Icon(Icons.Filled.SignalCellularAlt, null, tint = tinta, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(6.dp))
            Icon(Icons.Filled.BatteryFull, null, tint = tinta, modifier = Modifier.size(15.dp))
        }
    }

    private fun capturar(nombre: String, oscuro: Boolean, barraBlanca: Boolean, pantalla: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Box(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                    pantalla()
                    Barra(blanca = barraBlanca)
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(1200)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val alto = minOf(bitmap.height, (CapturaMarco.PANTALLA_DP * raiz.resources.displayMetrics.density).toInt())
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, alto)
        val dir = File("build/capturas/login").apply { mkdirs() }
        File(dir, "$nombre-${if (oscuro) "oscuro" else "claro"}.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // ── 1. Inicio de sesión ─────────────────────────────────────────────────

    private val perfiles = listOf(
        QuickProfile(id = 1, nombre = "Diego Ramírez", email = "diego.ramirez@nexara.com.mx", role = "TECNICO"),
        QuickProfile(id = 2, nombre = "Valeria Torres", email = "valeria.torres@nexara.com.mx", role = "SUPERVISOR"),
    )

    @Composable
    private fun login(state: LoginUiState, biometria: Boolean = true) {
        LoginContenido(
            state = state,
            onEmail = {},
            onPassword = {},
            onRecordarme = {},
            onPerfilRapido = {},
            onOtraCuenta = {},
            onEntrar = {},
            onBiometria = if (biometria) ({}) else null,
            onPrivacidad = {},
            insetSuperior = barra,
        )
    }

    private val conPerfil = LoginUiState(
        email = "diego.ramirez@nexara.com.mx",
        password = "",
        quickProfiles = perfiles,
        showBiometricOption = true,
        rememberMe = true,
    )

    @Test fun login_claro() = capturar("1-login", oscuro = false, barraBlanca = true) { login(conPerfil) }

    @Test fun login_oscuro() = capturar("1-login", oscuro = true, barraBlanca = true) { login(conPerfil) }

    @Test fun login_vacio_claro() = capturar("1b-login-sin-perfiles", oscuro = false, barraBlanca = true) {
        login(LoginUiState(), biometria = false)
    }

    @Test fun login_error_oscuro() = capturar("1c-login-error", oscuro = true, barraBlanca = true) {
        login(conPerfil.copy(password = "••••••••", error = "Correo o contraseña incorrectos."), biometria = true)
    }

    // ── 2. Activa huella o rostro ───────────────────────────────────────────

    @Composable
    private fun activa(aviso: String? = null, verificando: Boolean = false) {
        ActivaBiometriaContenido(
            verificando = verificando,
            aviso = aviso,
            onActivar = {},
            onAhoraNo = {},
            insetSuperior = barra,
        )
    }

    @Test fun activa_claro() = capturar("2-activa-biometria", oscuro = false, barraBlanca = false) { activa() }

    @Test fun activa_oscuro() = capturar("2-activa-biometria", oscuro = true, barraBlanca = false) { activa() }

    @Test fun activa_aviso_claro() = capturar("2b-activa-no-confirmado", oscuro = false, barraBlanca = false) {
        activa(aviso = "No se pudo confirmar. Inténtalo de nuevo o toca «Ahora no».")
    }

    // ── 3. Desbloqueo al volver ─────────────────────────────────────────────

    @Composable
    private fun desbloqueo(conBotones: Boolean = true) {
        AppLockScreen(
            isUnlocking = false,
            onUnlock = {},
            nombre = "Diego Ramírez",
            correo = "diego.ramirez@nexara.com.mx",
            onUsarCodigo = if (conBotones) ({}) else null,
            onCerrarSesion = if (conBotones) ({}) else null,
            insetSuperior = barra,
        )
    }

    @Test fun desbloqueo_claro() = capturar("3-desbloqueo", oscuro = false, barraBlanca = false) { desbloqueo() }

    @Test fun desbloqueo_oscuro() = capturar("3-desbloqueo", oscuro = true, barraBlanca = false) { desbloqueo() }

    @Test fun desbloqueo_sinCodigoDelTelefono_claro() = capturar("3b-desbloqueo-sin-codigo", oscuro = false, barraBlanca = false) {
        desbloqueo(conBotones = false)
    }
}
