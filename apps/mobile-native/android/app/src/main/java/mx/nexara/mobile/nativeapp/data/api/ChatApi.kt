package mx.nexara.mobile.nativeapp.data.api

import okhttp3.MultipartBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query

data class ChatAuthorDto(
    val id: Long = 0L,
    val nombre: String = "",
    val email: String = "",
    /** Foto de quien escribió (la API la manda en `author`). */
    val avatarUrl: String? = null,
)

data class ChatChannelDto(
    val id: Long = 0L,
    val name: String = "",
    val kind: String = "",
    val slug: String? = null,
    val topic: String? = null,
    val description: String? = null,
    val memberCount: Int = 0,
    val unreadCount: Int = 0,
    val unread: Boolean = false,
    val lastMessageAt: String? = null,
    val lastMessagePreview: String? = null,
    val lastReadAt: String? = null,
    /** En un mensaje directo, la otra persona (con su foto); `null` en canales. */
    val peer: ChatPeerDto? = null,
    /** Conversación de otros que se ve por supervisión (solo lectura). */
    val supervised: Boolean = false,
    /** Silenciado por mí: lleva su campana tachada en la lista. */
    val muted: Boolean = false,
    /** Foto del canal (`/uploads/chat/…`); nula en directos o si no tiene (18-12-2026). */
    val fotoUrl: String? = null,
    /** Emoji que eligió la IA por el nombre, y su color (`azul`, `verde`…). */
    val icono: String? = null,
    val iconoColor: String? = null,
)

/** `PATCH chat/channels/:id/foto`: la `url` de `chat/upload`; nula la quita. */
data class FotoCanalBody(val url: String?)

/** La otra persona de un mensaje directo (`peer` de `GET chat/channels`). */
data class ChatPeerDto(
    val id: Long = 0L,
    val nombre: String? = null,
    val avatarUrl: String? = null,
)

data class ChatReactionUserDto(
    val id: Long = 0L,
    val nombre: String = "",
    val avatarUrl: String? = null,
    val reactedAt: String? = null,
)

data class ChatReactionDto(
    val emoji: String = "",
    val count: Int = 0,
    val userIds: List<Long> = emptyList(),
    /** Reactores en orden de reacción (más antiguo primero). Opcional por compatibilidad. */
    val users: List<ChatReactionUserDto> = emptyList(),
)

/**
 * Las palomitas de un mensaje PROPIO (`receipt` de `GET chat/channels/:id/messages` y de `chat:receipt`): `sent` = nadie lo tiene,
 * `delivered` = alguien ya lo tiene, `read` = lo vieron todos los destinatarios. Solo viaja en lo que escribió quien pregunta.
 */
data class ChatReceiptDto(
    val messageId: Long = 0L,
    val state: String? = null,
    val readCount: Int = 0,
    val recipientCount: Int = 0,
)

/** Cuerpo de `POST chat/channels/:id/delivered` y `.../reads`. */
data class ChatMessageIdsBody(val messageIds: List<Long>)

data class ChatMessageDto(
    val id: Long = 0L,
    val channelId: Long = 0L,
    val authorId: Long = 0L,
    val parentId: Long? = null,
    /** `SYSTEM` = un aviso del grupo («Ana agregó a Luis»): va centrado, sin burbuja ni acciones. */
    val kind: String? = null,
    val body: String = "",
    val attachmentUrl: String? = null,
    val attachmentName: String? = null,
    val pinnedAt: String? = null,
    val editedAt: String? = null,
    val createdAt: String = "",
    val author: ChatAuthorDto? = null,
    val replyCount: Int = 0,
    val reactions: List<ChatReactionDto> = emptyList(),
    /** Palomitas del mensaje propio; null en lo de otros (y en lo que la API aún no cuenta). */
    val receipt: ChatReceiptDto? = null,
    /** API v2: duración de la nota de voz en milisegundos; `null` en lo que no es audio y en las notas viejas (esas se leen del nombre del archivo). */
    val duracionMs: Long? = null,
    /** Carril de la sala del cliente donde vive el mensaje; `null` = todo el canal (ver `ui/chat/ChatSala.kt`). */
    val audienciaId: Long? = null,
    /** Respuesta de Nexi publicada en el grupo: su autor visible es el asistente, no una persona. */
    val asistente: Boolean = false,
    /** Quién le preguntó al asistente (solo en sus respuestas publicadas). */
    val pedidoPor: ChatPedidoPorDto? = null,
    /** Nombre del cliente cuando el mensaje lo escribió él desde el portal de la sala; `null` en lo del personal. Ese mensaje no se elimina. */
    val portalAutor: String? = null,
) {
    val esAviso: Boolean get() = kind.equals("SYSTEM", ignoreCase = true)
}

