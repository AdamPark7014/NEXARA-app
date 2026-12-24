package mx.nexara.mobile.nativeapp.ui.console.horarios

import mx.nexara.mobile.nativeapp.data.api.HorarioDeSiempreDto
import mx.nexara.mobile.nativeapp.data.api.HorarioDeSiempreRequest
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorarioDeSiempreRules.Formulario
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HorarioDeSiempreRulesTest {
    @Test
    fun `sin horario propio todo va vacio y vacio regresa a la plantilla`() {
        val f = HorarioDeSiempreRules.desde(null)
        assertTrue(f.plantilla)
        assertNull(HorarioDeSiempreRules.falta(f))
        assertEquals(HorarioDeSiempreRequest(9, null, null, emptyList(), null, null), HorarioDeSiempreRules.cuerpo(9, f))
    }

    @Test
    fun `sin tocar nada manda lo mismo que llego`() {
        val h = HorarioDeSiempreDto(9, "08:00", "17:00", listOf(1, 2, 6), 0, 450)
        assertEquals(HorarioDeSiempreRequest(9, "08:00", "17:00", listOf(1, 2, 6), 0, 450), HorarioDeSiempreRules.cuerpo(9, HorarioDeSiempreRules.desde(h)))
    }

    @Test
    fun `dice que esta mal`() {
        assertEquals("09:30", HorarioDeSiempreRules.hora("9:30"))
        assertEquals("Escribe la entrada como 09:30", HorarioDeSiempreRules.falta(Formulario(entra = "25:00")))
        assertEquals("Escribe la salida como 18:30", HorarioDeSiempreRules.falta(Formulario(sale = "6")))
        assertEquals("La entrada y la salida no pueden ser la misma hora", HorarioDeSiempreRules.falta(Formulario("9:00", "09:00")))
        assertEquals("La jornada va de 1 a 16 horas", HorarioDeSiempreRules.falta(Formulario(jornada = "20")))
        assertEquals("La tolerancia va de 0 a 180 minutos", HorarioDeSiempreRules.falta(Formulario(tolerancia = "200")))
    }

    @Test
    fun `los dias se prenden y se apagan`() {
        val f = Formulario().alternar(6).alternar(1).alternar(6)
        assertEquals(setOf(1), f.dias)
    }
}
