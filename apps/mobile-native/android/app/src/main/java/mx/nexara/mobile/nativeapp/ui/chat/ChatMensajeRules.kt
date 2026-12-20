package mx.nexara.mobile.nativeapp.ui.chat

import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * El menú de un mensaje del chat: qué se ofrece y con qué texto (tanda 1 de «funciones que faltan», 20-12-2026). Reglas puras;
 * prueba: `ChatMensajeRulesTest`. Espejo iOS: `ChatMessageCard.swift`.
 */
object ChatMensajeRules {
    /**
     * Quién puede eliminar un mensaje: la regla del API (`DELETE chat/messages/:id`, `chat-delete-permission.ts`) y de la web.
     * Christian (usuario 1, el CEO) borra cualquiera; el resto del personal solo SUS mensajes, durante las primeras 24 horas, y nunca una
     * respuesta del asistente. Un mensaje que escribió el cliente desde el portal de su sala (`portalAutor`) no se elimina desde la app:
     * no es de ninguna persona del equipo. Fuera de eso el servidor contesta 403, así que la app no ofrece el botón.
     */
    const val ID_QUIEN_ELIMINA = 1L

    /** Cuánto tiempo después de enviarlo se puede borrar un mensaje propio (el mismo `PLAZO_ELIMINAR_PROPIO_MS` del API). */
    const val PLAZO_ELIMINAR_PROPIO_MS = 24L * 60L * 60L * 1000L

    fun puedeEliminar(currentUserId: Long, msg: ChatMessageDto, ahora: Instant = NxReloj.ahora()): Boolean {
        if (msg.id <= 0L) return false
        if (!msg.portalAutor.isNullOrBlank()) return false
        if (currentUserId == ID_QUIEN_ELIMINA) return true
        if (currentUserId <= 0L || msg.authorId != currentUserId || msg.asistente) return false
        val enviado = enviadoEn(msg) ?: return false
        return Duration.between(enviado, ahora).toMillis() <= PLAZO_ELIMINAR_PROPIO_MS
    }

    private fun enviadoEn(msg: ChatMessageDto): Instant? {
        val texto = msg.createdAt.trim().ifEmpty { return null }
        return runCatching { Instant.parse(texto) }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(texto).toInstant() }.getOrNull()
    }

    const val TITULO_ELIMINAR = "¿Eliminar este mensaje?"
    const val TEXTO_ELIMINAR = "Se borra para todos en la conversación y no se puede deshacer."
    const val ELIMINAR = "Eliminar"
    const val COPIAR = "Copiar texto"

    private val MENCION = Regex("""\[@?([^\]\n]+)\]\(user:\d+\)""")
    private val LIGA = Regex("""\[([^\]\n]+)\]\(([^)]+)\)""")

    /**
     * El texto del mensaje tal como se lee en la burbuja, para pegarlo en otra parte: la mención `[@Ana](user:2)` pasa a «@Ana» y la liga
     * `[AN-0042](/erp/actividades/42)` a su etiqueta. A diferencia de [readableChatText] NO quita los emojis (es lo que escribió la persona).
     * `null` cuando no hay nada que copiar (solo un adjunto, una nota de voz). De un mensaje reenviado se copia lo que dice, sin su línea
     * «↪ Reenviado de…».
     */
    fun textoParaCopiar(msg: ChatMessageDto): String? {
        val visible = CuerpoAdjunto.textoVisible(msg.body, msg.attachmentName)?.let(ChatReenvio::sinEncabezado) ?: return null
        return visible.replace(MENCION, "@$1").replace(LIGA, "$1").trim().takeIf { it.isNotEmpty() }
    }
}
