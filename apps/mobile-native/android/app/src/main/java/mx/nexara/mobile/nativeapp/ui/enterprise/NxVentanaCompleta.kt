package mx.nexara.mobile.nativeapp.ui.enterprise

import android.os.Build
import android.view.WindowManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat

/**
 * Deja la ventana de un `Dialog` de orilla a orilla, también bajo la cámara de la pantalla. Sin esto, en un teléfono con perforación
 * el diálogo empieza debajo de la barra de estado con el alto de la pantalla entera: arriba se asoma lo de atrás y abajo se corta.
 * Se llama adentro del `Dialog` con `usePlatformDefaultWidth = false` y `decorFitsSystemWindows = false`, y el contenido lleva
 * `systemBarsPadding()`. `oscuro`: la cámara y los visores de foto son oscuros en los dos temas.
 */
@Composable
fun NxVentanaCompleta(oscuro: Boolean = NxTheme.colors.isDark) {
    val vista = LocalView.current
    SideEffect {
        val ventana = (vista.parent as? DialogWindowProvider)?.window ?: return@SideEffect
        ventana.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
        ventana.setDimAmount(0f)
        // Un diálogo es una ventana «flotante»: el sistema la acomoda debajo de la barra de estado aunque pida la pantalla entera.
        ventana.addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_INSET_DECOR)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            ventana.attributes = ventana.attributes.apply {
                fitInsetsTypes = 0
                fitInsetsSides = 0
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            ventana.attributes = ventana.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                } else {
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
                }
            }
        }
        // La hora y la batería, legibles sobre el mapa claro u oscuro.
        WindowCompat.getInsetsController(ventana, vista).apply {
            isAppearanceLightStatusBars = !oscuro
            isAppearanceLightNavigationBars = !oscuro
        }
    }
}
