package mx.nexara.mobile.nativeapp.ui.chat

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatReceiptDto
import mx.nexara.mobile.nativeapp.data.realtime.toChatReceiptsEvent
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Las palomitas de lo que yo escribo: lo que dice la API es lo que se pinta, y sin dato nunca se inventa un «leído». */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class ChatReciboRulesTest {
    private fun r(state: String?, leidos: Int = 0, destinatarios: Int = 1) = ChatReceiptDto(messageId = 1, state = state, readCount = leidos, recipientCount = destinatarios)

    @Test fun `cada estado de la API tiene su palomita y su palabra`() {
        assertEquals(ChatReciboRules.Estado.ENVIADO, ChatReciboRules.estado(r("sent")))
        assertEquals(ChatReciboRules.Estado.ENTREGADO, ChatReciboRules.estado(r("delivered")))
        assertEquals(ChatReciboRules.Estado.LEIDO, ChatReciboRules.estado(r("read")))
        assertEquals(ChatReciboRules.Estado.LEIDO, ChatReciboRules.estado(r(" READ ")))
        assertEquals("Enviado", ChatReciboRules.texto(ChatReciboRules.Estado.ENVIADO))
        assertEquals("Entregado", ChatReciboRules.texto(ChatReciboRules.Estado.ENTREGADO))
        assertEquals("Leído", ChatReciboRules.texto(ChatReciboRules.Estado.LEIDO))
    }

    @Test fun `sin recibo o con un estado raro cuenta como enviado`() {
        assertEquals(ChatReciboRules.Estado.ENVIADO, ChatReciboRules.estado(null))
        assertEquals(ChatReciboRules.Estado.ENVIADO, ChatReciboRules.estado(r(null)))
        assertEquals(ChatReciboRules.Estado.ENVIADO, ChatReciboRules.estado(r("seen-by-aliens")))
    }

    @Test fun `en un grupo entregado se dice cuantos lo vieron`() {
        assertEquals("Entregado, visto por 2 de 5", ChatReciboRules.descripcion(r("delivered", leidos = 2, destinatarios = 5)))
        assertEquals("Entregado", ChatReciboRules.descripcion(r("delivered", leidos = 0, destinatarios = 5)))
        assertEquals("Entregado", ChatReciboRules.descripcion(r("delivered", leidos = 1, destinatarios = 1)))
        assertEquals("Leído", ChatReciboRules.descripcion(r("read", leidos = 5, destinatarios = 5)))
        assertEquals("Enviado", ChatReciboRules.descripcion(null))
    }

    @Test fun `el evento en vivo chat receipt se lee completo y rechaza lo incompleto`() {
        val ev = JSONObject(
            """{"channelId":9,"receipts":[{"messageId":41,"state":"read","readCount":3,"recipientCount":3},{"messageId":42,"state":"delivered","readCount":0,"recipientCount":3},{"state":"sent"}]}""",
        ).toChatReceiptsEvent()
        assertNotNull(ev)
        assertEquals(9L, ev!!.channelId)
        // El que no trae messageId se descarta; los demás se leen tal cual.
        assertEquals(listOf(41L, 42L), ev.receipts.map { it.messageId })
        assertEquals("read", ev.receipts[0].state)
        assertEquals(3, ev.receipts[0].readCount)
        assertNull(JSONObject("""{"channelId":9}""").toChatReceiptsEvent())
        assertNull(JSONObject("""{"channelId":0,"receipts":[{"messageId":1,"state":"read"}]}""").toChatReceiptsEvent())
        assertNull(JSONObject("""{"channelId":9,"receipts":[]}""").toChatReceiptsEvent())
    }

    @Test fun `el mensaje de la API trae su recibo y el de otros no`() {
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build().adapter(ChatMessageDto::class.java)
        val mio = moshi.fromJson("""{"id":5,"channelId":1,"authorId":1,"body":"hola","createdAt":"2026-12-04T15:31:00Z","receipt":{"messageId":5,"state":"delivered","readCount":0,"recipientCount":2}}""")!!
        assertEquals("delivered", mio.receipt?.state)
        assertEquals(2, mio.receipt?.recipientCount)
        val ajeno = moshi.fromJson("""{"id":6,"channelId":1,"authorId":2,"body":"hola","createdAt":"2026-12-04T15:32:00Z","receipt":null}""")!!
        assertNull(ajeno.receipt)
        // Una respuesta anterior de la API (sin el campo) se sigue leyendo.
        assertNull(moshi.fromJson("""{"id":7,"channelId":1,"authorId":2,"body":"x","createdAt":"2026-12-04T15:33:00Z"}""")!!.receipt)
    }
}
