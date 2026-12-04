package mx.nexara.mobile.nativeapp.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat

import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDarkPalette
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLightPalette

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
    background = NxTokens.Light.Bg,
    onBackground = NxTokens.Light.Fg,
    surface = NxTokens.Light.Surface,
    onSurface = NxTokens.Light.Fg,
    surfaceVariant = NxTokens.Light.Bg,
    onSurfaceVariant = NxTokens.Light.Fg3,
    surfaceBright = NxTokens.Light.Surface,
    surfaceDim = NxTokens.Light.Border,
    surfaceContainerLowest = NxTokens.Light.Surface,
    surfaceContainerLow = NxTokens.Light.Surface2,
    surfaceContainer = NxTokens.Light.Bg,
    surfaceContainerHigh = NxTokens.Light.Surface,
    surfaceContainerHighest = NxTokens.Light.Bg,
    inverseSurface = NxTokens.Light.Fg,
    inverseOnSurface = NxTokens.Light.Bg,
    outline = NxTokens.Light.BorderStrong,
    outlineVariant = NxTokens.Light.Border,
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
    onSecondary = NxTokens.Dark.Bg,
    secondaryContainer = NxTokens.Dark.BrandSoft2,
    onSecondaryContainer = NxTokens.Dark.BrandText,
    tertiary = NxTokens.Dark.InfoText,
    onTertiary = NxTokens.Dark.Bg,
    tertiaryContainer = NxTokens.Dark.InfoSoft,
    onTertiaryContainer = NxTokens.Dark.InfoText,
    surfaceTint = NxTokens.Dark.Brand,
    background = NxTokens.Dark.Bg,
    onBackground = NxTokens.Dark.Fg,
    surface = NxTokens.Dark.Surface,
    onSurface = NxTokens.Dark.Fg,
    surfaceVariant = NxTokens.Dark.Surface2,
    onSurfaceVariant = NxTokens.Dark.Fg3,
    surfaceBright = NxTokens.Dark.Surface,
    surfaceDim = NxTokens.Dark.Bg,
    surfaceContainerLowest = NxTokens.Dark.Bg,
    surfaceContainerLow = NxTokens.Dark.Surface2,
    surfaceContainer = NxTokens.Dark.Surface,
    surfaceContainerHigh = NxTokens.Dark.Surface,
    surfaceContainerHighest = NxTokens.Dark.Surface,
    inverseSurface = NxTokens.Dark.Fg,
    inverseOnSurface = NxTokens.Dark.Bg,
    outline = NxTokens.Dark.BorderStrong,
    outlineVariant = NxTokens.Dark.Border,
    error = NxTokens.Dark.DangerText,
    onError = NxTokens.Dark.Bg,
    errorContainer = NxTokens.Dark.DangerSoft,
    onErrorContainer = NxTokens.Dark.DangerText,
    scrim = Color.Black,
)

/** Cuatro radios: campo 8 · botón 12 · tarjeta 16 · píldora (chips e insignias). */
val NexaraShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

/**
 * Sigue el modo del sistema: todo color de la app sale de los tokens (claro u oscuro) y se lee del
 * tema, así que con `darkTheme = true` ninguna pantalla se queda en claro.
 */
@Composable
fun NexaraTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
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

    CompositionLocalProvider(LocalNxColors provides if (darkTheme) NxDarkPalette else NxLightPalette) {
        MaterialTheme(
            colorScheme = if (darkTheme) DarkColors else LightColors,
            typography = Typography,
            shapes = NexaraShapes,
            content = content,
        )
    }
}
