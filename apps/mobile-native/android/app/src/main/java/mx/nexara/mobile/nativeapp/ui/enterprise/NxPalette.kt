package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens

/**
 * Paleta semántica de NEXARA: lee SOLO de [NxTokens] (generado desde la web) y cambia con el tema.
 *
 * Reglas del sistema de apps (capataz, 03-12-2026):
 *  - Un solo verde primario ([brand]) para botones llenos; el texto verde es [brandText].
 *  - El texto semántico (éxito, aviso, peligro, info, neutro) va SIEMPRE con los `*Text`: cumplen AA.
 *    Los rellenos fuertes ([warning], [success]…) son solo para fondos o puntos, nunca para texto chico.
 *  - Nada de colores fijos en las pantallas: se lee `NxTheme.colors` o `NxColors` (ambos siguen el tema).
 */
@Immutable
data class NxPalette(
    val brand: Color,
    /** Texto de marca legible sobre [surface], [card] y [brandSoft]. */
    val brandText: Color,
    val brandHover: Color,
    val brandDeep: Color,
    val brandSoft: Color,
    val brandSoft2: Color,
    val brandTint: Color,
    /** Texto principal. */
    val fg: Color,
    /** Texto secundario que sí hay que leer. */
    val fg2: Color,
    /** Gris de apoyo mínimo (`fg-3`): nada más claro para texto. */
    val muted: Color,
    /** Fondo de página. */
    val surface: Color,
    /** Superficie de tarjeta. */
    val card: Color,
    /** Superficie hundida (encabezado de tabla, campo de solo lectura). */
    val sunken: Color,
    val border: Color,
    val borderSubtle: Color,
    val borderStrong: Color,
    val success: Color,
    val successSoft: Color,
    val successText: Color,
    val warning: Color,
    val warningSoft: Color,
    /** Texto sobre [warningSoft] y sobre la superficie. */
    val warningText: Color,
    val danger: Color,
    val dangerSoft: Color,
    val dangerText: Color,
    val info: Color,
    val infoSoft: Color,
    val infoText: Color,
    val neutralText: Color,
    val categorySky: Color,
    val categoryMagenta: Color,
    val categoryOrange: Color,
    val isDark: Boolean,
) {
    val categoryCctv: Color get() = brand

    /** Solo deshabilitado: el mismo gris de apoyo, más tenue. */
    val fg4: Color get() = muted.copy(alpha = 0.6f)

    /** Fondo de los chips neutros. */
    val neutralSoft: Color get() = surface
}

val NxLightPalette = NxPalette(
    brand = NxTokens.Light.Brand,
    brandText = NxTokens.Light.BrandText,
    brandHover = NxTokens.Light.BrandHover,
    brandDeep = NxTokens.Light.BrandPress,
    brandSoft = NxTokens.Light.BrandSoft,
    brandSoft2 = NxTokens.Light.BrandSoft2,
    brandTint = NxTokens.Light.BrandSoft,
    fg = NxTokens.Light.Fg,
    fg2 = NxTokens.Light.Fg2,
    muted = NxTokens.Light.Fg3,
    surface = NxTokens.Light.Bg,
    card = NxTokens.Light.Surface,
    sunken = NxTokens.Light.Surface2,
    border = NxTokens.Light.Border,
    borderSubtle = NxTokens.Light.BorderSubtle,
    // Borde de CONTROLES (campos, botones de contorno, chips, segmentado): ≥ 3:1 contra la tarjeta y el fondo
    // (WCAG 1.4.11). El token de la web (#CDD5DE) da 1.5:1; las tarjetas y separadores siguen con `border`.
    borderStrong = NxBordeDeControl.Claro,
    success = NxTokens.Light.Success,
    successSoft = NxTokens.Light.SuccessSoft,
    successText = NxTokens.Light.SuccessText,
    warning = NxTokens.Light.Warning,
    warningSoft = NxTokens.Light.WarningSoft,
    warningText = NxTokens.Light.WarningText,
    danger = NxTokens.Light.Danger,
    dangerSoft = NxTokens.Light.DangerSoft,
    dangerText = NxTokens.Light.DangerText,
    info = NxTokens.Light.Info,
    infoSoft = NxTokens.Light.InfoSoft,
    infoText = NxTokens.Light.InfoText,
    neutralText = NxTokens.Light.NeutralText,
    categorySky = NxTokens.Light.AccentSky,
    categoryMagenta = NxTokens.Light.AccentMagenta,
    categoryOrange = NxTokens.Light.AccentOrange,
    isDark = false,
)

/**
 * Una sola familia neutra en oscuro (dirección v2, decisión 7): fondo #0b0f14, superficie #131a22 y
 * elevada #1a222c en TODAS las pantallas; ya no hay panel verde azulado, fondo marino y tarjetas azules a
 * la vez. Los tokens generados (`NxTokens.Dark`) no se tocan: la familia vive aquí y en el tema Material.
 */
object NxDarkNeutros {
    val Fondo = Color(0xFF0B0F14)
    val Superficie = Color(0xFF131A22)
    val Elevada = Color(0xFF1A222C)
    val Borde = Color(0xFF232C37)
    val BordeSutil = Color(0xFF1B232D)
    val BordeFuerte = Color(0xFF2A3441)
}

