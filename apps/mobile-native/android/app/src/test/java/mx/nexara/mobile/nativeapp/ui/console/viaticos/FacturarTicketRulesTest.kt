package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.TicketPorFacturarDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class FacturarTicketRulesTest {
    private val hoy = LocalDate.of(2026, 12, 24)
    private fun plazo(t: TicketPorFacturarDto) = FacturarTicketRules.plazo(t, hoy) { "${it.dayOfMonth}/${it.monthValue}" }

    @Test
    fun `solo acepta XML y PDF de hasta 12 MB`() {
        assertNull(FacturarTicketRules.rechazo("Factura.XML", 10))
        assertNull(FacturarTicketRules.rechazo("factura.pdf", null))
        assertNotNull(FacturarTicketRules.rechazo("foto.jpg", 10))
        assertNotNull(FacturarTicketRules.rechazo("factura.pdf", FacturarTicketRules.MAX_BYTES + 1))
        assertEquals("application/xml", FacturarTicketRules.mime("Factura.XML"))
        assertEquals("application/pdf", FacturarTicketRules.mime("factura.pdf"))
    }

    @Test
    fun `dice hasta cuando se puede facturar`() {
        assertEquals("Vence hoy", plazo(TicketPorFacturarDto(1, fechaLimiteFacturacion = "2026-12-24T06:00:00.000Z")))
        assertEquals("Venció el 20/12", plazo(TicketPorFacturarDto(1, fechaLimiteFacturacion = "2026-12-20")))
        assertEquals("Antes del 31/12", plazo(TicketPorFacturarDto(1, fechaLimiteFacturacion = "2026-12-31")))
        assertNull(plazo(TicketPorFacturarDto(1)))
        assertTrue(FacturarTicketRules.urge(TicketPorFacturarDto(1, fechaLimiteFacturacion = "2026-12-20"), hoy))
        assertFalse(FacturarTicketRules.urge(TicketPorFacturarDto(1), hoy))
    }

    @Test
    fun `nombra el ticket, junta sus papeles y busca`() {
        val a = TicketPorFacturarDto(1, tipo = "GASOLINA", monto = 650.0, fotoUrl = "/a.jpg")
        val b = TicketPorFacturarDto(2, tipo = "GASOLINA", estacionComercio = "G500 Reforma", archivos = listOf("/b.jpg", null, ""))
        assertEquals("Gasolina", FacturarTicketRules.titulo(a))
        assertEquals("G500 Reforma", FacturarTicketRules.titulo(b))
        assertEquals(listOf("/a.jpg"), FacturarTicketRules.papeles(a))
        assertEquals(listOf("/b.jpg"), FacturarTicketRules.papeles(b))
        assertEquals(listOf(b), FacturarTicketRules.buscar(listOf(a, b), "reforma"))
        assertEquals(listOf(a), FacturarTicketRules.buscar(listOf(a, b), "650"))
    }
}
