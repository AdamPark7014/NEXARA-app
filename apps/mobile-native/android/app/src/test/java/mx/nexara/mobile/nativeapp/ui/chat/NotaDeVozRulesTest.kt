package mx.nexara.mobile.nativeapp.ui.chat

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La nota de voz del chat: qué gesto hace qué, qué es una nota, cuánto dura lo mínimo y cómo se dicen el reloj y la velocidad. */
class NotaDeVozRulesTest {

    @Test
    fun deslizarHaciaArribaBloqueaYALaIzquierdaCancela() {
        assertEquals(NotaDeVozRules.Gesto.SEGUIR, NotaDeVozRules.gesto(dxDp = 10f, dyDp = 10f))
        assertEquals(NotaDeVozRules.Gesto.BLOQUEAR, NotaDeVozRules.gesto(dxDp = 5f, dyDp = 70f))
        assertEquals(NotaDeVozRules.Gesto.CANCELAR, NotaDeVozRules.gesto(dxDp = 100f, dyDp = 10f))
        // En diagonal manda el eje que más se movió: arrastrar hacia arriba un poco a la izquierda no cancela.
        assertEquals(NotaDeVozRules.Gesto.BLOQUEAR, NotaDeVozRules.gesto(dxDp = 98f, dyDp = 120f))
    }

    @Test
    fun menosDeUnSegundoNoEsUnaNota() {
        assertFalse(NotaDeVozRules.debeEnviar(400))
        assertFalse(NotaDeVozRules.debeEnviar(999))
        assertTrue(NotaDeVozRules.debeEnviar(1_000))
        assertTrue(NotaDeVozRules.MAX_MS >= 60_000L)
    }

    @Test
    fun seReconoceUnaNotaPorSuNombreOSuExtension() {
        assertTrue(NotaDeVozRules.esNotaDeVoz(NotaDeVozRules.nombreArchivo(1_733_000_000_000L)))
        assertTrue(NotaDeVozRules.esNotaDeVoz("Nota-de-voz-1.M4A"))
        assertTrue(NotaDeVozRules.esNotaDeVoz("audio.mp3"))
        assertFalse(NotaDeVozRules.esNotaDeVoz("foto.jpg"))
        assertFalse(NotaDeVozRules.esNotaDeVoz("cotizacion.pdf"))
        assertFalse(NotaDeVozRules.esNotaDeVoz(null))
        assertFalse(NotaDeVozRules.esNotaDeVoz("  "))
        assertEquals("nota-de-voz-42.m4a", NotaDeVozRules.nombreArchivo(42))
    }

    @Test
    fun laDuracionViajaEnElNombreYSeLeeAntesDeBajarElAudio() {
        // 23.4 s → «…-23s.m4a»; menos de medio segundo nunca da 0 s.
        assertEquals("nota-de-voz-1733300000000-23s.m4a", NotaDeVozRules.nombreArchivo(1_733_300_000_000L, 23_400))
        assertEquals("nota-de-voz-1-1s.m4a", NotaDeVozRules.nombreArchivo(1, 300))
        assertEquals("nota-de-voz-42.m4a", NotaDeVozRules.nombreArchivo(42, null))
        assertEquals("nota-de-voz-42.m4a", NotaDeVozRules.nombreArchivo(42, 0))
        assertEquals(23_000L, NotaDeVozRules.duracionDeNombre("nota-de-voz-1733300000000-23s.m4a"))
        assertEquals(65_000L, NotaDeVozRules.duracionDeNombre("Nota-de-voz-1733300000000-65s.M4A"))
        // El nombre que hoy ya existe, el de otra app o uno que miente no inventan una duración.
        assertNull(NotaDeVozRules.duracionDeNombre("nota-de-voz-1733300000000.m4a"))
        assertNull(NotaDeVozRules.duracionDeNombre("audio-23s.m4a"))
        assertNull(NotaDeVozRules.duracionDeNombre("nota-de-voz-1-0s.m4a"))
        assertNull(NotaDeVozRules.duracionDeNombre("nota-de-voz-1-99999s.m4a"))
        assertNull(NotaDeVozRules.duracionDeNombre(null))
        // Ida y vuelta: lo que se graba es lo que se lee (redondeado al segundo).
        assertEquals(7_000L, NotaDeVozRules.duracionDeNombre(NotaDeVozRules.nombreArchivo(1_733_300_000_000L, 7_400)))
        assertTrue(NotaDeVozRules.esNotaDeVoz(NotaDeVozRules.nombreArchivo(1_733_300_000_000L, 7_400)))
    }

    @Test
    fun elRelojYLaVelocidad() {
        assertEquals("0:00", NotaDeVozRules.reloj(0))
        assertEquals("0:07", NotaDeVozRules.reloj(7_400))
        assertEquals("1:05", NotaDeVozRules.reloj(65_000))
        assertEquals("0:00", NotaDeVozRules.reloj(-5))
        assertEquals(1.5f, NotaDeVozRules.siguienteVelocidad(1f), 0f)
        assertEquals(2f, NotaDeVozRules.siguienteVelocidad(1.5f), 0f)
        assertEquals(1f, NotaDeVozRules.siguienteVelocidad(2f), 0f)
        assertEquals(1f, NotaDeVozRules.siguienteVelocidad(3f), 0f)
        assertEquals("1×", NotaDeVozRules.velocidadTexto(1f))
        assertEquals("1.5×", NotaDeVozRules.velocidadTexto(1.5f))
        assertEquals("2×", NotaDeVozRules.velocidadTexto(2f))
    }

    @Test
    fun laOndaDeAdornoEsEstableYAcotada() {
        val a = NotaDeVozRules.ondaDeAdorno("/uploads/chat/nota-1.m4a")
        val b = NotaDeVozRules.ondaDeAdorno("/uploads/chat/nota-1.m4a")
        assertEquals(a, b)
        assertEquals(28, a.size)
        assertTrue(a.all { it in 0.25f..1f })
        assertFalse(a == NotaDeVozRules.ondaDeAdorno("/uploads/chat/nota-2.m4a"))
    }
}