data class ChatPedidoPorDto(
    val id: Long = 0L,
    val nombre: String = "",
)

data class ChatMessagesResponse(
    val messages: List<ChatMessageDto> = emptyList(),
    val hasMore: Boolean = false,
)

data class ChatPinsResponse(
    val messages: List<ChatMessageDto> = emptyList(),
)

data class ChatMentionDto(
    val kind: String = "",
    val id: Long = 0L,
    val label: String = "",
    val subtitle: String = "",
    val href: String? = null,
)

data class ChatUploadResponse(
    val url: String = "",
    val name: String = "",
    val mime: String? = null,
    val size: Long? = null,
    /** API v2: lo que se mandó en `duracionMs` si el archivo es audio; `null` si no vino o no es audio. */
    val duracionMs: Long? = null,
)

data class PostChatMessageBody(
    val body: String,
    val parentId: Long? = null,
    val attachmentUrl: String? = null,
    val attachmentName: String? = null,
    /** API v2: duración de la nota de voz (1 a 3 600 000 ms). Se guarda solo si el adjunto es audio. */
    val duracionMs: Long? = null,
    /** Carril de la sala del cliente. Una respuesta hereda el de su padre en la API. */
    val audienciaId: Long? = null,
    /** Quien escribe ya vio el aviso del guardia y lo manda así (solo `true` o ausente). */
    val confirmarGuardia: Boolean? = null,
)

/** Un carril de la sala del cliente (`GET chat/channels/:id/audiencias`). */
data class ChatCarrilDto(
    val id: Long = 0L,
    val tipo: String = "",
    val clave: String = "",
    val nombre: String = "",
    /** Lo ve el cliente. */
    val externa: Boolean = false,
    val miembros: Int = 0,
)

data class ChatGuardiaBody(val texto: String)

data class ChatMotivoGuardiaDto(
    val clave: String = "",
    val texto: String = "",
    val fragmento: String = "",
)

data class ChatGuardiaDto(val motivos: List<ChatMotivoGuardiaDto> = emptyList())

/** Pasar un mensaje a otro carril (`ui/chat/ChatPasarCarril.kt`): qué pasaría, sin escribir nada. */
data class ChatPropuestaPaseBody(val audienciaId: Long)

data class ChatPropuestaPaseDto(
    /** «mueve» (entre carriles del equipo) o «copia» (hacia uno que ve el cliente, o de algo que escribió el cliente). */
    val modo: String = "",
    /** «ia», «original» o «interno» (la IA no vio nada que decirle al cliente). */
    val via: String = "",
    val texto: String = "",
    val original: String = "",
    val adjunto: String? = null,
    val motivos: List<ChatMotivoGuardiaDto> = emptyList(),
)

data class ChatPaseBody(
    val audienciaId: Long,
    val texto: String? = null,
    val conAdjunto: Boolean? = null,
    val confirmarGuardia: Boolean? = null,
)

data class ChatPaseDto(val modo: String = "", val mensaje: ChatMessageDto? = null)

data class PostChatReactionBody(
    val emoji: String,
)

data class PatchChatMessageBody(
    val body: String,
)

data class ChatColleagueDto(
    val id: Long = 0L,
    val nombre: String = "",
    val email: String = "",
)

