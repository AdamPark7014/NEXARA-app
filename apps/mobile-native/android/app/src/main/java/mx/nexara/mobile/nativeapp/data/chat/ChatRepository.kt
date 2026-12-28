package mx.nexara.mobile.nativeapp.data.chat

import android.content.Context
import android.net.Uri
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AddChatMemberBody
import mx.nexara.mobile.nativeapp.data.api.ChatApi
import mx.nexara.mobile.nativeapp.data.api.FotoCanalBody
import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDetailDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatColleagueDto
import mx.nexara.mobile.nativeapp.data.api.ChatMentionDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageIdsBody
import mx.nexara.mobile.nativeapp.data.api.ChatGuardiaBody
import mx.nexara.mobile.nativeapp.data.api.ChatMotivoGuardiaDto
import mx.nexara.mobile.nativeapp.data.api.ChatPaseBody
import mx.nexara.mobile.nativeapp.data.api.ChatPaseDto
import mx.nexara.mobile.nativeapp.data.api.ChatPropuestaPaseBody
import mx.nexara.mobile.nativeapp.data.api.ChatPropuestaPaseDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.data.api.ChatUploadResponse
import mx.nexara.mobile.nativeapp.data.api.SetChatMutedBody
import mx.nexara.mobile.nativeapp.data.api.CreateChatChannelBody
import mx.nexara.mobile.nativeapp.data.api.OpenChatDmBody
import mx.nexara.mobile.nativeapp.data.api.PatchChatMessageBody
import mx.nexara.mobile.nativeapp.data.api.PostChatMessageBody
import mx.nexara.mobile.nativeapp.data.api.PostChatReactionBody
import mx.nexara.mobile.nativeapp.data.api.UpdateChatTopicBody
import mx.nexara.mobile.nativeapp.data.api.ChatActividadCreadaDto
import mx.nexara.mobile.nativeapp.data.api.ChatAsistenteBody
import mx.nexara.mobile.nativeapp.data.api.MesaNotaBody
import mx.nexara.mobile.nativeapp.data.api.MesaPersonaBody
import mx.nexara.mobile.nativeapp.data.api.ChatEstadoAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.ChatLigasBody
import mx.nexara.mobile.nativeapp.data.api.ChatRespuestaAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.ChatTarjetaLigaDto
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File

/** Refs por llamada a `chat/ligas` (`MAX_REFS` del API). */
private const val CHAT_LIGAS_MAX = 40

class ChatRepository(context: Context) {
    private val appContext = context.applicationContext
    private val api: ChatApi =
        ApiClient.authed(
            tokenProvider = { AuthRepository(appContext).token() },
            companyIdProvider = { AuthRepository(appContext).companyId() },
        ).create(ChatApi::class.java)

    suspend fun channels(): List<ChatChannelDto> = api.listChannels()

    suspend fun createChannel(
        name: String,
        topic: String? = null,
        kind: String? = null,
        description: String? = null,
    ): ChatChannelDto = api.createChannel(
        CreateChatChannelBody(
            name = name.trim(),
            kind = kind,
            topic = topic?.trim()?.takeIf { it.isNotBlank() },
            description = description?.trim()?.takeIf { it.isNotBlank() },
        ),
    )

    suspend fun updateTopic(channelId: Long, topic: String): ChatChannelDto =
        api.updateTopic(channelId, UpdateChatTopicBody(topic.trim()))

    suspend fun quitarMiembro(channelId: Long, userId: Long): ChatChannelDetailDto = api.quitarMiembro(channelId, userId)

    suspend fun mencionables(channelId: Long) = api.mencionables(channelId).filter { it.id > 0L && it.nombre.isNotBlank() }

    suspend fun compartido(channelId: Long, tipo: String, beforeId: Long? = null) = api.compartido(channelId, tipo, beforeId)

    suspend fun misMenciones(): List<ChatSearchHitDto> = api.misMenciones().messages

