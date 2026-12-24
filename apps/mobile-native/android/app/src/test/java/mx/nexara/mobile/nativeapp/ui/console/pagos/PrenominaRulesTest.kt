package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.data.api.BorradorSaltadoDto
import mx.nexara.mobile.nativeapp.data.api.BorradoresCreadosDto
import mx.nexara.mobile.nativeapp.data.api.PrenominaFilaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PrenominaRulesTest {
    private val ana = PrenominaFilaDto(1, "Ana", 2430, 5, 120, listOf("2026-12-15"), 2000.0, 2150.55)
    private val beto = PrenominaFilaDto(2, "Beto", 0, 0, 0, emptyList(), null, null)
    private val caro = PrenominaFilaDto(3, "Caro", 0, 0, 0, emptyList(), 1800.0, 0.0)

    @Test
    fun `solo se elige a quien tiene monto`() {
        assertTrue(PrenominaRules.seElige(ana))
        assertFalse(PrenominaRules.seElige(beto))
        assertFalse(PrenominaRules.seElige(caro))
        assertEquals(listOf("$2,150.55", "Sin sueldo", "Sin horas"), listOf(ana, beto, caro).map(PrenominaRules::monto))
    }

    @Test
    fun `el detalle dice dias horas extras y lo que falta`() {
        assertEquals("5 días · 40 h 30 min · 2 h extra · 1 día sin salida", PrenominaRules.detalle(ana))
        assertEquals("0 días · 0 h", PrenominaRules.detalle(beto))
    }

    @Test
    fun `suma solo a las elegidas`() {
        assertEquals(215055L, PrenominaRules.total(listOf(ana, beto, caro), setOf(1L)))
        assertEquals(0L, PrenominaRules.total(listOf(ana), emptySet()))
    }

    @Test
    fun `avisa antes de crear`() {
        assertEquals("1 persona no tiene sueldo registrado. Hay 1 jornada con entrada y sin salida.", PrenominaRules.aviso(listOf(ana, beto, caro)))
        assertNull(PrenominaRules.aviso(listOf(caro)))
    }

    @Test
    fun `revisa el periodo`() {
        assertEquals("Elige el periodo: desde y hasta.", PrenominaRules.faltaPeriodo("", "2026-12-20"))
        assertEquals("El periodo no puede terminar antes de empezar.", PrenominaRules.faltaPeriodo("2026-12-20", "2026-12-14"))
        assertNull(PrenominaRules.faltaPeriodo("2026-12-14", "2026-12-14"))
    }

    @Test
    fun `el resultado nombra a quien no`() {
        val r = BorradoresCreadosDto(1, listOf(BorradorSaltadoDto(3, "ya tiene un pago del 2026-12-14 al 2026-12-20"), BorradorSaltadoDto(2, "sin monto sugerido")))
        assertEquals(
            "Se creó 1 borrador. Dirección lo revisa antes de pagar.\nCaro ya tiene un pago en esas fechas.\nBeto no tiene monto sugerido.",
            PrenominaRules.resultado(r, listOf(ana, beto, caro)),
        )
    }
}