data class CreateChatChannelBody(
    val name: String,
    val kind: String? = null,
    val topic: String? = null,
    val description: String? = null,
)

data class UpdateChatTopicBody(
    val topic: String,
)

data class AddChatMemberBody(
    val userId: Long,
)

data class OpenChatDmBody(
    val userId: Long,
)

// ── Ficha de canal, silencio, salida y búsqueda ─────────────────────────────
// Cuatro endpoints que la consola web consumía y ninguna de las dos apps:
// `chat/channels/:id`, `chat/channels/:id/mute`, `chat/channels/:id/leave` y
// `chat/search`. Los tres primeros son ajustes que se hacen justo cuando el
// teléfono vibra por décima vez; el cuarto es cómo se encuentra el mensaje con
// el dato que hace falta estando en la calle.

data class ChatChannelMemberDto(
    val id: Long = 0L,
    val nombre: String = "",
    val email: String = "",
    val avatarUrl: String? = null,
    val puesto: String? = null,
    val role: String = "",
    val lastReadAt: String? = null,
    /** Quien pregunta puede quitar a esta persona del grupo (lo decide la API). */
    val sePuedeQuitar: Boolean = false,
)

/**
 * `GET chat/channels/:id`.
 *
 * `supervised` y `readOnly` no son adorno: el servidor rechaza silenciar una
 * conversación supervisada (un jefe mirando el DM de sus reportes) con 403, así
 * que la app tiene que apagar el interruptor antes de intentarlo.
 */
data class ChatChannelDetailDto(
    val id: Long = 0L,
    val kind: String = "",
    val slug: String? = null,
    val name: String = "",
    val topic: String? = null,
    val description: String? = null,
    val lastMessageAt: String? = null,
    val memberCount: Int = 0,
    val supervised: Boolean = false,
    val readOnly: Boolean = false,
    val muted: Boolean = false,
    val mutedUntil: String? = null,
    val members: List<ChatChannelMemberDto> = emptyList(),
    /** Hay un cliente en la conversación: no se ofrece llamar (18-12-2026). Nulo con un API anterior. */
    val conCliente: Boolean? = null,
    val fotoUrl: String? = null,
    val icono: String? = null,
    val iconoColor: String? = null,
    /** Quien pregunta puede agregar gente. Nulo con un API anterior. */
    val puedeAgregar: Boolean? = null,
)

data class SetChatMutedBody(
    val muted: Boolean,
)

/** Canal al que pertenece un resultado de búsqueda. */
data class ChatSearchChannelDto(
    val id: Long = 0L,
    val name: String = "",
    val kind: String = "",
    val slug: String? = null,
)

/**
 * Mensaje encontrado. Es el mismo cuerpo que `ChatMessageDto` más el canal,
 * porque una búsqueda global cruza canales y sin decir cuál el resultado no
 * sirve de nada.
 */
data class ChatSearchHitDto(
    val id: Long = 0L,
    val channelId: Long = 0L,
    val authorId: Long = 0L,
    val parentId: Long? = null,
    val body: String = "",
    val attachmentUrl: String? = null,
    val attachmentName: String? = null,
    val createdAt: String = "",
    val author: ChatAuthorDto? = null,
    val channel: ChatSearchChannelDto? = null,
    val duracionMs: Long? = null,
)

data class ChatSearchResponse(
    val messages: List<ChatSearchHitDto> = emptyList(),
)

// ── Ligas y asistente (paridad con la web, 29-10-2026) ──────────────────────
// `POST chat/ligas` arma las tarjetas de las ligas de los mensajes con los
// permisos de quien las ve; `POST chat/asistente` contesta solo a quien pregunta
// en #general (nada se publica en el canal).

data class ChatLigasBody(
    /** Rutas `/erp/…` de las ligas o `folio:AN-0031`; el API atiende 40 por llamada. */
    val refs: List<String>,
)

data class ChatLigaMontoDto(
    val total: Double = 0.0,
    val moneda: String? = null,
)

