package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens

/**
 * Paleta semántica de NEXARA que SÍ cambia con el tema.
 *
 * [NxColors] es la tabla fija en claro y la leen directamente las pantallas
 * viejas; por eso el esquema oscuro de Material no se veía. Las pantallas del
 * rediseño v2 (Inicio, detalle de actividad, barra inferior) leen de aquí vía
 * [LocalNxColors] / [NxTheme.colors], y `NexaraTheme` provee la variante clara
 * u oscura. Migrar una pantalla = cambiar `NxColors.X` por `NxTheme.colors.x`.
 */
@Immutable
data class NxPalette(
    val brand: Color,
    /** Texto de marca legible sobre [surface] y [brandSoft]. */
    val brandText: Color,
    val brandDeep: Color,
    val brandSoft: Color,
    val brandSoft2: Color,
    val brandTint: Color,
    /** Texto principal. */
    val fg: Color,
    /** Texto secundario que sí hay que leer. */
    val fg2: Color,
    /** Texto terciario (metadatos). */
    val muted: Color,
    /** Solo deshabilitado. */
    val fg4: Color,
    val surface: Color,
    val card: Color,
    /** Superficie hundida (encabezado de tabla, campo de solo lectura). */
    val sunken: Color,
    val border: Color,
    val borderSubtle: Color,
    val borderStrong: Color,
    val success: Color,
    val successSoft: Color,
    val warning: Color,
    val warningSoft: Color,
    /** Texto sobre [warningSoft]. */
    val warningText: Color,
    val danger: Color,
    val dangerSoft: Color,
    val dangerText: Color,
    val info: Color,
    val infoSoft: Color,
    val categorySky: Color,
    val categoryMagenta: Color,
    val categoryOrange: Color,
    val isDark: Boolean,
) {
    val categoryCctv: Color get() = brand
}

val NxLightPalette = NxPalette(
    brand = NxTokens.Light.Brand,
    brandText = NxTokens.Light.BrandText,
    brandDeep = NxTokens.Light.BrandPress,
    brandSoft = NxTokens.Light.BrandSoft,
    brandSoft2 = NxTokens.Light.BrandSoft2,
    brandTint = NxTokens.Light.BrandSoft,
    fg = NxTokens.Light.Fg,
    fg2 = NxTokens.Light.Fg2,
    muted = NxTokens.Light.Fg3,
    fg4 = Color(0xFFA3ADBA),
    surface = NxTokens.Light.Bg,
    card = NxTokens.Light.Surface,
    sunken = NxTokens.Light.Surface2,
    border = NxTokens.Light.Border,
    borderSubtle = NxTokens.Light.BorderSubtle,
    borderStrong = NxTokens.Light.BorderStrong,
    success = NxTokens.Light.Success,
    successSoft = NxTokens.Light.SuccessSoft,
    warning = NxTokens.Light.Warning,
    warningSoft = NxTokens.Light.WarningSoft,
    warningText = Color(0xFF9A5B06),
    danger = NxTokens.Light.Danger,
    dangerSoft = NxTokens.Light.DangerSoft,
    dangerText = Color(0xFFB42020),
    info = NxTokens.Light.Info,
    infoSoft = NxTokens.Light.InfoSoft,
    categorySky = NxTokens.Light.AccentSky,
    categoryMagenta = NxTokens.Light.AccentMagenta,
    categoryOrange = NxTokens.Light.AccentOrange,
    isDark = false,
)

/** Oscuro = fondo marino del panel web (`body.dark`) con el teal aclarado para que contraste. */
val NxDarkPalette = NxPalette(
    brand = NxTokens.Dark.Brand,
    brandText = NxTokens.Dark.BrandText,
    brandDeep = NxTokens.Dark.BrandPress,
    brandSoft = NxTokens.Dark.BrandSoft,
    brandSoft2 = NxTokens.Dark.BrandSoft2,
    brandTint = NxTokens.Dark.BrandSoft,
    fg = NxTokens.Dark.Fg,
    fg2 = NxTokens.Dark.Fg2,
    muted = NxTokens.Dark.Fg3,
    fg4 = Color(0xFF566275),
    surface = NxTokens.Dark.Bg,
    card = NxTokens.Dark.Surface,
    sunken = NxTokens.Dark.Surface2,
    border = NxTokens.Dark.Border,
    borderSubtle = NxTokens.Dark.BorderSubtle,
    borderStrong = NxTokens.Dark.BorderStrong,
    success = NxTokens.Dark.Success,
    successSoft = NxTokens.Dark.SuccessSoft,
    warning = NxTokens.Dark.Warning,
    warningSoft = NxTokens.Dark.WarningSoft,
    warningText = Color(0xFFFBBF24),
    danger = NxTokens.Dark.Danger,
    dangerSoft = NxTokens.Dark.DangerSoft,
    dangerText = NxTokens.Dark.Danger,
    info = NxTokens.Dark.Info,
    infoSoft = NxTokens.Dark.InfoSoft,
    categorySky = NxTokens.Dark.AccentSky,
    categoryMagenta = NxTokens.Dark.AccentMagenta,
    categoryOrange = NxTokens.Dark.AccentOrange,
    isDark = true,
)

val LocalNxColors = staticCompositionLocalOf { NxLightPalette }

/** Acceso corto: `NxTheme.colors.brand`. */
object NxTheme {
    val colors: NxPalette
        @Composable
        @ReadOnlyComposable
        get() = LocalNxColors.current
}