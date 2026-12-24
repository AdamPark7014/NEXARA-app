package mx.nexara.mobile.nativeapp.llamadas

import java.util.TimeZone
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ResumenClienteRulesTest {
    private val mexico = TimeZone.getTimeZone("America/Mexico_City")

    @Test
    fun `un resumen de menos de diez letras no se manda`() {
        assertFalse(ResumenClienteRules.sePuedeMandar("   Listo.      "))
        assertTrue(ResumenClienteRules.sePuedeMandar("Quedó lista la cámara 4."))
    }

    @Test
    fun `el aviso del guardia se confirma, el de ya mandado no`() {
        assertTrue(ResumenClienteRules.esGuardia(409, "El texto menciona un precio. ¿Mandarlo así?"))
        assertFalse(ResumenClienteRules.esGuardia(409, "Ese resumen ya se mandó."))
        assertFalse(ResumenClienteRules.esGuardia(403, "El texto menciona un precio."))
        assertFalse(ResumenClienteRules.esGuardia(null, null))
    }

    @Test
    fun `sin minuta lista avisa que se puede esperar`() {
        assertTrue(ResumenClienteRules.explicacion("LISTA").startsWith("Sale de la minuta."))
        assertTrue(ResumenClienteRules.explicacion("CONCLUYENDO").startsWith("La minuta aún no está lista"))
        assertTrue(ResumenClienteRules.explicacion(null).startsWith("La minuta aún no está lista"))
    }

    @Test
    fun `dice en qué conversación o qué día se mandó`() {
        assertNull(ResumenClienteRules.yaSeMando(null, null, mexico))
        assertEquals("Ya se le mandó en «Cliente directo».", ResumenClienteRules.yaSeMando(null, "Cliente directo", mexico))
        assertEquals("Ya se le mandó el 24 dic 2026, 11:05.", ResumenClienteRules.yaSeMando("2026-12-24T17:05:00.000Z", null, mexico))
    }

    @Test
    fun `la cabecera de una llamada de cliente dice el ticket y el motivo`() {
        assertEquals("TK-0102 · La cámara 4 no graba", LlamadaTextos.asunto(LlamadaDto(origen = "CLIENTE", ticketFolio = "TK-0102", motivo = "La cámara 4 no graba")))
        // En una reunión el motivo ya es el título: no se repite.
        assertNull(LlamadaTextos.asunto(LlamadaDto(origen = "REUNION", motivo = "Revisión semanal")))
    }

    @Test
    fun `debajo de cada persona va su puesto, su empresa o que es el cliente`() {
        assertEquals("Soporte", LlamadaTextos.detalleParticipante(ParticipanteDto(puesto = "Soporte", empresa = "NEXARA")))
        assertEquals("Farmacias Aurora", LlamadaTextos.detalleParticipante(ParticipanteDto(empresa = "Farmacias Aurora", rol = "INVITADO")))
        assertEquals("Cliente", LlamadaTextos.detalleParticipante(ParticipanteDto(rol = "CLIENTE")))
        assertNull(LlamadaTextos.detalleParticipante(ParticipanteDto(rol = "INVITADO")))
    }
}