/** `TarjetaLiga` del API (`apps/api/src/chat/ligas/ligas.ts`), ya filtrada por permisos. */
data class ChatTarjetaLigaDto(
    val ref: String = "",
    val tipo: String = "",
    /** `false`: sin permiso o ya no existe; solo trae el título genérico y [motivo]. */
    val acceso: Boolean = false,
    val folio: String? = null,
    val titulo: String = "",
    val estado: String? = null,
    val detalle: List<String> = emptyList(),
    val monto: ChatLigaMontoDto? = null,
    val href: String = "",
    /** «Sin acceso», «No se encontró». */
    val motivo: String? = null,
)

data class ChatAsistenteBody(
    /** El mensaje tal cual, con la mención al asistente (en el chat privado, la pregunta). */
    val texto: String,
    /** El canal de la mención. No viaja en el chat privado (un `null` no se manda). */
    val channelId: Long? = null,
    /**
     * `"privado"`: el chat privado del asistente (se guarda, solo lo ve esa persona). `"grupo"`: una mención en
     * `channelId` que puede publicarse ahí. Sin él (API anterior): respuesta privada, sin guardar, solo en #general.
     */
    val modo: String? = null,
)

/** «Asígnale a…» (solo CEO): se crea solo al tocar «Crear», con `POST activities`. */
data class ChatPropuestaAsistenteDto(
    val resumen: String = "",
    val titulo: String = "",
    val responsable: String? = null,
    val cuando: String? = null,
    val faltantes: List<String> = emptyList(),
    val avisos: List<String> = emptyList(),
    /** Cuerpo listo para `POST activities`; se reenvía tal cual. */
    val payload: Map<String, Any?> = emptyMap(),
)

data class ChatAccionAsistenteDto(
    val tipo: String = "",
    val propuestas: List<ChatPropuestaAsistenteDto> = emptyList(),
)

data class ChatRespuestaAsistenteDto(
    val intencion: String = "",
    /** `codigo`: reglas y base de datos; `ia`: Claude por la puerta. */
    val fuente: String = "codigo",
    /** Markdown del chat: sus ligas `[…](/erp/…)` se pintan como tarjetas. */
    val texto: String = "",
    val sugerencias: List<String> = emptyList(),
    val accion: ChatAccionAsistenteDto? = null,
    // ── Solo vienen cuando se pregunta con `modo` (chat privado y grupos, 16-12-2026) ──
    /** Id de la respuesta en la conversación privada (`null` si no se guardó). */
    val id: Long? = null,
    /** En un grupo: la respuesta se publicó en el canal (viene en `mensaje`). */
    val publicado: Boolean = false,
    /** Solo la ve quien preguntó. */
    val privado: Boolean = false,
    /** Por qué no se publicó en el grupo, para pintarlo junto a la respuesta. */
    val aviso: String? = null,
    /** El mensaje publicado en el grupo, igual que llega por el socket. */
    val mensaje: ChatMessageDto? = null,
    /** A quién preguntarle cuando el asistente no tiene el dato (abre un mensaje directo). */
    val contacto: ChatContactoAsistenteDto? = null,
    /** De dónde salió una respuesta de la IA: `plataforma`, `empresa`, `oficio` o `datos`. */
    val base: String? = null,
)

data class ChatContactoAsistenteDto(
    val id: Long = 0L,
    val nombre: String = "",
    /** `jefe` o `rh`. */
    val motivo: String = "",
)

data class ChatEstadoAsistenteDto(
    val disponible: Boolean = false,
    val ia: Boolean = false,
    /** El chat privado está encendido. `null`: API anterior (no lo conoce). */
    val privado: Boolean? = null,
    /** `@asistente` en los canales está encendido. `null`: API anterior. */
    val grupos: Boolean? = null,
    /** Preguntas abiertas (las que van a la IA) por persona y día, y las que le quedan hoy. */
    val tope: Int = 0,
    val restantes: Int = 0,
    /** Preguntas de un toque según lo que hace quien entra (18-12-2026). `null`: API anterior. */
    val paraEmpezar: List<String>? = null,
    /** Saludo de la conversación vacía según su perfil. `null`: API anterior. */
    val bienvenida: String? = null,
)

