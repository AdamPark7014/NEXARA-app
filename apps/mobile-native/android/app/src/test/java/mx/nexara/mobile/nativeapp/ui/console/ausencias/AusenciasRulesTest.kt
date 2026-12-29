package mx.nexara.mobile.nativeapp.ui.console.ausencias

import java.time.LocalDate
import java.time.YearMonth
import mx.nexara.mobile.nativeapp.data.api.AusenciaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AusenciasRulesTest {
    private fun d(s: String) = LocalDate.parse(s)

    @Test
    fun `junta los dias seguidos y separa los sueltos, aunque crucen de anio`() {
        val dias = listOf("2027-01-04", "2026-12-31", "2027-01-01").map(::d)
        assertEquals(
            listOf(d("2026-12-31") to d("2027-01-01"), d("2027-01-04") to d("2027-01-04")),
            AusenciasRules.enRangos(dias),
        )
        assertEquals("31 dic al 1 ene, 4 ene", AusenciasRules.fechasEnPalabras(dias))
        assertEquals("28 al 29 dic", AusenciasRules.rangoCorto(d("2026-12-28"), d("2026-12-29")))
        assertEquals("Diciembre 2026", AusenciasRules.tituloMes(YearMonth.of(2026, 12)))
    }

    @Test
    fun `un permiso por horas dice el dia y las horas, y uno completo el rango`() {
        val base = AusenciaDto(desde = "2026-12-28", hasta = "2026-12-28", dias = 1)
        assertEquals("28 dic · 1 día", AusenciasRules.cuando(base))
        assertEquals("Lunes 28 dic, de 16:00 a 18:00", AusenciasRules.cuando(base.copy(horaDesde = "16:00", horaHasta = "18:00")))
        assertEquals("", AusenciasRules.cuando(AusenciaDto()))
    }

    @Test
    fun `los dias de una ausencia incluyen el primero y el ultimo`() {
        val a = AusenciaDto(desde = "2026-12-30", hasta = "2027-01-02")
        assertEquals(4, AusenciasRules.diasDe(a).size)
        assertTrue(AusenciasRules.cubre(a, d("2027-01-02")))
        assertFalse(AusenciasRules.cubre(a, d("2027-01-03")))
    }

    @Test
    fun `avisa si pidio un domingo`() {
        val sabado = LocalDate.of(2026, 12, 26)
        assertNull(AusenciasRules.avisoDeDomingo(listOf(sabado)))
        assertEquals("El 27 dic es domingo: si no te toca trabajar, no hace falta pedirlo.", AusenciasRules.avisoDeDomingo(listOf(sabado, sabado.plusDays(1))))
        assertEquals("Elegiste 2 domingos: si no te toca trabajar, no hace falta pedirlo.", AusenciasRules.avisoDeDomingo(listOf(sabado.plusDays(1), sabado.plusDays(8))))
    }

    @Test
    fun `antes de enviar dice que falta`() {
        val dia = setOf(d("2026-12-28"))
        val q = AusenciasRules.Que.HORAS
        assertEquals("Toca en el calendario los días que necesitas.", AusenciasRules.faltaParaPedir(q, emptySet(), "16:00", "18:00", "Cita"))
        assertEquals("Revisa las horas: la de regreso va después.", AusenciasRules.faltaParaPedir(q, dia, "18:00", "16:00", "Cita"))
        assertEquals("Escribe el motivo, aunque sea corto.", AusenciasRules.faltaParaPedir(q, dia, "16:00", "18:00", " "))
        assertNull(AusenciasRules.faltaParaPedir(q, dia, "16:00", "18:00", "Cita"))
        assertNull(AusenciasRules.faltaParaPedir(AusenciasRules.Que.VACACIONES, dia, "", "", ""))
        assertEquals("UNPAID", AusenciasRules.tipoDe(q, conGoce = false))
        assertEquals("VACATION", AusenciasRules.tipoDe(AusenciasRules.Que.VACACIONES, conGoce = false))
    }
}
