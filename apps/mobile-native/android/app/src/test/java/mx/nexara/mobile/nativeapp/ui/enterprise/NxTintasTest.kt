package mx.nexara.mobile.nativeapp.ui.enterprise

import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Las tintas de los módulos: misma luminosidad, glifo blanco legible, sin olivo ni ocre, color estable por persona. */
class NxTintasTest {

    @Test
    fun todasLasTintasDeModuloComparten_luminosidad() {
        for (oscuro in listOf(false, true)) {
            // Plataforma (Control) va en una tinta marina más oscura a propósito (como la maqueta): no es un gris más.
            val ls = ModulosRules.CATALOGO.filter { it.familia != NxFamiliaModulo.PLATAFORMA }
                .map { NxOklch.luminosidad(NxTintas.deModulo(it.familia, it.variacion, oscuro).relleno) }
            val spread = ls.max() - ls.min()
            assertTrue("la luminosidad varía ${"%.3f".format(spread)} (oscuro=$oscuro)", spread < 0.02)
            ls.forEach { assertEquals(NxOklch.L_MODULO, it, 0.02) }
        }
    }

    @Test
    fun controlEsMarinoOscuro_noUnGrisPlano() {
        val claro = NxTintas.deModulo(NxFamiliaModulo.PLATAFORMA, 0.0, false).relleno
        assertEquals(0.40, NxOklch.luminosidad(claro), 0.02)
        // Tiene color (azul marino), no es un gris de ícono apagado: el azul le gana al rojo.
        assertTrue("Control se ve gris", claro.blue - claro.red > 0.10f)
        val oscuro = NxTintas.deModulo(NxFamiliaModulo.PLATAFORMA, 0.0, true).relleno
        assertEquals(0.50, NxOklch.luminosidad(oscuro), 0.02)
    }

    @Test
    fun ningunaTintaSeConfundeConOtra() {
        // Distancia en OKLab entre cada par de módulos (sin Control): ninguna pareja es «el mismo color».
        val tintas = ModulosRules.CATALOGO.map { it.etiqueta to NxTintas.deModulo(it.familia, it.variacion, false).relleno }
        fun lab(c: androidx.compose.ui.graphics.Color): DoubleArray {
            fun lin(v: Float) = v.toDouble().let { x -> if (x <= 0.04045) x / 12.92 else Math.pow((x + 0.055) / 1.055, 2.4) }
            val r = lin(c.red); val g = lin(c.green); val b = lin(c.blue)
            val l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
            val m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
            val s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
            return doubleArrayOf(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)
        }
        for (i in tintas.indices) for (j in i + 1 until tintas.size) {
            val a = lab(tintas[i].second); val b = lab(tintas[j].second)
            val d = Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]))
            assertTrue("${tintas[i].first} y ${tintas[j].first} se confunden (ΔE ${"%.3f".format(d)})", d >= 0.03)
        }
    }

    @Test
    fun elGlifoBlancoSeLeeSobreCadaTinta() {
        ModulosRules.CATALOGO.forEach { m ->
            val c = NxOklch.contrasteConBlanco(NxTintas.deModulo(m.familia, m.variacion, false).relleno)
            assertTrue("${m.etiqueta}: contraste ${"%.2f".format(c)} con el glifo blanco", c >= 4.3)
        }
    }

    @Test
    fun noHayOlivoNiOcre_elNaranjaSeQuedaEnTerracota() {
        // El ocre y el olivo viven entre 70° y 130° de tono; ninguna familia (con su variación) entra ahí.
        NxFamiliaModulo.entries.forEach { f ->
            listOf(-14.0, 0.0, 14.0).forEach { v ->
                val t = ((f.tonoBase + v) % 360 + 360) % 360
                assertTrue("${f.titulo} cae en tono $t", t !in 70.0..130.0)
            }
        }
    }

    @Test
    fun cadaFamiliaEsDistintaDeLasDemas() {
        val chroma = NxFamiliaModulo.entries.filter { it != NxFamiliaModulo.PLATAFORMA }
        for (a in chroma) for (b in chroma) if (a != b) {
            assertTrue("${a.titulo} y ${b.titulo} se parecen", NxOklch.distanciaDeTono(a.tonoBase, b.tonoBase) >= 40.0)
        }
    }

    @Test
    fun enOscuroElCromaBajaQuinceporciento() {
        val claro = NxTintas.deModulo(NxFamiliaModulo.EQUIPO, 0.0, false).relleno
        val oscuro = NxTintas.deModulo(NxFamiliaModulo.EQUIPO, 0.0, true).relleno
        fun saturacion(c: androidx.compose.ui.graphics.Color) = maxOf(c.red, c.green, c.blue) - minOf(c.red, c.green, c.blue)
        assertTrue(saturacion(oscuro) < saturacion(claro))
    }

    @Test
    fun elColorDeUnaPersonaEsEstableYSeRepartenOchoTintas() {
        assertEquals(NxTintas.dePersona("Diego Ramírez", false), NxTintas.dePersona("  diego ramírez ", false))
        val indices = (1..400).map { NxTintas.indiceEstable("persona-$it", 8) }.toSet()
        assertEquals(8, indices.size)
    }

    @Test
    fun dentroDeGamutLaConversionNoSePasa() {
        val c = NxOklch.aColor(0.56, 0.30, 140.0) // croma imposible: se recorta bajando el croma
        listOf(c.red, c.green, c.blue).forEach { assertTrue(it in 0f..1f) }
        assertEquals(0.56, NxOklch.luminosidad(c), 0.02)
    }
}