/** Borde de controles con contraste de componente (WCAG 1.4.11): 3.7:1 sobre blanco y 3.2:1 sobre la superficie oscura. */
object NxBordeDeControl {
    val Claro = Color(0xFF7A8696)
    val Oscuro = Color(0xFF5E6B7B)
}

/** Oscuro = la familia neutra de [NxDarkNeutros] con el teal aclarado de los tokens para que contraste. */
val NxDarkPalette = NxPalette(
    brand = NxTokens.Dark.Brand,
    brandText = NxTokens.Dark.BrandText,
    brandHover = NxTokens.Dark.BrandHover,
    brandDeep = NxTokens.Dark.BrandPress,
    brandSoft = NxTokens.Dark.BrandSoft,
    brandSoft2 = NxTokens.Dark.BrandSoft2,
    brandTint = NxTokens.Dark.BrandSoft,
    fg = NxTokens.Dark.Fg,
    fg2 = NxTokens.Dark.Fg2,
    muted = NxTokens.Dark.Fg3,
    surface = NxDarkNeutros.Fondo,
    card = NxDarkNeutros.Superficie,
    sunken = NxDarkNeutros.Elevada,
    border = NxDarkNeutros.Borde,
    borderSubtle = NxDarkNeutros.BordeSutil,
    borderStrong = NxBordeDeControl.Oscuro,
    success = NxTokens.Dark.Success,
    successSoft = NxTokens.Dark.SuccessSoft,
    successText = NxTokens.Dark.SuccessText,
    warning = NxTokens.Dark.Warning,
    warningSoft = NxTokens.Dark.WarningSoft,
    warningText = NxTokens.Dark.WarningText,
    danger = NxTokens.Dark.Danger,
    dangerSoft = NxTokens.Dark.DangerSoft,
    dangerText = NxTokens.Dark.DangerText,
    info = NxTokens.Dark.Info,
    infoSoft = NxTokens.Dark.InfoSoft,
    infoText = NxTokens.Dark.InfoText,
    neutralText = NxTokens.Dark.NeutralText,
    categorySky = NxTokens.Dark.AccentSky,
    categoryMagenta = NxTokens.Dark.AccentMagenta,
    categoryOrange = NxTokens.Dark.AccentOrange,
    isDark = true,
)

val LocalNxColors = staticCompositionLocalOf { NxLightPalette }

/** Familia semántica de un color ARGB heredado de las reglas (verde, ámbar, rojo…). */
enum class NxFamilia { ROJO, AMBAR, VERDE, MARCA, AZUL, MORADO, GRIS }

/**
 * Clasifica un ARGB (`0xFF16A34AL`) por su tono. Las reglas de presentación (asistencia,
 * actividades, aprobaciones, pagos) siguen entregando un `Long` para poder probarse en la JVM;
 * al pintar, ese `Long` se traduce a la familia y se lee del tema: nada queda fijo en claro.
 */
fun nxFamiliaDeColor(argb: Long): NxFamilia {
    val r = ((argb shr 16) and 0xFF) / 255f
    val g = ((argb shr 8) and 0xFF) / 255f
    val b = (argb and 0xFF) / 255f
    val max = maxOf(r, g, b)
    val min = minOf(r, g, b)
    val delta = max - min
    // Los grises azulados (slate 94A3B8, 64748B) tienen saturación ≤ 0.30; los azules de verdad pasan de 0.75.
    if (max == 0f || delta / max < 0.35f) return NxFamilia.GRIS
    val tono = when (max) {
        r -> 60f * (((g - b) / delta) % 6f)
        g -> 60f * (((b - r) / delta) + 2f)
        else -> 60f * (((r - g) / delta) + 4f)
    }.let { if (it < 0f) it + 360f else it }
    return when {
        tono < 20f || tono >= 340f -> NxFamilia.ROJO
        tono < 62f -> NxFamilia.AMBAR
        tono < 160f -> NxFamilia.VERDE
        tono < 195f -> NxFamilia.MARCA
        tono < 255f -> NxFamilia.AZUL
        else -> NxFamilia.MORADO
    }
}

/** Color de TEXTO de la familia en este tema (siempre los `*-text`: AA en claro y oscuro). */
fun NxPalette.tinta(familia: NxFamilia): Color = when (familia) {
    NxFamilia.ROJO -> dangerText
    NxFamilia.AMBAR -> warningText
    NxFamilia.VERDE -> successText
    NxFamilia.MARCA -> brandText
    NxFamilia.AZUL -> infoText
    NxFamilia.MORADO -> categoryMagenta
    NxFamilia.GRIS -> muted
}

fun NxPalette.tinta(argb: Long): Color = tinta(nxFamiliaDeColor(argb))

/** Traduce un ARGB de las reglas al color del tema vigente. */
@Composable
@ReadOnlyComposable
fun nxTinta(argb: Long): Color = LocalNxColors.current.tinta(argb)

/** Acceso corto: `NxTheme.colors.brand`. */
object NxTheme {
    val colors: NxPalette
        @Composable
        @ReadOnlyComposable
        get() = LocalNxColors.current
}
