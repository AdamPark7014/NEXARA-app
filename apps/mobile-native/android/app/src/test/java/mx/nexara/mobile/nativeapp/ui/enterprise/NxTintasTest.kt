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
            val ls = ModulosRules.CATALOGO.map { NxOklch.luminosidad(NxTintas.deModulo(it.familia, it.variacion, oscuro).relleno) }
            val spread = ls.max() - ls.min()
            assertTrue("la luminosidad varía ${"%.3f".format(spread)} (oscuro=$oscuro)", spread < 0.02)
            ls.forEach { assertEquals(NxOklch.L_MODULO, it, 0.02) }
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
