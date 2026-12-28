package mx.nexara.mobile.nativeapp.data.realtime

import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatReactionDto
import mx.nexara.mobile.nativeapp.data.api.ChatReceiptDto
import org.json.JSONArray
import org.json.JSONObject

data class ChatTypingEvent(
    val channelId: Long,
    val userId: Long,
    val nombre: String,
    val at: Long,
)

/** `chat:receipt`: cambió el recibo de mensajes míos (alguien los recibió o los vio). */
data class ChatReceiptsEvent(
    val channelId: Long,
    val receipts: List<ChatReceiptDto>,
)

data class ChatMessageDeletedEvent(
    val id: Long,
    val channelId: Long,
    val parentId: Long?,
)

/** Trae solo lo que cambió (tema, foto o ícono): `cambio*` dice qué venía en el evento (18-12-2026). */
data class ChatChannelUpdatedEvent(
    val id: Long,
    val topic: String? = null,
    val cambioTopic: Boolean = true,
    val fotoUrl: String? = null,
    val cambioFoto: Boolean = false,
    val icono: String? = null,
    val iconoColor: String? = null,
    val cambioIcono: Boolean = false,
)

data class ChatMembersChangedEvent(
    val channelId: Long,
    /** Me quitaron a mí de esta conversación: se cierra y sale de la lista. */
    val retirado: Boolean = false,
)

/** `{channelId, receipts: [{messageId, state, readCount, recipientCount}]}` → el evento; null si no trae canal o recibos. */
fun JSONObject.toChatReceiptsEvent(): ChatReceiptsEvent? {
    val channelId = optLong("channelId")
    val arr = optJSONArray("receipts") ?: return null
    if (channelId <= 0L) return null
    val recibos = (0 until arr.length()).mapNotNull { i ->
        val o = arr.optJSONObject(i) ?: return@mapNotNull null
        val id = o.optLong("messageId")
        if (id <= 0L) return@mapNotNull null
        ChatReceiptDto(
            messageId = id,
            state = o.optString("state").takeIf { it.isNotBlank() },
            readCount = o.optInt("readCount", 0),
            recipientCount = o.optInt("recipientCount", 0),
        )
    }
    return if (recibos.isEmpty()) null else ChatReceiptsEvent(channelId, recibos)
}

fun JSONObject.toChatMessageDto(): ChatMessageDto {
    val authorObj = optJSONObject("author")
    val author = authorObj?.let {
        ChatAuthorDto(
            id = it.optLong("id"),
            nombre = it.optString("nombre", ""),
            email = it.optString("email", ""),
        )
    }
    return ChatMessageDto(
        id = optLong("id"),
        channelId = optLong("channelId"),
        authorId = optLong("authorId"),
        parentId = if (isNull("parentId")) null else optLong("parentId"),
        body = optString("body", ""),
        attachmentUrl = optString("attachmentUrl").takeIf { it.isNotBlank() },
        attachmentName = optString("attachmentName").takeIf { it.isNotBlank() },
        pinnedAt = optString("pinnedAt").takeIf { it.isNotBlank() },
        createdAt = optString("createdAt", ""),
        author = author,
        replyCount = optInt("replyCount", 0),
        reactions = parseReactions(optJSONArray("reactions")),
        receipt = optJSONObject("receipt")?.let {
            ChatReceiptDto(
                messageId = optLong("id"),
                state = it.optString("state").takeIf { s -> s.isNotBlank() },
                readCount = it.optInt("readCount", 0),
                recipientCount = it.optInt("recipientCount", 0),
            )
        },
        // Sin esto un mensaje que llega en vivo perdería el dato y el menú ofrecería «Eliminar» donde el servidor contesta 403.
        asistente = optBoolean("asistente", false),
        portalAutor = optString("portalAutor").takeIf { it.isNotBlank() && !isNull("portalAutor") },
    )
}

private fun parseReactions(arr: JSONArray?): List<ChatReactionDto> {
    if (arr == null) return emptyList()
    return (0 until arr.length()).mapNotNull { i ->
        val obj = arr.optJSONObject(i) ?: return@mapNotNull null
        val userIdsArr = obj.optJSONArray("userIds")
        val userIds = if (userIdsArr != null) {
            (0 until userIdsArr.length()).map { userIdsArr.optLong(it) }
        } else {
            emptyList()
        }
        ChatReactionDto(
            emoji = obj.optString("emoji", ""),
            count = obj.optInt("count", userIds.size),
            userIds = userIds,
        )
    }
}
