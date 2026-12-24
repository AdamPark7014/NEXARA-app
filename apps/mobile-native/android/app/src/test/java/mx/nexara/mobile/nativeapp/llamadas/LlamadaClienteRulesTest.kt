package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.data.api.AtiendeDto
import mx.nexara.mobile.nativeapp.data.api.InvitacionPortalDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaClienteDto
import mx.nexara.mobile.nativeapp.data.api.PaseDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LlamadaClienteRulesTest {
    private val pase = PaseDto("wss://ejemplo", "pase")

    @Test
    fun `mientras contesta el asistente se ve el orbe, y con el pase la sala`() {
        assertEquals(FaseCliente.ASISTENTE, LlamadaClienteRules.fase(null))
        assertEquals(FaseCliente.ASISTENTE, LlamadaClienteRules.fase(LlamadaClienteDto(estado = "RECEPCION")))
        // Le suena al equipo pero el servidor de video aún no dio el pase: sigue el orbe.
        assertEquals(FaseCliente.ASISTENTE, LlamadaClienteRules.fase(LlamadaClienteDto(estado = "SONANDO")))
        assertEquals(FaseCliente.COMUNICANDO, LlamadaClienteRules.fase(LlamadaClienteDto(estado = "SONANDO", pase = pase)))
        assertEquals(FaseCliente.HABLANDO, LlamadaClienteRules.fase(LlamadaClienteDto(estado = "EN_CURSO", pase = pase)))
    }

    @Test
    fun `al terminar o si nadie contesta la llamada ya no sigue`() {
        assertEquals(FaseCliente.FIN, LlamadaClienteRules.fase(LlamadaClienteDto(estado = "TERMINADA", pase = pase)))
        assertEquals(FaseCliente.FIN, LlamadaClienteRules.fase(LlamadaClienteDto(estado = "PERDIDA")))
        assertFalse(LlamadaClienteRules.sigue(LlamadaClienteDto(estado = "PERDIDA")))
        assertTrue(LlamadaClienteRules.sigue(LlamadaClienteDto(estado = "RECEPCION")))
        assertFalse(LlamadaClienteRules.sigue(null))
    }

    @Test
    fun `lo que se lee es lo que dijo el asistente o en qué quedó la llamada`() {
        assertEquals("Conectando…", LlamadaClienteRules.texto(null, ""))
        assertEquals("¿En qué le ayudo?", LlamadaClienteRules.texto(LlamadaClienteDto(estado = "RECEPCION"), "¿En qué le ayudo?"))
        assertEquals("La llamada terminó.", LlamadaClienteRules.texto(LlamadaClienteDto(estado = "TERMINADA"), "¿En qué le ayudo?"))
        assertTrue(LlamadaClienteRules.texto(LlamadaClienteDto(estado = "PERDIDA"), "").startsWith("Ahora nadie pudo contestar."))
        assertEquals("Le estamos comunicando con Soporte…", LlamadaClienteRules.comunicando("Soporte"))
        assertEquals("Le estamos comunicando con el área…", LlamadaClienteRules.comunicando(null))
    }

    @Test
    fun `el nombre grande es el asistente hasta que contesta una persona`() {
        assertEquals("Asistente NEXARA", LlamadaClienteRules.nombre(LlamadaClienteDto(estado = "SONANDO", atiende = listOf(AtiendeDto("Carla", "Soporte")))))
        assertEquals("Carla · Soporte", LlamadaClienteRules.nombre(LlamadaClienteDto(estado = "EN_CURSO", atiende = listOf(AtiendeDto("Carla", "Soporte")))))
        assertEquals("Carla", LlamadaClienteRules.nombre(LlamadaClienteDto(estado = "EN_CURSO", atiende = listOf(AtiendeDto("Carla", null)))))
        assertEquals("Asistente NEXARA", LlamadaClienteRules.nombre(LlamadaClienteDto(estado = "EN_CURSO")))
    }

    @Test
    fun `una invitación se abre cuando empieza y se quita cuando termina`() {
        val antes = InvitacionPortalDto("ABC", "Avance de obra", "09:30", empezo = false, termino = false)
        val ya = antes.copy(empezo = true)
        assertEquals("Videollamada con NEXARA · hoy a las 9:30", LlamadaClienteRules.detalle(antes))
        assertEquals("Videollamada con NEXARA · hoy", LlamadaClienteRules.detalle(antes.copy(hora = null)))
        assertEquals("Videollamada con NEXARA · hoy a las 16:00", LlamadaClienteRules.detalle(antes.copy(hora = "16:00")))
        assertEquals("Ya empezó · te están esperando", LlamadaClienteRules.detalle(ya))
        assertEquals("Se abre al empezar", LlamadaClienteRules.boton(antes, entrando = false))
        assertEquals("Entrar a la videollamada", LlamadaClienteRules.boton(ya, entrando = false))
        assertEquals("Entrando…", LlamadaClienteRules.boton(ya, entrando = true))
        assertEquals(listOf(ya), LlamadaClienteRules.vigentes(listOf(ya, antes.copy(termino = true), InvitacionPortalDto(codigo = null))))
    }

    @Test
    fun `revisa seguido solo si hay una por empezar`() {
        val i = InvitacionPortalDto("ABC", "Avance", null, empezo = false, termino = false)
        assertEquals(15_000L, LlamadaClienteRules.cadaMs(listOf(i)))
        assertEquals(60_000L, LlamadaClienteRules.cadaMs(listOf(i.copy(empezo = true))))
        assertEquals(60_000L, LlamadaClienteRules.cadaMs(emptyList()))
    }
}
