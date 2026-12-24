package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import androidx.compose.ui.unit.dp
import org.junit.Test

/**
 * Fase 0 del Inicio premium (20-12-2026): los números del fondo, el vidrio y el botón de marca se miden, no se «ven bien».
 * Contraste WCAG: letra blanca sobre TODA la franja del degradado ≥ 4.5:1, y el texto del tema sobre el vidrio sobre la luz más
 * intensa del fondo, también en claro y en oscuro.
 */
class NxInicioPremiumTest {

    private val blanco = Color.White

    @Test
    fun luminanciaYContraste_dan_losExtremosDeWcag() {
        assertEquals(21.0, NxProfundidad.contraste(Color.White, Color.Black), 0.01)
        assertEquals(1.0, NxProfundidad.contraste(Color(0xFF168570), Color(0xFF168570)), 0.0001)
    }

    @Test
    fun botonDeMarca_letraBlancaCumpleAA_enCadaParadaDelDegradado() {
        val paradas = listOf(NxProfundidad.BotonArriba, NxProfundidad.BotonMedio, NxProfundidad.BotonAbajo)
        paradas.forEach { parada ->
            val contraste = NxProfundidad.contraste(NxProfundidad.BotonLetra, parada)
            assertTrue("la letra sobre ${parada.value} da ${"%.2f".format(contraste)}:1", contraste >= 4.5)
        }
        // Y entre parada y parada (el degradado es lineal por canal): el peor punto de la franja también pasa.
        for (par in paradas.zipWithNext()) {
            for (t in 1..9) {
                val f = t / 10f
                val mezcla = NxProfundidad.mezclar(par.second, f, par.first)
                val contraste = NxProfundidad.contraste(blanco, mezcla)
                assertTrue("a $t/10 entre dos paradas da ${"%.2f".format(contraste)}:1", contraste >= 4.5)
            }
        }
    }

    @Test
    fun botonDeMarca_degradaDeMasClaroAMasOscuro_yMideEntre48y54() {
        val l = listOf(NxProfundidad.BotonArriba, NxProfundidad.BotonMedio, NxProfundidad.BotonAbajo).map { NxProfundidad.luminancia(it) }
        assertTrue("el degradado debe ir de más claro a más oscuro", l[0] > l[1] && l[1] > l[2])
        assertTrue(NxProfundidad.BotonAlto.value in 48f..54f)
        // El compacto (dentro de una fila de jornada) respeta el blanco táctil de 48.
        assertTrue(NxProfundidad.BotonAltoCompacto.value >= 48f)
    }

    @Test
    fun vidrio_esTranslucido_sinPerderElTexto() {
        for (alfa in listOf(NxProfundidad.AlfaVidrioClaro, NxProfundidad.AlfaVidrioOscuro)) {
            assertTrue("el vidrio debe dejar ver el fondo", alfa < 0.9f)
            assertTrue("el vidrio no puede ser casi invisible", alfa > 0.5f)
        }
    }

    /** El texto del tema sobre el vidrio, que a su vez va sobre la luz de marca en su punto MÁS fuerte (la esquina). */
    private fun contrastesSobreVidrio(p: NxPalette, marca: Color, alfaMarca: Float, alfaVidrio: Float): Map<String, Double> {
        val fondoConLuz = NxProfundidad.mezclar(marca, alfaMarca, p.surface)
        val vidrio = NxProfundidad.mezclar(p.card, alfaVidrio, fondoConLuz)
        return mapOf(
            "fg" to NxProfundidad.contraste(p.fg, vidrio),
            "fg2" to NxProfundidad.contraste(p.fg2, vidrio),
            "muted" to NxProfundidad.contraste(p.muted, vidrio),
            "brandText" to NxProfundidad.contraste(p.brandText, vidrio),
        )
    }

    @Test
    fun textoSobreVidrio_cumpleAA_enClaro() {
        val r = contrastesSobreVidrio(NxLightPalette, NxProfundidad.MarcaClaro, NxProfundidad.AlfaMarcaClaro, NxProfundidad.AlfaVidrioClaro)
        r.forEach { (nombre, contraste) -> assertTrue("$nombre sobre vidrio claro da ${"%.2f".format(contraste)}:1", contraste >= 4.5) }
    }

    @Test
    fun textoSobreVidrio_cumpleAA_enOscuro() {
        val r = contrastesSobreVidrio(NxDarkPalette, NxProfundidad.MarcaOscuro, NxProfundidad.AlfaMarcaOscuro, NxProfundidad.AlfaVidrioOscuro)
        r.forEach { (nombre, contraste) -> assertTrue("$nombre sobre vidrio oscuro da ${"%.2f".format(contraste)}:1", contraste >= 4.5) }
    }

    @Test
    fun textoSobreElFondoConLuz_cumpleAA_sinVidrio() {
        // La fecha y el saludo de la cabecera van directo sobre el fondo (sin tarjeta), en la zona donde los dos halos son más
        // fuertes: el saludo es `fg` y la fecha `fg2` (`muted` baja de 4.5:1 ahí y por eso la cabecera no lo usa).
        for ((p, halos) in listOf(
            NxLightPalette to listOf(
                NxProfundidad.MarcaClaro to NxProfundidad.AlfaMarcaClaro,
                NxProfundidad.CieloClaro to NxProfundidad.AlfaCieloClaro,
            ),
            NxDarkPalette to listOf(
                NxProfundidad.MarcaOscuro to NxProfundidad.AlfaMarcaOscuro,
                NxProfundidad.CieloOscuro to NxProfundidad.AlfaCieloOscuro,
            ),
        )) {
            for ((halo, alfa) in halos) {
                val fondo = NxProfundidad.mezclar(halo, alfa, p.surface)
                assertTrue("fg sobre el halo (oscuro=${p.isDark}) da ${NxProfundidad.contraste(p.fg, fondo)}", NxProfundidad.contraste(p.fg, fondo) >= 4.5)
                assertTrue("fg2 sobre el halo (oscuro=${p.isDark}) da ${NxProfundidad.contraste(p.fg2, fondo)}", NxProfundidad.contraste(p.fg2, fondo) >= 4.5)
            }
        }
    }

    @Test
    fun partirTiempo_separaLaCifraDeLaUnidad() {
        assertEquals("36" to "min", NxAnilloMedidas.partirTiempo("36 min"))
        assertEquals("0" to "min", NxAnilloMedidas.partirTiempo("0 min"))
        assertEquals("2" to "h", NxAnilloMedidas.partirTiempo("2 h"))
        assertEquals("1:05" to "h", NxAnilloMedidas.partirTiempo("1 h 05 min"))
        assertEquals("12:30" to "h", NxAnilloMedidas.partirTiempo("12 h 30 min"))
        // Lo que no es un tiempo corrido (la hora de una actividad programada, la raya) se queda entero y sin unidad.
        assertEquals("09:30" to "", NxAnilloMedidas.partirTiempo("09:30"))
        assertEquals("—" to "", NxAnilloMedidas.partirTiempo("—"))
    }

    @Test
    fun anillo_elInteriorEsMasFinoQueElExteriorYLosDosCrecenConElTamano() {
        for (t in listOf(120, 136, 156)) {
            val e = NxAnilloMedidas.grosorExterior(t.dp)
            val i = NxAnilloMedidas.grosorInterior(t.dp)
            assertTrue(i < e)
            assertTrue(e.value >= 9f && e.value <= 14f)
        }
        assertTrue(NxAnilloMedidas.grosorExterior(156.dp) > NxAnilloMedidas.grosorExterior(120.dp))
    }
}
