package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color
import kotlin.math.abs
import kotlin.math.cbrt
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.sin

/**
 * Tintas de la dirección v2 (Adam, 04-12-2026): un tono por FAMILIA de módulos con variaciones pequeñas
 * de tono, todas con la MISMA luminosidad (OKLCH L≈0.56, C≈0.12), para que el mosaico no sea un arcoíris
 * y el glifo blanco se lea igual en todas. Nada de olivo ni ocre: el naranja de «Recursos» queda en
 * terracota (tono ≤ 56°). Sin Compose: la conversión es pura y se prueba en la JVM (`NxTintasTest`).
 */
object NxOklch {
    /** Luminosidad común de todas las tintas de módulo. */
    const val L_MODULO = 0.56

    /**
     * Croma común (en oscuro baja 15 %: [CROMA_OSCURO]). Ola 1 de UI/UX de teléfono (19-12-2026): de 0.14 a 0.17, tintas más
     * vivas (Adam: «los módulos se ven excesivamente equis»); la luminosidad no cambia, así que el glifo blanco se lee igual.
     */
    const val C_MODULO = 0.17
    const val CROMA_OSCURO = 0.85

    /** OKLCH → sRGB. Si el color queda fuera del gamut se baja el croma (la luminosidad no se mueve). */
    fun aColor(l: Double, c: Double, tonoGrados: Double): Color {
        var croma = c
        repeat(24) {
            val rgb = aRgbLineal(l, croma, tonoGrados)
            if (rgb.all { it in -0.0005..1.0005 }) return Color(codificar(rgb[0]), codificar(rgb[1]), codificar(rgb[2]))
            croma *= 0.93
        }
        val rgb = aRgbLineal(l, 0.0, tonoGrados)
        return Color(codificar(rgb[0]), codificar(rgb[1]), codificar(rgb[2]))
    }

    internal fun aRgbLineal(l: Double, c: Double, tonoGrados: Double): DoubleArray {
        val h = Math.toRadians(tonoGrados)
        val a = c * cos(h)
        val b = c * sin(h)
        val l1 = l + 0.3963377774 * a + 0.2158037573 * b
        val m1 = l - 0.1055613458 * a - 0.0638541728 * b
        val s1 = l - 0.0894841775 * a - 1.2914855480 * b
        val l3 = l1 * l1 * l1
        val m3 = m1 * m1 * m1
        val s3 = s1 * s1 * s1
        return doubleArrayOf(
            4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
            -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
            -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3,
        )
    }

    private fun codificar(lineal: Double): Float {
        val x = lineal.coerceIn(0.0, 1.0)
        val v = if (x <= 0.0031308) 12.92 * x else 1.055 * x.pow(1.0 / 2.4) - 0.055
        return v.toFloat().coerceIn(0f, 1f)
    }

