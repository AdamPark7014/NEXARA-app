package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** El menú de un mensaje: eliminar (la regla del API: el CEO cualquiera, el resto lo suyo en 24 h) y copiar el texto tal como se lee. */
class ChatMensajeRulesTest {
    private val ahora: Instant = Instant.parse("2026-12-20T12:00:00Z")

    private fun msg(id: Long = 10L, body: String = "hola", autor: Long = 5L, adjunto: String? = null, enviado: String = "2026-12-20T11:00:00Z", asistente: Boolean = false) =
        ChatMessageDto(id = id, authorId = autor, body = body, attachmentName = adjunto, createdAt = enviado, asistente = asistente)

    @Test
    fun elCeoEliminaCualquierMensajeYaGuardado() {
        assertTrue(ChatMensajeRules.puedeEliminar(1L, msg(), ahora))
        assertTrue("no importa de quién sea ni cuánto tiempo pasó", ChatMensajeRules.puedeEliminar(1L, msg(autor = 99L, enviado = "2026-01-01T00:00:00Z"), ahora))
        assertFalse("un mensaje que aún no llega al servidor (id 0) no se elimina", ChatMensajeRules.puedeEliminar(1L, msg(id = 0L), ahora))
        assertFalse(ChatMensajeRules.puedeEliminar(1L, msg(id = -3L), ahora))
    }

    @Test
    fun elRestoDelPersonalSoloEliminaLosSuyosDentroDeLas24Horas() {
        assertTrue("el suyo, hace 1 h", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L), ahora))
        assertTrue("justo en el límite de 24 h", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L, enviado = "2026-12-19T12:00:00Z"), ahora))
        assertFalse("pasadas las 24 h el API contesta 403", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L, enviado = "2026-12-19T11:59:59Z"), ahora))
        assertFalse("el mensaje de otra persona", ChatMensajeRules.puedeEliminar(5L, msg(autor = 6L), ahora))
        assertFalse("la respuesta del asistente no se elimina", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L, asistente = true), ahora))
        assertFalse("sin sesión", ChatMensajeRules.puedeEliminar(0L, msg(autor = 0L), ahora))
    }

    @Test
    fun loQueEscribioElClienteDelPortalNoSeEliminaNiSiquieraElCeo() {
        val delPortal = msg(autor = -1L).copy(portalAutor = "Clínica Santa Elena")
        assertFalse("ni el CEO", ChatMensajeRules.puedeEliminar(1L, delPortal, ahora))
        assertFalse("ni el encargado de la cuenta, aunque la base lo guarde a su nombre", ChatMensajeRules.puedeEliminar(5L, delPortal.copy(authorId = 5L), ahora))
        assertTrue("un portalAutor vacío no cuenta como mensaje del portal", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L).copy(portalAutor = "  "), ahora))
        assertTrue("sin portalAutor es un mensaje normal", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L).copy(portalAutor = null), ahora))
    }

    @Test
    fun laFechaSeLeeConZonaYSinFechaNoSeOfrece() {
        assertTrue("con desfase horario", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L, enviado = "2026-12-20T05:00:00-06:00"), ahora))
        assertFalse("fecha ilegible: el API no la dejaría confirmar", ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L, enviado = "ayer"), ahora))
        assertFalse(ChatMensajeRules.puedeEliminar(5L, msg(autor = 5L, enviado = ""), ahora))
    }

    @Test
    fun laConfirmacionDiceQueEsParaTodosYNoSeDeshace() {
        assertTrue(ChatMensajeRules.TEXTO_ELIMINAR.contains("todos"))
        assertTrue(ChatMensajeRules.TEXTO_ELIMINAR.contains("no se puede deshacer"))
        assertEquals("Eliminar", ChatMensajeRules.ELIMINAR)
        assertEquals("Copiar texto", ChatMensajeRules.COPIAR)
    }

    @Test
    fun copiaElTextoComoSeLee() {
        assertEquals("Llego a las 3 😀", ChatMensajeRules.textoParaCopiar(msg(body = "  Llego a las 3 😀 ")))
    }

    @Test
    fun lasMencionesYLasLigasSeCopianConSuEtiqueta() {
        assertEquals("@Ana ¿ya viste AN-0042?", ChatMensajeRules.textoParaCopiar(msg(body = "[@Ana](user:2) ¿ya viste [AN-0042](/erp/actividades/42)?")))
    }

    @Test
    fun sinTextoNoHayNadaQueCopiar() {
        assertNull(ChatMensajeRules.textoParaCopiar(msg(body = "   ")))
        assertNull(ChatMensajeRules.textoParaCopiar(msg(body = "")))
    }
}
