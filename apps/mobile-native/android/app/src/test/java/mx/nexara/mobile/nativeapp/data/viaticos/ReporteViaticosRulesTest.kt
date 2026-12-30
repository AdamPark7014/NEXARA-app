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

    @Test
    fun alDiaSoloSiHuboDineroYQuedoCerrado() {
        assertEquals("En trámite", ReporteViaticosRules.sinFaltante(TotalesReporteDto(viaticos = 1, solicitado = 480.0, enTramite = 480.0)))
        assertEquals("En revisión", ReporteViaticosRules.sinFaltante(TotalesReporteDto(aprobado = 480.0, enRevision = 480.0)))
        assertEquals("Sin aprobar", ReporteViaticosRules.sinFaltante(TotalesReporteDto(solicitado = 480.0, noAprobado = 480.0)))
        assertEquals("Al día", ReporteViaticosRules.sinFaltante(TotalesReporteDto(aprobado = 480.0, comprobado = 480.0, porcentaje = 100)))
    }
}
