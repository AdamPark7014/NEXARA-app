package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import org.junit.Assert.assertEquals
import org.junit.Test

/** El monto con su moneda en la lista y la fecha con año solo si no es el actual. */
class CotizacionesPresentacionTest {

    @Test
    fun `el monto lleva la moneda que dice el servidor, tambien MXN`() {
        assertEquals("$14,500.50 MXN", CotizacionesRules.montoConMoneda(CotizacionResumenDto(total = "14500.5", currency = "mxn")))
        assertEquals("$14,500.50 USD", CotizacionesRules.montoConMoneda(CotizacionResumenDto(total = "14500.5", currency = "USD")))
        // Sin moneda en el dato no se inventa una.
        assertEquals("$14,500.50", CotizacionesRules.montoConMoneda(CotizacionResumenDto(total = "14500.5")))
        assertEquals("—", CotizacionesRules.montoConMoneda(CotizacionResumenDto(total = null, currency = "MXN")))
    }

    @Test
    fun `la fecha corta lleva el año si no es el actual`() {
        val hoy = java.time.LocalDate.of(2026, 12, 3)
        assertEquals("25 sept", CotizacionesRules.fechaCorta("2026-09-25", hoy))
        assertEquals("25 sept 2025", CotizacionesRules.fechaCorta("2025-09-25", hoy))
    }
}
