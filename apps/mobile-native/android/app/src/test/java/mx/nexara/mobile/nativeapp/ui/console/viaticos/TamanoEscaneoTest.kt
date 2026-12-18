package mx.nexara.mobile.nativeapp.ui.console.viaticos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Un ticket largo y angosto no puede perder el ancho al achicarse (los números se dejan de leer). */
class TamanoEscaneoTest {
    @Test
    fun fotoNormalSeAchicaPorElLadoLargo() {
        val f = TamanoEscaneo.escala(3000, 4000)
        assertEquals(1600.0, 4000 * f, 0.5)
    }

    @Test
    fun ticketLargoCuidaElLadoCorto() {
        // 900 × 6000: a 1600 de largo quedaría en 240 de ancho; se sube a 360 (tope de 2400 de largo).
        val f = TamanoEscaneo.escala(900, 6000)
        assertEquals(2400.0, 6000 * f, 0.5)
        assertTrue(900 * f >= 360)
        // 1200 × 3000: el ancho llega a 720 sin pasar el tope.
        val g = TamanoEscaneo.escala(1200, 3000)
        assertEquals(720.0, 1200 * g, 0.5)
    }

    @Test
    fun nuncaAgranda() {
        assertEquals(1.0, TamanoEscaneo.escala(500, 800), 0.0)
        assertEquals(1.0, TamanoEscaneo.escala(0, 0), 0.0)
    }
}
