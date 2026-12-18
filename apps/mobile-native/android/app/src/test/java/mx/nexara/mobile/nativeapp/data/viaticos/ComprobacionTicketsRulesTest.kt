package mx.nexara.mobile.nativeapp.data.viaticos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ComprobacionTicketsRulesTest {
    @Test
    fun importeSinComasNiNotacionCientifica() {
        assertEquals("1234.50", ComprobacionTicketsRules.importe(123450))
        assertEquals("0.05", ComprobacionTicketsRules.importe(5))
    }

    @Test
    fun pesosConSignoYMiles() {
        assertEquals("$1,470.00", ComprobacionTicketsRules.pesos(1470.0))
        assertEquals("$589.00", ComprobacionTicketsRules.pesos(589.0))
        assertEquals("$0.00", ComprobacionTicketsRules.pesos(null))
    }

    @Test
    fun alGuardarDiceCuantoFaltaOLasGracias() {
        val falta = AvanceComprobacionDto(completo = false, mensaje = "Llevas $589.00 de $1,000.00. Te faltan $411.00 por comprobar.")
        assertEquals(
            "Ticket de $589.00 guardado. Llevas $589.00 de $1,000.00. Te faltan $411.00 por comprobar.",
            ComprobacionTicketsRules.alGuardar(TicketSubidoDto(monto = 589.0, avance = falta)),
        )
        val listo = AvanceComprobacionDto(completo = true, mensaje = "Ya comprobaste todos tus gastos, gracias.")
        assertEquals("Ya comprobaste todos tus gastos, gracias.", ComprobacionTicketsRules.alGuardar(TicketSubidoDto(monto = 411.0, avance = listo)))
        assertEquals("Sin conexión: el ticket se sube al volver la señal.", ComprobacionTicketsRules.alGuardar(TicketSubidoDto(queued = true)))
    }

    @Test
    fun notaDelTicket() {
        val dudoso = TicketComprobacionDto(id = 1, estado = "PENDIENTE", dudas = listOf("Parece repetido: ya hay un ticket igual en este viático."))
        assertEquals("Por revisar: Parece repetido: ya hay un ticket igual en este viático.", ComprobacionTicketsRules.nota(dudoso))
        val rechazado = TicketComprobacionDto(id = 2, estado = "RECHAZADO", motivoRechazo = "Foto ilegible")
        assertEquals("Rechazado: Foto ilegible. Sube otro en su lugar.", ComprobacionTicketsRules.nota(rechazado))
        assertNull(ComprobacionTicketsRules.nota(TicketComprobacionDto(id = 3, estado = "APROBADO")))
    }

    @Test
    fun variosTicketsDeUnEscaneo() {
        val r = TicketSubidoDto(monto = 100.0, avance = AvanceComprobacionDto(mensaje = "Te faltan $300.00 por comprobar."))
        org.junit.Assert.assertEquals("Se guardaron 3 tickets. Te faltan $300.00 por comprobar.", ComprobacionTicketsRules.alGuardarVarios(3, r))
        org.junit.Assert.assertEquals(ComprobacionTicketsRules.alGuardar(r), ComprobacionTicketsRules.alGuardarVarios(1, r))
    }
}
