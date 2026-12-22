package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.FilaMesaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La mesa de la gestora en el teléfono: mismas palabras, vistas y botones que `/erp/gestion-viaticos`. */
class MesaViaticosRulesTest {

    private val viatico = FilaMesaDto(clave = "via:7", urgencia = "viatico", entidadId = 7, accion = "Enviar a Christian", puedeRevisar = true)
    private val viaticoAjeno = viatico.copy(clave = "via:8", entidadId = 8, puedeRevisar = false)
    private val ticket = FilaMesaDto(clave = "ticket_pend:3", urgencia = "comprobacion", entidadId = 3)
    private val ticketHoy = FilaMesaDto(clave = "ticket_hoy:4", urgencia = "ticket_hoy", entidadId = 4, venceHoy = true)
    private val multa = FilaMesaDto(clave = "multa:1", urgencia = "multa", entidadId = 1)

    @Test
    fun theLabelsAreTheWebOnes() {
        assertEquals("Vence hoy", MesaViaticosRules.etiqueta("ticket_hoy"))
        assertEquals("Falta responsable", MesaViaticosRules.etiqueta("sin_responsable"))
        assertEquals("Pendiente", MesaViaticosRules.etiqueta(""))
    }

    @Test
    fun ticketsViewKeepsOnlyTickets() {
        val todas = listOf(viatico, ticket, ticketHoy, multa)
        assertEquals(listOf("ticket_pend:3", "ticket_hoy:4"), MesaViaticosRules.filas(todas, MesaViaticosRules.Vista.TICKETS).map { it.clave })
        assertEquals(4, MesaViaticosRules.conteos(todas)[MesaViaticosRules.Vista.BANDEJA])
        assertEquals(2, MesaViaticosRules.conteos(todas)[MesaViaticosRules.Vista.TICKETS])
    }

    @Test
    fun onlyWhatTheServerLetsYouDecideHasButtons() {
        assertEquals(MesaViaticosRules.Accion.AUTORIZAR_VIATICO, MesaViaticosRules.accion(viatico))
        assertEquals(MesaViaticosRules.Accion.NINGUNA, MesaViaticosRules.accion(viaticoAjeno))
        assertEquals(MesaViaticosRules.Accion.REVISAR_TICKET, MesaViaticosRules.accion(ticket))
        assertEquals(MesaViaticosRules.Accion.NINGUNA, MesaViaticosRules.accion(multa))
        assertEquals("Enviar a Christian", MesaViaticosRules.textoAprobar(viatico))
        assertEquals("Aprobar ticket", MesaViaticosRules.textoAprobar(ticket))
        assertEquals("Rechazar ticket", MesaViaticosRules.textoRechazar(ticket))
        assertEquals("Enviado a Christian.", MesaViaticosRules.avisoAprobado(viatico))
        assertEquals("Ticket aprobado; pasó a la contadora.", MesaViaticosRules.avisoAprobado(ticket))
    }

    @Test
    fun viaticsOpenInTheAppOthersDoNot() {
        assertTrue(MesaViaticosRules.abreViatico(viatico))
        assertTrue(MesaViaticosRules.abreViatico(FilaMesaDto(clave = "comp:9", urgencia = "comprobacion", entidadId = 9)))
        // El ticket trae el id del ticket, no el del viático: no abre nada.
        assertFalse(MesaViaticosRules.abreViatico(ticket))
        assertFalse(MesaViaticosRules.abreViatico(multa))
        // Con el viático que dice la API, sí lo abre (y nunca el id del ticket).
        assertEquals(9L, MesaViaticosRules.viaticoDe(ticket.copy(viaticoId = 9)))
    }

    @Test
    fun theTicketPapersOpenFromTheCard() {
        assertTrue(MesaViaticosRules.papeles(ticket).isEmpty())
        val conPapeles = ticket.copy(archivos = listOf("/uploads/viatico-tickets/a.jpg", "", "/uploads/viatico-tickets/b.pdf"))
        assertEquals(2, MesaViaticosRules.papeles(conPapeles).size)
        assertEquals("Ver ticket", MesaViaticosRules.textoPapeles(1))
        assertEquals("Ver los 2 papeles", MesaViaticosRules.textoPapeles(2))
    }
}
