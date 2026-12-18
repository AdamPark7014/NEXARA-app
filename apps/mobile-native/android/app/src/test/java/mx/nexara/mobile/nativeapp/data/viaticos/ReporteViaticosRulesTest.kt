package mx.nexara.mobile.nativeapp.data.viaticos

import org.junit.Assert.assertEquals
import org.junit.Test

class ReporteViaticosRulesTest {
    @Test
    fun mesesYNombres() {
        assertEquals("dic 2026", ReporteViaticosRules.nombreMes("2026-12"))
        assertEquals("2025-12", ReporteViaticosRules.moverMes("2026-01", -1))
        assertEquals("2027-01", ReporteViaticosRules.moverMes("2026-12", 1))
        assertEquals("2026-11", ReporteViaticosRules.moverMes("2026-12", -1))
    }

    @Test
    fun cuantosViaticos() {
        assertEquals("1 viático", ReporteViaticosRules.viaticos(1))
        assertEquals("3 viáticos", ReporteViaticosRules.viaticos(3))
    }
}
