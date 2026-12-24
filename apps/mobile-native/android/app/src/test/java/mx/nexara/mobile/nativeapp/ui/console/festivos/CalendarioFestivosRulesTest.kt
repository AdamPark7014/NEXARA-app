package mx.nexara.mobile.nativeapp.ui.console.festivos

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.DiaFestivoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `CalendarioFestivosReglasTests.swift`. */
class CalendarioFestivosRulesTest {
    private val hoy = LocalDate.of(2026, 12, 24)
    private val lunes = "2027-02-01"

    private fun nuevo() = CalendarioFestivosRules.borrador(null, hoy).copy(fecha = lunes, nombre = "Aniversario")

    @Test
    fun `como se trabaja y quien`() {
        val medio = DiaFestivoDto(fecha = lunes, modo = "HORARIO", horaEntrada = "10:00", horaSalida = "14:00", personas = listOf(1, 2))
        assertEquals("Se labora 10:00 a 14:00", CalendarioFestivosRules.comoSeTrabaja(medio))
        assertEquals("Trabajan 2 personas, el resto descansa", CalendarioFestivosRules.quienTrabaja(medio))
        assertEquals("No se labora", CalendarioFestivosRules.comoSeTrabaja(DiaFestivoDto()))
        assertEquals("Todo el equipo descansa", CalendarioFestivosRules.quienTrabaja(DiaFestivoDto()))
        assertEquals("Solo quien tenga guardia", CalendarioFestivosRules.quienTrabaja(medio.copy(finDeSemana = true)))
        assertEquals("Trabaja todo el equipo", CalendarioFestivosRules.quienTrabaja(DiaFestivoDto(modo = "COMPLETA")))
    }

    @Test
    fun `que falta para guardar`() {
        val b = nuevo()
        fun falta(x: BorradorFestivo) = CalendarioFestivosRules.falta(x, hoy, setOf("2027-01-01"))
        assertNull(falta(b))
        assertEquals("Escribe el nombre del día", falta(b.copy(nombre = " ")))
        assertEquals("Ese día ya está en la lista: edítalo ahí", falta(b.copy(fecha = "2027-01-01")))
        assertEquals("Elige un día de hoy en adelante", falta(b.copy(fecha = "2026-12-23")))
        assertEquals("La salida va después de la entrada", falta(b.copy(modo = "HORARIO", horaSalida = "09:00")))
        assertEquals("Elige quién trabaja", falta(b.copy(modo = "COMPLETA", soloAlgunos = true)))
        // Uno de ley no pide nombre ni fecha.
        assertNull(falta(b.copy(nuevo = false, deLey = true, nombre = "", fecha = "2027-01-01")))
    }

    @Test
    fun `lo que se manda`() {
        val b = nuevo().copy(modo = "COMPLETA", soloAlgunos = true, personas = setOf(9L, 3L), nota = " ")
        val c = CalendarioFestivosRules.cuerpo(b)
        assertEquals(listOf(3L, 9L), c.personas)
        assertNull(c.horaEntrada)
        assertNull(c.nota)
        // Sábado: descanso aunque se haya elegido otra cosa antes de cambiar la fecha.
        val sabado = CalendarioFestivosRules.cuerpo(b.copy(fecha = "2027-02-06"))
        assertEquals("NO_SE_LABORA", sabado.modo)
        assertEquals(emptyList<Long>(), sabado.personas)
    }
}