/** Un renglón guardado de la conversación privada con el asistente (`GET chat/asistente/conversacion`). */
data class ChatMensajeAsistenteDto(
    val id: Long = 0L,
    /** `persona` o `asistente`. */
    val rol: String = "",
    val texto: String = "",
    val fuente: String? = null,
    val intencion: String? = null,
    /** Se preguntó arrobando al asistente en este canal y se contestó en privado. */
    val canalId: Long? = null,
    val createdAt: String = "",
)

data class ChatConversacionAsistenteDto(
    /** Del más viejo al más nuevo. */
    val mensajes: List<ChatMensajeAsistenteDto> = emptyList(),
    val hayMas: Boolean = false,
)

data class ChatBorradoAsistenteDto(val borrados: Int = 0)

// ── Mesa de clientes (`chat/mesa-clientes`, ver `ui/chat/ChatMesa.kt`) ───────

data class MesaPersonaDto(
    val id: Long = 0L,
    val nombre: String? = null,
    val puesto: String? = null,
    /** Gerencia está en todos los hilos y no se puede quitar. */
    val gerencia: Boolean = false,
)

data class MesaUltimoDto(
    val texto: String = "",
    val cuando: String = "",
    val de: String? = null,
)

/** El hilo de un prospecto: lo ven gerencia y quien gerencia agregue. */
data class MesaHiloDto(
    val leadId: Long = 0L,
    val audienciaId: Long = 0L,
    val nombre: String = "",
    /** Ya viene legible («222 123 4567»). */
    val telefono: String? = null,
    val correo: String? = null,
    /** Liga `wa.me` con el saludo escrito; `null` si el teléfono no sirve para WhatsApp. */
    val whatsapp: String? = null,
    val estado: String? = null,
    val creado: String? = null,
    val personas: List<MesaPersonaDto> = emptyList(),
    val ultimo: MesaUltimoDto? = null,
)

data class MesaListaDto(
    val canalId: Long? = null,
    /** Quien pregunta lleva la mesa (gerencia): puede meter y sacar gente de un hilo. */
    val lleva: Boolean = false,
    val hilos: List<MesaHiloDto> = emptyList(),
)

data class MesaAutorDto(
    val id: Long? = null,
    val nombre: String? = null,
    val avatarUrl: String? = null,
)

data class MesaMensajeDto(
    val id: Long = 0L,
    val texto: String = "",
    val cuando: String = "",
    /** La ficha que deja el asistente cuando llega el prospecto. */
    val asistente: Boolean = false,
    val autor: MesaAutorDto = MesaAutorDto(),
)

data class MesaMensajesDto(val mensajes: List<MesaMensajeDto> = emptyList())

data class MesaPersonalDto(
    val id: Long = 0L,
    val nombre: String? = null,
    val puesto: String? = null,
)

data class MesaNotaBody(val texto: String)

data class MesaPersonaBody(val userId: Long)

data class MesaOkDto(val ok: Boolean = false)

data class ChatActividadCreadaDto(
    val id: Long = 0L,
    val anNumber: String? = null,
    /** La cola sin conexión contesta `{queued:true}`: se creará al volver la señal. */
    val queued: Boolean = false,
)

/** A quién se puede arrobar en una conversación (`GET chat/channels/:id/mencionables`). */
data class ChatMencionableDto(
    val id: Long = 0L,
    val nombre: String = "",
    val puesto: String? = null,
    val avatarUrl: String? = null,
    /** `false`: canal abierto donde esa persona todavía no ha entrado. */
    val enGrupo: Boolean = true,
)

data class ChatLinkDto(val texto: String = "", val href: String = "")

data class ChatCompartidoItemDto(
    val id: Long = 0L,
    val parentId: Long? = null,
    val createdAt: String = "",
    val autor: String = "",
    /** `foto`, `video`, `archivo` o `link`. */
    val clase: String? = null,
    val url: String? = null,
    val nombre: String? = null,
    val links: List<ChatLinkDto> = emptyList(),
)

