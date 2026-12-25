package mx.nexara.mobile.nativeapp.ui.console.pagos

import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PagoSemanalRulesTest {
    @Test
    fun `la semana empieza en lunes y su titulo cruza de mes`() {
        assertEquals(LocalDate.of(2026, 11, 16), PagoSemanalRules.lunes(LocalDate.of(2026, 11, 22)))
        // Fechas abreviadas como en toda la app («23 al 29 nov»), con año solo si no es el actual.
        val hoy = LocalDate.of(2026, 12, 3)
        assertEquals("Esta semana", PagoSemanalRules.cualEs(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 6)))
        assertEquals("Semana pasada", PagoSemanalRules.cualEs(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 7)))
        assertEquals("Hace 3 semanas", PagoSemanalRules.cualEs(LocalDate.of(2026, 11, 9), LocalDate.of(2026, 12, 2)))
        assertEquals("16 al 22 nov", PagoSemanalRules.titulo(LocalDate.of(2026, 11, 16), hoy))
        assertEquals("30 nov al 6 dic", PagoSemanalRules.titulo(LocalDate.of(2026, 11, 30), hoy))
        assertEquals("28 dic al 3 ene 2027", PagoSemanalRules.titulo(LocalDate.of(2026, 12, 28), hoy))
        assertEquals("23 al 29 nov 2025", PagoSemanalRules.titulo(LocalDate.of(2025, 11, 23), hoy))
    }

    @Test
    fun `el vacio de otra semana no dice esta semana`() {
        val hoy = LocalDate.of(2026, 12, 3) // jueves: la semana de hoy empieza el lunes 30 nov
        assertEquals("Nadie cobra esta semana", PagoSemanalRules.tituloVacio(LocalDate.of(2026, 11, 30), hoy))
        assertEquals("Nadie cobró del 23 al 29 nov", PagoSemanalRules.tituloVacio(LocalDate.of(2026, 11, 23), hoy))
    }

    @Test
    fun `no deja pagar de mas ni en cero`() {
        assertNull(PagoSemanalRules.faltaParaPagar("1,290.00", 1290.0))
        assertNull(PagoSemanalRules.faltaParaPagar("500", 1290.0))
        assertEquals("Solo faltan $1,290.00 por pagar", PagoSemanalRules.faltaParaPagar("1290.01", 1290.0))
        assertEquals("Escribe cuánto pagas", PagoSemanalRules.faltaParaPagar("0", 1290.0))
        assertEquals("Escribe cuánto pagas", PagoSemanalRules.faltaParaPagar("", 1290.0))
    }

    @Test
    fun `los centavos no se pierden y el negativo se lee`() {
        assertEquals(29L, PagoSemanalRules.centavos(0.29))
        assertEquals("−$120.00", PagoSemanalRules.pesos(-120.0))
        assertEquals("+$150.00", PagoSemanalRules.ajuste(150.0))
        assertEquals("$0.00", PagoSemanalRules.pesos(null))
        assertEquals("Sin monto", PagoSemanalRules.estado(null))
    }
}