    suspend fun lecturas(messageId: Long) = api.lecturas(messageId)

    suspend fun addMember(channelId: Long, userId: Long): ChatChannelDetailDto =
        api.addMember(channelId, AddChatMemberBody(userId))

    suspend fun colleagues(query: String? = null): List<ChatColleagueDto> =
        api.listColleagues(query?.trim()?.takeIf { it.isNotBlank() })

    suspend fun openDm(userId: Long): ChatChannelDto =
        api.openDm(OpenChatDmBody(userId))

    suspend fun messages(channelId: Long, limit: Int = 50): List<ChatMessageDto> =
        api.listMessages(channelId, limit).messages

    /**
     * Ventana centrada en [aroundId] (`GET chat/channels/:id/messages?aroundId=`):
     * así un enlace `?channel&msg` abre un mensaje anterior a los últimos 50.
     */
    suspend fun messagesAround(channelId: Long, aroundId: Long, limit: Int = 50): List<ChatMessageDto> =
        api.listMessages(channelId, limit = limit, aroundId = aroundId).messages

    /** Latest page filtered client-side; API has `beforeId` only (no `sinceId`). */
    suspend fun messagesNewSince(channelId: Long, afterId: Long?, limit: Int = 50): List<ChatMessageDto> {
        val page = api.listMessages(channelId, limit).messages
        return if (afterId == null) page else page.filter { it.id > afterId }
    }

    suspend fun threadReplies(channelId: Long, parentId: Long, limit: Int = 100): List<ChatMessageDto> =
        api.listMessages(channelId, limit = limit, parentId = parentId).messages

    suspend fun threadRepliesNewSince(
        channelId: Long,
        parentId: Long,
        afterId: Long?,
        limit: Int = 100,
    ): List<ChatMessageDto> {
        val page = api.listMessages(channelId, limit = limit, parentId = parentId).messages
        return if (afterId == null) page else page.filter { it.id > afterId }
    }

    suspend fun pins(channelId: Long): List<ChatMessageDto> =
        api.listPins(channelId).messages

    suspend fun mentions(query: String? = null, kind: String? = null): List<ChatMentionDto> =
        api.listMentions(query?.trim()?.takeIf { it.isNotBlank() }, kind)

    suspend fun markRead(channelId: Long) {
        runCatching { api.markRead(channelId) }
    }

    /**
     * Dice que estos mensajes ya se vieron (la API cuenta cuántos destinatarios los abrieron y de ahí salen las palomitas del autor).
     * Mejor esfuerzo: un fallo aquí nunca estorba al chat, y sin lo marcado simplemente no se pintan las palomitas de leído.
     */
    suspend fun markSeen(channelId: Long, messageIds: List<Long>) {
        if (messageIds.isEmpty()) return
        runCatching { api.markDelivered(channelId, ChatMessageIdsBody(messageIds)).close() }
        runCatching { api.markSeen(channelId, ChatMessageIdsBody(messageIds)).close() }
    }

    suspend fun send(
        channelId: Long,
        body: String,
        parentId: Long? = null,
        attachmentUrl: String? = null,
        attachmentName: String? = null,
        /** Duración de la nota de voz en ms (API v2); solo para audio. */
        duracionMs: Long? = null,
        /** Carril de la sala del cliente (`ui/chat/ChatSala.kt`). */
        audienciaId: Long? = null,
        confirmarGuardia: Boolean = false,
    ): ChatMessageDto = api.postMessage(
        channelId,
        PostChatMessageBody(
            body = body.trim(),
            parentId = parentId,
            attachmentUrl = attachmentUrl,
            attachmentName = attachmentName,
            duracionMs = duracionMs?.takeIf { it in 1L..DURACION_MAX_MS },
            audienciaId = audienciaId,
            confirmarGuardia = if (confirmarGuardia) true else null,
        ),
    )

    /** Carriles de la sala del cliente que la persona ve. */
    suspend fun carriles(channelId: Long): List<ChatCarrilDto> = api.audiencias(channelId).filter { it.id > 0 }

