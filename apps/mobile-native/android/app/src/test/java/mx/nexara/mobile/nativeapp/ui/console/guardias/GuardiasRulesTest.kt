package mx.nexara.mobile.nativeapp.ui.console.guardias

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.GuardiaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GuardiasRulesTest {
    private val sabado = LocalDate.parse("2026-12-19")

    @Test
    fun `solo se programan sabados y domingos de hoy en adelante`() {
        val dias = GuardiasRules.diasProgramables(sabado, sabado.plusDays(14))
        assertEquals(listOf("2026-12-19", "2026-12-20", "2026-12-26", "2026-12-27", "2027-01-02"), dias.map { it.toString() })
        val desdeLunes = GuardiasRules.diasProgramables(LocalDate.parse("2026-12-21"), LocalDate.parse("2026-12-27"))
        assertEquals(listOf("2026-12-26", "2026-12-27"), desdeLunes.map { it.toString() })
    }

    @Test
    fun `nombra el dia como la web`() {
        assertEquals("sáb 19 dic", GuardiasRules.diaCorto(sabado))
        assertEquals("Hoy · sáb 19 dic", GuardiasRules.etiquetaDia(sabado, sabado))
        assertEquals("Mañana · dom 20 dic", GuardiasRules.etiquetaDia(sabado.plusDays(1), sabado))
    }

    @Test
    fun `fines de semana del rango y cual ya paso`() {
        val hoy = LocalDate.parse("2026-12-21") // lunes
        val fines = GuardiasRules.finesDeSemana(hoy.minusDays(7), hoy.plusDays(7), hoy)
        assertEquals(listOf("2026-12-19", "2026-12-26"), fines.map { it.sabado.toString() })
        assertTrue(fines[0].pasado)
        assertEquals(false, fines[1].pasado)
        // El domingo 14 queda dentro del rango aunque su sábado no.
        val conDomingo = GuardiasRules.finesDeSemana(LocalDate.parse("2026-12-14"), hoy, hoy)
        assertEquals(listOf("2026-12-19"), conDomingo.map { it.sabado.toString() })
        val desdeDomingo = GuardiasRules.finesDeSemana(LocalDate.parse("2026-12-13"), hoy, hoy)
        assertEquals(listOf("2026-12-13"), desdeDomingo.first().dias.map { it.toString() })
    }

    @Test
    fun `dice quien llego y quien no`() {
        assertEquals("No llegó" to GuardiasRules.Tono.Peligro, GuardiasRules.estado(GuardiaDto(estado = "NO_LLEGO")))
        assertEquals("Sin entrada" to GuardiasRules.Tono.Aviso, GuardiasRules.estado(GuardiaDto(estado = "ESPERANDO")))
        assertEquals("Llegó", GuardiasRules.estado(GuardiaDto(estado = "LLEGO"))?.first)
        assertTrue(GuardiasRules.estado(GuardiaDto(estado = "LLEGO", entradaAt = "2026-12-19T13:03:00Z"))!!.first.startsWith("Llegó "))
        // Un API viejo no manda estado: no se inventa nada.
        assertNull(GuardiasRules.estado(GuardiaDto()))
        assertNull(GuardiasRules.estado(GuardiaDto(estado = "PROXIMA")))
    }

    @Test
    fun `insignia del fin de semana`() {
        assertNull(GuardiasRules.insigniaFin(emptyList()))
        assertEquals("1 de guardia", GuardiasRules.insigniaFin(listOf(GuardiaDto())))
        assertEquals("2 de guardia", GuardiasRules.insigniaFin(listOf(GuardiaDto(), GuardiaDto(estado = "LLEGO"))))
        assertEquals("1 no llegó", GuardiasRules.insigniaFin(listOf(GuardiaDto(estado = "NO_LLEGO"), GuardiaDto())))
        assertEquals("2 no llegaron", GuardiasRules.insigniaFin(listOf(GuardiaDto(estado = "NO_LLEGO"), GuardiaDto(estado = "NO_LLEGO"))))
    }

    @Test
    fun `pide persona y dia antes de mandar`() {
        assertEquals("Elige a la persona", GuardiasRules.falta(null, sabado))
        assertEquals("Elige el día", GuardiasRules.falta(5L, null))
        assertNull(GuardiasRules.falta(5L, sabado))
        assertEquals("Erick ya no tendrá guardia el sáb 19 dic ni recibirá el aviso.", GuardiasRules.textoQuitar("Erick", sabado))
    }
}
