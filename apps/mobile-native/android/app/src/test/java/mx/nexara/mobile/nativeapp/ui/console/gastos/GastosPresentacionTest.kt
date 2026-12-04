package mx.nexara.mobile.nativeapp.ui.console.gastos

import mx.nexara.mobile.nativeapp.data.api.GastoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Concordancia del «bloquea/bloquean el cierre», acción visible por fila y fecha con año solo si no es el actual. */
class GastosPresentacionTest {

    private fun sinTicket(id: Long) = GastoDto(
        id = id,
        concepto = "Gasolina",
        montoSolicitado = "100.00",
        estatusPago = "Aprobado",
        ticketEvidenciaUrl = null,
    )

    @Test
    fun `con dos sin comprobante bloquean, con uno bloquea`() {
        val dos = GastosRules.cifras(listOf(sinTicket(1), sinTicket(2)))
        assertEquals("2", dos[3].valor)
        assertEquals("bloquean el cierre", dos[3].pista)
        val uno = GastosRules.cifras(listOf(sinTicket(1)))
        assertEquals("1", uno[3].valor)
        assertEquals("bloquea el cierre", uno[3].pista)
    }

    @Test
    fun `la accion visible depende del estado y de quien decide`() {
        val pendiente = GastoDto(id = 1, estatusPago = "Pendiente")
        val aprobado = GastoDto(id = 2, estatusPago = "Aprobado")
        val pagado = GastoDto(id = 3, estatusPago = "Pagado")
        assertEquals("Autorizar", GastosRules.accionVisible(pendiente, puedeDecidir = true))
        assertEquals("Marcar pagado", GastosRules.accionVisible(aprobado, puedeDecidir = true))
        assertNull(GastosRules.accionVisible(pagado, puedeDecidir = true))
        assertNull(GastosRules.accionVisible(pendiente, puedeDecidir = false))
    }

    @Test
    fun `la fecha lleva el año solo si no es el actual`() {
        val hoy = java.time.LocalDate.of(2026, 12, 3)
        assertEquals("18 sept", GastosRules.fechaCorta("2026-09-18", hoy))
        assertEquals("18 sept 2025", GastosRules.fechaCorta("2025-09-18", hoy))
        assertEquals("18 sept", GastosRules.fechaTexto(GastoDto(fechaGasto = "2026-09-18T12:00:00.000Z"), hoy))
        assertEquals("—", GastosRules.fechaTexto(GastoDto(), hoy))
    }
}