    /** Luminancia relativa WCAG de un color sRGB (para comprobar el contraste del glifo blanco). */
    fun luminanciaRelativa(c: Color): Double {
        fun lin(v: Float): Double {
            val x = v.toDouble()
            return if (x <= 0.04045) x / 12.92 else ((x + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * lin(c.red) + 0.7152 * lin(c.green) + 0.0722 * lin(c.blue)
    }

    /** Contraste WCAG del blanco sobre [fondo]. */
    fun contrasteConBlanco(fondo: Color): Double = 1.05 / (luminanciaRelativa(fondo) + 0.05)

    /** L de OKLab de un color (para que las pruebas midan que las tintas comparten luminosidad). */
    fun luminosidad(c: Color): Double {
        fun lin(v: Float): Double {
            val x = v.toDouble()
            return if (x <= 0.04045) x / 12.92 else ((x + 0.055) / 1.055).pow(2.4)
        }
        val r = lin(c.red)
        val g = lin(c.green)
        val b = lin(c.blue)
        val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    }

    fun distanciaDeTono(a: Double, b: Double): Double {
        val d = abs(a - b) % 360.0
        return if (d > 180.0) 360.0 - d else d
    }
}

/**
 * Las cinco familias del lanzador de módulos y su tono base (grados OKLCH). Plataforma (Control) no es un gris
 * plano: va en una tinta marina oscura (como el «Centro de control» de la maqueta), con luminosidad propia.
 */
enum class NxFamiliaModulo(
    val titulo: String,
    val tonoBase: Double,
    val croma: Double = NxOklch.C_MODULO,
    val luminosidad: Double = NxOklch.L_MODULO,
    val luminosidadOscuro: Double = NxOklch.L_MODULO,
) {
    CLIENTES_OBRA("Clientes y obra", 252.0),
    EQUIPO("Equipo", 168.0),
    RECURSOS("Recursos", 32.0),
    DINERO("Dinero", 318.0),
    PLATAFORMA("Plataforma", 256.0, croma = 0.06, luminosidad = 0.40, luminosidadOscuro = 0.50),
}

/**
 * Una tinta lista para pintar: relleno del mosaico (glifo blanco encima), su versión suave para fondos y [texto], el mismo
 * tono con luminosidad para leerse como letra sobre la tarjeta y sobre [suave] (≥ 4.5:1 en claro y en oscuro).
 */
@Immutable
data class NxTinta(val relleno: Color, val suave: Color, val texto: Color = relleno)

/**
 * La identidad del módulo en pantalla (Ola 1, punto 1): `ConsoleNavHost` la provee mientras se ve un módulo y la leen la
 * cabecera, el chip activo, la pestaña activa, el progreso, el vacío y el botón de acción. `null` = pantalla sin módulo (Inicio,
 * Chat…): todo vuelve al verde de marca. Nada la lee por su cuenta: los componentes del sistema ([NxTheme.acento] y compañía).
 */
val LocalNxModulo = androidx.compose.runtime.compositionLocalOf<NxTinta?> { null }

/** La clave del dibujo de color del módulo en pantalla (`NxIconoColor`): la leen los estados vacíos. `null` = sin módulo. */
val LocalNxModuloDibujo = androidx.compose.runtime.compositionLocalOf<String?> { null }

object NxTintas {
    /**
     * La tinta de un módulo: el tono de su familia más [variacion] grados (−14…+14) con L y C fijas.
     * En oscuro el croma baja 15 % y la luminosidad se mantiene.
     */
    fun deModulo(familia: NxFamiliaModulo, variacion: Double, oscuro: Boolean): NxTinta {
        val croma = familia.croma * if (oscuro) NxOklch.CROMA_OSCURO else 1.0
        val tono = familia.tonoBase + variacion
        val relleno = NxOklch.aColor(if (oscuro) familia.luminosidadOscuro else familia.luminosidad, croma, tono)
        val suave = NxOklch.aColor(if (oscuro) 0.30 else 0.95, croma * if (oscuro) 0.6 else 0.25, tono)
        val texto = NxOklch.aColor(if (oscuro) 0.80 else 0.46, croma, tono)
        return NxTinta(relleno, suave, texto)
    }

    /** Ocho tintas apagadas para las iniciales de una persona (croma bajo, tonos repartidos). */
    private const val NUM_PERSONAS = 8

    fun dePersona(semilla: String, oscuro: Boolean): Color {
        val i = indiceEstable(semilla, NUM_PERSONAS)
        val tono = (i * 45.0 + 18.0) % 360.0
        val croma = 0.075 * if (oscuro) NxOklch.CROMA_OSCURO else 1.0
        return NxOklch.aColor(if (oscuro) 0.50 else 0.52, croma, tono)
    }

    /**
     * El color de TEXTO de una persona (el nombre sobre su burbuja en un grupo): el mismo tono que su avatar pero con
     * luminosidad para leerse sobre la tarjeta, 4.5:1 en claro (L 0.46) y en oscuro (L 0.80).
     */
    fun textoDePersona(semilla: String, oscuro: Boolean): Color {
        val i = indiceEstable(semilla, NUM_PERSONAS)
        val tono = (i * 45.0 + 18.0) % 360.0
        return NxOklch.aColor(if (oscuro) 0.80 else 0.46, 0.11, tono)
    }

    /** Mismo nombre → mismo color, siempre (no usa `hashCode` de la JVM, que puede cambiar). */
    fun indiceEstable(semilla: String, modulo: Int): Int {
        var h = 17
        for (ch in semilla.trim().lowercase()) h = (h * 31 + ch.code) and 0x7fffffff
        return h % modulo
    }
}