data class ChatConteosCompartidoDto(val fotos: Int = 0, val links: Int = 0, val archivos: Int = 0) {
    val total: Int get() = fotos + links + archivos
}

/** `GET chat/channels/:id/compartido?tipo=fotos|links|archivos`, del más nuevo al más viejo. */
data class ChatCompartidoDto(
    val conteos: ChatConteosCompartidoDto = ChatConteosCompartidoDto(),
    val hasMore: Boolean = false,
    val items: List<ChatCompartidoItemDto> = emptyList(),
)

data class ChatLectorDto(
    val id: Long = 0L,
    val nombre: String = "",
    val avatarUrl: String? = null,
    val readAt: String? = null,
    /** Ya le llegó al teléfono, aunque no lo haya abierto. */
    val delivered: Boolean = false,
)

/** `GET chat/messages/:id/reads`: solo para quien escribió el mensaje. */
data class ChatLecturasDto(
    val messageId: Long = 0L,
    val seen: List<ChatLectorDto> = emptyList(),
    val pending: List<ChatLectorDto> = emptyList(),
)

/** Un sticker de mi colección. */
data class ChatStickerDto(val id: Long = 0, val url: String = "")

data class ChatStickersDto(val stickers: List<ChatStickerDto> = emptyList(), val tope: Int = 100)

interface ChatApi {
    @GET("chat/channels")
    suspend fun listChannels(): List<ChatChannelDto>

    @POST("chat/channels")
    suspend fun createChannel(@Body body: CreateChatChannelBody): ChatChannelDto

    @PATCH("chat/channels/{id}/foto")
    suspend fun ponerFotoCanal(
        @Path("id") channelId: Long,
        @Body body: FotoCanalBody,
    ): ChatChannelDetailDto

    @PATCH("chat/channels/{id}/topic")
    suspend fun updateTopic(
        @Path("id") channelId: Long,
        @Body body: UpdateChatTopicBody,
    ): ChatChannelDto

    @POST("chat/channels/{id}/members")
    suspend fun addMember(
        @Path("id") channelId: Long,
        @Body body: AddChatMemberBody,
    ): ChatChannelDetailDto

    @DELETE("chat/channels/{id}/members/{userId}")
    suspend fun quitarMiembro(@Path("id") channelId: Long, @Path("userId") userId: Long): ChatChannelDetailDto

    @GET("chat/channels/{id}/mencionables")
    suspend fun mencionables(@Path("id") channelId: Long): List<ChatMencionableDto>

    @GET("chat/channels/{id}/compartido")
    suspend fun compartido(
        @Path("id") channelId: Long,
        @Query("tipo") tipo: String,
        @Query("beforeId") beforeId: Long? = null,
    ): ChatCompartidoDto

    /** Los mensajes donde me arrobaron, con su conversación. */
    @GET("chat/mis-menciones")
    suspend fun misMenciones(@Query("beforeId") beforeId: Long? = null): ChatSearchResponse

    @GET("chat/messages/{id}/reads")
    suspend fun lecturas(@Path("id") messageId: Long): ChatLecturasDto

    @GET("chat/colleagues")
    suspend fun listColleagues(@Query("q") query: String? = null): List<ChatColleagueDto>

    @POST("chat/dm")
    suspend fun openDm(@Body body: OpenChatDmBody): ChatChannelDto

    /**
     * `aroundId` pide la ventana centrada en ese mensaje (el servidor devuelve
     * los anteriores y los posteriores), así un enlace `?channel&msg` abre un
     * mensaje viejo sin depender de que caiga en los últimos 50.
     */
    @GET("chat/channels/{id}/messages")
    suspend fun listMessages(
        @Path("id") channelId: Long,
        @Query("limit") limit: Int? = 50,
        @Query("parentId") parentId: Long? = null,
        @Query("beforeId") beforeId: Long? = null,
        @Query("aroundId") aroundId: Long? = null,
    ): ChatMessagesResponse

