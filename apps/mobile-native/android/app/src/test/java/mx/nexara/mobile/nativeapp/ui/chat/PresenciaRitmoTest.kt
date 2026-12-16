package mx.nexara.mobile.nativeapp.ui.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** El ritmo de la presencia del asistente: los mismos tiempos y tamaños que `presencia.module.css` de la web. */
class PresenciaRitmoTest {

    private val d = 0.0005f

    @Test
    fun `respira mas rapido cuando atiende y cuando piensa`() {
        assertEquals(4.8f, PresenciaRitmo.periodoRespiro(EstadoPresencia.REPOSO), d)
        assertEquals(4.8f, PresenciaRitmo.periodoRespiro(EstadoPresencia.HABLANDO), d)
        assertEquals(3.2f, PresenciaRitmo.periodoRespiro(EstadoPresencia.ATENTO), d)
        assertEquals(2f, PresenciaRitmo.periodoRespiro(EstadoPresencia.PENSANDO), d)
    }

    @Test
    fun `la respiracion va de cero a uno y vuelve en un periodo`() {
        assertEquals(0f, PresenciaRitmo.respiro(EstadoPresencia.REPOSO, 0f), d)
        assertEquals(1f, PresenciaRitmo.respiro(EstadoPresencia.REPOSO, 2.4f), d)
        assertEquals(0f, PresenciaRitmo.respiro(EstadoPresencia.REPOSO, 4.8f), d)
        assertEquals(1f, PresenciaRitmo.respiro(EstadoPresencia.PENSANDO, 1f), d)
    }

    @Test
    fun `la esfera crece seis por ciento y el halo se abre y se enciende con ella`() {
        assertEquals(1f, PresenciaRitmo.escalaEsfera(0f), d)
        assertEquals(1.06f, PresenciaRitmo.escalaEsfera(1f), d)
        assertEquals(1f, PresenciaRitmo.escalaHalo(0f), d)
        assertEquals(1.22f, PresenciaRitmo.escalaHalo(1f), d)
        assertEquals(0.42f, PresenciaRitmo.opacidadHalo(0f), d)
        assertEquals(0.78f, PresenciaRitmo.opacidadHalo(1f), d)
    }

    @Test
    fun `las luces del borde giran una en 16 segundos y la otra al reves en 11`() {
        assertEquals(0f, PresenciaRitmo.giroBorde(0f), d)
        assertEquals(180f, PresenciaRitmo.giroBorde(8f), 0.01f)
        assertEquals(0f, PresenciaRitmo.giroBorde(16f), 0.01f)
        assertEquals(-180f, PresenciaRitmo.giroBordeContrario(5.5f), 0.01f)
    }

    @Test
    fun `la luz de pensar da una vuelta cada segundo y medio`() {
        assertEquals(0f, PresenciaRitmo.giroLuz(0f), d)
        assertEquals(240f, PresenciaRitmo.giroLuz(1f), 0.01f)
        assertEquals(120f, PresenciaRitmo.giroLuz(2f), 0.01f)
    }

    @Test
    fun `el emblema se acerca al atender, late al pensar y da cuatro latidos al hablar`() {
        assertEquals(1f, PresenciaRitmo.escalaEmblema(EstadoPresencia.REPOSO, 3f), d)
        assertEquals(1.06f, PresenciaRitmo.escalaEmblema(EstadoPresencia.ATENTO, 3f), d)
        // Pensando: un latido por segundo, sin fin.
        assertEquals(1f, PresenciaRitmo.escalaEmblema(EstadoPresencia.PENSANDO, 0f), d)
        assertEquals(1.09f, PresenciaRitmo.escalaEmblema(EstadoPresencia.PENSANDO, 0.5f), d)
        assertEquals(1.09f, PresenciaRitmo.escalaEmblema(EstadoPresencia.PENSANDO, 7.5f), d)
        // Hablando: cuatro latidos de 0.55 s y se queda quieto.
        assertEquals(1.09f, PresenciaRitmo.escalaEmblema(EstadoPresencia.HABLANDO, 0.275f), d)
        assertEquals(1.09f, PresenciaRitmo.escalaEmblema(EstadoPresencia.HABLANDO, 1.925f), d)
        assertEquals(1f, PresenciaRitmo.escalaEmblema(EstadoPresencia.HABLANDO, 2.2f), d)
        assertEquals(1f, PresenciaRitmo.escalaEmblema(EstadoPresencia.HABLANDO, 2.475f), d)
    }

    @Test
    fun `al hablar suelta dos ondas que se abren y se apagan, y nada mas`() {
        assertNull(PresenciaRitmo.onda(EstadoPresencia.REPOSO, 0.3f))
        assertNull(PresenciaRitmo.onda(EstadoPresencia.PENSANDO, 0.3f))

        val nace = PresenciaRitmo.onda(EstadoPresencia.HABLANDO, 0f)
        assertNotNull(nace)
        assertEquals(1f, nace!!.escala, d)
        assertEquals(0.55f, nace.opacidad, d)

        val media = PresenciaRitmo.onda(EstadoPresencia.HABLANDO, 0.55f)!!
        assertEquals(1.45f, media.escala, d)
        assertEquals(0.275f, media.opacidad, d)

        // La segunda onda vuelve a nacer en 1.1 s.
        val segunda = PresenciaRitmo.onda(EstadoPresencia.HABLANDO, 1.1f)!!
        assertEquals(1f, segunda.escala, d)
        assertTrue(PresenciaRitmo.onda(EstadoPresencia.HABLANDO, 2.19f)!!.opacidad < 0.01f)
        assertNull(PresenciaRitmo.onda(EstadoPresencia.HABLANDO, 2.2f))
    }

    @Test
    fun `el emblema trae sus trece piezas y cada trazo sale como poligonos cerrables`() {
        assertEquals(13, EmblemaNexara.PIEZAS.size)
        EmblemaNexara.PIEZAS.forEach { pieza ->
            val poligonos = EmblemaNexara.poligonos(pieza.d)
            assertTrue("pieza sin trazo: ${pieza.d.take(20)}", poligonos.isNotEmpty())
            poligonos.forEach { p ->
                assertTrue(p.size >= 6 && p.size % 2 == 0)
                p.forEachIndexed { i, v ->
                    val tope = if (i % 2 == 0) EmblemaNexara.ANCHO else EmblemaNexara.ALTO
                    assertTrue("punto fuera del emblema: $v", v >= 0f && v <= tope)
                }
            }
            assertTrue(pieza.degradado in -1 until EmblemaNexara.DEGRADADOS.size)
        }
    }
}
