package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.realtime.ChatChannelUpdatedEvent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Foto e ícono del canal (18-12-2026): el evento trae solo lo que cambió y no debe borrar lo demás. */
class ChatIconoCanalTest {
    private val canal = ChatChannelDto(id = 5, name = "Gastos", kind = "PUBLIC", topic = "Caja chica", fotoUrl = "/uploads/chat/a.jpg", icono = "💰", iconoColor = "verde")

    @Test
    fun elEventoSeMezclaSinBorrarLoDemas() {
        val soloFoto = ChatIconoCanal.mezclar(canal, ChatChannelUpdatedEvent(id = 5, cambioTopic = false, fotoUrl = null, cambioFoto = true))
        assertNull(soloFoto.fotoUrl)
        assertEquals("Caja chica", soloFoto.topic)
        assertEquals("💰", soloFoto.icono)
        val soloTema = ChatIconoCanal.mezclar(canal, ChatChannelUpdatedEvent(id = 5, topic = "Nuevo"))
        assertEquals("Nuevo", soloTema.topic)
        assertEquals("/uploads/chat/a.jpg", soloTema.fotoUrl)
        assertEquals(canal, ChatIconoCanal.mezclar(canal, ChatChannelUpdatedEvent(id = 9, topic = "otro")))
    }

    @Test
    fun coloresYQuienLlevaFoto() {
        assertEquals(0xFF16A34A, ChatIconoCanal.colorArgb("verde"))
        assertNull(ChatIconoCanal.colorArgb("fucsia"))
        assertTrue(ChatIconoCanal.llevaFoto("PUBLIC"))
        assertFalse(ChatIconoCanal.llevaFoto("DIRECT"))
    }
}