    @GET("chat/channels/{id}/pins")
    suspend fun listPins(@Path("id") channelId: Long): ChatPinsResponse

    @GET("chat/mentions")
    suspend fun listMentions(
        @Query("q") query: String? = null,
        @Query("kind") kind: String? = null,
    ): List<ChatMentionDto>

    @PATCH("chat/channels/{id}/read")
    suspend fun markRead(@Path("id") channelId: Long): okhttp3.ResponseBody

    /** «Ya lo tengo» (dos palomitas grises en el teléfono del autor). */
    @POST("chat/channels/{id}/delivered")
    suspend fun markDelivered(@Path("id") channelId: Long, @Body body: ChatMessageIdsBody): okhttp3.ResponseBody

    /** «Ya lo vi» (palomitas de leído en el teléfono del autor). */
    @POST("chat/channels/{id}/reads")
    suspend fun markSeen(@Path("id") channelId: Long, @Body body: ChatMessageIdsBody): okhttp3.ResponseBody

    @POST("chat/channels/{id}/messages")
    suspend fun postMessage(
        @Path("id") channelId: Long,
        @Body body: PostChatMessageBody,
    ): ChatMessageDto

    /** Carriles de la sala del cliente que la persona ve (dirección: todos). */
    @GET("chat/channels/{id}/audiencias")
    suspend fun audiencias(@Path("id") channelId: Long): List<ChatCarrilDto>

    /** Qué detendría el guardia en este texto antes de mandárselo al cliente. Solo revisa, no envía. */
    @POST("chat/guardia-cliente")
    suspend fun guardiaCliente(@Body body: ChatGuardiaBody): ChatGuardiaDto

    /** `duracion` es el campo de texto opcional `duracionMs` (ver `ChatRepository.parteDeDuracion`); sin él (null) no viaja nada. */
    @Multipart
    @POST("chat/upload")
    suspend fun uploadAttachment(@Part file: MultipartBody.Part, @Part duracion: MultipartBody.Part? = null): ChatUploadResponse

    /** Mensaje de video: [medio] es el campo de texto `medio` = «video»; el servidor lo guarda en su carpeta. */
    @Multipart
    @POST("chat/upload")
    suspend fun subirVideo(@Part file: MultipartBody.Part, @Part medio: MultipartBody.Part, @Part duracion: MultipartBody.Part?): ChatUploadResponse

    @GET("chat/stickers")
    suspend fun stickers(): ChatStickersDto

    @Multipart
    @POST("chat/stickers")
    suspend fun crearSticker(@Part file: MultipartBody.Part, @Part forma: MultipartBody.Part): ChatStickerDto

    @POST("chat/messages/{id}/sticker")
    suspend fun guardarSticker(@Path("id") messageId: Long): ChatStickerDto

    @DELETE("chat/stickers/{id}")
    suspend fun quitarSticker(@Path("id") id: Long): okhttp3.ResponseBody

    @POST("chat/messages/{id}/reactions")
    suspend fun toggleReaction(
        @Path("id") messageId: Long,
        @Body body: PostChatReactionBody,
    ): ChatMessageDto

    @PATCH("chat/messages/{id}")
    suspend fun editMessage(
        @Path("id") messageId: Long,
        @Body body: PatchChatMessageBody,
    ): ChatMessageDto

    @POST("chat/messages/{id}/carril/propuesta")
    suspend fun proponerPase(@Path("id") messageId: Long, @Body body: ChatPropuestaPaseBody): ChatPropuestaPaseDto

    @POST("chat/messages/{id}/carril")
    suspend fun pasarDeCarril(@Path("id") messageId: Long, @Body body: ChatPaseBody): ChatPaseDto

    @POST("chat/messages/{id}/pin")
    suspend fun pinMessage(@Path("id") messageId: Long): ChatMessageDto

