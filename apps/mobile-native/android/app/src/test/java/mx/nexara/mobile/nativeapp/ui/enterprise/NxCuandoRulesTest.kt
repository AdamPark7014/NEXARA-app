package mx.nexara.mobile.nativeapp.ui.enterprise

import java.time.LocalDate
import java.time.LocalTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NxCuandoRulesTest {
    private val hoy = LocalDate.of(2026, 12, 25)

    @Test
    fun `lee el dia con o sin hora y no inventa uno`() {
        assertEquals(hoy, NxCuandoRules.dia("2026-12-25"))
        assertEquals(hoy, NxCuandoRules.dia("2026-12-25T10:30"))
        assertNull(NxCuandoRules.dia(""))
        assertNull(NxCuandoRules.dia("25/12/2026"))
    }

    @Test
    fun `el dia queda dentro de lo que se puede elegir`() {
        assertEquals(hoy, NxCuandoRules.acotar(LocalDate.of(2027, 1, 3), null, hoy))
        assertEquals(hoy, NxCuandoRules.acotar(LocalDate.of(2026, 1, 3), hoy, null))
        assertEquals(hoy, NxCuandoRules.acotar(hoy, hoy, hoy))
    }

    @Test
    fun `la hora se lee, se acota y sin ella abre a las nueve`() {
        assertEquals(LocalTime.of(7, 5), NxCuandoRules.hora("7:05"))
        assertEquals(LocalTime.of(23, 59), NxCuandoRules.hora("40:90"))
        assertEquals(LocalTime.of(9, 0), NxCuandoRules.hora(""))
        assertEquals("10:30", NxCuandoRules.horaDe("2026-12-25T10:30"))
        assertEquals("10:30", NxCuandoRules.horaDe("2026-12-25T10:30:00.000"))
        assertEquals("09:00", NxCuandoRules.horaDe("2026-12-25"))
    }

    @Test
    fun `los anios respetan los topes`() {
        assertEquals(2026, NxCuandoRules.anios(hoy, null, hoy).last())
        assertEquals(1926, NxCuandoRules.anios(hoy, null, hoy).first())
        assertEquals(2036, NxCuandoRules.anios(hoy, hoy, null).last())
    }
}
