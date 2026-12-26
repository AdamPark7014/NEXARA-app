package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatMotivoGuardiaDto
import mx.nexara.mobile.nativeapp.data.api.ChatPropuestaPaseDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPortalMensajeDto
import mx.nexara.mobile.nativeapp.ui.servicioportal.ServicioPortalRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatPasarCarrilTest {
    private val cliente = ChatCarrilDto(id = 1, clave = "cliente", nombre = "Cliente directo", externa = true)
    private val campo = ChatCarrilDto(id = 2, clave = "campo", nombre = "Campo")
    private val msg = ChatMessageDto(id = 50, audienciaId = 2, body = "ya quedo")

    @Test
    fun `solo el mensaje principal y con otro carril a donde ir`() {
        assertTrue(ChatPase.sePuede(msg, listOf(cliente, campo)))
        assertFalse(ChatPase.sePuede(msg, listOf(campo)))
        assertFalse(ChatPase.sePuede(msg.copy(parentId = 9), listOf(cliente, campo)))
        assertFalse(ChatPase.sePuede(msg.copy(id = -1), listOf(cliente, campo)))
        assertEquals(listOf(1L), ChatPase.destinos(msg, listOf(cliente, campo)).map { it.id })
    }

    @Test
    fun `al cliente no sale vacio y el guardia cambia el boton`() {
        val base = ChatPaseEstado(msg, destinoId = 1)
        assertFalse(base.puedePasar)
        val interno = base.copy(propuesta = ChatPropuestaPaseDto(modo = "copia", via = "interno", original = "ya quedo"))
        assertFalse(interno.puedePasar)
        assertTrue(interno.copy(conAdjunto = true).puedePasar)
        val lista = interno.copy(texto = "Ya quedó.")
        assertTrue(lista.puedePasar)
        assertFalse(lista.copy(enviando = true).puedePasar)
        assertEquals("Enviar", lista.accion)
        assertEquals("Enviar así", lista.copy(motivos = listOf(ChatMotivoGuardiaDto("dinero", "Lleva un importe", "$500"))).accion)
        assertEquals("Mover", base.copy(propuesta = ChatPropuestaPaseDto(modo = "mueve")).accion)
    }

    @Test
    fun `el portal quita lo que el equipo borro sin perder lo recien llegado`() {
        fun m(id: Long) = ServicioPortalMensajeDto(id = id)
        val antes = listOf(m(1), m(2), m(3), m(4))
        assertEquals(listOf(1L, 3L, 4L), ServicioPortalRules.alDia(antes, listOf(m(1), m(3)), hasta = 3, completa = true).map { it.id })
        assertEquals(listOf(1L, 2L, 3L, 4L, 5L), ServicioPortalRules.alDia(antes, listOf(m(5)), hasta = 4, completa = false).map { it.id })
        assertTrue(ServicioPortalRules.esImagen("Foto 1.JPG"))
        assertFalse(ServicioPortalRules.esImagen("reporte.pdf"))
    }
}