    suspend fun proponerPase(messageId: Long, carrilId: Long): ChatPropuestaPaseDto = api.proponerPase(messageId, ChatPropuestaPaseBody(carrilId))

    suspend fun pasarDeCarril(messageId: Long, body: ChatPaseBody): ChatPaseDto = api.pasarDeCarril(messageId, body)

    /** Qué detendría el guardia en este texto (vacío = puede salir). */
    suspend fun guardiaCliente(texto: String): List<ChatMotivoGuardiaDto> = api.guardiaCliente(ChatGuardiaBody(texto)).motivos

    /** [duracionMs]: si el archivo es una nota de voz, cuánto dura (API v2); el servidor la guarda y la devuelve en cada mensaje. */
    suspend fun uploadAttachment(uri: Uri, duracionMs: Long? = null): ChatUploadResponse {
        val part = filePart(uri) ?: throw IllegalStateException("No se pudo leer el archivo")
        return api.uploadAttachment(part, parteDeDuracion(duracionMs))
    }

    suspend fun subirVideo(archivo: File, duracionMs: Long): ChatUploadResponse = api.subirVideo(
        MultipartBody.Part.createFormData("file", "mensaje-de-video.mp4", archivo.asRequestBody("video/mp4".toMediaType())),
        MultipartBody.Part.createFormData("medio", "video"),
        parteDeDuracion(duracionMs),
    )

    suspend fun stickers() = api.stickers().stickers

    /** [forma]: «cuadro» o «circulo». */
    suspend fun crearSticker(png: File, forma: String) = api.crearSticker(
        MultipartBody.Part.createFormData("file", "sticker.png", png.asRequestBody("image/png".toMediaType())),
        MultipartBody.Part.createFormData("forma", forma),
    )

    suspend fun guardarSticker(messageId: Long) = api.guardarSticker(messageId)

    suspend fun quitarSticker(id: Long) = api.quitarSticker(id).close()

    suspend fun toggleReaction(messageId: Long, emoji: String): ChatMessageDto =
        api.toggleReaction(messageId, PostChatReactionBody(emoji))

    suspend fun editMessage(messageId: Long, body: String): ChatMessageDto =
        api.editMessage(messageId, PatchChatMessageBody(body.trim()))

    suspend fun pinMessage(messageId: Long): ChatMessageDto =
        api.pinMessage(messageId)

    suspend fun deleteMessage(messageId: Long) {
        api.deleteMessage(messageId).close()
    }

    /** Ficha del canal: miembros, silencio y si la vista es supervisada. */
    suspend fun channelDetail(channelId: Long): ChatChannelDetailDto =
        api.getChannel(channelId)

    /** Foto del canal: sube la imagen con `chat/upload` y la fija; `uri` nula la quita (18-12-2026). */
    suspend fun ponerFotoCanal(channelId: Long, uri: android.net.Uri?): ChatChannelDetailDto {
        val url = uri?.let { uploadAttachment(it).url.takeIf { u -> u.isNotBlank() } ?: throw IllegalStateException("No se pudo subir la foto") }
        return api.ponerFotoCanal(channelId, FotoCanalBody(url))
    }

    /** El API devuelve la ficha ya actualizada, así que no hace falta releer. */
    suspend fun setMuted(channelId: Long, muted: Boolean): ChatChannelDetailDto =
        api.setChannelMuted(channelId, SetChatMutedBody(muted))

    suspend fun leaveChannel(channelId: Long) {
        api.leaveChannel(channelId)
    }

    /**
     * El servidor exige dos caracteres como mínimo y con menos devuelve lista
     * vacía; se corta aquí para no gastar la petición.
     */
    suspend fun searchMessages(query: String, channelId: Long? = null): List<ChatSearchHitDto> {
        val q = query.trim()
        if (q.length < 2) return emptyList()
        return api.searchMessages(q, channelId).messages
    }