    /**
     * Elimina un mensaje: el usuario 1 (CEO) cualquiera; el resto solo el suyo durante 24 h, nunca una respuesta del asistente ni un
     * mensaje del cliente del portal (403 con el motivo). Ver `ChatMensajeRules.puedeEliminar`. Lo demás llega por `chat:message-deleted`.
     */
    @DELETE("chat/messages/{id}")
    suspend fun deleteMessage(@Path("id") messageId: Long): okhttp3.ResponseBody

    /** Ficha del canal: miembros, silencio y si la vista es supervisada. */
    @GET("chat/channels/{id}")
    suspend fun getChannel(@Path("id") channelId: Long): ChatChannelDetailDto

    /** Silencia o reactiva el canal para el usuario actual. */
    @PATCH("chat/channels/{id}/mute")
    suspend fun setChannelMuted(
        @Path("id") channelId: Long,
        @Body body: SetChatMutedBody,
    ): ChatChannelDetailDto

    /**
     * Salir del canal. El servidor lo prohíbe en DM y en `general`/`anuncios`;
     * la app no ofrece el gesto en esos casos para no provocar un 400.
     */
    @DELETE("chat/channels/{id}/leave")
    suspend fun leaveChannel(@Path("id") channelId: Long): okhttp3.ResponseBody

    /** Búsqueda de mensajes; sin `channelId` cruza todos los canales visibles. */
    @GET("chat/search")
    suspend fun searchMessages(
        @Query("q") query: String,
        @Query("channelId") channelId: Long? = null,
    ): ChatSearchResponse

    /** Tarjetas de las ligas: un mapa `ref → tarjeta` (las que no reconoce no vienen). */
    @POST("chat/ligas")
    suspend fun resolveLigas(@Body body: ChatLigasBody): Map<String, ChatTarjetaLigaDto>

    /** Pregunta al asistente de #general. No publica nada en el canal. */
    @POST("chat/asistente")
    suspend fun askAsistente(@Body body: ChatAsistenteBody): ChatRespuestaAsistenteDto

    @GET("chat/asistente/estado")
    suspend fun asistenteEstado(): ChatEstadoAsistenteDto

    /** La conversación privada, del mensaje más viejo al más nuevo. `antesDe`: id del más viejo ya cargado. */
    @GET("chat/asistente/conversacion")
    suspend fun asistenteConversacion(@Query("antesDe") antesDe: Long? = null): ChatConversacionAsistenteDto

    /** «Borrar conversación»: borra de verdad lo que la persona le ha preguntado y lo que le contestó. */
    @DELETE("chat/asistente/conversacion")
    suspend fun borrarConversacionAsistente(): ChatBorradoAsistenteDto

    // ── Mesa de clientes: un hilo privado por prospecto dentro del canal «Prospectos» ──

    @GET("chat/mesa-clientes")
    suspend fun mesaClientes(): MesaListaDto

    @GET("chat/mesa-clientes/{leadId}/mensajes")
    suspend fun mesaMensajes(@Path("leadId") leadId: Long): MesaMensajesDto

    @POST("chat/mesa-clientes/{leadId}/mensajes")
    suspend fun mesaEscribir(@Path("leadId") leadId: Long, @Body body: MesaNotaBody): MesaMensajeDto

    /** A quién puede agregar gerencia a un hilo. */
    @GET("chat/mesa-clientes/personal")
    suspend fun mesaPersonal(): List<MesaPersonalDto>

    @POST("chat/mesa-clientes/{leadId}/personas")
    suspend fun mesaAgregar(@Path("leadId") leadId: Long, @Body body: MesaPersonaBody): MesaOkDto

    @DELETE("chat/mesa-clientes/{leadId}/personas/{userId}")
    suspend fun mesaQuitar(@Path("leadId") leadId: Long, @Path("userId") userId: Long): MesaOkDto

    /** Crea la actividad de una propuesta del asistente con el cuerpo que trajo (`POST activities`). */
    @POST("activities")
    suspend fun createProposedActivity(
        @Body payload: Map<String, @JvmSuppressWildcards Any?>,
    ): ChatActividadCreadaDto
}
