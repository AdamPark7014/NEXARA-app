package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatMotivoGuardiaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Misma regla que la web (`lib/sala-cliente.ts`) e iOS (`ChatSalaRulesTests.swift`). */
class ChatSalaTest {
    private val cliente = ChatCarrilDto(id = 10, clave = "cliente", nombre = "Cliente directo", externa = true)
    private val suc = ChatCarrilDto(id = 11, clave = "sucursal:102", nombre = "Sucursal 102", externa = true)
    private val campo = ChatCarrilDto(id = 12, clave = "campo", nombre = "Campo")

    @Test
    fun `solo servicio con numero es sala`() {
        assertTrue(ChatSala.esSala("servicio-7"))
        assertTrue(ChatSala.esSala("proyecto-4"))
        assertFalse(ChatSala.esSala("servicio-"))
        assertFalse(ChatSala.esSala("servicio-abc"))
        assertFalse(ChatSala.esSala("general"))
        assertFalse(ChatSala.esSala(null))
    }

    @Test
    fun `la sala abre en todo o en su unico carril`() {
        assertNull(ChatSala.carrilInicial(listOf(campo, suc, cliente)))
        assertEquals(12L, ChatSala.carrilInicial(listOf(campo)))
        assertNull(ChatSala.carrilInicial(emptyList()))
    }

    @Test
    fun `filtra por carril y todo muestra todo`() {
        val msgs = listOf(ChatMessageDto(id = 1, audienciaId = 10), ChatMessageDto(id = 2, audienciaId = 12), ChatMessageDto(id = 3))
        assertEquals(listOf(1L), ChatSala.filtrar(msgs, 10).map { it.id })
        assertEquals(3, ChatSala.filtrar(msgs, null).size)
    }

    @Test
    fun `en todo no hay destino por omision y nunca cae solo en el del cliente`() {
        val carriles = listOf(cliente, suc, campo)
        assertNull(ChatSala.carrilDeEnvio(carriles, null))
        assertNull(ChatSala.carrilDeEnvio(carriles.reversed(), null))
        assertNull(ChatSala.carrilDeEnvio(carriles, 99))
        assertNull(ChatSala.carrilDeEnvio(emptyList(), null))
        assertEquals(12L, ChatSala.carrilDeEnvio(carriles, null, 12)?.id)
        assertEquals(10L, ChatSala.carrilDeEnvio(carriles, 10)?.id)
        assertEquals(12L, ChatSala.carrilDeEnvio(carriles, 12, 10)?.id)
        assertEquals(12L, ChatSala.carrilDeEnvio(listOf(campo), null)?.id)
    }

    @Test
    fun `al cliente se elige en cada mensaje y al equipo se queda`() {
        assertNull(ChatSala.elegidoTrasEnviar(cliente))
        assertNull(ChatSala.elegidoTrasEnviar(suc))
        assertEquals(12L, ChatSala.elegidoTrasEnviar(campo))
        assertEquals("Al cliente", ChatSala.destinoDelBoton(suc))
        assertEquals("Al equipo", ChatSala.destinoDelBoton(campo))
    }

    @Test
    fun `una respuesta va al carril de lo que contesta`() {
        val interno = ChatMessageDto(id = 1, audienciaId = 12)
        val s = ChatUiState(selectedChannel = ChatChannelDto(id = 7, slug = "servicio-7"), carriles = listOf(cliente, campo), messages = listOf(interno, ChatMessageDto(id = 2, audienciaId = 10)))
        assertTrue(s.sinDestino)
        assertEquals(12L, s.carrilDeRespuesta(1)?.id)
        assertEquals(10L, s.carrilDeRespuesta(2)?.id)
        assertEquals(12L, s.copy(messages = emptyList(), threadRoot = interno).carrilDeRespuesta(1)?.id)
        assertFalse(s.copy(destinoElegido = 12).sinDestino)
        assertFalse(s.copy(selectedChannel = ChatChannelDto(id = 1, slug = "general")).sinDestino)
    }

    @Test
    fun `colores de la maqueta`() {
        assertEquals(0xFF6EC6D9, ChatSala.colorArgb("cliente"))
        assertEquals(0xFFFBC223, ChatSala.colorArgb("sucursal:5"))
        assertEquals(0xFF2FBF9F, ChatSala.colorArgb("campo"))
        assertEquals(0xFFC56AB6, ChatSala.colorArgb("administracion"))
    }

    @Test
    fun `el aviso del guardia dice que encontro y a donde va`() {
        val p = ChatGuardiaPendiente(
            "Son $4,500 más IVA",
            null,
            cliente,
            listOf(ChatMotivoGuardiaDto("monto", "Lleva un monto.", "$4,500")),
        )
        assertEquals("Lleva un monto. («$4,500») ¿Lo mandas así a «Cliente directo»?", p.mensaje)
    }
}