    // ── Ligas y asistente ────────────────────────────────────────────────────

    /**
     * Tarjetas de varias ligas en una sola llamada (`POST chat/ligas`), en tandas de
     * [CHAT_LIGAS_MAX] para no pasar el tope del API. Devuelve `ref → tarjeta`; las que el
     * API no reconoce simplemente no vienen.
     */
    suspend fun ligas(refs: List<String>): Map<String, ChatTarjetaLigaDto> {
        val unicas = refs.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (unicas.isEmpty()) return emptyMap()
        val out = LinkedHashMap<String, ChatTarjetaLigaDto>()
        unicas.chunked(CHAT_LIGAS_MAX).forEach { tanda ->
            out.putAll(api.resolveLigas(ChatLigasBody(tanda)))
        }
        return out
    }

    /**
     * `POST chat/asistente`. Sin [modo] (API anterior) la respuesta es solo para quien pregunta y nada se publica ni se
     * guarda. Con `"privado"` va a su chat privado (el canal no cuenta); con `"grupo"` es una mención en [channelId] y
     * puede publicarse ahí.
     */
    suspend fun askAsistente(texto: String, channelId: Long?, modo: String? = null): ChatRespuestaAsistenteDto =
        api.askAsistente(
            ChatAsistenteBody(
                texto = texto.trim().take(2000),
                channelId = channelId.takeIf { modo != "privado" },
                modo = modo,
            ),
        )

    suspend fun asistenteEstado(): ChatEstadoAsistenteDto = api.asistenteEstado()

    suspend fun asistenteConversacion(antesDe: Long? = null) = api.asistenteConversacion(antesDe)

    suspend fun borrarConversacionAsistente() = api.borrarConversacionAsistente()

    // ── Mesa de clientes ─────────────────────────────────────────────────────

    suspend fun mesaClientes() = api.mesaClientes()

    suspend fun mesaMensajes(leadId: Long) = api.mesaMensajes(leadId).mensajes

    suspend fun mesaEscribir(leadId: Long, texto: String) = api.mesaEscribir(leadId, MesaNotaBody(texto.trim().take(8000)))

    suspend fun mesaPersonal() = api.mesaPersonal()

    suspend fun mesaAgregar(leadId: Long, userId: Long) = api.mesaAgregar(leadId, MesaPersonaBody(userId))

    suspend fun mesaQuitar(leadId: Long, userId: Long) = api.mesaQuitar(leadId, userId)

    /** Crea la actividad de una propuesta del asistente (la persona tocó «Crear»). */
    suspend fun createProposedActivity(payload: Map<String, Any?>): ChatActividadCreadaDto =
        api.createProposedActivity(payload)

    companion object {
        /** El máximo que acepta `chat/upload` y `chat/channels/:id/messages` para `duracionMs`: una hora. */
        const val DURACION_MAX_MS = 3_600_000L

        /** El campo de texto `duracionMs` de `POST chat/upload`; null (no viaja nada) si no hay duración válida (1 ms a una hora). */
        fun parteDeDuracion(duracionMs: Long?): MultipartBody.Part? =
            duracionMs?.takeIf { it in 1L..DURACION_MAX_MS }?.let { MultipartBody.Part.createFormData("duracionMs", it.toString()) }
    }

    private fun filePart(uri: Uri): MultipartBody.Part? {
        val resolver = appContext.contentResolver
        val mime = resolver.getType(uri) ?: "application/octet-stream"
        val name = uri.lastPathSegment?.substringAfterLast('/') ?: "file"
        val tmp = File.createTempFile("nexara_chat_", "_$name", appContext.cacheDir)
        resolver.openInputStream(uri)?.use { input ->
            tmp.outputStream().use { output -> input.copyTo(output) }
        } ?: return null
        val body = tmp.asRequestBody(mime.toMediaType())
        return MultipartBody.Part.createFormData("file", name, body)
    }
}
