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
    brand = NxMaqueta.Claro.Verde,
    brandText = NxMaqueta.Claro.Acento,
    brandHover = NxTokens.Light.BrandHover,
    brandDeep = NxTokens.Light.BrandPress,
    brandSoft = NxTokens.Light.BrandSoft,
    brandSoft2 = NxTokens.Light.BrandSoft2,
    brandTint = NxTokens.Light.BrandSoft,
    fg = NxMaqueta.Claro.Texto,
    fg2 = NxMaqueta.Claro.Apoyo,
    muted = NxMaqueta.Claro.Apoyo2,
    surface = NxMaqueta.Claro.Fondo,
    card = NxMaqueta.Claro.Tarjeta,
    sunken = NxMaqueta.Claro.Tarjeta2,
    border = NxMaqueta.Claro.Filo,
    borderSubtle = NxMaqueta.Claro.FiloSutil,
    // Borde de CONTROLES (campos, botones de contorno, chips, segmentado): ≥ 3:1 contra la tarjeta y el fondo
    // (WCAG 1.4.11). El token de la web (#CDD5DE) da 1.5:1; las tarjetas y separadores siguen con `border`.
    borderStrong = NxBordeDeControl.Claro,
    success = NxTokens.Light.Success,
    successSoft = NxTokens.Light.SuccessSoft,
    successText = NxMaqueta.Claro.Ok,
    warning = NxTokens.Light.Warning,
    warningSoft = NxTokens.Light.WarningSoft,
    warningText = NxMaqueta.Claro.Aviso,
    danger = NxTokens.Light.Danger,
    dangerSoft = NxTokens.Light.DangerSoft,
    dangerText = NxMaqueta.Claro.Mal,
    info = NxTokens.Light.Info,
    infoSoft = NxTokens.Light.InfoSoft,
    infoText = NxMaqueta.Claro.Info,
    neutralText = NxMaqueta.Claro.Apoyo,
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
    val Fondo = NxMaqueta.Oscuro.Fondo
    val Superficie = NxMaqueta.Oscuro.Tarjeta
    val Elevada = NxMaqueta.Oscuro.Tarjeta2
    /** El fondo de las hojas: más oscuro que la tarjeta, que así resalta dentro de ellas. */
    val Hoja = Color(0xFF0C1015)
    val Borde = NxMaqueta.Oscuro.Filo
    val BordeSutil = NxMaqueta.Oscuro.FiloSutil
    val BordeFuerte = NxMaqueta.Oscuro.Filo2
}

/**
 * Estilo de las maquetas que Adam aprobó el 16-12-2026 (`/mnt/project-files/maquetas/tokens-estilo.json`, igual que
 * iOS): neutros casi sin color, tarjeta blanca o grafito con filo de 1 px, texto tinta y un solo verde de acento.
 * Los filos de la maqueta son translúcidos; aquí van ya mezclados sobre la tarjeta para que no dependan del fondo.
 */
object NxMaqueta {
    object Claro {
        val Fondo = Color(0xFFF3F4F6)
        val Reticula = Color(0x090F172A)
        val Tarjeta = Color(0xFFFFFFFF)
        val Tarjeta2 = Color(0xFFF5F6F8)
        val Filo = Color(0xFFE9EAEC)
        val FiloSutil = Color(0xFFF1F1F2)
        val Texto = Color(0xFF0B1220)
        val Apoyo = Color(0xFF4B5568)
        val Apoyo2 = Color(0xFF5A6578)
        /** Pestaña o fila elegida: un velo de tinta muy suave. */
        val Elegido = Color(0x0F0F172A)
        val Acento = Color(0xFF0B7A63)
        /** Verde de botón con letra blanca (el de estado no da contraste). */
        val Verde = Color(0xFF17806A)
        val Ok = Color(0xFF0B7A63)
        val Aviso = Color(0xFF855600)
        val Mal = Color(0xFFB3401C)
        val Info = Color(0xFF0F6A85)
    }

