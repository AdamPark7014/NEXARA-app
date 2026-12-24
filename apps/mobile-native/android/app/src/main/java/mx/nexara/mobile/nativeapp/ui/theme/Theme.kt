package mx.nexara.mobile.nativeapp.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat

import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDarkNeutros
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDarkPalette
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLightPalette
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMaqueta

/**
 * Esquemas de Material 3 armados SOLO con [NxTokens] (generados desde la web). Sin color dinámico:
 * la marca manda. Material trae contenedores lila por defecto (barra inferior, tarjetas, campos):
 * aquí se fijan a las superficies neutras de los tokens para que toda la app se lea con la marca.
 */
private val LightColors = lightColorScheme(
    primary = NxTokens.Light.Brand,
    onPrimary = Color.White,
    primaryContainer = NxTokens.Light.BrandSoft,
    onPrimaryContainer = NxTokens.Light.BrandText,
    inversePrimary = NxTokens.Dark.Brand,
    secondary = NxTokens.Light.BrandText,
    onSecondary = Color.White,
    secondaryContainer = NxTokens.Light.BrandSoft2,
    onSecondaryContainer = NxTokens.Light.BrandPress,
    tertiary = NxTokens.Light.InfoText,
    onTertiary = Color.White,
    tertiaryContainer = NxTokens.Light.InfoSoft,
    onTertiaryContainer = NxTokens.Light.InfoText,
    surfaceTint = NxTokens.Light.Brand,
    background = NxMaqueta.Claro.Fondo,
    onBackground = NxMaqueta.Claro.Texto,
    surface = NxMaqueta.Claro.Tarjeta,
    onSurface = NxMaqueta.Claro.Texto,
    surfaceVariant = NxMaqueta.Claro.Fondo,
    onSurfaceVariant = NxMaqueta.Claro.Apoyo2,
    surfaceBright = NxTokens.Light.Surface,
    surfaceDim = NxMaqueta.Claro.Filo,
    surfaceContainerLowest = NxTokens.Light.Surface,
    surfaceContainerLow = NxMaqueta.Claro.Tarjeta2,
    surfaceContainer = NxMaqueta.Claro.Fondo,
    surfaceContainerHigh = NxTokens.Light.Surface,
    surfaceContainerHighest = NxMaqueta.Claro.Fondo,
    inverseSurface = NxMaqueta.Claro.Texto,
    inverseOnSurface = NxTokens.Light.Bg,
    // Contorno de los campos en reposo: suave, uno solo en toda la app (iPhone `NxColors.campo`).
    outline = Color(0xFFBCC5D2),
    outlineVariant = NxMaqueta.Claro.Filo,
    error = NxTokens.Light.DangerText,
    onError = Color.White,
    errorContainer = NxTokens.Light.DangerSoft,
    onErrorContainer = NxTokens.Light.DangerText,
    scrim = Color.Black,
)

/** Esquema oscuro = tokens `body.dark` del panel web con el teal aclarado para el texto. */
private val DarkColors = darkColorScheme(
    primary = NxTokens.Dark.Brand,
    onPrimary = Color.White,
    primaryContainer = NxTokens.Dark.BrandSoft2,
    onPrimaryContainer = NxTokens.Dark.BrandText,
    inversePrimary = NxTokens.Light.Brand,
    secondary = NxTokens.Dark.BrandText,
    onSecondary = NxDarkNeutros.Fondo,
    secondaryContainer = NxTokens.Dark.BrandSoft2,
    onSecondaryContainer = NxTokens.Dark.BrandText,
    tertiary = NxTokens.Dark.InfoText,
    onTertiary = NxDarkNeutros.Fondo,
    tertiaryContainer = NxTokens.Dark.InfoSoft,
    onTertiaryContainer = NxTokens.Dark.InfoText,
    surfaceTint = NxTokens.Dark.Brand,
    background = NxDarkNeutros.Fondo,
    onBackground = NxMaqueta.Oscuro.Texto,
    surface = NxDarkNeutros.Superficie,
    onSurface = NxMaqueta.Oscuro.Texto,
    surfaceVariant = NxDarkNeutros.Elevada,
    onSurfaceVariant = NxMaqueta.Oscuro.Apoyo2,
    surfaceBright = NxDarkNeutros.Elevada,
    surfaceDim = NxDarkNeutros.Fondo,
    surfaceContainerLowest = NxDarkNeutros.Fondo,
    surfaceContainerLow = NxDarkNeutros.Superficie,
    surfaceContainer = NxDarkNeutros.Superficie,
    surfaceContainerHigh = NxDarkNeutros.Elevada,
    surfaceContainerHighest = NxDarkNeutros.Elevada,
    inverseSurface = NxMaqueta.Oscuro.Texto,
    inverseOnSurface = NxDarkNeutros.Fondo,
    outline = NxDarkNeutros.BordeFuerte,
    outlineVariant = NxDarkNeutros.Borde,
    error = NxTokens.Dark.DangerText,
    onError = NxDarkNeutros.Fondo,
    errorContainer = NxTokens.Dark.DangerSoft,
    onErrorContainer = NxTokens.Dark.DangerText,
    scrim = Color.Black,
)

/** Los radios: campo 8 · botón 16 · tarjeta, grupo y hoja 20 · píldora (chips e insignias). */
val NexaraShapes = Shapes(
    // 14: es el radio de los campos de texto y de los menús.
    extraSmall = RoundedCornerShape(14.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(20.dp),
)

/**
 * Sigue el modo del sistema: todo color de la app sale de los tokens (claro u oscuro) y se lee del
 * tema, así que con `darkTheme = true` ninguna pantalla se queda en claro.
 */
@Composable
fun NexaraTheme(
    darkTheme: Boolean = nxOscuroElegido(),
    content: @Composable () -> Unit
) {
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as android.app.Activity).window
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = !darkTheme
            controller.isAppearanceLightNavigationBars = !darkTheme
        }
    }

    val reducir = mx.nexara.mobile.nativeapp.ui.enterprise.rememberReducirMovimiento()
    SideEffect { mx.nexara.mobile.nativeapp.ui.enterprise.NxMovimientoGlobal.reducir = reducir }
    // Tamaño de letra: el del teléfono por el que la persona eligió en «Mi perfil».
    NxPreferencias.asegurar(LocalContext.current)
    val propia by NxPreferencias.escala.collectAsState()
    val densidad = LocalDensity.current
    val conEscala = remember(densidad, propia) {
        Density(densidad.density, NxPreferencias.escalaTotal(densidad.fontScale, propia))
    }
    CompositionLocalProvider(
        LocalNxColors provides if (darkTheme) NxDarkPalette else NxLightPalette,
        LocalDensity provides conEscala,
    ) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkColors else LightColors,
            typography = Typography,
            shapes = NexaraShapes,
            content = content,
        )
    }
}

/** El tema que eligió la persona (automático = el del sistema). Es el valor por omisión de [NexaraTheme]. */
@Composable
fun nxOscuroElegido(): Boolean {
    NxPreferencias.asegurar(LocalContext.current)
    val tema by NxPreferencias.tema.collectAsState()
    return NxPreferencias.esOscuro(tema, isSystemInDarkTheme())
}
