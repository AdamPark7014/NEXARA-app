package mx.nexara.mobile.nativeapp.ui.enterprise

import java.time.Instant
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Formatos de campo del sistema de apps: 24 h, duraciones, miles con coma, porcentaje con espacio. */
class NxFormatoCampoTest {
    @Test
    fun `la hora va en 24 horas y en la zona de Mexico`() {
        // 22:42 UTC del 3 de diciembre = 16:42 en la Ciudad de México (UTC-6).
        assertEquals("16:42", NxFormatoCampo.hora(Instant.parse("2026-12-03T22:42:00Z")))
        assertEquals("16:42", NxFormatoCampo.horaIso("2026-12-03T22:42:00Z"))
        assertEquals("07:05", NxFormatoCampo.horaIso("2026-12-03T13:05:00.000Z"))
        assertNull(NxFormatoCampo.horaIso(null))
        assertNull(NxFormatoCampo.horaIso("ayer"))
    }

    @Test
    fun `una hora de 12 horas se pasa a 24 horas`() {
        assertEquals("16:42", NxFormatoCampo.aHora24("4:42 p. m."))
        assertEquals("16:42", NxFormatoCampo.aHora24("04:42 PM"))
        assertEquals("00:15", NxFormatoCampo.aHora24("12:15 a. m."))
        assertEquals("12:15", NxFormatoCampo.aHora24("12:15 p. m."))
        assertEquals("16:42", NxFormatoCampo.aHora24("16:42:09"))
        assertEquals("pronto", NxFormatoCampo.aHora24("pronto"))
    }

    @Test
    fun `las duraciones llevan espacio y no llevan segundos`() {
        assertEquals("13 h", NxFormatoCampo.duracion(780))
        assertEquals("1 h 30 min", NxFormatoCampo.duracion(90))
        assertEquals("45 min", NxFormatoCampo.duracion(45))
        assertEquals("0 min", NxFormatoCampo.duracion(-5))
        assertEquals("2 h 30 min", NxFormatoCampo.duracionMs(150L * 60_000L + 59_000L))
    }

    @Test
    fun `un cronometro de mas de un dia ya no es una jornada`() {
        val ahora = Instant.parse("2026-12-04T22:00:00Z")
        // Entró hace 6 h 30 min.
        assertEquals("6 h 30 min", NxFormatoCampo.transcurrido(Instant.parse("2026-12-04T15:30:00Z"), ahora))
        // Con 23 h 18 min todavía es una jornada larga.
        assertEquals("23 h 18 min", NxFormatoCampo.transcurrido(Instant.parse("2026-12-03T22:42:00Z"), ahora))
        // Pasadas 24 h ya es un olvido: 1,428 horas jamás se enseña como reloj.
        val manana = Instant.parse("2026-12-05T05:00:00Z")
        assertEquals(
            "Sin salida desde el 3 dic",
            NxFormatoCampo.transcurrido(Instant.parse("2026-12-03T22:42:00Z"), manana, hoy = LocalDate.of(2026, 12, 5)),
        )
        // De otro año sí lleva año.
        assertEquals(
            "Sin salida desde el 3 dic 2025",
            NxFormatoCampo.transcurrido(Instant.parse("2025-12-03T22:42:00Z"), ahora, hoy = LocalDate.of(2026, 12, 4)),
        )
    }

    @Test
    fun `los miles llevan coma y el porcentaje lleva espacio`() {
        assertEquals("48,210", NxFormatoCampo.miles(48210L))
        assertEquals("48,210 km", NxFormatoCampo.km(48210.0))
        assertEquals("999", NxFormatoCampo.miles(999L))
        assertEquals("75 %", NxFormatoCampo.porcentaje(75))
        assertEquals("75 %", NxFormatoCampo.porcentaje(74.6))
    }

    @Test
    fun `una fecha nunca se escribe en ISO y el ano solo aparece si no es el actual`() {
        val hoy = LocalDate.of(2026, 12, 3)
        assertEquals("12 abr 1988", NxFormatoCampo.fecha("1988-04-12", hoy))
        assertEquals("2 dic", NxFormatoCampo.fecha("2026-12-02", hoy))
        assertEquals("—", NxFormatoCampo.fecha(null, hoy))
    }
}