    object Oscuro {
        val Fondo = Color(0xFF07090C)
        val Reticula = Color(0x06FFFFFF)
        val Tarjeta = Color(0xFF10141A)
        val Tarjeta2 = Color(0xFF161B23)
        val Filo = Color(0xFF23272C)
        val FiloSutil = Color(0xFF1C2025)
        val Filo2 = Color(0xFF34373C)
        val Texto = Color(0xFFEEF2F7)
        val Apoyo = Color(0xFFA3ACBA)
        val Apoyo2 = Color(0xFF8D97A8)
        val Elegido = Color(0x12FFFFFF)
        val Acento = Color(0xFF4CC7AB)
        val Ok = Color(0xFF5FD3B6)
        val Aviso = Color(0xFFF2C14E)
        val Mal = Color(0xFFF29478)
        val Info = Color(0xFF7CC4DC)
        val Neutro = Color(0xFFB8C1CF)
    }
}

/** Borde de controles con contraste de componente (WCAG 1.4.11): 3.7:1 sobre blanco y 3.2:1 sobre la superficie oscura. */
object NxBordeDeControl {
    val Claro = Color(0xFF7A8696)
    val Oscuro = Color(0xFF5E6B7B)
}

/** Oscuro = la familia neutra de [NxDarkNeutros] con el teal aclarado de los tokens para que contraste. */
val NxDarkPalette = NxPalette(
    brand = NxMaqueta.Claro.Verde,
    brandText = NxMaqueta.Oscuro.Acento,
    brandHover = NxTokens.Dark.BrandHover,
    brandDeep = NxTokens.Dark.BrandPress,
    brandSoft = NxTokens.Dark.BrandSoft,
    brandSoft2 = NxTokens.Dark.BrandSoft2,
    brandTint = NxTokens.Dark.BrandSoft,
    fg = NxMaqueta.Oscuro.Texto,
    fg2 = NxMaqueta.Oscuro.Apoyo,
    muted = NxMaqueta.Oscuro.Apoyo2,
    surface = NxDarkNeutros.Fondo,
    card = NxDarkNeutros.Superficie,
    sunken = NxDarkNeutros.Elevada,
    border = NxDarkNeutros.Borde,
    borderSubtle = NxDarkNeutros.BordeSutil,
    borderStrong = NxBordeDeControl.Oscuro,
    success = NxTokens.Dark.Success,
    successSoft = NxTokens.Dark.SuccessSoft,
    successText = NxMaqueta.Oscuro.Ok,
    warning = NxTokens.Dark.Warning,
    warningSoft = NxTokens.Dark.WarningSoft,
    warningText = NxMaqueta.Oscuro.Aviso,
    danger = NxTokens.Dark.Danger,
    dangerSoft = NxTokens.Dark.DangerSoft,
    dangerText = NxMaqueta.Oscuro.Mal,
    info = NxTokens.Dark.Info,
    infoSoft = NxTokens.Dark.InfoSoft,
    infoText = NxMaqueta.Oscuro.Info,
    neutralText = NxMaqueta.Oscuro.Neutro,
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

    /**
     * El acento de la pantalla: la tinta del módulo que se está viendo ([LocalNxModulo]) o, fuera de un módulo, el verde de
     * marca. Lo leen el chip y la pestaña activos, el progreso, el vacío, el buscador y el botón de acción: así un módulo se
     * reconoce por su color en toda la pantalla y no solo por el cuadrito de la cabecera (Ola 1 de UI/UX, 19-12-2026).
     */
    val acento: Color
        @Composable
        @ReadOnlyComposable
        get() = LocalNxModulo.current?.relleno ?: LocalNxColors.current.brand

    /** El acento como letra: legible sobre la tarjeta y sobre [acentoSuave] (AA). */
    val acentoTexto: Color
        @Composable
        @ReadOnlyComposable
        get() = LocalNxModulo.current?.texto ?: LocalNxColors.current.brandText

    /** El fondo suave del acento (chip activo, círculo del vacío, cabecera del módulo). */
    val acentoSuave: Color
        @Composable
        @ReadOnlyComposable
        get() = LocalNxModulo.current?.suave ?: LocalNxColors.current.brandSoft
}
