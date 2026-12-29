package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatUploadResponse
import mx.nexara.mobile.nativeapp.data.chat.ChatGrabacionesGuardadas
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatMediosTest {
    @Test fun seReconocenPorSuCarpeta() {
        assertTrue(ChatMedios.esVideo("/uploads/chat/videos/1.mp4"))
        assertFalse(ChatMedios.esVideo("/uploads/chat/1.mp4"))
        assertTrue(ChatMedios.esSticker("/uploads/chat/stickers/1.webp"))
        assertFalse(ChatMedios.esSticker(null))
    }

    @Test fun enLaListaSeLeenPorLoQueSon() {
        assertEquals("Mensaje de video", ChatMedios.etiqueta("mensaje-de-video.webm"))
        assertEquals("Sticker", ChatMedios.etiqueta("sticker.webp"))
        assertNull(ChatMedios.etiqueta("plano.webp"))
    }

    @Test fun elRecorteNuncaSaleDeLaFoto() {
        // Foto de 1000 x 500 en un cuadro de 250: sin mover, el centro.
        assertEquals(Triple(250, 0, 500), ChatMedios.recorte(1000, 500, 1f, 0f, 0f, 250f))
        // Movida hasta el tope a la derecha se ve el lado izquierdo, y no hay más hacia donde ir.
        val tope = ChatMedios.limitar(9_999f, 500f, 1f, 250f)
        assertEquals(125f, tope, 0.01f)
        assertEquals(Triple(0, 0, 500), ChatMedios.recorte(1000, 500, 1f, tope, 0f, 250f))
        assertEquals(0f, ChatMedios.limitar(40f, 250f, 1f, 250f), 0.01f)
        // Al doble de cerca se queda la mitad.
        assertEquals(Triple(375, 125, 250), ChatMedios.recorte(1000, 500, 2f, 0f, 0f, 250f))
    }

    @Test fun guardarEnMisStickersSoloEnUnSticker() {
        fun acciones(url: String) = ChatMenuMensaje.acciones(ChatMessageDto(id = 1, attachmentUrl = url, attachmentName = "sticker.webp"), false, false, false, false)
        assertTrue(AccionMensaje.GUARDAR_STICKER in acciones("/uploads/chat/stickers/1.webp"))
        assertFalse(AccionMensaje.GUARDAR_STICKER in acciones("/uploads/chat/1.webp"))
    }

    @Test fun loGrabadoSigueAhiAunqueSeCierreLaApp() {
        val raiz = java.nio.file.Files.createTempDirectory("chat").toFile()
        val cache = java.io.File(raiz, "mensaje-de-video-1.mp4").apply { writeText("video") }
        val antes = ChatGrabacionesGuardadas(raiz, 7)
        val g = ChatGrabacionSinEnviar(antes.mudar(cache), 6_000L, true, 3, 50, null, "")
        assertFalse(cache.exists())
        antes.poner(g.paraGuardar())
        // Ya subió y se cerró la app: al volver se manda con la misma dirección.
        antes.poner(g.copy(subida = ChatUploadResponse(url = "/uploads/chat/videos/1.mp4", name = "mensaje-de-video.mp4")).paraGuardar())
        val despues = ChatGrabacionesGuardadas(raiz, 7)
        val vuelta = despues.leer().map { it.sinEnviar(despues.carpeta) }.single()
        assertEquals("/uploads/chat/videos/1.mp4", vuelta.subida?.url)
        assertEquals(50L, vuelta.padreId)
        assertTrue(vuelta.archivo.isFile)
        // Otra persona en el mismo teléfono no la ve.
        assertTrue(ChatGrabacionesGuardadas(raiz, 8).leer().isEmpty())
        despues.quitar(vuelta.archivo.name)
        assertTrue(antes.leer().isEmpty())
        raiz.deleteRecursively()
    }

    @Test fun loQueNoSalioSoloSeVeEnSuConversacionYEnSuHilo() {
        fun g(canal: Long, padre: Long?) = ChatGrabacionSinEnviar(java.io.File("v.mp4"), 1_000L, true, canal, padre, null, "Sin conexión")
        val lista = listOf(g(1, null), g(1, 50), g(2, null))
        assertEquals(listOf(lista[0], lista[1]), lista.de(1, null))
        assertEquals(listOf(lista[1]), lista.de(1, 50))
        assertTrue(lista.de(3, null).isEmpty())
    }
}
