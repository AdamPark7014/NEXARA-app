package mx.nexara.mobile.nativeapp.reuniones

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GrabacionRulesTest {
    @Test
    fun `el tope es de tres horas y se avisa diez minutos antes`() {
        assertEquals(10_800_000L, GrabacionRules.MAX_MS)
        assertEquals(600_000L, GrabacionRules.AVISO_ANTES_MS)
    }

    @Test
    fun `cinco segundos en cero ya es silencio`() {
        assertFalse(GrabacionRules.sinSonido(4_999))
        assertTrue(GrabacionRules.sinSonido(5_000))
    }

    @Test
    fun `el nivel va de cero a uno y sube con la raiz`() {
        assertEquals(0f, GrabacionRules.nivelDe(0), 0.0001f)
        assertEquals(1f, GrabacionRules.nivelDe(32_767), 0.0001f)
        assertEquals(1f, GrabacionRules.nivelDe(99_999), 0.0001f)
        assertEquals(0f, GrabacionRules.nivelDe(-5), 0.0001f)
        assertEquals(0.5f, GrabacionRules.nivelDe(8_192), 0.01f)
    }

    @Test
    fun `se concluye sola cinco segundos antes del tope`() {
        assertFalse(GrabacionRules.llegoAlTope(GrabacionRules.MAX_MS - 5_001))
        assertTrue(GrabacionRules.llegoAlTope(GrabacionRules.MAX_MS - 5_000))
    }

    @Test
    fun `el aviso aparece solo en los ultimos diez minutos`() {
        assertNull(GrabacionRules.aviso(0))
        assertNull(GrabacionRules.aviso(GrabacionRules.MAX_MS - GrabacionRules.AVISO_ANTES_MS - 1))
        assertTrue(GrabacionRules.aviso(GrabacionRules.MAX_MS - GrabacionRules.AVISO_ANTES_MS)!!.contains("10 min"))
        assertTrue(GrabacionRules.aviso(GrabacionRules.MAX_MS - 9 * 60_000L)!!.contains("9 min"))
        assertTrue(GrabacionRules.aviso(GrabacionRules.MAX_MS - 30_000L)!!.contains("1 min"))
        assertNotNull(GrabacionRules.aviso(GrabacionRules.MAX_MS))
        assertTrue(GrabacionRules.aviso(GrabacionRules.MAX_MS)!!.startsWith("Se acaba"))
    }

    @Test
    fun `cada cuanto se pregunta al servidor`() {
        assertEquals(4_000L, GrabacionRules.intervaloDeConsultaMs(grabandoAqui = false, concluyendo = true))
        assertEquals(4_000L, GrabacionRules.intervaloDeConsultaMs(grabandoAqui = true, concluyendo = true))
        assertEquals(6_000L, GrabacionRules.intervaloDeConsultaMs(grabandoAqui = true, concluyendo = false))
        assertNull(GrabacionRules.intervaloDeConsultaMs(grabandoAqui = false, concluyendo = false))
        // La graba otra persona: se siguen sus notas, sin prisa.
        assertEquals(15_000L, GrabacionRules.intervaloDeConsultaMs(grabandoAqui = false, concluyendo = false, enOtroLado = true))
    }
}
