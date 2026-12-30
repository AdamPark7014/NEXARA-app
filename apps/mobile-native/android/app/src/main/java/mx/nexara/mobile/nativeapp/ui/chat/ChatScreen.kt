package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EmojiEmotions
import androidx.compose.material.icons.filled.Mic
import androidx.compose.ui.semantics.heading
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.runtime.produceState
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material.icons.outlined.MarkChatRead
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.foundation.layout.defaultMinSize
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionCabecera
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxNadaAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import android.app.Application
import android.content.Context
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import mx.nexara.mobile.nativeapp.ui.console.activities.PersonAvatar
import mx.nexara.mobile.nativeapp.ui.console.util.copiarAlPortapapeles
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.outlined.Tag
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextFieldDefaults
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.TopAppBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.material.icons.outlined.Info
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import mx.nexara.mobile.nativeapp.access.DeepLinkParser
import mx.nexara.mobile.nativeapp.data.api.ChatPropuestaAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.ChatTarjetaLigaDto
import mx.nexara.mobile.nativeapp.data.SessionStore
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.navigation.PendingDeepLink
import mx.nexara.mobile.nativeapp.push.ActiveConversation
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDetailDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelMemberDto
import mx.nexara.mobile.nativeapp.data.api.ChatLecturasDto
import mx.nexara.mobile.nativeapp.data.api.ChatMencionableDto
import mx.nexara.mobile.nativeapp.ui.persona.LocalAbrirPersona
import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ChatPaseBody
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatColleagueDto
import mx.nexara.mobile.nativeapp.data.api.ChatMentionDto
import mx.nexara.mobile.nativeapp.data.api.ChatReactionDto
import mx.nexara.mobile.nativeapp.data.api.ChatReactionUserDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.data.api.resolveProtectedUploadUrl
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.chat.ChatFavoritesStore
import mx.nexara.mobile.nativeapp.data.chat.ChatRepository
import mx.nexara.mobile.nativeapp.data.realtime.ChatTypingEvent
import mx.nexara.mobile.nativeapp.data.realtime.ChatChannelUpdatedEvent
import mx.nexara.mobile.nativeapp.data.realtime.ChatMembersChangedEvent
import mx.nexara.mobile.nativeapp.data.realtime.ChatMessageDeletedEvent
import mx.nexara.mobile.nativeapp.data.realtime.RealtimeBus
import mx.nexara.mobile.nativeapp.ui.common.PdfViewerScreen
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCoreTopAppBarColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTactil
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIcons
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl
import mx.nexara.mobile.nativeapp.ui.util.openFile
import java.io.File
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val chatZone: ZoneId = NxFormat.ZONA_MEXICO
private val chatTimeFmt: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
private val chatDayFmt: DateTimeFormatter =
    DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", Locale.forLanguageTag("es-MX"))
private val ligaSueltaRegex = Regex("""https?://\S+""")
private val chatEntityLinkRegex = Regex("""\[([^\]\n]+)\]\(([^)]+)\)""")

/** Espera para juntar en una sola petición las tarjetas que piden la carga, el sondeo y el socket. */
private const val LIGAS_LOTE_MS = 60L

/** Una ref que falló se vuelve a pedir pasado este tiempo (no en cada sondeo de 3 s). */
private const val LIGAS_REINTENTO_MS = 30_000L

/** Lo que se espera al asistente: el API corta la IA a los ~16 s (la web espera 25 s). */
private const val ASISTENTE_ESPERA_MS = 25_000L

private enum class EntityMentionTarget { Main, Thread }

/** Qué parte del Chat pinta [ChatScreen]: todo en el teléfono; en tableta acostada, un panel cada vez. */
enum class ChatPanel { TODO, LISTA, CONVERSACION }


/**
 * Token que deja el selector «Ligar»: `[@Nombre](user:3)` para una persona (el API avisa a quien se
 * menciona) y `[etiqueta](/erp/…)` para todo lo demás, con la ruta que trae `chat/mentions`.
 */
internal fun formatEntityMentionToken(entity: ChatMentionDto): String {
    val cleanLabel = entity.label.replace(Regex("""[\[\]\(\)]"""), "").replace(Regex("""\s+"""), " ").trim()
    if (entity.kind.uppercase() == "USER") {
        val nombre = cleanLabel.removePrefix("@").ifBlank { "alguien" }
        return "[@$nombre](user:${entity.id})"
    }
    val href = entity.href?.takeIf { it.isNotBlank() }
        ?: when (entity.kind.uppercase()) {
            "ACTIVITY" -> "/ops/activities/${entity.id}"
            "EVIDENCE" -> "/ops/activities/${entity.id}/evidences"
            else -> "/"
        }
    return "[${cleanLabel.ifBlank { "enlace" }}]($href)"
}

private fun buildChatMessageAnnotatedString(
    text: String,
    primaryColor: Color,
    linkColor: Color,
    mentionColor: Color,
    onOpen: (String) -> Unit,
): AnnotatedString = buildAnnotatedString {
    var last = 0
    val tocable = { href: String, estilo: SpanStyle, texto: String ->
        withLink(LinkAnnotation.Clickable(href, TextLinkStyles(estilo)) { onOpen(href) }) { append(texto) }
    }
    // Un link pegado tal cual también se abre: en un chat, lo subrayado se toca.
    val llano = { tramo: String ->
        var desde = 0
        ligaSueltaRegex.findAll(tramo).forEach { m ->
            val url = m.value.trimEnd('.', ',', ';', ':', ')', '!', '?')
            withStyle(SpanStyle(color = primaryColor)) { append(tramo.substring(desde, m.range.first)) }
            tocable(url, SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline), url)
            desde = m.range.first + url.length
        }
        withStyle(SpanStyle(color = primaryColor)) { append(tramo.substring(desde)) }
    }
    chatEntityLinkRegex.findAll(text).forEach { match ->
        val start = match.range.first
        if (start > last) llano(text.substring(last, start))
        val label = match.groupValues[1]
        val href = match.groupValues[2]
        val persona = ChatArroba.idDePersona(href)
        when {
            // Nexi no es una persona: su nombre se destaca, pero no tiene ficha.
            href.startsWith("user:") && persona == null -> withStyle(SpanStyle(color = mentionColor, fontWeight = FontWeight.SemiBold)) { append(label) }
            persona != null -> tocable(href, SpanStyle(color = mentionColor, fontWeight = FontWeight.SemiBold), label)
            else -> tocable(href, SpanStyle(color = linkColor, fontWeight = FontWeight.Medium, textDecoration = TextDecoration.Underline), label)
        }
        last = match.range.last + 1
    }
    if (last < text.length) llano(text.substring(last))
}

/**
 * Abre una liga del chat (texto o tarjeta). Cada una va a lo más cercano que tenga la app
 * ([ChatLigas.destino]): su ficha, su sección o, si la app no tiene esa pantalla (facturas, la
 * asistencia de otra persona), la misma ruta en la web del panel. Una persona abre su ficha y una página de fuera,
 * el navegador.
 */
private fun openChatEntityLink(context: Context, href: String, currentUserId: Long, onPersona: ((Long) -> Unit)?) {
    val clean = href.trim()
    when {
        clean.isEmpty() -> return
        clean.startsWith("user:") -> ChatArroba.idDePersona(clean)?.let { onPersona?.invoke(it) }
        clean.startsWith("http://") || clean.startsWith("https://") -> openExternalUrl(context, clean)
        clean.startsWith("nexara://") -> DeepLinkParser.parse(Uri.parse(clean))?.let(PendingDeepLink::publish)
        else -> when (val destino = ChatLigas.destino(clean, currentUserId)) {
            is DestinoLiga.EnApp -> PendingDeepLink.publish(destino.destino)
            is DestinoLiga.EnWeb -> openExternalUrl(context, destino.url)
            null -> Unit
        }
    }
}

private sealed class ChatListItem {
    data class DateDivider(val dayKey: String, val label: String) : ChatListItem()
    data object UnreadDivider : ChatListItem()
    data class Message(val msg: ChatMessageDto) : ChatListItem()
}

private fun parseChatInstant(iso: String): Instant? {
    return runCatching { Instant.parse(iso) }.getOrNull()
        ?: runCatching {
            LocalDateTime.parse(iso.take(19), DateTimeFormatter.ISO_LOCAL_DATE_TIME)
                .atZone(chatZone)
                .toInstant()
        }.getOrNull()
}

internal fun chatDayKey(iso: String): String {
    val instant = parseChatInstant(iso) ?: return iso.take(10)
    return instant.atZone(chatZone).toLocalDate().toString()
}

internal fun chatDayLabel(iso: String): String {
    val instant = parseChatInstant(iso) ?: return iso.take(10)
    return ChatFormato.etiquetaDia(instant)
}

internal fun formatMessageTime(iso: String): String {
    val instant = parseChatInstant(iso) ?: return iso.take(16)
    return chatTimeFmt.withZone(chatZone).format(instant)
}

/** Hora de la fila: «19:24» hoy, «Ayer», «5 oct» (y «5 oct 2025» de otro año). Nunca «05/10». */
internal fun formatChannelTime(iso: String): String {
    val instant = parseChatInstant(iso) ?: return ""
    return ChatFormato.fila(instant)
}

/**
 * Texto legible de un mensaje para listas y avisos: `[@Nombre](user:2)` → `@Nombre`,
 * `[etiqueta](/ruta)` → `etiqueta`, sin emojis de mensajes viejos.
 */
internal fun readableChatText(body: String): String = body
    .replace(Regex("""\[@?([^\]\n]+)\]\(user:\d+\)"""), "@$1")
    .replace(chatEntityLinkRegex, "$1")
    .replace(Regex("""[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]\x{FE0F}?\s?"""), "")
    .trim()

/**
 * Texto del preview y si es un adjunto (para anteponerle el ícono de clip). Una ubicación se lee «Ubicación compartida» y un reenvío
 * «↪ …» (ver `ChatVistaPrevia`: el servidor ya le quitó los emojis y juntó los renglones).
 */
internal fun formatLastMessagePreview(preview: String?): Pair<String, Boolean>? {
    val raw = preview
        ?.let(ChatVistaPrevia::preparar)
        ?.let(::readableChatText)
        ?.replace(Regex("\\s+"), " ")
        ?.trim()
        ?.takeIf { it.isNotBlank() }
        ?: return null
    if (raw.startsWith("Archivo:", ignoreCase = true)) {
        val nombre = raw.removePrefix("Archivo:").trim()
        // Una nota de voz se lee «Nota de voz», no «nota-de-voz-1733….m4a».
        ChatMedios.etiqueta(nombre)?.let { return it to false }
        return (if (NotaDeVozRules.esNotaDeVoz(nombre)) textoDeNota(nombre) else nombre) to true
    }
    // En un canal la vista previa trae al autor delante: «Mariana: Archivo: nota-de-voz-…».
    val adjunto = raw.indexOf("archivo: ", ignoreCase = true)
    if (adjunto >= 0) {
        val nombre = raw.substring(adjunto + "archivo: ".length).trim()
        ChatMedios.etiqueta(nombre)?.let { return raw.substring(0, adjunto) + it to false }
        if (NotaDeVozRules.esNotaDeVoz(nombre)) return textoDeNota(nombre) to true
    }
    val normalized = if (raw.length > 72) "${raw.take(72).trimEnd()}…" else raw
    return normalized to false
}

/** «Nota de voz · 0:12», o «Nota de voz» si el nombre no dice cuánto dura. */
private fun textoDeNota(nombre: String): String =
    NotaDeVozRules.duracionDeNombre(nombre)?.let { "Nota de voz · ${NotaDeVozRules.reloj(it)}" } ?: "Nota de voz"

private fun buildChatListItems(
    messages: List<ChatMessageDto>,
    currentUserId: Long,
    unreadBoundaryAt: String?,
): List<ChatListItem> {
    if (messages.isEmpty()) return emptyList()
    val result = mutableListOf<ChatListItem>()
    var lastDay: String? = null
    var dividerShown = false
    val boundaryTs = unreadBoundaryAt?.let { parseChatInstant(it)?.toEpochMilli() }
    for (msg in messages) {
        val day = chatDayKey(msg.createdAt)
        if (day != lastDay) {
            result.add(ChatListItem.DateDivider(dayKey = day, label = chatDayLabel(msg.createdAt)))
            lastDay = day
        }
        val ts = parseChatInstant(msg.createdAt)?.toEpochMilli()
        val showUnreadDivider = boundaryTs != null &&
            !dividerShown &&
            ts != null &&
            ts > boundaryTs &&
            msg.authorId != currentUserId
        if (showUnreadDivider) {
            result.add(ChatListItem.UnreadDivider)
            dividerShown = true
        }
        result.add(ChatListItem.Message(msg))
    }
    return result
}

data class ChatTypingUser(
    val nombre: String,
    val at: Long,
)

/** Un mensaje al que llevar la lista en cuanto la conversación [channelId] termine de cargar. */
data class ChatSalto(val channelId: Long, val messageId: Long, /** La respuesta buscada vive en un hilo: además se abre. */ val abrirHilo: Boolean = false)

data class ChatUiState(
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val refreshingMessages: Boolean = false,
    val channels: List<ChatChannelDto> = emptyList(),
    val messages: List<ChatMessageDto> = emptyList(),
    val pinnedMessages: List<ChatMessageDto> = emptyList(),
    val unreadBoundaryAt: String? = null,
    /** «@ Menciones»: los mensajes donde me arrobaron. */
    val misMenciones: List<ChatSearchHitDto> = emptyList(),
    val mentionsLoading: Boolean = false,
    val mencionesError: String? = null,
    val showMentions: Boolean = false,
    val showEntityPicker: Boolean = false,
    val entityKind: String = "ACTIVITY",
    val entityMentions: List<ChatMentionDto> = emptyList(),
    val entityMentionsLoading: Boolean = false,
    val showPins: Boolean = false,
    val selectedChannel: ChatChannelDto? = null,
    val threadRoot: ChatMessageDto? = null,
    val threadReplies: List<ChatMessageDto> = emptyList(),
    val threadLoading: Boolean = false,
    val threadError: String? = null,
    val replyTo: ChatMessageDto? = null,
    val error: String? = null,
    val messagesError: String? = null,
    val sending: Boolean = false,
    val uploading: Boolean = false,
    val typingUsers: Map<Long, ChatTypingUser> = emptyMap(),
    val favoriteChannelIds: Set<Long> = emptySet(),
    val currentUserId: Long = 0L,
    val showCreateChannel: Boolean = false,
    val showDmPicker: Boolean = false,
    val showInviteMember: Boolean = false,
    val showEditTopic: Boolean = false,
    val editingMessage: ChatMessageDto? = null,
    val colleagues: List<ChatColleagueDto> = emptyList(),
    val colleaguesLoading: Boolean = false,
    val channelActionLoading: Boolean = false,
    val channelActionError: String? = null,
    // ── Ficha, silencio y búsqueda (traído de la web, 2026-09-08) ───────────
    /** Ficha del canal abierto; null mientras no se haya podido leer. */
    val channelDetail: ChatChannelDetailDto? = null,
    val showSearch: Boolean = false,
    val searchQuery: String = "",
    val searchResults: List<ChatSearchHitDto> = emptyList(),
    val searchLoading: Boolean = false,
    val searchError: String? = null,
    /** true = la búsqueda se limita al canal abierto. */
    val searchInChannel: Boolean = false,
    /**
     * Mensaje al que hay que saltar (`?channel&msg`): la lista se desplaza hasta
     * él una vez cargado. Se limpia al cambiar de canal.
     */
    val jumpTargetId: Long? = null,
    // ── Ligas y asistente (paridad web, 29-10-2026) ─────────────────────────
    /** Tarjetas de las ligas ya pedidas (`POST chat/ligas`), por ref; se piden en lote. */
    val ligaTarjetas: Map<String, ChatTarjetaLigaDto> = emptyMap(),
    /** Conversación con el asistente de #general: solo en este teléfono, nunca en el canal. */
    val asistenteTurnos: List<TurnoAsistente> = emptyList(),
    /** Propuestas de «asígnale a…» creadas, descartadas o en curso (clave [clavePropuesta]). */
    val asistentePropuestas: Map<String, CreacionPropuesta> = emptyMap(),
    /** Texto que vuelve al redactor porque el asistente no pudo contestar. */
    val draftRestore: String? = null,
    // ── Sala del cliente (16-12-2026, `ChatSala.kt`) ─────────────────────────
    /** Carriles de la sala que la persona ve; vacío fuera de una sala. */
    val carriles: List<ChatCarrilDto> = emptyList(),
    /** Carril elegido para leer; null = «Todo». */
    val carrilActivo: Long? = null,
    /** Leyendo «Todo»: a quién eligió mandar la persona; null = todavía no elige. */
    val destinoElegido: Long? = null,
    /** Se intentó enviar sin elegir a quién le llega. */
    val faltaDestino: Boolean = false,
    /** Envío detenido por el guardia, esperando «Enviar así» o «Corregir». */
    val guardiaPendiente: ChatGuardiaPendiente? = null,
    // ── Nexi: chat privado y grupos (16-12-2026, `ChatAsistente.kt`) ──
    /** Lo que el asistente tiene encendido y el cupo del día; null = aún no se sabe o el API es anterior. */
    val asistenteEstado: EstadoAsistente? = null,
    /** El chat privado «Nexi» está abierto (pantalla propia, `AsistentePrivado.kt`). */
    val asistenteAbierto: Boolean = false,
    /** Canales donde el asistente está contestando una mención (uno por cada pregunta en el aire). */
    val asistenteContestando: List<Long> = emptyList(),
    // ── Chat premium (20-12-2026, `ChatPremiumReglas.kt`) ───────────────────
    /** Mensaje que se está reenviando: la hoja «Reenviar a…» está abierta con él. */
    val reenviarMsg: ChatMessageDto? = null,
    /** Hoja «Pasar a otro carril» abierta (solo en salas). */
    val pase: ChatPaseEstado? = null,
    /** Conversación a la que ya se está mandando el reenvío (su fila muestra el avance). */
    val reenviandoA: Long? = null,
    val reenviarError: String? = null,
    /** Un aviso corto de lo que acaba de pasar («Reenviado a general»); la pantalla lo enseña una vez y lo consume. */
    val aviso: String? = null,
    /** Se está leyendo la ubicación para compartirla. */
    val obteniendoUbicacion: Boolean = false,
    /** Abrir un canal y llevar la lista a este mensaje (un resultado de búsqueda de otra conversación). */
    val salto: ChatSalto? = null,
    // ── Como WhatsApp (27-12-2026): info de la conversación, lo compartido, la @ y la info del mensaje ──
    val verInfo: Boolean = false,
    val verCompartido: Boolean = false,
    val compartido: ChatCompartidoEstado = ChatCompartidoEstado(),
    /** A quién se puede arrobar aquí; se lee al abrir la conversación para que la lista salga al instante. */
    val mencionables: List<ChatMencionableDto> = emptyList(),
    /** Mi colección; `null` = todavía no se pide. */
    val stickers: List<mx.nexara.mobile.nativeapp.data.api.ChatStickerDto>? = null,
    val stickersError: String? = null,
    val creandoSticker: Boolean = false,
    /** Notas de voz y videos que no salieron; se quedan aquí hasta mandarlos o descartarlos. */
    val grabacionesSinEnviar: List<ChatGrabacionSinEnviar> = emptyList(),
    val infoMsg: ChatMessageDto? = null,
    val lecturas: ChatLecturasDto? = null,
    val lecturasError: String? = null,
) {
    /** El canal abierto es la sala de un cliente y ya trajo sus carriles. */
    val esSala: Boolean get() = carriles.isNotEmpty() && ChatSala.esSala(channelSlug)

    /** A quién le llega un mensaje nuevo en la sala (null fuera de una sala o si falta elegir). */
    val carrilDeEnvio: ChatCarrilDto? get() = if (esSala) ChatSala.carrilDeEnvio(carriles, carrilActivo, destinoElegido) else null

    /** Sala en «Todo» sin destino elegido: un mensaje nuevo no sale. */
    val sinDestino: Boolean get() = esSala && carrilDeEnvio == null

    /** El carril de lo que se contesta: la respuesta siempre va a ese. */
    fun carrilDeRespuesta(padreId: Long): ChatCarrilDto? {
        if (!esSala) return null
        val padre = threadRoot?.takeIf { it.id == padreId } ?: replyTo?.takeIf { it.id == padreId } ?: messages.firstOrNull { it.id == padreId }
        return carriles.firstOrNull { it.id == padre?.audienciaId }
    }

    /** Silenciado según la ficha; si aún no llegó, se asume que no. */
    val isMuted: Boolean get() = channelDetail?.muted == true

    /**
     * Slug del canal abierto. La ficha manda; sin ella, el listado. Si ninguno lo trae, un canal
     * público llamado «general» se toma por #general (el API vuelve a comprobarlo).
     */
    val channelSlug: String?
        get() {
            val ch = selectedChannel ?: return null
            val slug = (channelDetail?.slug ?: ch.slug)?.trim()?.takeIf { it.isNotEmpty() }
            if (slug != null) return slug
            return ch.name.trim().removePrefix("#").lowercase()
                .takeIf { it == ChatAsistente.SLUG_GENERAL && ch.kind.uppercase() == "PUBLIC" }
        }

    /** El asistente solo vive en #general. */
    val isGeneral: Boolean get() = channelSlug?.lowercase() == ChatAsistente.SLUG_GENERAL

    /**
     * Salir sólo tiene sentido en canales de equipo. El servidor rechaza los DM
     * y los canales `general`/`anuncios`; replicarlo aquí evita ofrecer un
     * botón que sólo sabe fallar.
     */
    val canLeaveChannel: Boolean
        get() {
            val ch = selectedChannel ?: return false
            if (ch.kind.uppercase() == "DIRECT") return false
            val slug = (channelDetail?.slug ?: ch.slug).orEmpty()
            if (slug == "general" || slug == "anuncios") return false
            return channelDetail?.supervised != true
        }

    /** Silenciar exige membresía real: ni supervisado ni solo lectura. */
    val canMuteChannel: Boolean
        get() = channelDetail != null && !channelDetail.supervised && !channelDetail.readOnly
}

private const val SIN_SENAL_SE_GUARDA = "Sin señal. Se guardó y sale solo cuando vuelva."

class ChatViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ChatRepository(app.applicationContext)
    private val favoritesStore = ChatFavoritesStore(app.applicationContext)
    private val session = SessionStore(app.applicationContext)
    private val currentUserId = session.load()?.id ?: 0L
    private val currentUserName = session.load()?.nombre.orEmpty()
    private var lastTypingEmitAt = 0L
    private val _state = MutableStateFlow(ChatUiState(currentUserId = currentUserId))
    val state: StateFlow<ChatUiState> = _state

    /** Refs pedidas y sin respuesta todavía: no se vuelven a pedir mientras viajan. */
    private val ligasEnVuelo = mutableSetOf<String>()

    /** Refs que fallaron (red o el API no las devolvió) y cuándo: se reintentan pasado un rato. */
    private val ligasFallidas = mutableMapOf<String, Long>()

    /** Lo grabado que no salió, a salvo de que se cierre la app. */
    private val guardadas = mx.nexara.mobile.nativeapp.data.chat.ChatGrabacionesGuardadas(app.filesDir, currentUserId)

    init {
        loadChannels()
        viewModelScope.launch {
            val lista = withContext(Dispatchers.IO) { guardadas.leer().map { it.sinEnviar(guardadas.carpeta) } }
            _state.update { s -> s.copy(grabacionesSinEnviar = lista.filter { g -> s.grabacionesSinEnviar.none { it.archivo == g.archivo } } + s.grabacionesSinEnviar) }
        }
        refrescarEstadoAsistente()
        observeRealtime()
        observeLigas()
        viewModelScope.launch {
            favoritesStore.favorites.collect { favs ->
                _state.update { s ->
                    s.copy(
                        favoriteChannelIds = favs,
                        channels = sortChannels(s.channels, favs),
                    )
                }
            }
        }
    }

    private fun sortChannels(
        list: List<ChatChannelDto>,
        favorites: Set<Long>,
    ): List<ChatChannelDto> {
        val (fav, rest) = list.partition { it.id in favorites }
        return fav + rest
    }

    private fun observeRealtime() {
        viewModelScope.launch {
            RealtimeBus.chatMessages.collect { msg -> handleIncomingMessage(msg) }
        }
        viewModelScope.launch {
            RealtimeBus.chatMessageUpdated.collect { msg -> handleMessageUpdated(msg) }
        }
        viewModelScope.launch {
            RealtimeBus.chatMessageDeleted.collect { ev -> handleMessageDeleted(ev) }
        }
        viewModelScope.launch {
            RealtimeBus.chatReceipts.collect { ev -> handleReceipts(ev) }
        }
        viewModelScope.launch {
            RealtimeBus.chatChannelUpdated.collect { ev -> handleChannelUpdated(ev) }
        }
        viewModelScope.launch {
            RealtimeBus.chatMembersChanged.collect { ev -> handleMembersChanged(ev) }
        }
        viewModelScope.launch {
            RealtimeBus.chatTyping.collect { ev -> handleTyping(ev) }
        }
        viewModelScope.launch {
            RealtimeBus.chatChannelActivity.collect { payload ->
                val channelId = payload.optLong("channelId")
                if (channelId <= 0L || channelId == _state.value.selectedChannel?.id) return@collect
                val preview = payload.optString("preview").takeIf { it.isNotBlank() }
                val at = payload.optString("at").takeIf { it.isNotBlank() }
                _state.update { s ->
                    s.copy(
                        channels = s.channels.map { ch ->
                            if (ch.id != channelId) ch
                            else ch.copy(
                                unread = true,
                                unreadCount = ch.unreadCount + 1,
                                lastMessagePreview = preview ?: ch.lastMessagePreview,
                                lastMessageAt = at ?: ch.lastMessageAt,
                            )
                        },
                    )
                }
            }
        }
        viewModelScope.launch {
            RealtimeBus.connected.collect {
                _state.value.selectedChannel?.id?.let { channelId ->
                    RealtimeBus.joinChatChannel(channelId)
                    pollNewMessages(channelId)
                }
            }
        }
        viewModelScope.launch {
            while (isActive) {
                delay(800)
                val now = System.currentTimeMillis()
                _state.update { s ->
                    val fresh = s.typingUsers.filterValues { now - it.at < 2_800 }
                    if (fresh.size == s.typingUsers.size) s else s.copy(typingUsers = fresh)
                }
            }
        }
    }

    private fun handleIncomingMessage(msg: ChatMessageDto) {
        val selectedId = _state.value.selectedChannel?.id
        if (msg.channelId == selectedId && msg.parentId == null) {
            _state.update { s ->
                s.copy(messages = mergeMessages(s.messages, listOf(msg)))
            }
            viewModelScope.launch {
                withContext(Dispatchers.IO) { repo.markRead(msg.channelId) }
            }
            marcarVistos(msg.channelId, listOf(msg))
        } else if (
            msg.channelId == selectedId &&
            msg.parentId != null &&
            _state.value.threadRoot?.id == msg.parentId
        ) {
            _state.update { s ->
                s.copy(threadReplies = mergeMessages(s.threadReplies, listOf(msg)))
            }
        } else if (msg.channelId != selectedId && msg.authorId != currentUserId) {
            _state.update { s ->
                s.copy(
                    channels = s.channels.map { ch ->
                        if (ch.id != msg.channelId) ch
                        else ch.copy(
                            unread = true,
                            unreadCount = ch.unreadCount + 1,
                            lastMessageAt = msg.createdAt,
                            lastMessagePreview = msg.body,
                        )
                    },
                )
            }
        }
    }

    /** Alguien recibió o vio mis mensajes: se actualizan las palomitas de esos mensajes, en el canal y en el hilo abierto. */
    private fun handleReceipts(ev: mx.nexara.mobile.nativeapp.data.realtime.ChatReceiptsEvent) {
        val porId = ev.receipts.associateBy { it.messageId }
        _state.update { s ->
            if (s.selectedChannel?.id != ev.channelId) s
            else s.copy(
                messages = s.messages.map { m -> porId[m.id]?.let { m.copy(receipt = it) } ?: m },
                threadReplies = s.threadReplies.map { m -> porId[m.id]?.let { m.copy(receipt = it) } ?: m },
            )
        }
    }

    /** Ids de lo ajeno que ya marqué como visto en esta sesión: no se vuelve a mandar lo mismo en cada refresco. */
    private val vistosEnviados = mutableSetOf<Long>()

    /** Mientras la conversación está abierta, lo de los demás se da por recibido y visto (de ahí salen las palomitas del autor). */
    private fun marcarVistos(channelId: Long, mensajes: List<ChatMessageDto>) {
        val nuevos = mensajes.filter { it.authorId != currentUserId && vistosEnviados.add(it.id) }.map { it.id }
        if (nuevos.isEmpty()) return
        viewModelScope.launch { withContext(Dispatchers.IO) { repo.markSeen(channelId, nuevos) } }
    }

    private fun handleMessageDeleted(ev: ChatMessageDeletedEvent) {
        _state.update { s ->
            val messages = if (ev.parentId == null) {
                s.messages.filter { it.id != ev.id }
            } else {
                s.messages
            }
            val threadReplies = if (ev.parentId != null) {
                s.threadReplies.filter { it.id != ev.id }
            } else {
                s.threadReplies
            }
            s.copy(
                messages = messages,
                threadReplies = threadReplies,
                threadRoot = if (s.threadRoot?.id == ev.id) null else s.threadRoot,
                pinnedMessages = s.pinnedMessages.filter { it.id != ev.id },
            )
        }
    }

    /** Trae solo lo que cambió (tema, foto o ícono): se mezcla sin borrar lo demás (18-12-2026). */
    private fun handleChannelUpdated(ev: ChatChannelUpdatedEvent) {
        _state.update { s ->
            s.copy(
                channels = s.channels.map { ch -> ChatIconoCanal.mezclar(ch, ev) },
                selectedChannel = s.selectedChannel?.let { ChatIconoCanal.mezclar(it, ev) },
            )
        }
    }

    /** Poner (`uri`) o quitar (null) la foto del canal: la sube con `chat/upload` y la fija. */
    fun ponerFotoCanal(uri: android.net.Uri?) {
        val ch = _state.value.selectedChannel ?: return
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.ponerFotoCanal(ch.id, uri) } }
                .onSuccess { detail ->
                    _state.update { s ->
                        s.copy(
                            channelActionLoading = false,
                            channelDetail = detail,
                            channels = s.channels.map { c -> if (c.id == ch.id) c.copy(fotoUrl = detail.fotoUrl) else c },
                            selectedChannel = s.selectedChannel?.let { c -> if (c.id == ch.id) c.copy(fotoUrl = detail.fotoUrl) else c },
                        )
                    }
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(channelActionLoading = false, channelActionError = e.toUserMessage("No se pudo cambiar la foto del canal"))
                    }
                }
        }
    }

    private fun handleMembersChanged(ev: ChatMembersChangedEvent) {
        val abierta = _state.value.selectedChannel?.takeIf { it.id == ev.channelId }
        if (ev.retirado) {
            _state.update { s -> s.copy(channels = s.channels.filter { it.id != ev.channelId }) }
            if (abierta != null) {
                clearChannel()
                avisar("Ya no estás en ${abierta.name}")
            }
        } else if (abierta != null) {
            refreshMessages(ev.channelId, markRead = false)
            loadChannelDetail(ev.channelId)
            cargarMencionables(ev.channelId)
        }
        refreshChannels()
    }

    private fun handleMessageUpdated(msg: ChatMessageDto) {
        _state.update { s ->
            s.copy(
                messages = s.messages.map { if (it.id == msg.id) msg else it },
                threadReplies = s.threadReplies.map { if (it.id == msg.id) msg else it },
                threadRoot = if (s.threadRoot?.id == msg.id) msg else s.threadRoot,
                pinnedMessages = s.pinnedMessages
                    .map { if (it.id == msg.id) msg else it }
                    .let { pins ->
                        when {
                            msg.pinnedAt != null && pins.none { it.id == msg.id } -> listOf(msg) + pins
                            msg.pinnedAt == null -> pins.filter { it.id != msg.id }
                            else -> pins
                        }
                    },
            )
        }
    }

    private fun handleTyping(ev: ChatTypingEvent) {
        if (ev.channelId != _state.value.selectedChannel?.id) return
        if (ev.userId == currentUserId) return
        _state.update { s ->
            s.copy(
                typingUsers = s.typingUsers + (ev.userId to ChatTypingUser(ev.nombre, ev.at)),
            )
        }
    }

    /**
     * El mensaje que acabo de mandar suele llegar antes por el tiempo real: puesto dos veces, la lista truena por llave
     * repetida y la app se cierra. Sin señal viene sin número (`id` 0, quedó en la cola): se ve cuando de verdad salga.
     */
    private fun conEnviado(lista: List<ChatMessageDto>, msg: ChatMessageDto) =
        if (msg.id > 0L) mergeMessages(lista, listOf(msg)) else lista

    private fun mergeMessages(
        existing: List<ChatMessageDto>,
        incoming: List<ChatMessageDto>,
    ): List<ChatMessageDto> {
        if (incoming.isEmpty()) return existing
        val byId = existing.associateBy { it.id }.toMutableMap()
        // Una edición o un eco del servidor puede llegar sin recibo: se conserva el que ya se tenía.
        incoming.forEach { byId[it.id] = it.copy(receipt = it.receipt ?: byId[it.id]?.receipt) }
        return byId.values.sortedBy { it.id }
    }

    fun notifyDraftChanged(channelId: Long) {
        val now = System.currentTimeMillis()
        if (now - lastTypingEmitAt < 1_200) return
        lastTypingEmitAt = now
        RealtimeBus.emitTyping(channelId, currentUserName)
    }

    fun loadChannels() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { withContext(Dispatchers.IO) { repo.channels() } }
                .onSuccess { list ->
                    _state.update { s ->
                        s.copy(loading = false, channels = sortChannels(list, s.favoriteChannelIds))
                    }
                }
                .onFailure { e -> _state.update { it.copy(loading = false, error = e.toUserMessage()) } }
        }
    }

    fun refreshChannels() {
        viewModelScope.launch {
            _state.update { it.copy(refreshing = true, error = null) }
            runCatching { withContext(Dispatchers.IO) { repo.channels() } }
                .onSuccess { list ->
                    _state.update { s ->
                        val selected = s.selectedChannel?.let { sel -> list.find { it.id == sel.id } ?: sel }
                        s.copy(
                            refreshing = false,
                            loading = false,
                            channels = sortChannels(list, s.favoriteChannelIds),
                            selectedChannel = selected,
                        )
                    }
                }
                .onFailure { e -> _state.update { it.copy(refreshing = false, error = e.toUserMessage()) } }
        }
    }

    fun toggleFavorite(channelId: Long) {
        favoritesStore.toggle(channelId)
    }

    /** Deslizar → «Leído»: la lista lo refleja al instante y el servidor se entera después. */
    fun marcarLeido(channelId: Long) {
        _state.update { s -> s.copy(channels = s.channels.map { if (it.id == channelId) it.copy(unreadCount = 0, unread = false) else it }) }
        viewModelScope.launch { runCatching { withContext(Dispatchers.IO) { repo.markRead(channelId) } } }
    }

    /**
     * Deslizar → «Silenciar» / «Activar»: lee cómo está en el servidor y lo invierte. [avisar] recibe lo que
     * quedó dicho en palabras y cómo volver atrás (el «Deshacer» de 5 s).
     */
    fun alternarSilencio(ch: ChatChannelDto, avisar: (mensaje: String, volver: () -> Unit) -> Unit) {
        viewModelScope.launch {
            runCatching {
                withContext(Dispatchers.IO) {
                    val actual = repo.channelDetail(ch.id).muted
                    repo.setMuted(ch.id, !actual)
                }
            }.onSuccess { det ->
                avisar(if (det.muted) "Silenciaste ${ch.name}" else "Reactivaste ${ch.name}") { alternarSilencio(ch) { _, _ -> } }
            }.onFailure { e ->
                _state.update { it.copy(error = e.toUserMessage("No se pudo cambiar el silencio de ${ch.name}")) }
            }
        }
    }

    fun setShowCreateChannel(show: Boolean) {
        _state.update { it.copy(showCreateChannel = show, channelActionError = null) }
    }

    fun setShowDmPicker(show: Boolean) {
        _state.update { it.copy(showDmPicker = show, channelActionError = null) }
        if (show) loadColleagues()
    }

    fun setShowInviteMember(show: Boolean) {
        _state.update { it.copy(showInviteMember = show, channelActionError = null) }
        if (show) loadColleagues()
    }

    fun setEditingMessage(msg: ChatMessageDto?) {
        _state.update { it.copy(editingMessage = msg, channelActionError = null) }
    }

    fun setShowEditTopic(show: Boolean) {
        _state.update { it.copy(showEditTopic = show, channelActionError = null) }
    }

    fun loadColleagues(query: String? = null) {
        viewModelScope.launch {
            _state.update { it.copy(colleaguesLoading = true) }
            runCatching { withContext(Dispatchers.IO) { repo.colleagues(query) } }
                .onSuccess { list ->
                    _state.update { it.copy(colleaguesLoading = false, colleagues = list) }
                }
                .onFailure {
                    _state.update { it.copy(colleaguesLoading = false, colleagues = emptyList()) }
                }
        }
    }

    fun createChannel(name: String, topic: String, isPrivate: Boolean) {
        if (name.trim().length < 2) {
            _state.update { it.copy(channelActionError = "El nombre debe tener al menos 2 caracteres") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching {
                withContext(Dispatchers.IO) {
                    repo.createChannel(
                        name = name,
                        topic = topic,
                        kind = if (isPrivate) "PRIVATE" else "PUBLIC",
                    )
                }
            }.onSuccess { ch ->
                _state.update {
                    it.copy(
                        channelActionLoading = false,
                        showCreateChannel = false,
                        channels = sortChannels(it.channels + ch, it.favoriteChannelIds),
                    )
                }
                selectChannel(ch)
            }.onFailure { e ->
                _state.update {
                    it.copy(channelActionLoading = false, channelActionError = e.toUserMessage("No se pudo crear el canal"))
                }
            }
        }
    }

    fun openDm(userId: Long) {
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.openDm(userId) } }
                .onSuccess { ch ->
                    val existing = _state.value.channels.any { it.id == ch.id }
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            showDmPicker = false,
                            channels = if (existing) {
                                sortChannels(it.channels, it.favoriteChannelIds)
                            } else {
                                sortChannels(it.channels + ch, it.favoriteChannelIds)
                            },
                        )
                    }
                    selectChannel(ch)
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            channelActionError = e.toUserMessage("No se pudo abrir el mensaje directo"),
                        )
                    }
                }
        }
    }

    fun inviteMember(userId: Long) {
        val ch = _state.value.selectedChannel ?: return
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.addMember(ch.id, userId) } }
                .onSuccess { detalle ->
                    _state.update { it.copy(channelActionLoading = false, showInviteMember = false) }
                    aplicarDetalle(detalle)
                    // El aviso «Ana agregó a Luis» ya está en la conversación: se trae para que se vea.
                    refreshMessages(ch.id, markRead = false)
                    cargarMencionables(ch.id)
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            channelActionError = e.toUserMessage("No se pudo agregar al grupo"),
                        )
                    }
                }
        }
    }

    fun quitarMiembro(userId: Long) {
        val ch = _state.value.selectedChannel ?: return
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.quitarMiembro(ch.id, userId) } }
                .onSuccess { detalle ->
                    _state.update { it.copy(channelActionLoading = false) }
                    aplicarDetalle(detalle)
                    refreshMessages(ch.id, markRead = false)
                    cargarMencionables(ch.id)
                }
                .onFailure { e -> _state.update { it.copy(channelActionLoading = false, channelActionError = e.toUserMessage("No se pudo quitar del grupo")) } }
        }
    }

    // ── Info de la conversación y del mensaje (27-12-2026) ──────────────────

    fun abrirInfo() {
        val ch = _state.value.selectedChannel ?: return
        _state.update { it.copy(verInfo = true, verCompartido = false, compartido = ChatCompartidoEstado(), channelActionError = null) }
        loadChannelDetail(ch.id)
        pedirCompartido(TipoCompartido.FOTOS, mas = false)
    }

    /** Tocar la baldosa de un grupo en la lista: abre la conversación con su info encima. */
    fun abrirInfoDe(ch: ChatChannelDto) {
        selectChannel(ch)
        abrirInfo()
    }

    fun cerrarInfo() = _state.update { it.copy(verInfo = false, verCompartido = false) }

    fun verCompartido(ver: Boolean) = _state.update { it.copy(verCompartido = ver) }

    fun pedirCompartido(tipo: TipoCompartido, mas: Boolean) {
        val ch = _state.value.selectedChannel ?: return
        val hoy = _state.value.compartido
        val yaLeido = hoy.porTipo[tipo]
        if (tipo in hoy.cargando || (!mas && yaLeido != null)) return
        _state.update { it.copy(compartido = it.compartido.copy(cargando = it.compartido.cargando + tipo, error = null)) }
        viewModelScope.launch {
            val r = runCatching { withContext(Dispatchers.IO) { repo.compartido(ch.id, tipo.clave, yaLeido?.lastOrNull()?.id.takeIf { mas }) } }
            _state.update { s ->
                if (s.selectedChannel?.id != ch.id) return@update s
                val c = s.compartido
                s.copy(
                    compartido = r.fold(
                        onSuccess = { d ->
                            c.copy(
                                conteos = d.conteos,
                                porTipo = c.porTipo + (tipo to (if (mas) c.porTipo[tipo].orEmpty() else emptyList()).plus(d.items).distinctBy { it.id }),
                                hayMas = if (d.hasMore) c.hayMas + tipo else c.hayMas - tipo,
                                cargando = c.cargando - tipo,
                            )
                        },
                        onFailure = { e -> c.copy(cargando = c.cargando - tipo, error = e.toUserMessage("No se pudo leer lo compartido")) },
                    ),
                )
            }
        }
    }

    /** Si falla, la @ no ofrece a nadie y se sigue pudiendo escribir. */
    private fun cargarMencionables(channelId: Long) {
        viewModelScope.launch {
            val gente = runCatching { withContext(Dispatchers.IO) { repo.mencionables(channelId) } }.getOrNull() ?: return@launch
            _state.update { if (it.selectedChannel?.id == channelId) it.copy(mencionables = gente) else it }
        }
    }

    fun abrirInfoMensaje(msg: ChatMessageDto) {
        _state.update { it.copy(infoMsg = msg, lecturas = null, lecturasError = null) }
        if (msg.authorId != currentUserId) return
        viewModelScope.launch {
            val r = runCatching { withContext(Dispatchers.IO) { repo.lecturas(msg.id) } }
            _state.update { s ->
                if (s.infoMsg?.id != msg.id) s
                else r.fold({ s.copy(lecturas = it) }, { e -> s.copy(lecturasError = e.toUserMessage("No se pudo ver quién lo leyó")) })
            }
        }
    }

    fun cerrarInfoMensaje() = _state.update { it.copy(infoMsg = null, lecturas = null, lecturasError = null) }

    fun updateTopic(topic: String) {
        val ch = _state.value.selectedChannel ?: return
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.updateTopic(ch.id, topic) } }
                .onSuccess { updated ->
                    _state.update { s ->
                        s.copy(
                            channelActionLoading = false,
                            showEditTopic = false,
                            channels = s.channels.map { c -> if (c.id == updated.id) updated else c },
                            selectedChannel = updated,
                        )
                    }
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            channelActionError = e.toUserMessage("No se pudo actualizar el tema"),
                        )
                    }
                }
        }
    }

    fun react(messageId: Long, emoji: String) {
        viewModelScope.launch {
            runCatching {
                withContext(Dispatchers.IO) { repo.toggleReaction(messageId, emoji) }
            }.onSuccess { msg -> handleMessageUpdated(msg) }
        }
    }

    fun editMessage(messageId: Long, body: String) {
        if (body.isBlank()) {
            _state.update { it.copy(channelActionError = "El mensaje no puede estar vacío") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.editMessage(messageId, body) } }
                .onSuccess { msg ->
                    handleMessageUpdated(msg)
                    _state.update { it.copy(channelActionLoading = false, editingMessage = null) }
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            channelActionError = e.toUserMessage("No se pudo editar el mensaje"),
                        )
                    }
                }
        }
    }

    fun pinMessage(messageId: Long) {
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.pinMessage(messageId) } }
                .onSuccess { msg -> handleMessageUpdated(msg) }
        }
    }

    /** Elimina el mensaje (solo lo ofrece [ChatMensajeRules.puedeEliminar]); la lista lo quita al confirmar el servidor. */
    fun deleteMessage(msg: ChatMessageDto) {
        viewModelScope.launch {
            _state.update { it.copy(channelActionError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.deleteMessage(msg.id) } }
                .onSuccess { handleMessageDeleted(ChatMessageDeletedEvent(id = msg.id, channelId = msg.channelId, parentId = msg.parentId)) }
                .onFailure { e -> _state.update { it.copy(channelActionError = e.toUserMessage("No se pudo eliminar el mensaje")) } }
        }
    }

    fun onAppResume() {
        _state.value.selectedChannel?.id?.let { channelId ->
            RealtimeBus.joinChatChannel(channelId)
            pollNewMessages(channelId)
        }
        // Dirección pudo encender o apagar al asistente mientras la app estaba en segundo plano.
        refrescarEstadoAsistente()
    }

    fun selectChannel(ch: ChatChannelDto) {
        _state.value.selectedChannel?.id?.let { RealtimeBus.leaveChatChannel(it) }
        RealtimeBus.joinChatChannel(ch.id)
        _state.update {
            it.copy(
                asistenteAbierto = false,
                selectedChannel = ch,
                messages = emptyList(),
                pinnedMessages = emptyList(),
                unreadBoundaryAt = ch.lastReadAt,
                messagesError = null,
                showPins = false,
                threadRoot = null,
                threadReplies = emptyList(),
                threadError = null,
                replyTo = null,
                typingUsers = emptyMap(),
                channelDetail = null,
                showSearch = false,
                searchResults = emptyList(),
                searchError = null,
                jumpTargetId = null,
                verInfo = false,
                verCompartido = false,
                compartido = ChatCompartidoEstado(),
                mencionables = emptyList(),
                infoMsg = null,
                carriles = emptyList(),
                carrilActivo = null,
                destinoElegido = null,
                faltaDestino = false,
                guardiaPendiente = null,
                pase = null,
            )
        }
        refreshMessages(ch.id, markRead = true)
        loadChannelDetail(ch.id)
        cargarMencionables(ch.id)
        if (ChatSala.esSala(ch.slug)) cargarCarriles(ch.id)
    }

    /** Carriles de la sala del cliente; si falla, la sala se lee como un canal normal (la API sigue filtrando). */
    private fun cargarCarriles(channelId: Long) {
        viewModelScope.launch {
            val carriles = runCatching { withContext(Dispatchers.IO) { repo.carriles(channelId) } }.getOrDefault(emptyList())
            _state.update { s ->
                if (s.selectedChannel?.id != channelId) s
                else s.copy(carriles = carriles, carrilActivo = ChatSala.carrilInicial(carriles))
            }
        }
    }

    /** Otra pestaña: lo elegido en «Todo» no se arrastra. */
    fun cambiarCarril(id: Long?) = _state.update { it.copy(carrilActivo = id, destinoElegido = null, faltaDestino = false) }

    fun elegirDestino(id: Long?) = _state.update { it.copy(destinoElegido = id, faltaDestino = false) }

    fun avisarFaltaDestino() = _state.update { it.copy(faltaDestino = true) }

    /** Un mensaje nuevo ya va en camino con su destino: al cliente se vuelve a elegir en el siguiente. */
    private fun soltarDestino(destino: ChatCarrilDto?) = _state.update { it.copy(destinoElegido = ChatSala.elegidoTrasEnviar(destino), faltaDestino = false) }

    /** «Corregir»: el texto vuelve al redactor. */
    fun corregirGuardia() = _state.update { s ->
        s.copy(guardiaPendiente = null, draftRestore = s.guardiaPendiente?.texto ?: s.draftRestore)
    }

    /** «Enviar así»: sale con `confirmarGuardia` y queda en la bitácora del servidor. */
    fun enviarPeseAlGuardia() {
        val p = _state.value.guardiaPendiente ?: return
        _state.update { it.copy(guardiaPendiente = null) }
        // `parentId == null`: lo que quedó en espera salía como mensaje suelto (p. ej. la ubicación); no se vuelve respuesta al confirmar.
        send(p.texto, p.parentId, confirmado = true, sinRespuesta = p.parentId == null)
    }

    fun pollNewMessages(channelId: Long? = _state.value.selectedChannel?.id) {
        val id = channelId ?: return
        if (_state.value.refreshingMessages) return
        viewModelScope.launch {
            runCatching {
                withContext(Dispatchers.IO) {
                    val current = _state.value
                    val newMsgs = repo.messagesNewSince(id, current.messages.maxOfOrNull { it.id })
                    val threadParentId = current.threadRoot?.id
                    val newThreadReplies = if (threadParentId != null) {
                        repo.threadRepliesNewSince(
                            id,
                            threadParentId,
                            current.threadReplies.maxOfOrNull { it.id },
                        )
                    } else {
                        emptyList()
                    }
                    Pair(newMsgs, newThreadReplies)
                }
            }.onSuccess { (newMsgs, newThreadReplies) ->
                if (newMsgs.isEmpty() && newThreadReplies.isEmpty()) return@onSuccess
                _state.update { s ->
                    s.copy(
                        messages = mergeMessages(s.messages, newMsgs),
                        threadReplies = mergeMessages(s.threadReplies, newThreadReplies),
                    )
                }
            }
        }
    }

    fun refreshMessages(channelId: Long? = _state.value.selectedChannel?.id, markRead: Boolean = false) {
        val id = channelId ?: return
        val threadParentId = _state.value.threadRoot?.id
        viewModelScope.launch {
            _state.update { it.copy(refreshingMessages = true, messagesError = null) }
            runCatching {
                withContext(Dispatchers.IO) {
                    val messagesDeferred = async { repo.messages(id) }
                    val pinsDeferred = async { repo.pins(id) }
                    val threadDeferred = threadParentId?.let { parentId ->
                        async { repo.threadReplies(id, parentId) }
                    }
                    if (markRead) repo.markRead(id)
                    Triple(messagesDeferred.await(), pinsDeferred.await(), threadDeferred?.await())
                }
            }.onSuccess { (msgs, pins, threadReplies) ->
                _state.update { s ->
                    val channels = if (markRead) {
                        s.channels.map { ch ->
                            if (ch.id == id) ch.copy(unreadCount = 0, unread = false) else ch
                        }
                    } else s.channels
                    s.copy(
                        refreshingMessages = false,
                        messages = msgs,
                        pinnedMessages = pins,
                        channels = channels,
                        threadReplies = threadReplies ?: s.threadReplies,
                    )
                }
                // Conversación a la vista (markRead = la acaban de abrir o volvieron a ella): lo de los demás ya se vio.
                if (markRead) marcarVistos(id, msgs)
            }.onFailure { e ->
                _state.update { it.copy(refreshingMessages = false, messagesError = e.toUserMessage()) }
            }
        }
    }

    /**
     * Salto a un mensaje que puede no estar en la última página: se pide la
     * ventana centrada en él (`aroundId`) y se marca como destino para que la
     * lista se desplace hasta ahí.
     */
    fun jumpToMessage(channelId: Long, messageId: Long, abrirHilo: Boolean = false) {
        if (messageId <= 0L) return
        viewModelScope.launch {
            _state.update { it.copy(refreshingMessages = true, messagesError = null) }
            runCatching {
                withContext(Dispatchers.IO) { repo.messagesAround(channelId, messageId) }
            }.onSuccess { msgs ->
                _state.update {
                    it.copy(refreshingMessages = false, messages = msgs, jumpTargetId = messageId)
                }
                if (abrirHilo) msgs.firstOrNull { it.id == messageId }?.let(::openThread)
            }.onFailure { e ->
                _state.update {
                    it.copy(refreshingMessages = false, messagesError = e.toUserMessage())
                }
            }
        }
    }

    fun clearJumpTarget() = _state.update { it.copy(jumpTargetId = null) }

    /**
     * Lleva la lista a un mensaje del canal abierto: si ya está cargado, solo se marca como destino; si no, se pide la ventana
     * centrada en él. Lo usan la franja de «Fijado», los resultados de búsqueda y el salto tras abrir otra conversación.
     */
    fun irAlMensaje(channelId: Long, messageId: Long, abrirHilo: Boolean = false) {
        _state.update { it.copy(salto = null) }
        val cargado = _state.value.messages.firstOrNull { it.id == messageId }
        if (cargado != null) {
            _state.update { it.copy(jumpTargetId = messageId) }
            if (abrirHilo) openThread(cargado)
        } else {
            jumpToMessage(channelId, messageId, abrirHilo)
        }
    }

    // ── Chat premium (20-12-2026): reenviar, compartir ubicación y avisos ─────

    fun abrirReenviar(msg: ChatMessageDto) = _state.update { it.copy(reenviarMsg = msg, reenviandoA = null, reenviarError = null) }

    fun cerrarReenviar() = _state.update { it.copy(reenviarMsg = null, reenviandoA = null, reenviarError = null) }

    /**
     * Reenviar un mensaje a otra conversación. El API no tiene «reenviar»: se manda un mensaje NUEVO ahí (`POST chat/channels/:id/messages`)
     * con una línea de origen («↪ Reenviado de Mariana · operaciones») y el texto original; si traía un adjunto se reusa el que ya está
     * subido (la misma `attachmentUrl`: el archivo se comparte, no se copia). Ver `ChatReenvio`.
     */
    fun reenviarA(destino: ChatChannelDto) {
        val msg = _state.value.reenviarMsg ?: return
        if (_state.value.reenviandoA != null) return
        val origen = _state.value.selectedChannel
        val cuerpo = ChatReenvio.cuerpo(msg, origen?.let { "${chatPrefijoCanal(it.kind)}${it.name}" })
        viewModelScope.launch {
            _state.update { it.copy(reenviandoA = destino.id, reenviarError = null) }
            runCatching {
                withContext(Dispatchers.IO) {
                    repo.send(
                        destino.id,
                        cuerpo,
                        null,
                        msg.attachmentUrl?.takeIf { it.isNotBlank() },
                        msg.attachmentName?.takeIf { it.isNotBlank() },
                        msg.duracionMs,
                    )
                }
            }.onSuccess {
                _state.update { it.copy(reenviarMsg = null, reenviandoA = null, reenviarError = null, aviso = "${ChatReenvio.CONFIRMACION} a ${chatPrefijoCanal(destino.kind)}${destino.name}") }
                refreshChannels()
            }.onFailure { e ->
                _state.update { it.copy(reenviandoA = null, reenviarError = e.toUserMessage("No se pudo reenviar el mensaje")) }
            }
        }
    }

    // ── Pasar un mensaje a otro carril de la sala (`ChatPasarCarril.kt`) ─────

    fun abrirPase(msg: ChatMessageDto) = _state.update { it.copy(pase = ChatPaseEstado(msg)) }

    fun cerrarPase() = _state.update { s -> if (s.pase?.enviando == true) s else s.copy(pase = null) }

    /** Cambia la hoja solo si sigue abierta con el mismo mensaje y el mismo destino: una respuesta tardía no la pisa. */
    private fun enPase(msgId: Long, destinoId: Long, cambio: (ChatPaseEstado) -> ChatPaseEstado) = _state.update { s ->
        val p = s.pase
        if (p == null || p.mensaje.id != msgId || p.destinoId != destinoId) s else s.copy(pase = cambio(p))
    }

    fun elegirDestinoPase(carrilId: Long) {
        val p = _state.value.pase ?: return
        if (p.enviando || p.cargando && p.destinoId == carrilId) return
        _state.update { it.copy(pase = ChatPaseEstado(p.mensaje, destinoId = carrilId, cargando = true)) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.proponerPase(p.mensaje.id, carrilId) } }
                .onSuccess { r ->
                    // El archivo no sale por omisión: lo decide quien lo pasa.
                    enPase(p.mensaje.id, carrilId) { it.copy(cargando = false, propuesta = r, texto = r.texto, motivos = r.motivos) }
                }
                .onFailure { e -> enPase(p.mensaje.id, carrilId) { it.copy(cargando = false, error = e.toUserMessage("No se pudo preparar el mensaje.")) } }
        }
    }

    fun textoPase(texto: String) = _state.update { s -> s.copy(pase = s.pase?.copy(texto = texto.take(4000), motivos = emptyList(), error = null)) }

    fun adjuntoPase(si: Boolean) = _state.update { s -> s.copy(pase = s.pase?.copy(conAdjunto = si)) }

    fun pasar() {
        val p = _state.value.pase ?: return
        val destino = _state.value.carriles.firstOrNull { it.id == p.destinoId } ?: return
        if (!p.puedePasar) return
        val confirmado = p.motivos.isNotEmpty()
        _state.update { it.copy(pase = p.copy(enviando = true, error = null)) }
        viewModelScope.launch {
            runCatching {
                withContext(Dispatchers.IO) {
                    val motivos = if (p.esCopia && destino.externa && !confirmado && p.texto.isNotBlank()) repo.guardiaCliente(p.texto) else emptyList()
                    if (motivos.isNotEmpty()) motivos to null
                    else motivos to repo.pasarDeCarril(
                        p.mensaje.id,
                        if (p.esCopia) ChatPaseBody(destino.id, p.texto.trim(), p.conAdjunto, if (confirmado) true else null) else ChatPaseBody(destino.id),
                    )
                }
            }.onSuccess { (motivos, r) ->
                if (r == null) {
                    enPase(p.mensaje.id, destino.id) { it.copy(enviando = false, motivos = motivos) }
                    return@onSuccess
                }
                _state.update { s ->
                    val m = r.mensaje
                    s.copy(
                        pase = null,
                        aviso = ChatPase.hecho(r.modo, destino.nombre),
                        messages = if (m == null || s.selectedChannel?.id != p.mensaje.channelId) s.messages else mergeMessages(s.messages, listOf(m)),
                    )
                }
            }.onFailure { e -> enPase(p.mensaje.id, destino.id) { it.copy(enviando = false, error = e.toUserMessage("No se pudo pasar el mensaje.")) } }
        }
    }

    fun ubicacionObteniendo(si: Boolean) = _state.update { it.copy(obteniendoUbicacion = si) }

    /** Manda la ubicación como un mensaje con la liga de Maps; coordenadas sin sentido no salen. */
    fun compartirUbicacion(lat: Double, lng: Double) {
        val cuerpo = ChatUbicacion.cuerpo(lat, lng)
        _state.update { it.copy(obteniendoUbicacion = false) }
        if (cuerpo == null) {
            _state.update { it.copy(aviso = ChatUbicacion.SIN_SENAL) }
            return
        }
        send(cuerpo, sinRespuesta = true)
    }

    fun avisar(texto: String?) = _state.update { it.copy(aviso = texto) }

    fun consumirAviso() = _state.update { it.copy(aviso = null) }

    fun clearChannel() {
        _state.value.selectedChannel?.id?.let { RealtimeBus.leaveChatChannel(it) }
        _state.update {
            it.copy(
                selectedChannel = null,
                messages = emptyList(),
                pinnedMessages = emptyList(),
                unreadBoundaryAt = null,
                messagesError = null,
                showPins = false,
                threadRoot = null,
                threadReplies = emptyList(),
                threadError = null,
                replyTo = null,
                typingUsers = emptyMap(),
                channelDetail = null,
                // La búsqueda sobrevive al cierre del canal sólo si era global:
                // volver a la lista y perder los resultados obliga a teclear
                // otra vez lo mismo.
                showSearch = it.showSearch && !it.searchInChannel,
                searchInChannel = false,
                searchResults = if (it.searchInChannel) emptyList() else it.searchResults,
                jumpTargetId = null,
                salto = null,
                verInfo = false,
                verCompartido = false,
                compartido = ChatCompartidoEstado(),
                mencionables = emptyList(),
                infoMsg = null,
                reenviarMsg = null,
                reenviandoA = null,
                reenviarError = null,
            )
        }
    }

    fun openThread(msg: ChatMessageDto) {
        val ch = _state.value.selectedChannel ?: return
        _state.update {
            it.copy(
                threadRoot = msg,
                threadReplies = emptyList(),
                threadError = null,
                replyTo = null,
            )
        }
        loadThreadReplies(ch.id, msg.id)
    }

    fun closeThread() = _state.update {
        it.copy(threadRoot = null, threadReplies = emptyList(), threadError = null, replyTo = null)
    }

    fun loadThreadReplies(channelId: Long, parentId: Long) {
        viewModelScope.launch {
            _state.update { it.copy(threadLoading = true, threadError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.threadReplies(channelId, parentId) } }
                .onSuccess { replies ->
                    _state.update { it.copy(threadLoading = false, threadReplies = replies) }
                }
                .onFailure { e ->
                    _state.update { it.copy(threadLoading = false, threadError = e.toUserMessage()) }
                }
        }
    }

    fun setReplyTo(msg: ChatMessageDto?) = _state.update { it.copy(replyTo = msg) }

    fun replyToMessage(msg: ChatMessageDto) {
        val root = if (msg.parentId != null) {
            _state.value.messages.find { it.id == msg.parentId }
                ?: _state.value.threadRoot?.takeIf { it.id == msg.parentId }
        } else {
            msg
        }
        if (root != null) {
            if (_state.value.threadRoot?.id != root.id) {
                openThread(root)
            }
            _state.update { it.copy(replyTo = root) }
        }
    }

    fun toggleShowPins() = _state.update { it.copy(showPins = !it.showPins) }

    fun toggleShowMentions() {
        val opening = !_state.value.showMentions
        _state.update { it.copy(showMentions = opening) }
        if (opening) cargarMisMenciones()
    }

    fun cargarMisMenciones() {
        viewModelScope.launch {
            _state.update { it.copy(mentionsLoading = true, mencionesError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.misMenciones() } }
                .onSuccess { list -> _state.update { it.copy(mentionsLoading = false, misMenciones = list) } }
                .onFailure { e -> _state.update { it.copy(mentionsLoading = false, mencionesError = e.toUserMessage("No se pudieron leer tus menciones")) } }
        }
    }

    fun openEntityPicker(kind: String = "ACTIVITY") {
        _state.update { it.copy(showEntityPicker = true, entityKind = kind, entityMentions = emptyList()) }
        loadEntityMentions(kind = kind)
    }

    fun closeEntityPicker() = _state.update { it.copy(showEntityPicker = false) }

    fun setEntityKind(kind: String) {
        _state.update { it.copy(entityKind = kind, entityMentions = emptyList()) }
        loadEntityMentions(kind = kind)
    }

    /** Con nueve pestañas, la respuesta de una pestaña vieja no debe pisar la de la actual. */
    private var entityRequest = 0

    fun loadEntityMentions(query: String? = null, kind: String? = null) {
        val effectiveKind = kind ?: _state.value.entityKind
        val request = ++entityRequest
        viewModelScope.launch {
            _state.update { it.copy(entityMentionsLoading = true) }
            runCatching { withContext(Dispatchers.IO) { repo.mentions(query, effectiveKind) } }
                .onSuccess { list ->
                    if (request != entityRequest) return@onSuccess
                    _state.update { it.copy(entityMentionsLoading = false, entityMentions = list) }
                }
                .onFailure {
                    if (request != entityRequest) return@onFailure
                    _state.update { it.copy(entityMentionsLoading = false) }
                }
        }
    }

    // ── Tarjetas de las ligas ────────────────────────────────────────────────

    /**
     * Pide las tarjetas de todo lo que hay en pantalla (mensajes, hilo, fijados y respuestas del
     * asistente) en una sola llamada cada vez que cambia, como la web junta las de una página. Lo
     * que ya está en caché no se vuelve a pedir; lo que falló se reintenta pasado un rato.
     */
    private fun observeLigas() {
        viewModelScope.launch {
            _state
                .map { s ->
                    buildList {
                        s.messages.forEach { add(it.body) }
                        s.threadRoot?.let { add(it.body) }
                        s.threadReplies.forEach { add(it.body) }
                        s.pinnedMessages.forEach { add(it.body) }
                        s.asistenteTurnos.forEach { t -> t.respuesta?.let { add(it.texto) } }
                    }
                }
                .distinctUntilChanged()
                .collectLatest { bodies ->
                    // Junta las ráfagas (carga + sondeo + socket) en una sola petición.
                    delay(LIGAS_LOTE_MS)
                    ensureLigas(ChatLigas.refsDeMensajes(bodies))
                }
        }
    }

    private fun ensureLigas(refs: List<String>) {
        if (refs.isEmpty()) return
        val ahora = System.currentTimeMillis()
        val cache = _state.value.ligaTarjetas
        val faltan = refs.filter { ref ->
            if (ref in ligasEnVuelo) return@filter false
            val fallo = ligasFallidas[ref]
            when {
                fallo != null -> ahora - fallo >= LIGAS_REINTENTO_MS
                else -> ref !in cache
            }
        }
        if (faltan.isEmpty()) return
        ligasEnVuelo += faltan
        viewModelScope.launch {
            val resultado = runCatching { withContext(Dispatchers.IO) { repo.ligas(faltan) } }
            ligasEnVuelo -= faltan.toSet()
            val mapa = resultado.getOrNull().orEmpty()
            val momento = System.currentTimeMillis()
            faltan.forEach { ref -> if (ref in mapa) ligasFallidas.remove(ref) else ligasFallidas[ref] = momento }
            _state.update { s ->
                val nuevas = s.ligaTarjetas.toMutableMap()
                faltan.forEach { ref ->
                    val tarjeta = mapa[ref]
                    when {
                        tarjeta != null -> nuevas[ref] = tarjeta
                        // Lo que falló por red no pisa una tarjeta buena que ya hubiera.
                        nuevas[ref]?.acceso == true -> Unit
                        else -> nuevas[ref] = tarjetaSinCargar(ref)
                    }
                }
                s.copy(ligaTarjetas = nuevas)
            }
        }
    }

    /** Tarjeta compacta para una ref que no se pudo pedir (la web: «No se pudo cargar»). */
    private fun tarjetaSinCargar(ref: String): ChatTarjetaLigaDto {
        val liga = ChatLigas.refsDelMensaje(
            if (ref.startsWith("folio:")) ref.removePrefix("folio:") else "[liga]($ref)",
        ).firstOrNull()
        val tipo = liga?.tipo ?: TipoLiga.ACTIVIDAD
        val folio = ref.removePrefix("folio:").takeIf { ref.startsWith("folio:") }
        return ChatTarjetaLigaDto(
            ref = ref,
            tipo = tipo.clave,
            acceso = false,
            folio = folio,
            titulo = ChatLigas.tituloGenerico(tipo, folio),
            href = if (ref.startsWith("/")) ref else "",
            motivo = ChatLigas.NO_SE_PUDO_CARGAR,
        )
    }

    // ── Asistente de #general ────────────────────────────────────────────────

    /**
     * Manda la pregunta al asistente (`POST chat/asistente`). Nada se publica en el canal: la
     * respuesta solo se ve en el panel de este teléfono. Si el API falla, el aviso queda en el panel
     * y el texto vuelve al redactor para no perderlo.
     */
    private fun preguntarAsistente(texto: String, channelId: Long) {
        val id = "a-${System.currentTimeMillis()}-${(1000..9999).random()}"
        // Con el chat privado encendido, lo que se pregunta desde el panel también queda guardado en él.
        val modo = if (_state.value.asistenteEstado?.privado == true) ChatAsistente.MODO_PRIVADO else null
        _state.update { s ->
            s.copy(
                asistenteTurnos = (s.asistenteTurnos + TurnoAsistente(id, texto, EstadoTurno.ESPERANDO, canalId = channelId))
                    .takeLast(ChatAsistente.MAX_TURNOS),
            )
        }
        viewModelScope.launch {
            val resultado = runCatching {
                withTimeoutOrNull(ASISTENTE_ESPERA_MS) {
                    withContext(Dispatchers.IO) { repo.askAsistente(texto, channelId, modo) }
                }
            }
            val respuesta = resultado.getOrNull()
            val error = when {
                respuesta != null -> null
                resultado.isSuccess -> "El asistente tardó demasiado en contestar."
                else -> resultado.exceptionOrNull()?.toUserMessage("El asistente no respondió.")
                    ?: "El asistente no respondió."
            }
            _state.update { s ->
                s.copy(
                    asistenteTurnos = s.asistenteTurnos.map { t ->
                        when {
                            t.id != id -> t
                            respuesta != null -> t.copy(estado = EstadoTurno.LISTO, respuesta = respuesta)
                            else -> t.copy(
                                estado = EstadoTurno.ERROR,
                                error = "$error Tu pregunta volvió al cuadro de texto; intenta de nuevo.",
                            )
                        }
                    },
                    draftRestore = if (respuesta == null) texto else s.draftRestore,
                )
            }
            if (respuesta != null) refrescarEstadoAsistente()
        }
    }

    /**
     * Sugerencia tocada en el panel: una pregunta privada. Con el chat privado encendido va tal cual (y se guarda en
     * él); con un API anterior solo existe en #general y lleva la mención, como si se hubiera escrito.
     */
    fun askSuggestion(sugerencia: String) {
        val ch = _state.value.selectedChannel ?: return
        if (sugerencia.isBlank()) return
        val privado = _state.value.asistenteEstado?.privado == true
        if (!privado && !_state.value.isGeneral) return
        preguntarAsistente(if (privado) sugerencia.trim() else ChatAsistente.textoDeSugerencia(sugerencia), ch.id)
    }

    /**
     * Qué tiene encendido el asistente (`GET chat/asistente/estado`) y cuántas preguntas abiertas le quedan hoy a la
     * persona. Un API anterior no lo dice: queda lo de siempre. Si la lectura falla se conserva lo que había: el
     * asistente no se apaga por una mala señal.
     */
    fun refrescarEstadoAsistente() {
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.asistenteEstado() } }.onSuccess { e ->
                val estado = ChatAsistente.estadoDe(e.privado, e.grupos, e.ia, e.tope, e.restantes, e.paraEmpezar, e.bienvenida)
                _state.update {
                    // Si dirección apagó el chat privado con él abierto, se vuelve a la lista.
                    it.copy(asistenteEstado = estado, asistenteAbierto = it.asistenteAbierto && estado?.privado == true)
                }
            }
        }
    }

    /** Abre el chat privado «Nexi» (la fila fijada arriba de la lista). */
    fun abrirAsistente() {
        if (_state.value.asistenteEstado?.privado != true) return
        if (_state.value.selectedChannel != null) clearChannel()
        _state.update { it.copy(asistenteAbierto = true) }
    }

    fun cerrarAsistente() = _state.update { it.copy(asistenteAbierto = false) }

    /** Tarjetas de las ligas que traen las respuestas del chat privado: mismo caché y mismos reintentos del chat. */
    fun pedirLigasDe(textos: List<String>) = ensureLigas(ChatLigas.refsDeMensajes(textos))

    /**
     * Grupos encendidos: el mensaje con `@asistente` ya se publicó como cualquiera; ahora se le pregunta
     * (`modo: "grupo"`). Lo que el asistente puede decirle a todos lo publica él en el canal; lo personal llega al
     * panel, solo para quien preguntó y con el porqué. Si falla, el aviso queda en el panel: el mensaje ya salió.
     */
    private fun preguntarEnGrupo(texto: String, channelId: Long) {
        _state.update { it.copy(asistenteContestando = it.asistenteContestando + channelId) }
        viewModelScope.launch {
            val resultado = runCatching {
                withTimeoutOrNull(ASISTENTE_ESPERA_MS) {
                    withContext(Dispatchers.IO) { repo.askAsistente(texto, channelId, ChatAsistente.MODO_GRUPO) }
                }
            }
            val r = resultado.getOrNull()
            val publicado = if (r != null && r.publicado) r.mensaje else null
            _state.update { s ->
                val base = s.copy(asistenteContestando = s.asistenteContestando - channelId)
                when {
                    // Suele llegar antes por el socket: `mergeMessages` no lo repite.
                    publicado != null ->
                        if (s.selectedChannel?.id == channelId) base.copy(messages = mergeMessages(s.messages, listOf(publicado)))
                        else base
                    else -> {
                        val id = "g-${System.currentTimeMillis()}-${(1000..9999).random()}"
                        val turno = if (r != null) {
                            TurnoAsistente(id, texto, EstadoTurno.LISTO, respuesta = r, canalId = channelId)
                        } else {
                            val error = when {
                                resultado.isSuccess -> "El asistente tardó demasiado en contestar: intenta de nuevo."
                                else -> resultado.exceptionOrNull()?.toUserMessage("El asistente no respondió: intenta de nuevo.")
                                    ?: "El asistente no respondió: intenta de nuevo."
                            }
                            TurnoAsistente(id, texto, EstadoTurno.ERROR, error = error, canalId = channelId)
                        }
                        base.copy(asistenteTurnos = (s.asistenteTurnos + turno).takeLast(ChatAsistente.MAX_TURNOS))
                    }
                }
            }
            if (r != null) refrescarEstadoAsistente()
        }
    }

    fun closeAssistant() = _state.update { it.copy(asistenteTurnos = emptyList(), asistentePropuestas = emptyMap()) }

    fun consumeDraftRestore() = _state.update { it.copy(draftRestore = null) }

    /** «Crear» en una propuesta de «asígnale a…»: `POST activities` con el cuerpo que trajo. */
    fun createProposal(turnoId: String, indice: Int, propuesta: ChatPropuestaAsistenteDto) {
        val clave = clavePropuesta(turnoId, indice)
        if (_state.value.asistentePropuestas[clave] is CreacionPropuesta.Creando) return
        _state.update { it.copy(asistentePropuestas = it.asistentePropuestas + (clave to CreacionPropuesta.Creando)) }
        viewModelScope.launch {
            val estado = runCatching {
                withContext(Dispatchers.IO) { repo.createProposedActivity(propuesta.payload) }
            }.fold(
                onSuccess = { r ->
                    when {
                        r.id > 0L -> CreacionPropuesta.Creada(r.id, r.anNumber)
                        r.queued -> CreacionPropuesta.EnCola
                        else -> CreacionPropuesta.Fallo("No se pudo crear la actividad.")
                    }
                },
                onFailure = { e -> CreacionPropuesta.Fallo(e.toUserMessage("No se pudo crear la actividad.")) },
            )
            _state.update { it.copy(asistentePropuestas = it.asistentePropuestas + (clave to estado)) }
        }
    }

    fun discardProposal(turnoId: String, indice: Int) {
        val clave = clavePropuesta(turnoId, indice)
        _state.update { it.copy(asistentePropuestas = it.asistentePropuestas + (clave to CreacionPropuesta.Descartada)) }
    }

    fun send(
        text: String,
        parentId: Long? = null,
        attachmentUrl: String? = null,
        attachmentName: String? = null,
        confirmado: Boolean = false,
        // Un mensaje suelto (la ubicación) nunca se manda como respuesta: ni al hilo abierto ni al «Respondiendo a…» que hubiera.
        sinRespuesta: Boolean = false,
    ) {
        val ch = _state.value.selectedChannel ?: return
        if (text.isBlank() && attachmentUrl.isNullOrBlank()) return
        val effectiveParentId = if (sinRespuesta) null else parentId
            ?: _state.value.threadRoot?.id
            ?: _state.value.replyTo?.id
        // En la sala, una respuesta hereda el carril de su padre en la API; un mensaje nuevo va al carril elegido.
        val carril = if (effectiveParentId != null) _state.value.carrilDeRespuesta(effectiveParentId) else _state.value.carrilDeEnvio
        if (effectiveParentId == null && _state.value.sinDestino) {
            // La pantalla ya lo detiene antes; aquí se asegura que nada salga sin destino y el texto vuelve al redactor.
            _state.update { it.copy(faltaDestino = true, aviso = ChatSala.FALTA_DESTINO, draftRestore = text.ifBlank { null } ?: it.draftRestore) }
            return
        }
        val destino = ChatAsistente.destino(
            text, _state.value.channelSlug, effectiveParentId, !attachmentUrl.isNullOrBlank(), _state.value.asistenteEstado,
        )
        // API anterior: `@asistente` en #general no se publica; va al asistente y solo lo ve quien pregunta.
        if (destino == DestinoMensaje.PREGUNTAR_SIN_PUBLICAR) {
            preguntarAsistente(text.trim(), ch.id)
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(sending = true) }
            // El guardia revisa antes lo que va al cliente; si encuentra algo, se pregunta y no sale nada.
            if (carril != null && carril.externa && !confirmado && text.isNotBlank()) {
                val motivos = runCatching { withContext(Dispatchers.IO) { repo.guardiaCliente(text) } }.getOrDefault(emptyList())
                if (motivos.isNotEmpty()) {
                    _state.update {
                        it.copy(sending = false, guardiaPendiente = ChatGuardiaPendiente(text, effectiveParentId, carril, motivos))
                    }
                    return@launch
                }
            }
            if (effectiveParentId == null) soltarDestino(carril)
            runCatching {
                withContext(Dispatchers.IO) {
                    repo.send(
                        ch.id, text, effectiveParentId, attachmentUrl, attachmentName,
                        audienciaId = if (effectiveParentId == null) carril?.id else null, confirmarGuardia = confirmado,
                    )
                }
            }
                .onSuccess { msg ->
                    _state.update { s ->
                        val messages = if (effectiveParentId == null) {
                            conEnviado(s.messages, msg)
                        } else {
                            s.messages.map { m ->
                                if (m.id == effectiveParentId) m.copy(replyCount = m.replyCount + 1) else m
                            }
                        }
                        val threadReplies = if (effectiveParentId != null && s.threadRoot?.id == effectiveParentId) {
                            conEnviado(s.threadReplies, msg)
                        } else {
                            s.threadReplies
                        }
                        s.copy(
                            sending = false,
                            messages = messages,
                            threadReplies = threadReplies,
                            // La respuesta que se estaba redactando sigue abierta si lo que salió fue un mensaje suelto.
                            replyTo = if (sinRespuesta) s.replyTo else null,
                            aviso = if (msg.id > 0L) s.aviso else SIN_SENAL_SE_GUARDA,
                        )
                    }
                    refreshMessages(ch.id)
                    // Con los grupos encendidos el mensaje ya está en el canal; ahora sí se le pregunta al asistente.
                    // (Un mensaje que quedó en la cola sin señal todavía no está publicado: no se pregunta.)
                    if (destino == DestinoMensaje.PUBLICAR_Y_PREGUNTAR && msg.id > 0L) preguntarEnGrupo(text.trim(), ch.id)
                }
                .onFailure { e -> _state.update { it.copy(sending = false, messagesError = e.toUserMessage()) } }
        }
    }

    /** Una nota de voz grabada: se sube como adjunto de audio y sale como mensaje; el archivo de la caché se borra. */
    fun sendVoiceNote(file: java.io.File, duracionMs: Long? = null) {
        mandarGrabacion(file, duracionMs, esVideo = false)
    }

    /** Un mensaje de video ya revisado: se sube y sale; el archivo de la caché se borra. */
    fun mandarVideo(file: java.io.File, duracionMs: Long) = mandarGrabacion(file, duracionMs, esVideo = true)

    /** El destino se fija al grabar: cambiar de conversación o de carril mientras sube no lo manda a otro lado. */
    private fun mandarGrabacion(file: java.io.File, duracionMs: Long?, esVideo: Boolean) {
        val s = _state.value
        val canal = s.selectedChannel ?: return
        val padreId = s.threadRoot?.id ?: s.replyTo?.id
        val g = ChatGrabacionSinEnviar(guardadas.mudar(file), duracionMs, esVideo, canal.id, padreId, if (padreId == null) s.carrilDeEnvio?.id else null, motivo = "")
        guardadas.poner(g.paraGuardar())
        if (padreId == null && s.sinDestino) {
            // Se pasó a «Todo» mientras grababa: la grabación espera aquí a que elija a quién le llega.
            _state.update { it.copy(faltaDestino = true, grabacionesSinEnviar = it.grabacionesSinEnviar + g.copy(motivo = ChatSala.FALTA_DESTINO)) }
            return
        }
        if (padreId == null) soltarDestino(s.carrilDeEnvio)
        subirGrabacion(g)
    }

    fun reintentarGrabacion(g: ChatGrabacionSinEnviar) {
        val s = _state.value
        if (s.uploading || g !in s.grabacionesSinEnviar) return
        if (g.padreId == null && g.carrilId == null && s.selectedChannel?.id == g.canalId && s.esSala) {
            val destino = s.carrilDeEnvio ?: return avisarFaltaDestino()
            _state.update { it.copy(grabacionesSinEnviar = it.grabacionesSinEnviar - g) }
            soltarDestino(destino)
            val lista = g.copy(carrilId = destino.id)
            guardadas.poner(lista.paraGuardar())
            subirGrabacion(lista)
            return
        }
        subirGrabacion(g)
    }

    fun descartarGrabacion(g: ChatGrabacionSinEnviar) {
        _state.update { it.copy(grabacionesSinEnviar = it.grabacionesSinEnviar - g) }
        borrarGrabacion(g)
    }

    private fun borrarGrabacion(g: ChatGrabacionSinEnviar) {
        guardadas.quitar(g.archivo.name)
        runCatching { g.archivo.delete() }
    }

    private fun subirGrabacion(g: ChatGrabacionSinEnviar) {
        _state.update { it.copy(grabacionesSinEnviar = it.grabacionesSinEnviar - g) }
        var subida = g.subida
        subirYMandar(
            canalId = g.canalId,
            padreId = g.padreId,
            carrilId = g.carrilId,
            texto = "",
            duracionMs = g.duracionMs,
            subir = {
                subida ?: (if (g.esVideo) repo.subirVideo(g.archivo, g.duracionMs ?: 0L) else repo.uploadAttachment(Uri.fromFile(g.archivo), g.duracionMs))
                    .also {
                        subida = it
                        guardadas.poner(g.copy(subida = it).paraGuardar())
                    }
            },
            onEnviado = { borrarGrabacion(g) },
            onFalla = { motivo -> _state.update { it.copy(grabacionesSinEnviar = it.grabacionesSinEnviar + g.copy(motivo = motivo, subida = subida)) } },
        )
    }

    // ── Stickers ─────────────────────────────────────────────────────────────

    fun cargarStickers() {
        viewModelScope.launch {
            _state.update { it.copy(stickersError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.stickers() } }
                .onSuccess { lista -> _state.update { it.copy(stickers = lista) } }
                .onFailure { e -> _state.update { it.copy(stickersError = e.toUserMessage()) } }
        }
    }

    fun crearSticker(png: java.io.File, forma: String, onListo: () -> Unit) {
        if (_state.value.creandoSticker) return
        viewModelScope.launch {
            _state.update { it.copy(creandoSticker = true, stickersError = null) }
            runCatching { withContext(Dispatchers.IO) { repo.crearSticker(png, forma) } }
                .onSuccess { nuevo ->
                    _state.update { s -> s.copy(creandoSticker = false, stickers = listOf(nuevo) + s.stickers.orEmpty().filter { it.id != nuevo.id }) }
                    onListo()
                }
                .onFailure { e -> _state.update { it.copy(creandoSticker = false, stickersError = e.toUserMessage()) } }
            runCatching { png.delete() }
        }
    }

    fun quitarSticker(id: Long) {
        val antes = _state.value.stickers
        _state.update { s -> s.copy(stickersError = null, stickers = s.stickers?.filter { it.id != id }) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.quitarSticker(id) } }
                .onFailure { e -> _state.update { it.copy(stickers = antes, stickersError = e.toUserMessage()) } }
        }
    }

    fun guardarSticker(messageId: Long) {
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.guardarSticker(messageId) } }
                .onSuccess { s -> _state.update { st -> st.copy(aviso = "Guardado en tus stickers.", stickers = st.stickers?.let { l -> listOf(s) + l.filter { it.id != s.id } }) } }
                .onFailure { e -> _state.update { it.copy(aviso = e.toUserMessage()) } }
        }
    }

    fun uploadAndSend(uri: Uri, text: String = "", parentId: Long? = null) {
        val s = _state.value
        val canal = s.selectedChannel ?: return
        val padreId = parentId ?: s.threadRoot?.id ?: s.replyTo?.id
        if (padreId == null && s.sinDestino) {
            _state.update { it.copy(faltaDestino = true, aviso = ChatSala.FALTA_DESTINO, draftRestore = text.ifBlank { null } ?: it.draftRestore) }
            return
        }
        if (padreId == null) soltarDestino(s.carrilDeEnvio)
        subirYMandar(
            canalId = canal.id,
            padreId = padreId,
            carrilId = if (padreId == null) s.carrilDeEnvio?.id else null,
            texto = text,
            duracionMs = null,
            subir = { repo.uploadAttachment(uri, null) },
            onFalla = { motivo -> _state.update { it.copy(messagesError = motivo) } },
        )
    }

    /** [duracionMs]: notas de voz y videos; viaja en el campo `duracionMs` de la subida y del mensaje (API v2). */
    private fun subirYMandar(
        canalId: Long,
        padreId: Long?,
        carrilId: Long?,
        texto: String,
        duracionMs: Long?,
        subir: suspend () -> mx.nexara.mobile.nativeapp.data.api.ChatUploadResponse,
        onEnviado: () -> Unit = {},
        onFalla: (String) -> Unit,
    ) {
        viewModelScope.launch {
            _state.update { it.copy(uploading = true, messagesError = null) }
            runCatching {
                withContext(Dispatchers.IO) {
                    val upload = subir()
                    repo.send(canalId, texto, padreId, upload.url, upload.name, upload.duracionMs ?: duracionMs, audienciaId = carrilId)
                }
            }.onSuccess { msg ->
                onEnviado()
                // Si ya se abrió otra conversación, el mensaje no se dibuja en ella.
                if (_state.value.selectedChannel?.id != canalId) {
                    _state.update { it.copy(uploading = false, sending = false) }
                    return@onSuccess
                }
                _state.update { s ->
                    s.copy(
                        uploading = false,
                        sending = false,
                        messages = if (padreId == null) conEnviado(s.messages, msg)
                        else s.messages.map { m -> if (m.id == padreId) m.copy(replyCount = m.replyCount + 1) else m },
                        threadReplies = if (padreId != null && s.threadRoot?.id == padreId) conEnviado(s.threadReplies, msg) else s.threadReplies,
                        replyTo = null,
                        aviso = if (msg.id > 0L) s.aviso else SIN_SENAL_SE_GUARDA,
                    )
                }
                refreshMessages(canalId)
            }.onFailure { e ->
                _state.update { it.copy(uploading = false) }
                onFalla(e.toUserMessage())
            }
        }
    }

    // ── Ficha del canal, silencio y salida ───────────────────────────────────

    /**
     * `GET chat/channels/:id`. Falla en silencio a propósito: la ficha sólo
     * alimenta el menú de opciones, y un canal que no la devuelve tiene que
     * seguir leyéndose y escribiéndose igual.
     */
    fun loadChannelDetail(channelId: Long) {
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.channelDetail(channelId) } }
                .onSuccess(::aplicarDetalle)
        }
    }

    private fun aplicarDetalle(detail: ChatChannelDetailDto) = _state.update { s ->
        if (s.selectedChannel?.id != detail.id) s
        else s.copy(
            channelDetail = detail,
            // El conteo de miembros de la ficha es el bueno: el del listado se queda viejo en cuanto alguien entra.
            selectedChannel = s.selectedChannel.copy(memberCount = detail.memberCount, topic = detail.topic ?: s.selectedChannel.topic),
            channels = s.channels.map { if (it.id == detail.id) it.copy(memberCount = detail.memberCount) else it },
        )
    }

    fun toggleMuted() {
        val s = _state.value
        val channelId = s.selectedChannel?.id ?: return
        if (!s.canMuteChannel) return
        val target = !s.isMuted
        _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.setMuted(channelId, target) } }
                .onSuccess { detail ->
                    _state.update { it.copy(channelActionLoading = false, channelDetail = detail) }
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            channelActionError = e.toUserMessage(
                                if (target) "No se pudo silenciar el canal"
                                else "No se pudo reactivar el canal",
                            ),
                        )
                    }
                }
        }
    }

    /**
     * Salir del canal. Al lograrlo se vuelve a la lista y se recarga: el canal
     * ya no debe aparecer, y dejarlo pintado es prometer un acceso que el
     * servidor ya quitó.
     */
    fun leaveChannel(onLeft: () -> Unit = {}) {
        val channelId = _state.value.selectedChannel?.id ?: return
        _state.update { it.copy(channelActionLoading = true, channelActionError = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.leaveChannel(channelId) } }
                .onSuccess {
                    _state.update { it.copy(channelActionLoading = false) }
                    clearChannel()
                    refreshChannels()
                    onLeft()
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            channelActionLoading = false,
                            channelActionError = e.toUserMessage("No se pudo salir del canal"),
                        )
                    }
                }
        }
    }

    // ── Búsqueda de mensajes ─────────────────────────────────────────────────

    /**
     * Abre o cierra el panel de búsqueda. Con un canal abierto arranca acotada
     * a ese canal, que es lo que casi siempre se busca; el interruptor la
     * amplía a toda la organización.
     */
    fun toggleSearch() {
        val opening = !_state.value.showSearch
        _state.update {
            it.copy(
                showSearch = opening,
                searchInChannel = opening && it.selectedChannel != null,
                searchError = null,
                searchResults = if (opening) it.searchResults else emptyList(),
            )
        }
    }

    fun setSearchQuery(v: String) = _state.update { it.copy(searchQuery = v) }

    fun setSearchInChannel(v: Boolean) {
        _state.update { it.copy(searchInChannel = v) }
        if (_state.value.searchQuery.trim().length >= 2) runSearch()
    }

    fun runSearch() {
        val s = _state.value
        val q = s.searchQuery.trim()
        if (q.length < 2) {
            _state.update {
                it.copy(searchResults = emptyList(), searchError = "Escribe al menos dos letras")
            }
            return
        }
        val channelId = if (s.searchInChannel) s.selectedChannel?.id else null
        _state.update { it.copy(searchLoading = true, searchError = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.searchMessages(q, channelId) } }
                .onSuccess { hits ->
                    _state.update { it.copy(searchLoading = false, searchResults = hits) }
                }
                .onFailure { e ->
                    _state.update {
                        it.copy(
                            searchLoading = false,
                            searchResults = emptyList(),
                            searchError = e.toUserMessage("No se pudo buscar"),
                        )
                    }
                }
        }
    }

    /**
     * Salta de un resultado a su canal. Si el canal no está en la lista local
     * —búsqueda global sobre un canal público al que no pertenezco— se refresca
     * primero: sin eso el toque no hacía nada y parecía una pantalla rota.
     */
    fun openSearchHit(hit: ChatSearchHitDto) {
        // El mensaje al que se va: una respuesta de hilo vive bajo su mensaje de arriba, que es el que está en la lista.
        val destino = hit.parentId ?: hit.id
        // Ya estoy en esa conversación: la búsqueda se cierra y la lista salta al mensaje (antes solo se cerraba).
        if (_state.value.selectedChannel?.id == hit.channelId) {
            _state.update { it.copy(showSearch = false) }
            irAlMensaje(hit.channelId, destino, abrirHilo = hit.parentId != null)
            return
        }
        val existing = _state.value.channels.firstOrNull { it.id == hit.channelId }
        if (existing != null) {
            _state.update { it.copy(showSearch = false, salto = ChatSalto(existing.id, destino, hit.parentId != null)) }
            selectChannel(existing)
            return
        }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.channels() } }
                .onSuccess { list ->
                    _state.update { s -> s.copy(channels = sortChannels(list, s.favoriteChannelIds)) }
                    val found = _state.value.channels.firstOrNull { it.id == hit.channelId }
                    if (found != null) {
                        _state.update { it.copy(showSearch = false, salto = ChatSalto(found.id, destino, hit.parentId != null)) }
                        selectChannel(found)
                    } else {
                        _state.update {
                            it.copy(searchError = "El canal de ese mensaje ya no está a tu alcance", aviso = "Esa conversación ya no está a tu alcance")
                        }
                    }
                }
                .onFailure { e ->
                    _state.update { it.copy(searchError = e.toUserMessage("No se pudo abrir el canal"), aviso = e.toUserMessage("No se pudo abrir el canal")) }
                }
        }
    }
}

private fun channelPrefix(kind: String): String = when (kind.uppercase()) {
    "DIRECT", "PRIVATE" -> ""
    else -> "# "
}

private fun channelIcon(kind: String): ImageVector? = when (kind.uppercase()) {
    "PRIVATE" -> Icons.Outlined.Lock
    else -> null
}

private fun channelKindLabel(kind: String): String = ChatFormato.etiquetaTipo(kind)

private fun isPdfAttachment(name: String?, url: String?): Boolean {
    val hint = (name ?: url ?: "").lowercase()
    return hint.endsWith(".pdf")
}

private fun isImageAttachment(name: String?, url: String?): Boolean {
    if (isPdfAttachment(name, url)) return false
    val hint = (name ?: url ?: "").lowercase()
    return hint.endsWith(".jpg") ||
        hint.endsWith(".jpeg") ||
        hint.endsWith(".png") ||
        hint.endsWith(".gif") ||
        hint.endsWith(".webp") ||
        hint.endsWith(".bmp") ||
        hint.contains("image/")
}

private fun openChatAttachment(
    context: Context,
    scope: CoroutineScope,
    url: String,
    name: String?,
    onPdfReady: (File) -> Unit,
    onLoading: (Boolean) -> Unit,
) {
    scope.launch {
        onLoading(true)
        runCatching {
            withContext(Dispatchers.IO) { downloadAuthedToCache(context, url, name) }
        }.onSuccess { file ->
            if (isPdfAttachment(name, url)) {
                onPdfReady(file)
            } else {
                openFile(context, file)
            }
        }.onFailure {
            openExternalUrl(context, toAbsoluteAssetUrl(url))
        }
        onLoading(false)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    // La barra superior de quien lo aloja (Core o portal) ya trae título y flecha de volver.
    @Suppress("UNUSED_PARAMETER") onBack: (() -> Unit)? = null,
    initialChannelId: Long? = null,
    initialMessageId: Long? = null,
    /**
     * Avisa cuando se abre o se cierra una conversación. Quien aloja la pantalla puede esconder su
     * barra de título y la barra inferior mientras hay una abierta (el redactor queda al fondo y la
     * conversación trae su propia barra con flecha de volver).
     */
    onConversacion: (Boolean) -> Unit = {},
    /** «Crear actividad desde este mensaje»: abre «Asignar con IA» con el texto (null = la cuenta no lo tiene). */
    onCrearActividad: ((String) -> Unit)? = null,
    /**
     * Entrar directo al chat privado de Nexi (la burbuja de tabletas, como la burbuja única de la web:
     * «a primera instancia te abra el chat con la IA», Adam 16-12-2026). Se abre en cuanto el estado dice que la
     * persona lo tiene; sin él se queda la lista. [onAsistenteAbierto] avisa para que quien aloja apague su bandera.
     */
    abrirAsistente: Boolean = false,
    onAsistenteAbierto: () -> Unit = {},
    /**
     * «Escribir» desde otra pantalla (fila de persona, «Pedir más información» de Aprobaciones): abre el mensaje directo con esa
     * persona (`POST chat/dm`) y deja [initialBorrador] en el redactor. [onDmAbierto] avisa para que quien aloja apague su bandera.
     */
    initialDmUserId: Long? = null,
    initialBorrador: String? = null,
    onDmAbierto: () -> Unit = {},
    /** Tableta acostada: la lista y la conversación van en dos paneles con el mismo modelo (`ConsoleNavHost`). */
    panel: ChatPanel = ChatPanel.TODO,
) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val vm: ChatViewModel = viewModel(factory = object : androidx.lifecycle.ViewModelProvider.Factory {
        override fun <T : androidx.lifecycle.ViewModel> create(c: Class<T>): T {
            @Suppress("UNCHECKED_CAST")
            return ChatViewModel(ctx.applicationContext as Application) as T
        }
    })
    val completo = vm.state.collectAsState()
    // El panel de la lista no sabe qué está abierto (de eso se encarga el otro): se queda siempre en la lista.
    val enLista = panel == ChatPanel.LISTA
    val state by remember(completo, enLista) {
        derivedStateOf { if (enLista) completo.value.copy(selectedChannel = null, asistenteAbierto = false) else completo.value }
    }
    var draft by remember { mutableStateOf("") }
    // Menciones del borrador: se ven como «@Nombre» y su código va aparte hasta enviar (Adam, 12-12-2026).
    val draftMenciones = remember { mutableStateListOf<ChatMencionesBorrador.Mencion>() }
    val threadMenciones = remember { mutableStateListOf<ChatMencionesBorrador.Mencion>() }

    // Lista de conversaciones: búsqueda local y un filtro a la vez.
    var listQuery by rememberSaveable { mutableStateOf("") }
    var listFilter by rememberSaveable { mutableStateOf(ChatListFilter.TODOS) }
    /** true tras pedir «Buscar en mensajes»: abre la pantalla de búsqueda con los resultados de `chat/search`. */
    var buscandoEnMensajes by rememberSaveable { mutableStateOf(false) }
    // La búsqueda en los mensajes ocupa la pantalla entera (como una conversación): el anfitrión esconde su barra.
    val busquedaAbierta = buscandoEnMensajes && listQuery.trim().length >= 2 && state.selectedChannel == null && !state.asistenteAbierto
    val enConversacion = state.selectedChannel != null || state.asistenteAbierto || busquedaAbierta
    LaunchedEffect(enConversacion) { onConversacion(enConversacion) }
    DisposableEffect(Unit) { onDispose { onConversacion(false) } }

    LaunchedEffect(abrirAsistente, state.asistenteEstado?.privado) {
        if (enLista || !abrirAsistente || state.asistenteEstado?.privado != true) return@LaunchedEffect
        vm.abrirAsistente()
        onAsistenteAbierto()
    }

    LaunchedEffect(initialDmUserId) {
        val userId = initialDmUserId?.takeUnless { enLista } ?: return@LaunchedEffect
        vm.openDm(userId)
        if (!initialBorrador.isNullOrBlank() && draft.isBlank()) draft = initialBorrador
        onDmAbierto()
    }

    LaunchedEffect(initialChannelId, state.channels) {
        val channelId = initialChannelId?.takeUnless { enLista } ?: return@LaunchedEffect
        if (state.selectedChannel?.id == channelId) return@LaunchedEffect
        state.channels.firstOrNull { it.id == channelId }?.let { vm.selectChannel(it) }
    }

    LaunchedEffect(initialMessageId, state.messages, state.selectedChannel) {
        val msgId = initialMessageId ?: return@LaunchedEffect
        if (msgId <= 0L) return@LaunchedEffect
        val channel = state.selectedChannel ?: return@LaunchedEffect
        if (state.threadRoot?.id == msgId) return@LaunchedEffect
        val msg = state.messages.find { it.id == msgId }
        if (msg != null) {
            vm.openThread(msg)
        } else if (state.jumpTargetId != msgId && !state.refreshingMessages) {
            // No está en la última página: se pide la ventana centrada en él.
            vm.jumpToMessage(channel.id, msgId)
        }
    }

    var threadDraft by remember { mutableStateOf("") }
    var entityMentionTarget by remember { mutableStateOf(EntityMentionTarget.Main) }
    var pdfFile by remember { mutableStateOf<File?>(null) }
    var openingAttachment by remember { mutableStateOf(false) }
    var attachMenuExpanded by remember { mutableStateOf(false) }

    // La hoja «Nueva conversación».
    var showNewConversation by remember { mutableStateOf(false) }
    /** El mensaje que se va a eliminar (pide confirmación); `pedirEliminar` solo lo llega a ofrecer el menú de quien puede. */
    var mensajePorEliminar by remember { mutableStateOf<ChatMessageDto?>(null) }
    val pedirEliminar: (ChatMessageDto) -> Unit = { mensajePorEliminar = it }

    val onAttachmentPicked: (Uri) -> Unit = { uri ->
        vm.uploadAndSend(uri, ChatMencionesBorrador.aMarkdown(draft, draftMenciones.toList()))
        draft = ""
        draftMenciones.clear()
    }
    val onThreadAttachmentPicked: (Uri) -> Unit = { uri ->
        val rootId = state.threadRoot?.id
        vm.uploadAndSend(uri, ChatMencionesBorrador.aMarkdown(threadDraft, threadMenciones.toList()), parentId = rootId)
        threadDraft = ""
        threadMenciones.clear()
    }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) onAttachmentPicked(uri)
    }
    val pdfPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) onAttachmentPicked(uri)
    }
    val threadImagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) onThreadAttachmentPicked(uri)
    }
    val threadPdfPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) onThreadAttachmentPicked(uri)
    }

    val openAttachment: (String, String?) -> Unit = { url, name ->
        openChatAttachment(
            context = ctx,
            scope = scope,
            url = url,
            name = name,
            onPdfReady = { pdfFile = it },
            onLoading = { openingAttachment = it },
        )
    }

    val linkUserId = state.currentUserId
    val abrirPersona = LocalAbrirPersona.current
    val openEntityLink: (String) -> Unit = remember(ctx, linkUserId, abrirPersona) {
        { href -> openChatEntityLink(ctx, href, linkUserId, abrirPersona) }
    }

    // Un aviso corto de lo que acaba de pasar («Reenviado a …», «Ya no estás en …»): también con la lista a la vista.
    LaunchedEffect(state.aviso) {
        val aviso = state.aviso?.takeUnless { enLista } ?: return@LaunchedEffect
        android.widget.Toast.makeText(ctx, aviso, android.widget.Toast.LENGTH_SHORT).show()
        vm.consumirAviso()
    }

    // El asistente no pudo contestar: la pregunta vuelve al redactor (si no se escribió otra cosa).
    LaunchedEffect(state.draftRestore) {
        val texto = state.draftRestore?.takeUnless { enLista } ?: return@LaunchedEffect
        if (draft.isBlank()) draft = texto
        vm.consumeDraftRestore()
    }

    if (pdfFile != null) {
        PdfViewerScreen(
            file = pdfFile!!,
            title = pdfFile!!.name,
            onClose = { pdfFile = null },
        )
        return
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    var isScreenActive by remember { mutableStateOf(lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            isScreenActive = when (event) {
                Lifecycle.Event.ON_RESUME -> true
                Lifecycle.Event.ON_PAUSE -> false
                else -> isScreenActive
            }
            // Con dos paneles, la presencia la avisa uno solo.
            if (enLista) return@LifecycleEventObserver
            if (event == Lifecycle.Event.ON_RESUME) {
                RealtimeBus.setPresenceOnline()
                vm.onAppResume()
            } else if (event == Lifecycle.Event.ON_PAUSE) {
                RealtimeBus.setPresenceAway()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Conversación visible: su push no se muestra y se quita su notificación apilada.
    val visibleThreadId = state.selectedChannel?.id?.takeIf { isScreenActive }?.toString()
    DisposableEffect(visibleThreadId) {
        visibleThreadId?.let { ActiveConversation.open(ctx, it) }
        onDispose { visibleThreadId?.let { ActiveConversation.close(it) } }
    }

    LaunchedEffect(state.selectedChannel?.id, isScreenActive) {
        val channelId = state.selectedChannel?.id ?: return@LaunchedEffect
        if (!isScreenActive) return@LaunchedEffect
        while (isScreenActive) {
            delay(3_000)
            if (!isScreenActive) break
            vm.pollNewMessages(channelId)
        }
    }

    LaunchedEffect(state.selectedChannel, isScreenActive) {
        if (panel != ChatPanel.CONVERSACION && state.selectedChannel == null && !state.loading && isScreenActive) {
            while (isScreenActive) {
                delay(15_000)
                if (!isScreenActive) break
                vm.refreshChannels()
            }
        }
    }

    // Chat privado con Nexi: pantalla propia, con su flecha de volver a la lista.
    if (state.asistenteAbierto) {
        AsistentePrivadoScreen(
            estado = state.asistenteEstado,
            tarjetas = state.ligaTarjetas,
            nombreDeCanal = { id -> state.channels.firstOrNull { it.id == id }?.let { "${channelPrefix(it.kind)}${it.name}" } },
            onPedirLigas = { vm.pedirLigasDe(it) },
            onVolver = { vm.cerrarAsistente() },
            onAbrirDm = { userId ->
                vm.cerrarAsistente()
                vm.openDm(userId)
            },
            onOpenLink = openEntityLink,
            onRespondio = { vm.refrescarEstadoAsistente() },
        )
        return
    }

    val channel = state.selectedChannel
    // «Prospectos»: en vez del canal corrido, un hilo por prospecto (`ChatMesaViews.kt`).
    if (channel != null && ChatMesa.esMesa(state.channelSlug)) {
        ChatMesaScreen(
            canal = channel,
            // Cada mensaje nuevo que llega al canal (socket o sondeo) refresca la lista y el hilo abierto.
            ultimoMensajeId = state.messages.lastOrNull()?.id ?: 0L,
            onVolver = { vm.clearChannel() },
        )
        return
    }
    if (channel != null) {
        // Atrás dentro de una conversación vuelve a la lista de conversaciones, no sale del Chat.
        BackHandler(onBack = { vm.clearChannel() })
        val listState = rememberLazyListState()
        val prevMessageCount = remember { mutableIntStateOf(0) }
        var channelMenuExpanded by remember { mutableStateOf(false) }
        // Llamadas: dos íconos a la vista, llamar y videollamada (18-12-2026); solo con el módulo encendido.
        val llamadasEncendidas by produceState(false) { value = mx.nexara.mobile.nativeapp.llamadas.LlamadasRepository(ctx).activo() }
        val aQuienLlamar = mx.nexara.mobile.nativeapp.llamadas.LlamadaTextos.destinatarios(
            kind = channel.kind,
            peerId = channel.peer?.id,
            miembros = state.channelDetail?.members?.map { it.id },
            yoId = state.currentUserId,
            supervisada = channel.supervised || state.channelDetail?.readOnly == true,
            conCliente = mx.nexara.mobile.nativeapp.llamadas.LlamadaTextos.conversacionConCliente(state.channelDetail?.conCliente, channel.slug),
        )
        // Salir de un canal borra la membresía en el servidor; se confirma.
        var confirmLeave by remember { mutableStateOf(false) }
        var porQuitar by remember(channel.id) { mutableStateOf<ChatChannelMemberDto?>(null) }
        val puedeAgregar = channel.kind.uppercase() != "DIRECT" && state.channelDetail?.readOnly != true && state.channelDetail?.puedeAgregar != false
        val nexiEnCanal = channel.kind.uppercase() != "DIRECT" && ChatAsistente.sePuedeArrobar(state.channelSlug, state.asistenteEstado)
        val canEditTopic = channel.kind.uppercase() != "DIRECT"
        val galeriaFotoCanal = androidx.activity.compose.rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia(),
        ) { uri -> if (uri != null) vm.ponerFotoCanal(uri) }
        val camaraFotoCanal = mx.nexara.mobile.nativeapp.ui.common.rememberCameraCapture { media -> vm.ponerFotoCanal(media.uri) }
        // ── Chat premium (20-12-2026): fijados, adjuntar, reenviar y ubicación ──
        val fijados = remember(state.pinnedMessages) { ChatFijados.ordenar(state.pinnedMessages) }
        var fijadoIdx by remember(channel.id) { mutableIntStateOf(0) }
        var verFijados by remember(channel.id) { mutableStateOf(false) }
        var verAdjuntar by remember(channel.id) { mutableStateOf(false) }
        var reenviarConsulta by remember(state.reenviarMsg?.id) { mutableStateOf("") }
        val asegurarUbicacion = mx.nexara.mobile.nativeapp.ui.common.rememberAsegurarUbicacion()
        val camaraAdjuntar = mx.nexara.mobile.nativeapp.ui.common.rememberCameraCapture { media ->
            if (vm.state.value.threadRoot != null) onThreadAttachmentPicked(media.uri) else onAttachmentPicked(media.uri)
        }
        var grabarVideo by remember(channel.id) { mutableStateOf(false) }
        var verStickers by remember(channel.id) { mutableStateOf(false) }
        val abrirStickers: () -> Unit = { verStickers = true; vm.cargarStickers() }
        val compartirUbicacion: () -> Unit = {
            asegurarUbicacion {
                if (!mx.nexara.mobile.nativeapp.util.DeviceLocation.hasPermission(ctx)) {
                    vm.avisar(ChatUbicacion.falla(tienePermiso = false))
                } else {
                    vm.ubicacionObteniendo(true)
                    scope.launch {
                        val coords = mx.nexara.mobile.nativeapp.util.DeviceLocation.current(ctx, highAccuracy = true)
                        if (coords == null) {
                            vm.ubicacionObteniendo(false)
                            vm.avisar(ChatUbicacion.falla(tienePermiso = true))
                        } else {
                            vm.compartirUbicacion(coords.lat, coords.lng)
                        }
                    }
                }
            }
        }
        // Un resultado de búsqueda de OTRA conversación: ya abierta y con sus mensajes, la lista salta a él.
        LaunchedEffect(state.salto, state.selectedChannel?.id, state.messages, state.refreshingMessages) {
            val destino = state.salto ?: return@LaunchedEffect
            if (state.selectedChannel?.id != destino.channelId || state.messages.isEmpty() || state.refreshingMessages) return@LaunchedEffect
            vm.irAlMensaje(destino.channelId, destino.messageId, destino.abrirHilo)
        }
        val messageListItems = remember(state.messages, state.unreadBoundaryAt, state.currentUserId, state.carrilActivo, state.esSala) {
            val visibles = if (state.esSala) ChatSala.filtrar(state.messages, state.carrilActivo) else state.messages
            buildChatListItems(visibles, state.currentUserId, state.unreadBoundaryAt)
        }

        LaunchedEffect(state.messages.size) {
            // Con un salto pendiente no se arrastra la lista al final: el
            // destino es el mensaje del enlace, no el último del canal.
            if (state.jumpTargetId != null) {
                prevMessageCount.intValue = state.messages.size
                return@LaunchedEffect
            }
            if (state.messages.isNotEmpty()) {
                val lastIndex = state.messages.lastIndex
                if (state.messages.size >= prevMessageCount.intValue) {
                    listState.animateScrollToItem(lastIndex)
                }
                prevMessageCount.intValue = state.messages.size
            }
        }

        // Salto a un mensaje concreto (`?channel&msg`): los encabezados
        // condicionales del LazyColumn desplazan el índice de la lista.
        LaunchedEffect(state.jumpTargetId, messageListItems, state.showSearch) {
            // Con la búsqueda abierta la lista no está en pantalla: el salto espera a que se cierre.
            if (state.showSearch) return@LaunchedEffect
            val target = state.jumpTargetId ?: return@LaunchedEffect
            val index = messageListItems.indexOfFirst {
                it is ChatListItem.Message && it.msg.id == target
            }
            if (index < 0) return@LaunchedEffect
            val leading = listOf(
                state.channelActionError != null,
                state.messagesError != null,
            ).count { it }
            listState.animateScrollToItem(index + leading)
            prevMessageCount.intValue = state.messages.size
            vm.clearJumpTarget()
        }

        // Búsqueda dentro del chat: pantalla propia con filtros por tipo y por persona (la lista y el redactor esperan debajo).
        if (state.showSearch) {
            BackHandler(onBack = { vm.toggleSearch() })
            Box(Modifier.fillMaxSize().nxFondoProfundo()) {
                ChatBuscarPantalla(
                    state = state,
                    vm = vm,
                    enCanal = state.searchInChannel,
                    nombreCanal = "${chatPrefijoCanal(channel.kind)}${channel.name}",
                    onVolver = { vm.toggleSearch() },
                )
            }
            return
        }

        val enHilo = state.threadRoot != null
        val destinoLiga = if (enHilo) EntityMentionTarget.Thread else EntityMentionTarget.Main
        val hilo = state.threadRoot
        // Una pantalla a la vez (la conversación, su info o un hilo); las hojas van encima de cualquiera de las tres.
        Box(Modifier.fillMaxSize()) {
        when {
        state.verInfo && state.verCompartido -> ChatCompartidoPantalla(
            nombre = "${chatPrefijoCanal(channel.kind)}${channel.name}",
            estado = state.compartido,
            onPedir = { tipo, mas -> vm.pedirCompartido(tipo, mas) },
            onVolver = { vm.verCompartido(false) },
            onAbrirArchivo = openAttachment,
            onAbrirLink = openEntityLink,
            onIrAlMensaje = { x ->
                vm.cerrarInfo()
                vm.irAlMensaje(channel.id, x.parentId ?: x.id, abrirHilo = x.parentId != null)
            },
        )
        state.verInfo -> ChatInfoPantalla(
            canal = channel,
            detalle = state.channelDetail,
            yoId = state.currentUserId,
            compartido = state.compartido,
            silenciado = state.isMuted,
            ocupado = state.channelActionLoading,
            error = state.channelActionError,
            acciones = ChatInfoAcciones(
                onVolver = { vm.cerrarInfo() },
                onBuscar = { vm.cerrarInfo(); vm.toggleSearch() },
                onLlamar = if (llamadasEncendidas && aQuienLlamar.isNotEmpty()) {
                    { video -> ctx.startActivity(mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity.llamar(ctx, aQuienLlamar, video = video)) }
                } else {
                    null
                },
                onSilenciar = if (state.canMuteChannel) ({ vm.toggleMuted() }) else null,
                onVerCompartido = { vm.verCompartido(true) },
                onAgregar = if (puedeAgregar) ({ vm.setShowInviteMember(true) }) else null,
                onQuitar = { porQuitar = it },
                onFoto = if (canEditTopic && ChatIconoCanal.llevaFoto(channel.kind) && state.channelDetail?.readOnly != true) {
                    { galeriaFotoCanal.launch(androidx.activity.result.PickVisualMediaRequest(androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly)) }
                } else {
                    null
                },
                onTema = if (canEditTopic && state.channelDetail?.readOnly != true) ({ vm.setShowEditTopic(true) }) else null,
                onSalir = if (state.canLeaveChannel) ({ confirmLeave = true }) else null,
            ),
        )
        hilo != null -> ChatHiloPantalla(
            raiz = hilo,
            respuestas = state.threadReplies,
            cargando = state.threadLoading,
            error = state.threadError,
            conversacion = "${chatPrefijoCanal(channel.kind)}${channel.name}",
            onVolver = { vm.closeThread() },
            onReintentar = { vm.loadThreadReplies(channel.id, hilo.id) },
            onInfo = { vm.abrirInfoMensaje(it) },
            mensaje = { m ->
                ChatMessageCard(
                    m,
                    currentUserId = state.currentUserId,
                    showThreadHint = false,
                    onOpenThread = {},
                    // Ya se está en el hilo: responder es escribir aquí mismo.
                    onReply = {},
                    onReact = { x, emoji -> vm.react(x.id, emoji) },
                    onEdit = { vm.setEditingMessage(it) },
                    onPin = { vm.pinMessage(it.id) },
                    onOpenAttachment = openAttachment,
                    onOpenEntityLink = openEntityLink,
                    tarjetas = state.ligaTarjetas,
                    onCrearActividad = onCrearActividad,
                    onEliminar = pedirEliminar,
                    onReenviar = { vm.abrirReenviar(it) },
                    onGuardarSticker = { vm.guardarSticker(it.id) },
                    onInfo = { vm.abrirInfoMensaje(it) },
                    enHilo = true,
                )
            },
            redactor = {
                ChatGrabacionesSinEnviar(state.grabacionesSinEnviar.de(channel.id, hilo.id), state.uploading, { vm.reintentarGrabacion(it) }, { vm.descartarGrabacion(it) })
                val destinoDelHilo = state.carrilDeRespuesta(hilo.id)
                destinoDelHilo?.let { ChatSalaDondeEscribes(it) }
                val notaDelHilo = rememberNotaDeVoz { archivo, ms -> vm.sendVoiceNote(archivo, ms) }
                ChatComposeBar(
                    draft = threadDraft,
                    onDraftChange = {
                        threadDraft = it
                        if (it.isEmpty()) threadMenciones.clear()
                    },
                    onSend = {
                        val t = ChatMencionesBorrador.aMarkdown(threadDraft, threadMenciones.toList())
                        threadDraft = ""
                        threadMenciones.clear()
                        vm.send(t, parentId = hilo.id)
                    },
                    onPickActivity = {},
                    onPickEvidence = {},
                    attachMenuExpanded = false,
                    onAttachClick = { verAdjuntar = true },
                    onAttachMenuDismiss = {},
                    onPickImage = {},
                    onPickPdf = {},
                    placeholder = "Responder en el hilo…",
                    sending = state.sending,
                    uploading = state.uploading,
                    nota = notaDelHilo,
                    adjuntarEnHoja = true,
                    // Nexi no contesta dentro de un hilo: ahí no se ofrece.
                    arroba = ChatArrobaEnBarra(state.mencionables, conNexi = false, threadMenciones),
                    destino = destinoDelHilo,
                    onPickCamera = camaraAdjuntar,
                    onGrabarVideo = { grabarVideo = true },
                    onStickers = abrirStickers,
                )
            },
        )
        else -> Scaffold(
            modifier = Modifier.nxFondoProfundo(),
            containerColor = Color.Transparent,
            topBar = {
                Column {
                ChatCabeceraConversacion(
                    canal = channel,
                    subtitulo = if (state.typingUsers.isNotEmpty()) {
                        val nombres = state.typingUsers.values.map { it.nombre }
                        when (nombres.size) {
                            1 -> "${nombres.first()} escribe…"
                            2 -> "${nombres[0]} y ${nombres[1]} escriben…"
                            else -> "${nombres.take(2).joinToString(", ")} y otros escriben…"
                        }
                    } else {
                        ChatFormato.subtituloCabecera(
                            kind = channel.kind,
                            topic = channel.topic,
                            miembros = channel.memberCount,
                            silenciado = state.isMuted,
                            soloLectura = state.channelDetail?.readOnly == true,
                        )
                    },
                    escribiendo = state.typingUsers.isNotEmpty(),
                    onVolver = { vm.clearChannel() },
                    onInfo = { vm.abrirInfo() },
                ) {
                    if (llamadasEncendidas && aQuienLlamar.isNotEmpty()) {
                        // Llamar y videollamada a la vista, como en la web (Adam 18-12-2026: «falta el icono
                        // de llamada o videollamada en el chat»); la búsqueda se va al menú ⋮.
                        ChatBotonCircular(Icons.Default.Call, "Llamar", {
                            ctx.startActivity(mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity.llamar(ctx, aQuienLlamar, video = false))
                        })
                        ChatBotonCircular(Icons.Default.Videocam, "Videollamada", {
                            ctx.startActivity(mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity.llamar(ctx, aQuienLlamar, video = true))
                        })
                    }
                    Box {
                        ChatBotonCircular(Icons.Default.MoreHoriz, "Opciones del canal", { channelMenuExpanded = true })
                            DropdownMenu(
                                expanded = channelMenuExpanded,
                                onDismissRequest = { channelMenuExpanded = false },
                            ) {
                                DropdownMenuItem(
                                    text = { Text(if (channel.kind.uppercase() == "DIRECT") "Info del contacto" else "Info del grupo") },
                                    leadingIcon = { Icon(Icons.Outlined.Info, contentDescription = null) },
                                    onClick = {
                                        channelMenuExpanded = false
                                        vm.abrirInfo()
                                    },
                                )
                                DropdownMenuItem(
                                    text = { Text("Buscar en el chat") },
                                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                                    onClick = {
                                        channelMenuExpanded = false
                                        vm.toggleSearch()
                                    },
                                )
                                // «Actualizar» vive aquí (y en el gesto de jalar): como ícono suelto le quitaba el ancho al título y partía «Canal público · 9 miembros».
                                DropdownMenuItem(
                                    text = { Text("Actualizar") },
                                    leadingIcon = { Icon(Icons.Default.Refresh, contentDescription = null) },
                                    onClick = {
                                        channelMenuExpanded = false
                                        vm.refreshMessages(channel.id)
                                    },
                                )
                                if (puedeAgregar) {
                                    DropdownMenuItem(
                                        text = { Text("Agregar al grupo") },
                                        leadingIcon = { Icon(Icons.Default.PersonAdd, contentDescription = null) },
                                        onClick = {
                                            channelMenuExpanded = false
                                            vm.setShowInviteMember(true)
                                        },
                                    )
                                }
                                // Foto del canal (Adam, 18-12-2026): galería o cámara; quitarla si ya tiene. Quien puede escribir.
                                if (canEditTopic && ChatIconoCanal.llevaFoto(channel.kind) && state.channelDetail?.readOnly != true) {
                                    DropdownMenuItem(
                                        text = { Text(if (channel.fotoUrl.isNullOrBlank()) "Poner foto (galería)" else "Cambiar foto (galería)") },
                                        leadingIcon = { Icon(Icons.Default.Image, contentDescription = null) },
                                        enabled = !state.channelActionLoading,
                                        onClick = {
                                            channelMenuExpanded = false
                                            galeriaFotoCanal.launch(
                                                androidx.activity.result.PickVisualMediaRequest(
                                                    androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly,
                                                ),
                                            )
                                        },
                                    )
                                    DropdownMenuItem(
                                        text = { Text("Tomar foto del canal") },
                                        leadingIcon = { Icon(Icons.Default.PhotoCamera, contentDescription = null) },
                                        enabled = !state.channelActionLoading,
                                        onClick = {
                                            channelMenuExpanded = false
                                            camaraFotoCanal()
                                        },
                                    )
                                    if (!channel.fotoUrl.isNullOrBlank()) {
                                        DropdownMenuItem(
                                            text = { Text("Quitar foto") },
                                            leadingIcon = { Icon(Icons.Default.Delete, contentDescription = null) },
                                            enabled = !state.channelActionLoading,
                                            onClick = {
                                                channelMenuExpanded = false
                                                vm.ponerFotoCanal(null)
                                            },
                                        )
                                    }
                                }
                                if (canEditTopic) {
                                    DropdownMenuItem(
                                        text = { Text("Editar tema") },
                                        leadingIcon = { Icon(Icons.Default.Edit, contentDescription = null) },
                                        onClick = {
                                            channelMenuExpanded = false
                                            vm.setShowEditTopic(true)
                                        },
                                    )
                                }
                                // Silenciar y salir: los dos ajustes que sólo
                                // existían en la web y que se buscan justo
                                // cuando el teléfono no para de vibrar.
                                if (state.canMuteChannel) {
                                    DropdownMenuItem(
                                        text = { Text(if (state.isMuted) "Reactivar avisos" else "Silenciar canal") },
                                        leadingIcon = {
                                            Icon(
                                                if (state.isMuted) Icons.Default.Notifications
                                                else Icons.Default.NotificationsOff,
                                                contentDescription = null,
                                            )
                                        },
                                        enabled = !state.channelActionLoading,
                                        onClick = {
                                            channelMenuExpanded = false
                                            vm.toggleMuted()
                                        },
                                    )
                                }
                                if (state.canLeaveChannel) {
                                    DropdownMenuItem(
                                        text = { Text("Salir del canal") },
                                        leadingIcon = { Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null) },
                                        enabled = !state.channelActionLoading,
                                        onClick = {
                                            channelMenuExpanded = false
                                            confirmLeave = true
                                        },
                                    )
                                }
                            }
                    }
                }
                // «Fijado · 1 de 2»: el mensaje fijado a la vista, sin buscarlo al inicio de la lista.
                ChatFranjaFijado(
                    fijados = fijados,
                    indice = fijadoIdx,
                    onIr = {
                        val i = ChatFijados.indiceValido(fijadoIdx, fijados.size)
                        fijados.getOrNull(i)?.let { vm.irAlMensaje(channel.id, it.parentId ?: it.id) }
                        fijadoIdx = ChatFijados.siguiente(i, fijados.size)
                    },
                    onVerTodos = { verFijados = true },
                )
                if (state.esSala) {
                    ChatSalaBarra(state.carriles, state.carrilActivo) { vm.cambiarCarril(it) }
                }
                }
            },
            bottomBar = {
                Column(Modifier.fillMaxWidth()) {
                    if (channel.id in state.asistenteContestando) AsistenteContestando()
                    // Lo que el asistente le contestó en privado a esta persona en ESTE canal (vacío = no se pinta).
                    val turnosDelCanal = state.asistenteTurnos.filter { it.canalId == null || it.canalId == channel.id }
                    if (turnosDelCanal.isNotEmpty()) {
                        ChatAsistentePanel(
                            turnos = turnosDelCanal,
                            tarjetas = state.ligaTarjetas,
                            propuestas = state.asistentePropuestas,
                            onSugerencia = { vm.askSuggestion(it) },
                            onCrear = { turnoId, indice, propuesta -> vm.createProposal(turnoId, indice, propuesta) },
                            onDescartar = { turnoId, indice -> vm.discardProposal(turnoId, indice) },
                            onOpenLink = openEntityLink,
                            onCerrar = { vm.closeAssistant() },
                        )
                    }
                    state.replyTo?.let { reply ->
                        ReplyPreviewBar(
                            author = reply.author?.nombre ?: "Usuario",
                            body = ChatFijados.resumen(reply),
                            onDismiss = { vm.setReplyTo(null) },
                        )
                    }
                    val respuestaA = state.replyTo
                    val destino = if (respuestaA != null) state.carrilDeRespuesta(respuestaA.id) else state.carrilDeEnvio
                    if (respuestaA == null && state.esSala && state.carrilActivo == null && state.carriles.size > 1) {
                        ChatSalaElegirDestino(state.carriles, state.destinoElegido, state.faltaDestino) { vm.elegirDestino(it) }
                    } else {
                        destino?.let { ChatSalaDondeEscribes(it) }
                    }
                    ChatGrabacionesSinEnviar(state.grabacionesSinEnviar.de(channel.id, null), state.uploading, { vm.reintentarGrabacion(it) }, { vm.descartarGrabacion(it) })
                    val notaDeVoz = rememberNotaDeVoz { archivo, ms -> vm.sendVoiceNote(archivo, ms) }
                    ChatComposeBar(
                        draft = draft,
                        onDraftChange = {
                            draft = it
                            if (it.isEmpty()) draftMenciones.clear()
                            if (it.isNotBlank()) vm.notifyDraftChanged(channel.id)
                        },
                        onSend = {
                            val t = ChatMencionesBorrador.aMarkdown(draft, draftMenciones.toList())
                            draft = ""
                            draftMenciones.clear()
                            vm.send(t)
                        },
                        onPickActivity = {
                            entityMentionTarget = EntityMentionTarget.Main
                            vm.openEntityPicker("ACTIVITY")
                        },
                        onPickEvidence = {
                            entityMentionTarget = EntityMentionTarget.Main
                            vm.openEntityPicker("EVIDENCE")
                        },
                        attachMenuExpanded = attachMenuExpanded,
                        onAttachClick = { verAdjuntar = true },
                        onAttachMenuDismiss = { attachMenuExpanded = false },
                        onPickImage = {
                            attachMenuExpanded = false
                            imagePicker.launch("image/*")
                        },
                        onPickPdf = {
                            attachMenuExpanded = false
                            pdfPicker.launch("application/pdf")
                        },
                        placeholder = when {
                            state.replyTo != null -> "Responder en el hilo…"
                            else -> ChatAsistente.placeholderDelCanal(state.channelSlug, state.asistenteEstado)
                        },
                        sending = state.sending,
                        uploading = state.uploading,
                        nota = notaDeVoz,
                        adjuntarEnHoja = true,
                        arroba = ChatArrobaEnBarra(state.mencionables, nexiEnCanal, draftMenciones),
                        destino = destino,
                        faltaDestino = if (respuestaA == null && state.sinDestino) ({ vm.avisarFaltaDestino() }) else null,
                        onPickCamera = camaraAdjuntar,
                        onGrabarVideo = { grabarVideo = true },
                        onStickers = abrirStickers,
                    )
                }
            },
        ) { padding ->
            Column(Modifier.fillMaxSize().padding(padding)) {
            NxPullToRefreshBox(
                isRefreshing = state.refreshingMessages,
                onRefresh = { vm.refreshMessages(channel.id) },
                modifier = Modifier.fillMaxSize(),
            ) {
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.channelActionError?.let { err ->
                        item(key = "channel-action-error") { NxErrorBlock(err) }
                    }
                    state.messagesError?.let { err ->
                        item(key = "messages-error") {
                            NxErrorBlock(err) { vm.refreshMessages(channel.id) }
                        }
                    }
                    items(
                        messageListItems,
                        key = { item ->
                            when (item) {
                                is ChatListItem.DateDivider -> "day-${item.dayKey}"
                                is ChatListItem.UnreadDivider -> "unread-divider"
                                is ChatListItem.Message -> item.msg.id
                            }
                        },
                    ) { item ->
                        when (item) {
                            is ChatListItem.DateDivider -> ChatDateDivider(item.label)
                            is ChatListItem.UnreadDivider -> ChatUnreadDivider()
                            is ChatListItem.Message -> if (item.msg.esAviso) ChatAvisoDelGrupo(item.msg.body) else NxDeslizable(
                                // Deslizar a la derecha responde (dirección v2); TalkBack lo ofrece como acción.
                                accionesInicio = listOf(
                                    NxAccionDeslizable("Responder", Icons.AutoMirrored.Filled.Reply, NxColors.Brand, { vm.replyToMessage(item.msg) }),
                                ),
                                // A la izquierda, como en WhatsApp: a quién le llegó y quién ya lo vio.
                                accionesFin = listOf(NxAccionDeslizable("Info", Icons.Outlined.Info, NxColors.Info, { vm.abrirInfoMensaje(item.msg) })),
                                completarConGesto = true,
                                fondoContenido = Color.Transparent,
                            ) {
                                ChatMessageCard(
                                    item.msg,
                                    currentUserId = state.currentUserId,
                                    onOpenThread = { vm.openThread(it) },
                                    onReply = { vm.replyToMessage(it) },
                                    onReact = { m, emoji -> vm.react(m.id, emoji) },
                                    onEdit = { vm.setEditingMessage(it) },
                                    onPin = { vm.pinMessage(it.id) },
                                    onOpenAttachment = openAttachment,
                                    onOpenEntityLink = openEntityLink,
                                    tarjetas = state.ligaTarjetas,
                                    onCrearActividad = onCrearActividad,
                                    onEliminar = pedirEliminar,
                                    onReenviar = { vm.abrirReenviar(it) },
                                    onGuardarSticker = { vm.guardarSticker(it.id) },
                                    onInfo = { vm.abrirInfoMensaje(it) },
                                    onPasarCarril = if (state.esSala && ChatPase.sePuede(item.msg, state.carriles)) ({ vm.abrirPase(it) }) else null,
                                    carril = if (state.esSala && state.carrilActivo == null) state.carriles.firstOrNull { it.id == item.msg.audienciaId } else null,
                                )
                            }
                        }
                    }
                }
            }
            }

        }
        }
            if (openingAttachment || state.uploading) {
                Box(
                    Modifier.fillMaxSize().background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.25f)),
                    contentAlignment = Alignment.Center,
                ) {
                    NxLoadingBlock(
                        if (state.uploading) "Subiendo adjunto…" else "Abriendo archivo…",
                    )
                }
            }

            // Todos los mensajes fijados del chat (la franja de arriba lleva a uno; «Ver todos» los abre juntos).
            if (verFijados && fijados.isNotEmpty()) {
                NxSheet(
                    onDismiss = { verFijados = false },
                    titulo = "Mensajes fijados",
                    subtitulo = if (fijados.size == 1) "1 mensaje" else "${fijados.size} mensajes",
                    abrirCompleta = true,
                ) {
                    PinnedMessagesSection(
                        messages = fijados,
                        currentUserId = state.currentUserId,
                        onOpenThread = { verFijados = false; vm.openThread(it) },
                        onReply = { verFijados = false; vm.replyToMessage(it) },
                        onReact = { m, emoji -> vm.react(m.id, emoji) },
                        onEdit = { verFijados = false; vm.setEditingMessage(it) },
                        onPin = { vm.pinMessage(it.id) },
                        onOpenAttachment = openAttachment,
                        onOpenEntityLink = openEntityLink,
                        tarjetas = state.ligaTarjetas,
                        onEliminar = pedirEliminar,
                    )
                }
            }
            // Adjuntar: cámara, fotos, archivo y ubicación; y las ligas del sistema.
            if (grabarVideo) {
                ChatGrabarVideoDialogo(onEnviar = { archivo, ms -> vm.mandarVideo(archivo, ms) }, onCerrar = { grabarVideo = false })
            }
            if (verStickers) {
                ChatStickersHoja(
                    stickers = state.stickers,
                    error = state.stickersError,
                    creando = state.creandoSticker,
                    context = ctx,
                    onCrear = { png, forma, listo -> vm.crearSticker(png, forma, listo) },
                    onEnviar = { s ->
                        verStickers = false
                        vm.send("", attachmentUrl = s.url, attachmentName = ChatMedios.NOMBRE_STICKER)
                    },
                    onQuitar = { vm.quitarSticker(it.id) },
                    onReintentar = { vm.cargarStickers() },
                    onCerrar = { verStickers = false },
                )
            }
            if (verAdjuntar) {
                NxSheet(onDismiss = { verAdjuntar = false }, titulo = "Adjuntar") {
                    ChatAdjuntarContenido(
                        onCamara = { verAdjuntar = false; camaraAdjuntar() },
                        onFotos = { verAdjuntar = false; (if (enHilo) threadImagePicker else imagePicker).launch("image/*") },
                        onVideo = { verAdjuntar = false; grabarVideo = true },
                        onStickers = { verAdjuntar = false; abrirStickers() },
                        onArchivo = { verAdjuntar = false; (if (enHilo) threadPdfPicker else pdfPicker).launch("*/*") },
                        onUbicacion = if (enHilo) null else ({ verAdjuntar = false; compartirUbicacion() }),
                        onCotizacion = { verAdjuntar = false; entityMentionTarget = destinoLiga; vm.openEntityPicker("QUOTE") },
                        onActividad = { verAdjuntar = false; entityMentionTarget = destinoLiga; vm.openEntityPicker("ACTIVITY") },
                        onEvidencia = { verAdjuntar = false; entityMentionTarget = destinoLiga; vm.openEntityPicker("EVIDENCE") },
                        onMasLigas = { verAdjuntar = false; entityMentionTarget = destinoLiga; vm.openEntityPicker("PROJECT") },
                    )
                    Spacer(Modifier.height(12.dp))
                }
            }
            state.pase?.let { pase ->
                NxSheet(
                    onDismiss = { vm.cerrarPase() },
                    titulo = "Pasar a otro carril",
                    etiquetaAccion = pase.accion,
                    onAccion = { vm.pasar() },
                    accionHabilitada = pase.puedePasar,
                    accionCargando = pase.enviando,
                ) {
                    ChatPasarCarrilContenido(
                        estado = pase,
                        carriles = state.carriles,
                        onDestino = { vm.elegirDestinoPase(it) },
                        onTexto = { vm.textoPase(it) },
                        onAdjunto = { vm.adjuntoPase(it) },
                        onReintentar = { pase.destinoId?.let { vm.elegirDestinoPase(it) } },
                    )
                    Spacer(Modifier.height(12.dp))
                }
            }
            // Reenviar: elegir a qué conversación se manda (un mensaje nuevo con su origen; ver `ChatReenvio`).
            state.reenviarMsg?.let { reenviar ->
                NxSheet(
                    onDismiss = { vm.cerrarReenviar() },
                    titulo = "Reenviar a…",
                    abrirCompleta = true,
                ) {
                    ChatReenviarContenido(
                        msg = reenviar,
                        destinos = remember(state.channels, reenviarConsulta, channel.id) {
                            ChatReenvio.destinos(state.channels, reenviarConsulta, channel.id)
                        },
                        consulta = reenviarConsulta,
                        onConsulta = { reenviarConsulta = it },
                        enviandoA = state.reenviandoA,
                        error = state.reenviarError,
                        onElegir = { vm.reenviarA(it) },
                    )
                    Spacer(Modifier.height(12.dp))
                }
            }

            state.infoMsg?.let { m ->
                NxSheet(onDismiss = { vm.cerrarInfoMensaje() }, titulo = "Info del mensaje") {
                    ChatInfoMensajeContenido(m, propio = m.authorId == state.currentUserId, state.lecturas, state.lecturasError, onReintentar = { vm.abrirInfoMensaje(m) })
                }
            }
        }
        porQuitar?.let { m ->
            AlertDialog(
                onDismissRequest = { porQuitar = null },
                title = { Text("¿Quitar a ${m.nombre}?") },
                text = { Text("Ya no verá esta conversación. El grupo verá un aviso y puedes volver a agregarle cuando quieras.") },
                confirmButton = {
                    TextButton(onClick = { porQuitar = null; vm.quitarMiembro(m.id) }) { Text("Quitar", color = NxColors.DangerText) }
                },
                dismissButton = { TextButton(onClick = { porQuitar = null }) { Text("Cancelar") } },
            )
        }
        // Confirmación antes de borrar: es para todos y no se deshace.
        mensajePorEliminar?.let { msg ->
            AlertDialog(
                onDismissRequest = { mensajePorEliminar = null },
                title = { Text(ChatMensajeRules.TITULO_ELIMINAR) },
                text = { Text(ChatMensajeRules.TEXTO_ELIMINAR) },
                confirmButton = {
                    TextButton(onClick = { mensajePorEliminar = null; vm.deleteMessage(msg) }) {
                        Text(ChatMensajeRules.ELIMINAR, color = NxColors.DangerText)
                    }
                },
                dismissButton = { TextButton(onClick = { mensajePorEliminar = null }) { Text("Cancelar") } },
            )
        }
        if (state.showEditTopic) {
            EditTopicDialog(
                currentTopic = channel.topic.orEmpty(),
                loading = state.channelActionLoading,
                error = state.channelActionError,
                onDismiss = { vm.setShowEditTopic(false) },
                onSave = { vm.updateTopic(it) },
            )
        }
        if (state.showInviteMember) {
            ColleaguesPickerDialog(
                title = "Agregar al grupo",
                // Quien ya está no se vuelve a ofrecer.
                colleagues = state.channelDetail?.members.orEmpty().map { it.id }.toSet().let { ya -> state.colleagues.filter { it.id !in ya } },
                loading = state.colleaguesLoading || state.channelActionLoading,
                error = state.channelActionError,
                onDismiss = { vm.setShowInviteMember(false) },
                onSearch = { vm.loadColleagues(it) },
                onPick = { vm.inviteMember(it) },
            )
        }
        state.editingMessage?.let { msg ->
            EditMessageDialog(
                currentBody = msg.body,
                loading = state.channelActionLoading,
                error = state.channelActionError,
                onDismiss = { vm.setEditingMessage(null) },
                onSave = { vm.editMessage(msg.id, it) },
            )
        }
        if (state.showEntityPicker) {
            EntityMentionPickerDialog(
                kind = state.entityKind,
                mentions = state.entityMentions,
                loading = state.entityMentionsLoading,
                onDismiss = { vm.closeEntityPicker() },
                onKindChange = { vm.setEntityKind(it) },
                onSearch = { vm.loadEntityMentions(it) },
                onPick = { entity ->
                    val token = formatEntityMentionToken(entity)
                    when (entityMentionTarget) {
                        EntityMentionTarget.Main -> {
                            val (texto, m) = ChatMencionesBorrador.agregar(draft, token)
                            draft = texto
                            draftMenciones.add(m)
                        }
                        EntityMentionTarget.Thread -> {
                            val (texto, m) = ChatMencionesBorrador.agregar(threadDraft, token)
                            threadDraft = texto
                            threadMenciones.add(m)
                        }
                    }
                    vm.closeEntityPicker()
                },
            )
        }
        state.guardiaPendiente?.let { g ->
            AlertDialog(
                onDismissRequest = { vm.corregirGuardia() },
                title = { Text("Esto lo ve el cliente") },
                text = { Text(g.mensaje) },
                confirmButton = {
                    TextButton(onClick = { vm.enviarPeseAlGuardia() }) { Text("Enviar así") }
                },
                dismissButton = {
                    TextButton(onClick = { vm.corregirGuardia() }) { Text("Corregir") }
                },
            )
        }
        if (confirmLeave) {
            AlertDialog(
                onDismissRequest = { confirmLeave = false },
                title = { Text("Salir de ${channel.name}") },
                text = {
                    Text(
                        "Dejarás de recibir sus mensajes y el canal desaparecerá de tu lista. " +
                            "Si es público podrás volver a entrar; si es privado, tendrán que agregarte.",
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        confirmLeave = false
                        vm.leaveChannel()
                    }) { Text("Salir", color = NxColors.Danger) }
                },
                dismissButton = {
                    TextButton(onClick = { confirmLeave = false }) { Text("Cancelar") }
                },
            )
        }
        return
    }

    if (panel == ChatPanel.CONVERSACION) {
        NxNadaAbierto("Elige una conversación", "Aquí lees y contestas sin perder la lista.", "tab-chat")
        return
    }

    val canalesVisibles = ChatListFiltering.apply(state.channels, listQuery, listFilter, state.favoriteChannelIds)
    val lanzarBusquedaEnMensajes: () -> Unit = {
        if (listQuery.trim().length >= 2) {
            vm.setSearchQuery(listQuery.trim())
            vm.runSearch()
            buscandoEnMensajes = true
        }
    }

    // Chat premium (20-12-2026): la búsqueda en los mensajes es una pantalla propia, con filtros por tipo y por persona.
    if (busquedaAbierta) {
        BackHandler(onBack = { buscandoEnMensajes = false })
        Box(Modifier.fillMaxSize().nxFondoProfundo()) {
            ChatBuscarPantalla(
                state = state,
                vm = vm,
                enCanal = false,
                nombreCanal = null,
                onVolver = { buscandoEnMensajes = false },
                onConsulta = { listQuery = it },
            )
        }
        return
    }

    // Nueva conversación en la cabecera (no flotando sobre la lista). Nexi tiene su fila arriba de la lista.
    NxCabeceraAcciones {
        ChatBotonNuevo(onClick = { showNewConversation = true })
    }
    val listaState = androidx.compose.foundation.lazy.rememberLazyListState()
    Box(Modifier.fillMaxSize()) {
    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
        when {
            state.loading -> NxSkeletonList(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                itemCount = 7,
                itemHeight = 84.dp,
            )
            else -> NxPullToRefreshBox(
                isRefreshing = state.refreshing,
                onRefresh = { vm.refreshChannels() },
                modifier = Modifier.fillMaxSize(),
            ) {
                LazyColumn(
                    state = listaState,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        start = NxMedidas.MargenLateral,
                        end = NxMedidas.MargenLateral,
                        top = 8.dp,
                        bottom = 24.dp,
                    ),
                    verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
                ) {
                    // Búsqueda y filtros viajan CON la lista (la cabecera fija es solo la barra de título).
                    item(key = "buscar") {
                      Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        // Búsqueda: filtra la lista al escribir; «Buscar» en el teclado busca dentro de los mensajes.
                        ChatSearchField(
                            value = listQuery,
                            onValueChange = {
                                listQuery = it
                                buscandoEnMensajes = false
                            },
                            placeholder = "Buscar conversación o mensaje",
                            onClear = {
                                listQuery = ""
                                buscandoEnMensajes = false
                            },
                            onSearch = { lanzarBusquedaEnMensajes() },
                            modifier = Modifier.fillMaxWidth(),
                        )
                      }
                    }
                    item(key = "filtros") {
                        ChatFilterRow(
                            selected = listFilter,
                            counts = ChatListFilter.entries.associateWith {
                                ChatListFiltering.count(state.channels, it, state.favoriteChannelIds)
                            },
                            mentionsOpen = state.showMentions,
                            onSelect = {
                                if (state.showMentions) vm.toggleShowMentions()
                                listFilter = it
                            },
                            onToggleMentions = { vm.toggleShowMentions() },
                        )
                    }
                    if (state.showMentions) {
                        item(key = "menciones") {
                            ChatMisMenciones(state.mentionsLoading, state.mencionesError, state.misMenciones, onAbrir = { vm.openSearchHit(it) }, onReintentar = { vm.cargarMisMenciones() })
                        }
                        return@LazyColumn
                    }
                    if (listQuery.trim().length >= 2) {
                        // La búsqueda en los mensajes se abre en su propia pantalla (arriba, `busquedaAbierta`).
                        item(key = "search-messages") {
                            ChatBotonBuscarEnMensajes(listQuery.trim(), onClick = lanzarBusquedaEnMensajes)
                        }
                    }
                    state.error?.let { err ->
                        item(key = "channels-error") {
                            // Sin nada que enseñar, el error ocupa la lista; con datos es un aviso encima de ellos.
                            if (state.channels.isEmpty()) {
                                NxErrorState(message = err, onRetry = { vm.loadChannels() })
                            } else {
                                NxRefreshErrorBanner(message = err, onRetry = { vm.refreshChannels() })
                            }
                        }
                    }
                    // Si la búsqueda nombra al asistente, su fila ya es la coincidencia: sin «Sin coincidencias» debajo.
                    val filaAsistente = ChatAsistente.filaFijada(state.asistenteEstado, listQuery, listFilter == ChatListFilter.TODOS)
                    if (filaAsistente) {
                        item(key = "asistente") {
                            NxGrupo(vidrio = true) { FilaAsistente(onClick = { vm.abrirAsistente() }, abierto = enLista && completo.value.asistenteAbierto) }
                        }
                    }
                    when {
                        state.channels.isEmpty() && state.error == null -> item(key = "empty") {
                            NxEmptyState(
                                icon = NxGlyph.CHAT.icon,
                                title = "Sin conversaciones",
                                subtitle = "Crea un canal o escríbele a un compañero.",
                                actionLabel = "Nueva conversación",
                                onAction = { showNewConversation = true },
                            )
                        }
                        state.channels.isNotEmpty() && canalesVisibles.isEmpty() && !filaAsistente -> item(key = "empty-filter") {
                            NxEmptyState(
                                icon = Icons.Default.Search,
                                title = "Sin coincidencias",
                                subtitle = "Ninguna conversación coincide con la búsqueda o el filtro.",
                                actionLabel = "Quitar filtros",
                                onAction = {
                                    listQuery = ""
                                    listFilter = ChatListFilter.TODOS
                                    buscandoEnMensajes = false
                                },
                            )
                        }
                    }
                    // Chat premium: «Fijados» (los que la persona fijó) y «Recientes»; con nada fijado, un solo grupo sin título.
                    val fijadosLista = canalesVisibles.filter { it.id in state.favoriteChannelIds }
                    val recientesLista = canalesVisibles.filter { it.id !in state.favoriteChannelIds }
                    val seccionar = fijadosLista.isNotEmpty() && recientesLista.isNotEmpty()
                    val grupos = if (seccionar) listOf("Fijados" to fijadosLista, "Recientes" to recientesLista) else listOf(null to canalesVisibles)
                    grupos.forEach { (titulo, lista) ->
                        if (lista.isNotEmpty()) item(key = "canales-${titulo ?: "todos"}") {
                            // Lista agrupada en vidrio: una superficie, filas con separador fino.
                            NxGrupo(titulo = titulo, vidrio = true) {
                                lista.forEachIndexed { i, ch ->
                                    androidx.compose.runtime.key(ch.id) {
                                        FilaCanal(
                                            ch = ch,
                                            esFavorito = ch.id in state.favoriteChannelIds,
                                            separador = i < lista.lastIndex,
                                            abierto = enLista && !completo.value.asistenteAbierto && completo.value.selectedChannel?.id == ch.id,
                                            onToggleFavorite = { vm.toggleFavorite(ch.id) },
                                            onMarcarLeido = { vm.marcarLeido(ch.id) },
                                            onSilenciar = {
                                                vm.alternarSilencio(ch) { mensaje, volver ->
                                                    mx.nexara.mobile.nativeapp.data.deshacer.Deshacer.ofrecerLocal(
                                                        mensaje = mensaje,
                                                        detalle = null,
                                                        alDeshacer = volver,
                                                        alVencer = {},
                                                    )
                                                }
                                            },
                                            onClick = { vm.selectChannel(ch) },
                                            onAvatar = when {
                                                ChatMesa.esMesa(ch.slug) -> null
                                                !ch.kind.equals("DIRECT", ignoreCase = true) -> ({ vm.abrirInfoDe(ch) })
                                                abrirPersona != null && ch.peer != null -> ({ abrirPersona(ch.peer.id) })
                                                else -> null
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    }

    if (showNewConversation) {
        NewConversationSheet(
            onDismiss = { showNewConversation = false },
            onChannel = {
                showNewConversation = false
                vm.setShowCreateChannel(true)
            },
            onDirect = {
                showNewConversation = false
                vm.setShowDmPicker(true)
            },
        )
    }

    if (state.showCreateChannel) {
        CreateChannelDialog(
            loading = state.channelActionLoading,
            error = state.channelActionError,
            onDismiss = { vm.setShowCreateChannel(false) },
            onCreate = { name, topic, isPrivate -> vm.createChannel(name, topic, isPrivate) },
        )
    }
    if (state.showDmPicker) {
        ColleaguesPickerDialog(
            title = "Mensaje directo",
            colleagues = state.colleagues,
            loading = state.colleaguesLoading || state.channelActionLoading,
            error = state.channelActionError,
            onDismiss = { vm.setShowDmPicker(false) },
            onSearch = { vm.loadColleagues(it) },
            onPick = { vm.openDm(it) },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CreateChannelDialog(
    loading: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onCreate: (name: String, topic: String, isPrivate: Boolean) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var topic by remember { mutableStateOf("") }
    var isPrivate by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Crear canal") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nombre *") },
                    placeholder = { Text("nombre-del-canal") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                )
                OutlinedTextField(
                    value = topic,
                    onValueChange = { topic = it },
                    label = { Text("Tema") },
                    placeholder = { Text("De qué trata este canal") },
                    modifier = Modifier.fillMaxWidth(),
                    maxLines = 2,
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = isPrivate, onCheckedChange = { isPrivate = it })
                    Text("Canal privado")
                }
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                if (loading) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onCreate(name, topic, isPrivate) },
                enabled = name.trim().length >= 2 && !loading,
            ) { Text("Crear") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !loading) { Text("Cancelar") } },
    )
}

@Composable
private fun EditTopicDialog(
    currentTopic: String,
    loading: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
    var topic by remember(currentTopic) { mutableStateOf(currentTopic) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Editar tema del canal") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = topic,
                    onValueChange = { topic = it },
                    label = { Text("Tema") },
                    modifier = Modifier.fillMaxWidth(),
                    maxLines = 3,
                )
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                if (loading) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
                }
            }
        },
        confirmButton = {
            Button(onClick = { onSave(topic) }, enabled = !loading) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !loading) { Text("Cancelar") } },
    )
}

@Composable
private fun ColleaguesPickerDialog(
    title: String,
    colleagues: List<ChatColleagueDto>,
    loading: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSearch: (String) -> Unit,
    onPick: (Long) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = query,
                    onValueChange = {
                        query = it
                        onSearch(it)
                    },
                    label = { Text("Buscar compañero") },
                    placeholder = { Text("Nombre o email") },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                )
                if (loading && colleagues.isEmpty()) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
                } else if (colleagues.isEmpty()) {
                    Text(
                        "Sin resultados",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(colleagues, key = { it.id }) { user ->
                            NxCard(
                                onClick = { if (!loading) onPick(user.id) },
                                contentPadding = PaddingValues(12.dp),
                            ) {
                                Column {
                                    Text(user.nombre, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        user.email,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                }
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss, enabled = !loading) { Text("Cerrar") } },
    )
}

/**
 * Una conversación en la lista: avatar (la persona en un directo, «#» o candado en un canal), el nombre
 * con su hora a la derecha, el tema en gris, la vista previa y, al final de ésta, la insignia de no
 * leídos. Sin botón de estrella por fila: el favorito se marca con pulsación larga (y TalkBack lo
 * ofrece como acción); un favorito lleva su estrella junto al nombre. La hora y la insignia quedan
 * siempre sobre el mismo margen derecho de 16.
 */
@Composable
private fun ChannelListItem(
    ch: ChatChannelDto,
    isFavorite: Boolean,
    onToggleFavorite: () -> Unit,
    onClick: () -> Unit,
) {
    val hasUnread = ch.unreadCount > 0
    val preview = formatLastMessagePreview(ch.lastMessagePreview)
    val detalle = ChatFormato.detalleCanal(ch.kind, ch.topic)
    val accionFavorito = if (isFavorite) "Quitar de favoritos" else "Añadir a favoritos"
    NxCard(
        onClick = onClick,
        onLongClick = onToggleFavorite,
        contentPadding = PaddingValues(NxMedidas.MargenLateral),
        modifier = Modifier.semantics {
            customActions = listOf(CustomAccessibilityAction(accionFavorito) { onToggleFavorite(); true })
        },
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (ch.kind.equals("DIRECT", ignoreCase = true)) {
                NxAvatar(ch.name, lado = 40.dp, semilla = ch.id.toString(), fotoUrl = ch.peer?.avatarUrl)
            } else {
                Box(
                    Modifier.size(40.dp).clip(CircleShape).background(NxColors.BrandSoft),
                    contentAlignment = Alignment.Center,
                ) {
                    if (ch.kind.equals("PRIVATE", ignoreCase = true)) {
                        Icon(Icons.Outlined.Lock, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(20.dp))
                    } else {
                        Text("#", style = MaterialTheme.typography.titleMedium, color = NxColors.BrandDark)
                    }
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        ch.name,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = if (hasUnread) FontWeight.Bold else FontWeight.SemiBold,
                        color = NxColors.Slate,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (isFavorite) {
                        Icon(
                            Icons.Default.Star,
                            contentDescription = "Favorito",
                            tint = NxColors.Brand,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                    Spacer(Modifier.weight(1f))
                    ch.lastMessageAt?.takeIf { it.isNotBlank() }?.let(::formatChannelTime)?.takeIf { it.isNotBlank() }?.let { hora ->
                        Text(
                            hora,
                            style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                            color = if (hasUnread) NxColors.BrandDark else NxColors.Muted,
                            maxLines = 1,
                        )
                    }
                }
                detalle?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (preview != null) {
                        val (text, isAttachment) = preview
                        NxIconText(
                            text = text,
                            icon = if (isAttachment) Icons.Outlined.AttachFile else null,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (hasUnread) NxColors.Slate else NxColors.Muted,
                            fontWeight = if (hasUnread) FontWeight.Medium else FontWeight.Normal,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    } else {
                        Spacer(Modifier.weight(1f))
                    }
                    if (hasUnread) {
                        Box(
                            Modifier
                                .clip(NxShapes.Pill)
                                .background(NxColors.Brand)
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                if (ch.unreadCount > 99) "99+" else "${ch.unreadCount}",
                                color = Color.White,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }
    }
}

/** Foto o monograma del canal: personas, círculo; canales, cuadrado redondeado con su tinta estable (o candado si es privado). */
@Composable
internal fun AvatarCanal(ch: ChatChannelDto, lado: androidx.compose.ui.unit.Dp) {
    val c = NxTheme.colors
    if (ch.kind.equals("DIRECT", ignoreCase = true)) {
        NxAvatar(ch.name, lado = lado, semilla = ch.id.toString(), fotoUrl = ch.peer?.avatarUrl?.let { toAbsoluteAssetUrl(it) })
    } else {
        // Chat premium (20-12-2026): foto del canal; si no, el emoji que le eligió la IA sobre su color; si no, el glifo de su tipo
        // (llave, candado, megáfono, #) sobre un degradado. Ver `ChatBaldosaCanal` (`ChatPremium.kt`).
        ChatBaldosaCanal(ch, lado)
    }
}

/** El título de la cabecera de una conversación: su avatar, el nombre y debajo quién está o de qué trata. */
@Composable
internal fun ChatCabeceraTitulo(ch: ChatChannelDto, subtitulo: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        AvatarCanal(ch, lado = 40.dp)
        Column {
            Text(
                "${channelPrefix(ch.kind)}${ch.name}",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // El tipo se dice una sola vez («Mensaje directo», no «Mensaje directo · Mensaje directo»).
            Text(
                subtitulo,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Una conversación en la lista agrupada (dirección v2): foto o monograma sobre tinta estable, nombre y hora,
 * vista previa y la insignia de no leídos. Deslizar a la derecha = «Fijar» y «Leído»; a la izquierda =
 * «Silenciar». Los mismos gestos salen como acciones de TalkBack.
 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun FilaCanal(
    ch: ChatChannelDto,
    esFavorito: Boolean,
    separador: Boolean,
    onToggleFavorite: () -> Unit,
    onMarcarLeido: () -> Unit,
    onSilenciar: () -> Unit,
    onClick: () -> Unit,
    /** Es la que está abierta en el panel de al lado (tableta). */
    abierto: Boolean = false,
    /** Tocar la foto: la ficha de la persona o la info del grupo. `null` = la foto es parte de la fila. */
    onAvatar: (() -> Unit)? = null,
) {
    val c = NxTheme.colors
    val hasUnread = ch.unreadCount > 0
    val preview = formatLastMessagePreview(ch.lastMessagePreview)
    val directo = ch.kind.equals("DIRECT", ignoreCase = true)
    val hora = ch.lastMessageAt?.takeIf { it.isNotBlank() }?.let(::formatChannelTime)?.takeIf { it.isNotBlank() }
    val resumen = buildString {
        append(ch.name)
        if (hasUnread) append(", ${ch.unreadCount} sin leer")
        if (esFavorito) append(", fijado")
        if (ch.muted) append(", silenciado")
        preview?.first?.let { append(". $it") }
    }
    val inicio = buildList {
        add(NxAccionDeslizable(if (esFavorito) "Quitar" else "Fijar", Icons.Outlined.PushPin, c.brand, onToggleFavorite))
        if (hasUnread) add(NxAccionDeslizable("Leído", Icons.Outlined.MarkChatRead, c.info, onMarcarLeido))
    }
    NxDeslizable(
        accionesInicio = inicio,
        accionesFin = listOf(NxAccionDeslizable("Silenciar", Icons.Outlined.NotificationsOff, c.fg2, onSilenciar, texto = c.card)),
        fondoContenido = c.card,
    ) {
        Column(Modifier.fillMaxWidth()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .then(if (abierto) Modifier.background(c.brandSoft) else Modifier)
                    .combinedClickable(onClick = onClick, onLongClick = onToggleFavorite)
                    .heightIn(min = 72.dp)
                    .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp)
                    .semantics(mergeDescendants = true) { contentDescription = resumen },
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // 52 dp: la baldosa de glifo de la maqueta (foto o ícono propio de cada conversación).
                Box(
                    if (onAvatar == null) Modifier
                    else Modifier.clip(RoundedCornerShape(16.dp)).clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = if (directo) "Ver su ficha" else "Ver la info del grupo", onClick = onAvatar)
                        .semantics { contentDescription = "Foto de ${ch.name}" },
                ) { AvatarCanal(ch, lado = 52.dp) }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        // El nombre y su alfiler ocupan TODO el ancho que deja la hora: así la hora cae siempre en el
                        // mismo borde derecho y el nombre no se corta a la mitad (antes compartía el hueco con un Spacer).
                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                if (directo) ch.name else "# ${ch.name}",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = c.fg,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            channelIcon(ch.kind)?.let { Icon(it, contentDescription = null, tint = c.muted, modifier = Modifier.size(14.dp)) }
                            if (esFavorito) Icon(Icons.Outlined.PushPin, contentDescription = null, tint = c.muted, modifier = Modifier.size(14.dp))
                            if (ch.muted) Icon(Icons.Outlined.NotificationsOff, contentDescription = null, tint = c.muted, modifier = Modifier.size(14.dp))
                        }
                        hora?.let {
                            Text(
                                it,
                                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                                color = if (hasUnread && !ch.muted) c.brandText else c.muted,
                                maxLines = 1,
                            )
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        // El micrófono de una nota de voz y el clip de un adjunto, como en iPhone.
                        if (preview?.second == true) {
                            Icon(
                                if (preview.first.startsWith("Nota de voz")) Icons.Filled.Mic else Icons.Outlined.AttachFile,
                                contentDescription = null,
                                tint = if (hasUnread) c.fg else c.muted,
                                modifier = Modifier.size(15.dp),
                            )
                        }
                        Text(
                            preview?.first ?: ChatFormato.detalleCanal(ch.kind, ch.topic).orEmpty(),
                            style = MaterialTheme.typography.bodyMedium,
                            color = if (hasUnread) c.fg else c.muted,
                            // Un renglón: todas las conversaciones del mismo alto, como en cualquier mensajero.
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (hasUnread) {
                            Box(
                                Modifier.clip(NxShapes.Pill).background(if (ch.muted) c.muted else c.brand, NxShapes.Pill).defaultMinSize(minWidth = 22.dp, minHeight = 22.dp).padding(horizontal = 6.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    if (ch.unreadCount > 99) "99+" else "${ch.unreadCount}",
                                    color = Color.White,
                                    style = MaterialTheme.typography.labelSmall.copy(fontFeatureSettings = "tnum"),
                                )
                            }
                        }
                    }
                }
            }
            if (separador) androidx.compose.material3.HorizontalDivider(modifier = Modifier.padding(start = 80.dp), color = c.borderSubtle, thickness = 0.5.dp)
        }
    }
}

/** «Hoy», «Lunes 30 de noviembre»: píldora centrada entre mensajes, igual que en iPhone. */
@Composable
internal fun ChatDateDivider(label: String) =
    ChatPildoraDivisora(label, fondo = NxTheme.colors.card, texto = NxTheme.colors.muted)

/** Mensajes sin leer no son una alarma: va en verde de marca, no en rojo. */
@Composable
private fun ChatUnreadDivider() =
    ChatPildoraDivisora("Mensajes nuevos", fondo = NxTheme.colors.brandSoft, texto = NxTheme.colors.brandText)

@Composable
private fun ChatPildoraDivisora(etiqueta: String, fondo: Color, texto: Color) {
    Box(Modifier.fillMaxWidth().padding(vertical = 6.dp), contentAlignment = Alignment.Center) {
        Text(
            etiqueta,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = texto,
            maxLines = 1,
            modifier = Modifier
                .clip(NxShapes.Pill)
                .background(fondo, NxShapes.Pill)
                .padding(horizontal = 12.dp, vertical = 4.dp)
                .semantics { heading() },
        )
    }
}

/** Campo de búsqueda de la lista de conversaciones: el mismo campo relleno de toda la app (`NxSearchField`) con «Buscar» en el teclado. */
@Composable
internal fun ChatSearchField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    onClear: () -> Unit,
    onSearch: () -> Unit,
    modifier: Modifier = Modifier,
) {
    mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField(
        value = value,
        onValueChange = { if (it.isEmpty()) onClear() else onValueChange(it) },
        modifier = modifier,
        placeholder = placeholder,
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
        keyboardActions = KeyboardActions(onSearch = { onSearch() }),
    )
}

/**
 * El menú «+» del redactor: una sola puerta para adjuntar (imagen, PDF) y para ligar (actividad,
 * evidencia). Antes eran tres íconos sueltos junto al campo.
 */
@Composable
private fun ChatAdjuntarMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    onPickImage: () -> Unit,
    onPickPdf: () -> Unit,
    onPickActivity: () -> Unit,
    onPickEvidence: () -> Unit,
) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        DropdownMenuItem(
            text = { Text("Imagen") },
            leadingIcon = { Icon(NxGlyph.PHOTO.icon, contentDescription = null) },
            onClick = onPickImage,
        )
        DropdownMenuItem(
            text = { Text("PDF") },
            leadingIcon = { Icon(Icons.Outlined.AttachFile, contentDescription = null) },
            onClick = onPickPdf,
        )
        DropdownMenuItem(
            text = { Text("Ligar una actividad") },
            leadingIcon = { Icon(NxIcons.Assignment, contentDescription = null) },
            onClick = {
                onDismiss()
                onPickActivity()
            },
        )
        DropdownMenuItem(
            text = { Text("Ligar una evidencia") },
            leadingIcon = { Icon(NxGlyph.PHOTO.icon, contentDescription = null) },
            onClick = {
                onDismiss()
                onPickEvidence()
            },
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun ChatComposeBar(
    draft: String,
    onDraftChange: (String) -> Unit,
    onSend: () -> Unit,
    onPickActivity: () -> Unit,
    onPickEvidence: () -> Unit,
    attachMenuExpanded: Boolean,
    onAttachClick: () -> Unit,
    onAttachMenuDismiss: () -> Unit,
    onPickImage: () -> Unit,
    onPickPdf: () -> Unit,
    placeholder: String,
    sending: Boolean,
    uploading: Boolean,
    /** Nota de voz (mantener el micrófono); `null` = el compositor no la ofrece. */
    nota: NotaDeVozEstado? = null,
    /** Chat premium: con hoja «Adjuntar» propia (`ChatAdjuntarContenido`) el «+» solo la abre; sin ella queda el desplegable de siempre. */
    adjuntarEnHoja: Boolean = false,
    /** La @: a quién se puede mencionar aquí. `null` = no se ofrece. */
    arroba: ChatArrobaEnBarra? = null,
    /** Cámara dentro del campo (con el campo vacío). `null` = no se ofrece. */
    onPickCamera: (() -> Unit)? = null,
    /** Mantener apretada la cámara: mensaje de video. */
    onGrabarVideo: (() -> Unit)? = null,
    onStickers: (() -> Unit)? = null,
    /** En una sala con cliente: a quién le llega, escrito en el botón de enviar. */
    destino: ChatCarrilDto? = null,
    /** Falta elegir a quién le llega: enviar, grabar o adjuntar avisan en vez de mandar. */
    faltaDestino: (() -> Unit)? = null,
) {
    val c = NxTheme.colors
    val canSend = draft.isNotBlank() && !sending && !uploading
    val canAttach = !sending && !uploading
    // El texto lo manda [draft]; aquí se guarda además el cursor, para saber si se está escribiendo una @.
    var campo by remember { mutableStateOf(TextFieldValue(draft, TextRange(draft.length))) }
    val valor = if (campo.text == draft) campo else TextFieldValue(draft, TextRange(draft.length))
    val cambiar: (TextFieldValue) -> Unit = { nuevo ->
        campo = nuevo
        if (nuevo.text != draft) onDraftChange(nuevo.text)
    }
    val consulta = arroba?.takeIf { valor.selection.collapsed }?.let { ChatArroba.consulta(valor.text, valor.selection.start, it.menciones) }
    // La maqueta: «+» redondo de vidrio, campo en píldora de vidrio con @ y cámara, y el micrófono (o enviar) con el degradado de marca.
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        if (arroba != null && consulta != null) {
            ChatListaArroba(
                sugerencias = remember(consulta.texto, arroba.personas, arroba.conNexi) { ChatArroba.sugerencias(consulta.texto, arroba.personas, arroba.conNexi) },
                onElegir = { s ->
                    val (texto, cursor) = ChatArroba.poner(valor.text, consulta, s)
                    arroba.menciones.add(s.mencion)
                    cambiar(TextFieldValue(texto, TextRange(cursor)))
                },
            )
        }
        nota?.aviso?.let { aviso ->
            Text(
                aviso,
                style = MaterialTheme.typography.bodySmall,
                color = c.muted,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, bottom = 6.dp),
            )
        }
        Row(
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (nota != null && nota.grabando) {
                // Grabando: la barra de la nota sustituye al campo; el micrófono se queda donde está el dedo.
                BarraGrabandoNota(nota, Modifier.weight(1f))
            } else {
                Box {
                    ChatBotonCircular(Icons.Default.Add, "Adjuntar o ligar", faltaDestino ?: onAttachClick, enabled = canAttach, tinte = c.brandText)
                    if (!adjuntarEnHoja) {
                        ChatAdjuntarMenu(
                            expanded = attachMenuExpanded,
                            onDismiss = onAttachMenuDismiss,
                            onPickImage = onPickImage,
                            onPickPdf = onPickPdf,
                            onPickActivity = onPickActivity,
                            onPickEvidence = onPickEvidence,
                        )
                    }
                }
                Row(
                    Modifier
                        .weight(1f)
                        .heightIn(min = NxMedidas.Tactil)
                        .nxVidrio(RoundedCornerShape(24.dp))
                        .padding(start = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    BasicTextField(
                        value = valor,
                        onValueChange = cambiar,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 40.dp, max = 120.dp)
                            .padding(vertical = 8.dp),
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = c.fg),
                        cursorBrush = SolidColor(c.brand),
                        maxLines = 4,
                        decorationBox = { inner ->
                            Box(Modifier.heightIn(min = 32.dp), contentAlignment = Alignment.CenterStart) {
                                if (draft.isEmpty()) {
                                    Text(
                                        placeholder,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = c.muted,
                                    )
                                }
                                inner()
                            }
                        },
                    )
                    if (onStickers != null && draft.isBlank()) {
                        Box(
                            Modifier.size(NxMedidas.Tactil).clip(CircleShape).clickable(enabled = canAttach, role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Mandar un sticker", onClick = faltaDestino ?: onStickers),
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Outlined.EmojiEmotions, contentDescription = "Stickers", tint = c.muted, modifier = Modifier.size(22.dp)) }
                    }
                    if (onPickCamera != null && draft.isBlank()) {
                        Box(
                            Modifier.size(NxMedidas.Tactil).clip(CircleShape).combinedClickable(
                                enabled = canAttach,
                                role = androidx.compose.ui.semantics.Role.Button,
                                onClickLabel = "Tomar una foto",
                                onLongClickLabel = onGrabarVideo?.let { "Grabar un mensaje de video" },
                                onLongClick = onGrabarVideo?.let { faltaDestino ?: it },
                                onClick = faltaDestino ?: onPickCamera,
                            ),
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Default.PhotoCamera, contentDescription = "Tomar una foto", tint = c.muted, modifier = Modifier.size(22.dp)) }
                    }
                    if (onPickCamera == null) Spacer(Modifier.width(12.dp))
                }
            }
            when {
                nota != null && nota.fase == FaseNota.BLOQUEADA -> BotonEnviarNota(nota)
                // Sin texto escrito, el botón de la derecha es el micrófono (como WhatsApp); con texto, enviar.
                nota != null && draft.isBlank() && faltaDestino != null ->
                    ChatBotonCircular(Icons.Default.Mic, "Grabar una nota de voz", faltaDestino, enabled = canAttach, tinte = c.brandText)
                nota != null && draft.isBlank() -> BotonNotaDeVoz(nota, enabled = canAttach)
                destino != null -> BotonEnviarConDestino(destino, canSend, onSend)
                else ->
            // Enviar: 40 dp visibles dentro de 48 dp tocables, con el degradado de marca.
            Box(
                modifier = Modifier
                    .size(NxMedidas.Tactil)
                    .clip(CircleShape)
                    .clickable(enabled = canSend, onClickLabel = "Enviar", onClick = faltaDestino ?: onSend),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .then(if (canSend) Modifier.background(chatDegradadoMarca(), CircleShape) else Modifier.background(c.sunken, CircleShape)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.AutoMirrored.Filled.Send,
                        contentDescription = "Enviar",
                        tint = if (canSend) Color.White else c.muted,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
            }
        }
    }
}

/** Enviar en una sala con cliente: el botón dice a quién le llega. */
@Composable
private fun BotonEnviarConDestino(destino: ChatCarrilDto, enabled: Boolean, onSend: () -> Unit) {
    val c = NxTheme.colors
    val tinta = if (enabled) Color.White else c.muted
    Box(
        Modifier
            .heightIn(min = NxMedidas.Tactil)
            .clip(RoundedCornerShape(24.dp))
            .clickable(enabled = enabled, role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Enviar a «${destino.nombre}»", onClick = onSend),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier
                .heightIn(min = 40.dp)
                .clip(RoundedCornerShape(20.dp))
                .then(if (enabled) Modifier.background(chatDegradadoMarca(), RoundedCornerShape(20.dp)) else Modifier.background(c.sunken, RoundedCornerShape(20.dp)))
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(ChatSala.destinoDelBoton(destino), style = MaterialTheme.typography.labelLarge, color = tinta, maxLines = 1)
            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Enviar", tint = tinta, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun ReplyPreviewBar(
    author: String,
    body: String,
    onDismiss: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .background(NxColors.Sunken)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = "Respondiendo", tint = NxColors.BrandDark)
        Column(Modifier.weight(1f)) {
            Text(
                "Respondiendo a $author",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
            )
            Text(
                body,
                style = MaterialTheme.typography.bodySmall,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                color = NxColors.Muted,
            )
        }
        IconButton(onClick = onDismiss) {
            Icon(Icons.Default.Close, "Cancelar respuesta")
        }
    }
}

@Composable
private fun PinnedMessagesSection(
    messages: List<ChatMessageDto>,
    currentUserId: Long,
    onOpenThread: (ChatMessageDto) -> Unit,
    onReply: (ChatMessageDto) -> Unit,
    onReact: (ChatMessageDto, String) -> Unit,
    onEdit: (ChatMessageDto) -> Unit,
    onPin: (ChatMessageDto) -> Unit,
    onOpenAttachment: (String, String?) -> Unit,
    onOpenEntityLink: (String) -> Unit,
    tarjetas: Map<String, ChatTarjetaLigaDto> = emptyMap(),
    onEliminar: ((ChatMessageDto) -> Unit)? = null,
) {
    NxCard(
        color = NxColors.BrandSoft,
        contentPadding = PaddingValues(12.dp),
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    Icons.Default.PushPin,
                    contentDescription = "Mensajes fijados",
                    tint = NxColors.BrandDark,
                    modifier = Modifier.padding(0.dp),
                )
                Text(
                    "Mensajes fijados",
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.BrandDark,
                )
                Badge(containerColor = NxColors.Brand) {
                    Text("${messages.size}")
                }
            }
            messages.forEach { msg ->
                ChatMessageCard(
                    msg,
                    currentUserId = currentUserId,
                    pinned = true,
                    compact = true,
                    onOpenThread = onOpenThread,
                    onReply = onReply,
                    onReact = onReact,
                    onEdit = onEdit,
                    onPin = onPin,
                    onOpenAttachment = onOpenAttachment,
                    onOpenEntityLink = onOpenEntityLink,
                    tarjetas = tarjetas,
                    onEliminar = onEliminar,
                )
            }
        }
    }
}

@Composable
private fun EditMessageDialog(
    currentBody: String,
    loading: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
    var body by remember(currentBody) { mutableStateOf(currentBody) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Editar mensaje") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it },
                    label = { Text("Mensaje") },
                    modifier = Modifier.fillMaxWidth(),
                    maxLines = 5,
                )
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
                if (loading) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onSave(body) },
                enabled = body.trim().isNotBlank() && !loading,
            ) { Text("Guardar") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !loading) { Text("Cancelar") } },
    )
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
internal fun ChatMessageCard(
    msg: ChatMessageDto,
    currentUserId: Long,
    pinned: Boolean = false,
    compact: Boolean = false,
    showThreadHint: Boolean = true,
    onOpenThread: (ChatMessageDto) -> Unit,
    onReply: (ChatMessageDto) -> Unit,
    onReact: (ChatMessageDto, String) -> Unit,
    onEdit: (ChatMessageDto) -> Unit,
    onPin: (ChatMessageDto) -> Unit,
    onOpenAttachment: (String, String?) -> Unit,
    onOpenEntityLink: (String) -> Unit,
    /** Caché de tarjetas de ligas del chat (`POST chat/ligas`). */
    tarjetas: Map<String, ChatTarjetaLigaDto> = emptyMap(),
    onCrearActividad: ((String) -> Unit)? = null,
    /** «Eliminar» (con su confirmación, la pone quien llama); null = esta cuenta no puede y el menú no lo ofrece. */
    onEliminar: ((ChatMessageDto) -> Unit)? = null,
    /** «Reenviar» (abre la hoja de destinos); null = el menú no lo ofrece. */
    onReenviar: ((ChatMessageDto) -> Unit)? = null,
    onGuardarSticker: ((ChatMessageDto) -> Unit)? = null,
    /** «Pasar a otro carril» (salas); null = el menú no lo ofrece. */
    onPasarCarril: ((ChatMessageDto) -> Unit)? = null,
    /** Leyendo «Todo» en una sala: el carril del mensaje. */
    carril: ChatCarrilDto? = null,
    /** «Info»: quién lo vio; null = el menú no la ofrece. */
    onInfo: ((ChatMessageDto) -> Unit)? = null,
    /** Dentro de la pantalla del hilo: «Responder» y «Ver hilo» sobran en el menú. */
    enHilo: Boolean = false,
) {
    val contexto = LocalContext.current
    var menuExpanded by remember { mutableStateOf(false) }
    var reactorsSheetOpen by remember { mutableStateOf(false) }
    var reactorsSheetEmoji by remember { mutableStateOf(ALL_REACTIONS_TAB) }
    val canThread = msg.parentId == null
    val isOwn = msg.authorId == currentUserId
    // El cliente del portal y Nexi no son compañeros: su nombre no abre ficha.
    val autorConFicha = msg.authorId.takeIf { msg.portalAutor == null && !msg.asistente }
    val isEdited = !msg.editedAt.isNullOrBlank()
    // Mi burbuja va en el verde de la marca con letra blanca; la del otro es una tarjeta con borde
    // (superficie + 1 px), no un gris plano.
    // Un paso más hondo que el verde de marca (#127562): la hora y las palomitas blancas pasan de 4.4:1 a 5.6:1.
    val bubbleColor = if (isOwn) ChatColores.BurbujaPropia else NxColors.Card
    val primaryTextColor = if (isOwn) Color.White else NxColors.Slate
    val metaTextColor = if (isOwn) Color.White else NxColors.Muted
    // Un sticker o un mensaje de video solo va sin burbuja, como en WhatsApp; la hora lleva su propio fondo para leerse.
    val suelto = (ChatMedios.esSticker(msg.attachmentUrl) || ChatMedios.esVideo(msg.attachmentUrl)) &&
        CuerpoAdjunto.textoVisible(msg.body, msg.attachmentName) == null && msg.replyCount == 0 && carril == null
    val bubbleShape = RoundedCornerShape(
        topStart = 16.dp,
        topEnd = 16.dp,
        bottomStart = if (isOwn) 16.dp else 8.dp,
        bottomEnd = if (isOwn) 8.dp else 16.dp,
    )

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isOwn) Arrangement.End else Arrangement.Start,
        verticalAlignment = Alignment.Bottom,
    ) {
        // La cara de quien escribe junto a su burbuja (la API ya manda `author.avatarUrl`): en un grupo se sabe quién habla de un vistazo,
        // sin leer el nombre. Sin foto, sus iniciales sobre el mismo color de su nombre.
        if (!isOwn && !compact) {
            // Quieta: en un canal puede haber muchas respuestas suyas a la vista.
            if (msg.asistente) PresenciaAsistente(talla = 28.dp, quieta = true)
            else NxAvatar(msg.author?.nombre, fotoUrl = msg.author?.avatarUrl, lado = 28.dp, semilla = msg.authorId.toString(), modifier = Modifier.clip(CircleShape).abrePersona(autorConFicha, msg.author?.nombre))
            Spacer(Modifier.width(8.dp))
        }
        Box {
        Column(
            modifier = Modifier
                .widthIn(max = if (compact) 240.dp else 300.dp)
                .clip(bubbleShape)
                // Chat premium: lo mío con el degradado de marca; lo de los demás, la tarjeta con borde.
                .then(if (suelto) Modifier else if (isOwn) Modifier.background(chatDegradadoMarca(), bubbleShape) else Modifier.background(bubbleColor))
                .then(if (isOwn || suelto) Modifier else Modifier.border(1.dp, NxColors.Border, bubbleShape))
                // Las acciones del mensaje (responder, reaccionar, fijar…) salen al mantener pulsado:
                // sin un ⋮ en cada burbuja.
                .combinedClickable(
                    onClick = {},
                    onLongClick = { menuExpanded = true },
                    onLongClickLabel = "Más acciones del mensaje",
                )
                .then(if (suelto) Modifier else Modifier.padding(horizontal = 12.dp, vertical = 8.dp)),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            carril?.let { ChatEtiquetaCarril(it, metaTextColor) }
            if (!isOwn) {
                val nombreRemitente = msg.author?.nombre ?: "Usuario"
                val oscuroTema = NxTheme.colors.isDark
                if (msg.asistente) {
                    // El asistente no es una persona del canal: su nombre en el color de la marca y la marca «IA».
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            ChatAsistente.NOMBRE,
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.labelMedium,
                            color = NxColors.BrandDark,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        Text(
                            "IA",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = NxColors.BrandDark,
                            modifier = Modifier
                                .background(NxColors.BrandSoft, RoundedCornerShape(6.dp))
                                .padding(horizontal = 6.dp, vertical = 1.dp),
                        )
                    }
                } else {
                    Text(
                        nombreRemitente,
                        fontWeight = FontWeight.SemiBold,
                        style = MaterialTheme.typography.labelMedium,
                        // Cada persona, su color (el de su avatar): en un grupo se distingue quién habla sin leer el nombre.
                        color = remember(nombreRemitente, oscuroTema) { NxTintas.textoDePersona(nombreRemitente, oscuroTema) },
                        modifier = Modifier.abrePersona(autorConFicha, nombreRemitente),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            // El cuerpo «Archivo: nota-de-voz-….m4a» es el que guarda la API cuando solo se manda el adjunto: no se repite arriba del reproductor.
            val cuerpoVisible = CuerpoAdjunto.textoVisible(msg.body, msg.attachmentName)
            if (cuerpoVisible != null) {
                // Chat premium: un mensaje reenviado lleva su origen arriba y una ubicación compartida se lee como tarjeta de mapa.
                val reenviado = ChatReenvio.partir(cuerpoVisible)
                val punto = ChatUbicacion.detectar(reenviado.resto)
                if (reenviado.origen.isNotEmpty()) ChatEtiquetaReenviado(reenviado.origen, metaTextColor)
                if (punto != null) {
                    val enlaceMapa = ChatUbicacion.enlaceDe(reenviado.resto)
                    ChatTarjetaUbicacion(
                        punto = punto,
                        propio = isOwn,
                        nota = ChatUbicacion.notaAdicional(reenviado.resto),
                        onAbrir = { enlaceMapa?.let { openExternalUrl(contexto, it) } },
                    )
                } else if (reenviado.resto.isNotBlank()) {
                    ChatMessageBodyText(
                        body = reenviado.resto,
                        primaryColor = primaryTextColor,
                        linkColor = if (isOwn) Color.White else NxColors.BrandDark,
                        mentionColor = if (isOwn) Color.White else NxColors.BrandDark,
                        onOpenEntityLink = onOpenEntityLink,
                    )
                }
                // Tarjeta de cada liga bajo el texto, como la web (hasta tres por mensaje).
                ChatLigaCards(
                    body = reenviado.resto,
                    tarjetas = tarjetas,
                    onOpen = onOpenEntityLink,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
            msg.attachmentUrl?.takeIf { it.isNotBlank() }?.let { url ->
                val name = msg.attachmentName?.takeIf { it.isNotBlank() } ?: "Adjunto"
                if (ChatMedios.esVideo(url)) {
                    ChatVideoRedondo(url = url, nombre = msg.attachmentName, duracionMs = msg.duracionMs, propia = isOwn && !suelto)
                } else if (ChatMedios.esSticker(url)) {
                    NxAsyncImage(model = toAbsoluteAssetUrl(url), contentDescription = "Sticker", modifier = Modifier.size(144.dp), contentScale = ContentScale.Fit)
                } else if (NotaDeVozRules.esNotaDeVoz(msg.attachmentName ?: url)) {
                    NotaDeVozReproductor(url = url, nombre = msg.attachmentName, propia = isOwn, duracionMs = msg.duracionMs)
                } else if (isImageAttachment(msg.attachmentName, url)) {
                    NxAsyncImage(
                        model = toAbsoluteAssetUrl(url),
                        contentDescription = name,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 220.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { onOpenAttachment(url, msg.attachmentName) },
                        contentScale = ContentScale.Fit,
                    )
                } else {
                    NxIconText(
                        text = name,
                        icon = Icons.Outlined.AttachFile,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (isOwn) Color.White else NxColors.BrandDark,
                        modifier = Modifier.clickable { onOpenAttachment(url, msg.attachmentName) },
                    )
                }
            } ?: msg.attachmentName?.takeIf { it.isNotBlank() }?.let { name ->
                NxIconText(
                    text = name,
                    icon = Icons.Outlined.AttachFile,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (isOwn) Color.White else NxColors.BrandDark,
                )
            }
            if (msg.reactions.isNotEmpty()) {
                ReactionChips(
                    reactions = msg.reactions,
                    currentUserId = currentUserId,
                    onReact = { emoji -> onReact(msg, emoji) },
                    onShowReactors = { emoji ->
                        reactorsSheetEmoji = emoji ?: ALL_REACTIONS_TAB
                        reactorsSheetOpen = true
                    },
                )
            }
            // Respuesta del asistente en el grupo: quién la pidió y que la ve todo el grupo (como la web).
            if (msg.asistente) {
                ChatAsistente.pieDePedido(msg.pedidoPor?.id, msg.pedidoPor?.nombre, currentUserId)?.let { pie ->
                    Text(pie, style = MaterialTheme.typography.labelSmall, color = metaTextColor)
                }
            }
            Row(
                modifier = if (suelto) Modifier.align(if (isOwn) Alignment.End else Alignment.Start).background(bubbleColor, CircleShape).padding(horizontal = 8.dp, vertical = 2.dp) else Modifier,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (pinned || msg.pinnedAt != null) {
                    Icon(
                        Icons.Outlined.PushPin,
                        contentDescription = "Fijado",
                        modifier = Modifier.size(14.dp),
                        tint = metaTextColor,
                    )
                }
                Text(
                    formatMessageTime(msg.createdAt),
                    style = MaterialTheme.typography.labelSmall,
                    color = metaTextColor,
                )
                if (isEdited) {
                    Text(
                        "(editado)",
                        style = MaterialTheme.typography.labelSmall,
                        color = metaTextColor,
                        fontStyle = androidx.compose.ui.text.font.FontStyle.Italic,
                    )
                }
                // Palomitas solo en lo MÍO: enviado, entregado o leído (la cuenta la hace la API).
                if (isOwn) ChatPalomitas(receipt = msg.receipt)
            }
            if (showThreadHint && canThread && msg.replyCount > 0) {
                val tono = if (isOwn) Color.White else NxColors.BrandDark
                Row(
                    Modifier.heightIn(min = NxMedidas.Tactil).clickable { onOpenThread(msg) },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = null, tint = tono, modifier = Modifier.size(14.dp))
                    Text(
                        "${msg.replyCount} ${if (msg.replyCount == 1) "respuesta" else "respuestas"} · Ver hilo",
                        style = MaterialTheme.typography.labelMedium,
                        color = tono,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
            // Chat premium: el menú del mensaje es la pantalla atenuada de la maqueta (reacciones, el mensaje y las acciones).
            if (menuExpanded) {
                val textoCopiar = ChatMensajeRules.textoParaCopiar(msg)
                val acciones = ChatMenuMensaje.acciones(
                    msg = msg,
                    esPropio = isOwn,
                    puedeCopiar = textoCopiar != null,
                    puedeCrearActividad = onCrearActividad != null,
                    puedeEliminar = onEliminar != null && ChatMensajeRules.puedeEliminar(currentUserId, msg),
                    puedePasarCarril = onPasarCarril != null,
                ).filter {
                    (it != AccionMensaje.GUARDAR_STICKER || onGuardarSticker != null) &&
                    (it != AccionMensaje.REENVIAR || onReenviar != null) &&
                        (it != AccionMensaje.INFO || onInfo != null) &&
                        !(enHilo && (it == AccionMensaje.RESPONDER || it == AccionMensaje.VER_HILO))
                }
                ChatMenuMensajeDialogo(
                    msg = msg,
                    acciones = acciones,
                    misReacciones = msg.reactions.filter { currentUserId in it.userIds }.map { it.emoji }.toSet(),
                    propio = isOwn,
                    onReaccionar = { emoji ->
                        menuExpanded = false
                        onReact(msg, emoji)
                    },
                    onAccion = { accion ->
                        menuExpanded = false
                        when (accion) {
                            AccionMensaje.RESPONDER -> onReply(msg)
                            AccionMensaje.REENVIAR -> onReenviar?.invoke(msg)
                            AccionMensaje.COPIAR -> textoCopiar?.let { copiarAlPortapapeles(contexto, "Mensaje", it) }
                            AccionMensaje.FIJAR, AccionMensaje.DESFIJAR -> onPin(msg)
                            AccionMensaje.VER_HILO -> onOpenThread(msg)
                            AccionMensaje.CREAR_ACTIVIDAD -> onCrearActividad?.invoke(readableChatText(ChatReenvio.sinEncabezado(msg.body)))
                            AccionMensaje.PASAR_CARRIL -> onPasarCarril?.invoke(msg)
                            AccionMensaje.INFO -> onInfo?.invoke(msg)
                            AccionMensaje.GUARDAR_STICKER -> onGuardarSticker?.invoke(msg)
                            AccionMensaje.EDITAR -> onEdit(msg)
                            AccionMensaje.ELIMINAR -> onEliminar?.invoke(msg)
                        }
                    },
                    onCerrar = { menuExpanded = false },
                )
            }
        }
    }

    if (reactorsSheetOpen) {
        val reactorsSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        NxModalSheet(
            onDismissRequest = { reactorsSheetOpen = false },
            sheetState = reactorsSheetState,
        ) {
            ReactionsBottomSheetContent(
                reactions = msg.reactions,
                initialEmoji = reactorsSheetEmoji,
            )
        }
    }
}

/** Tab especial "Todas" del bottom sheet de reactores (no es un emoji real). */
private const val ALL_REACTIONS_TAB = "__all__"

/** "hace 5 min" / "hace 2 h" / "hace 3 d" para el bottom sheet de reactores. */
private fun formatRelativeReactionTime(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val instant = parseChatInstant(iso) ?: return ""
    var diff = Duration.between(instant, Instant.now())
    if (diff.isNegative) diff = Duration.ZERO
    val minutes = diff.toMinutes()
    return when {
        minutes < 1 -> "ahora"
        minutes < 60 -> "hace $minutes min"
        diff.toHours() < 24 -> "hace ${diff.toHours()} h"
        diff.toDays() < 7 -> "hace ${diff.toDays()} d"
        else -> instant.atZone(chatZone).toLocalDate().format(chatDayFmt)
    }
}

private fun reactorInitials(name: String): String {
    val parts = name.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    if (parts.isEmpty()) return "?"
    if (parts.size == 1) return parts[0].take(2).uppercase(Locale.ROOT)
    return (parts[0].take(1) + parts[1].take(1)).uppercase(Locale.ROOT)
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ReactionChips(
    reactions: List<ChatReactionDto>,
    currentUserId: Long,
    onReact: (String) -> Unit,
    onShowReactors: (String?) -> Unit,
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier
            .padding(top = 2.dp)
            // Presionar sostenido en el área de reacciones (fuera de un chip puntual)
            // también abre el detalle, con la pestaña "Todas".
            .combinedClickable(onClick = {}, onLongClick = { onShowReactors(null) }),
    ) {
        reactions.forEach { reaction ->
            val mine = reaction.userIds.contains(currentUserId)
            // Siempre sobre una superficie clara con texto oscuro (también dentro de mi burbuja verde).
            val chipBg = if (mine) NxColors.BrandSoft else NxColors.Card
            val chipBorder = if (mine) NxColors.Brand else NxColors.Border
            Row(
                modifier = Modifier
                    .clip(NxShapes.Button)
                    .background(chipBg)
                    .border(
                        width = 1.dp,
                        color = chipBorder,
                        shape = NxShapes.Button,
                    )
                    .combinedClickable(
                        onClick = { onReact(reaction.emoji) },
                        onLongClick = { onShowReactors(reaction.emoji) },
                    )
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(reaction.emoji, style = MaterialTheme.typography.labelMedium)
                Text(
                    "${reaction.count}",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = if (mine) FontWeight.Bold else FontWeight.Normal,
                    color = if (mine) NxColors.BrandDark else NxColors.Slate,
                )
            }
        }
    }
}

/** Avatar circular de un reactor: foto protegida si hay `avatarUrl`, si no iniciales en azul. */
@Composable
private fun ReactorAvatarCircle(user: ChatReactionUserDto, size: Dp = 32.dp) {
    val url = user.avatarUrl?.takeIf { it.isNotBlank() }
    if (url != null) {
        NxAsyncImage(
            model = resolveProtectedUploadUrl(url),
            contentDescription = null,
            modifier = Modifier.size(size).clip(CircleShape),
            contentScale = ContentScale.Crop,
        )
    } else {
        Box(
            modifier = Modifier.size(size).clip(CircleShape).background(NxColors.BrandSoft),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                reactorInitials(user.nombre),
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = NxColors.Brand,
            )
        }
    }
}

@Composable
private fun ReactionTabChip(label: String, selected: Boolean, onClick: () -> Unit) {
    NxFilterChip(selected = selected, onClick = onClick, label = { Text(label, maxLines = 1) })
}

/**
 * Contenido del ModalBottomSheet "quién reaccionó": pestañas por emoji (Todas primero)
 * y la lista de reactores en el orden en que reaccionaron (más antiguo primero, tal
 * como lo entrega el API en `users[]`).
 */
@Composable
private fun ReactionsBottomSheetContent(
    reactions: List<ChatReactionDto>,
    initialEmoji: String?,
) {
    var activeEmoji by remember(reactions) { mutableStateOf(initialEmoji ?: ALL_REACTIONS_TAB) }
    val totalCount = reactions.sumOf { it.count }
    val activeReactors = remember(reactions, activeEmoji) {
        if (activeEmoji == ALL_REACTIONS_TAB) {
            reactions
                .flatMap { r -> r.users.map { it to r.emoji } }
                .sortedBy { (u, _) -> parseChatInstant(u.reactedAt.orEmpty())?.toEpochMilli() ?: 0L }
        } else {
            val match = reactions.firstOrNull { it.emoji == activeEmoji }
            (match?.users ?: emptyList()).map { it to activeEmoji }
        }
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 20.dp),
    ) {
        Text(
            "Reacciones",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(bottom = 12.dp),
        )
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ReactionTabChip(
                label = "Todas · $totalCount",
                selected = activeEmoji == ALL_REACTIONS_TAB,
                onClick = { activeEmoji = ALL_REACTIONS_TAB },
            )
            reactions.forEach { r ->
                ReactionTabChip(
                    label = "${r.emoji} ${r.count}",
                    selected = activeEmoji == r.emoji,
                    onClick = { activeEmoji = r.emoji },
                )
            }
        }
        Spacer(Modifier.height(12.dp))
        if (activeReactors.isEmpty()) {
            Text(
                "Sin reacciones",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                modifier = Modifier.padding(vertical = 16.dp),
            )
        } else {
            LazyColumn(modifier = Modifier.heightIn(max = 360.dp)) {
                items(activeReactors) { (user, emoji) ->
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        ReactorAvatarCircle(user)
                        Column(modifier = Modifier.weight(1f).abrePersona(user.id, user.nombre)) {
                            Text(
                                user.nombre,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                formatRelativeReactionTime(user.reactedAt).ifBlank { "—" },
                                style = MaterialTheme.typography.labelSmall,
                                color = NxColors.Muted,
                            )
                        }
                        if (activeEmoji == ALL_REACTIONS_TAB) {
                            Text(emoji, style = MaterialTheme.typography.titleMedium)
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun ChatMessageBodyText(
    body: String,
    primaryColor: Color,
    linkColor: Color,
    mentionColor: Color,
    onOpenEntityLink: (String) -> Unit,
) {
    val abrir by rememberUpdatedState(onOpenEntityLink)
    val annotated = remember(body, primaryColor, linkColor, mentionColor) {
        buildChatMessageAnnotatedString(body, primaryColor, linkColor, mentionColor) { abrir(it) }
    }
    // `Text` con ligas propias: solo la liga se queda con el toque; en lo demás, mantener apretado abre el menú del mensaje.
    Text(annotated, style = MaterialTheme.typography.bodyMedium)
}

@Composable
private fun EntityMentionPickerDialog(
    kind: String,
    mentions: List<ChatMentionDto>,
    loading: Boolean,
    onDismiss: () -> Unit,
    onKindChange: (String) -> Unit,
    onSearch: (String) -> Unit,
    onPick: (ChatMentionDto) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val pestana = ChatLigas.PESTANAS_LIGAR.firstOrNull { it.kind == kind } ?: ChatLigas.PESTANAS_LIGAR.first()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Ligar en el mensaje") },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                // Las nueve pestañas del selector «Ligar» de la web, en su mismo orden. Cada
                // búsqueda la filtra el API con los permisos de quien busca (sin permiso, vacía).
                Row(
                    Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ChatLigas.PESTANAS_LIGAR.forEach { p ->
                        val selected = p.kind == kind
                        NxFilterChip(
                            selected = selected,
                            onClick = {
                                if (!selected) {
                                    query = ""
                                    onKindChange(p.kind)
                                }
                            },
                            label = { Text(p.etiqueta) },
                            leadingIcon = {
                                Icon(iconoDeKind(p.kind), contentDescription = null, modifier = Modifier.size(16.dp))
                            },
                        )
                    }
                }
                OutlinedTextField(
                    value = query,
                    onValueChange = {
                        query = it
                        onSearch(it)
                    },
                    label = { Text("Buscar") },
                    placeholder = { Text(pestana.buscar) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                )
                if (loading && mentions.isEmpty()) {
                    CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
                } else if (mentions.isEmpty()) {
                    Text(
                        "Sin resultados",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 240.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(mentions, key = { "${it.kind}-${it.id}" }) { mention ->
                            NxCard(
                                onClick = { if (!loading) onPick(mention) },
                                contentPadding = PaddingValues(12.dp),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Icon(
                                        iconoDeKind(mention.kind.ifBlank { kind }),
                                        contentDescription = null,
                                        tint = NxColors.Muted,
                                    )
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            mention.label,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            mention.subtitle,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss, enabled = !loading) { Text("Cerrar") } },
    )
}

/**
 * Filtros de la lista en una sola fila deslizable, en píldoras (el elegido con el degradado de marca). «Menciones» cambia
 * la lista por los mensajes donde te arrobaron.
 */
@Composable
internal fun ChatFilterRow(
    selected: ChatListFilter,
    counts: Map<ChatListFilter, Int>,
    mentionsOpen: Boolean,
    onSelect: (ChatListFilter) -> Unit,
    onToggleMentions: () -> Unit,
) {
    // Sangra hasta el borde de la pantalla (el primero queda al margen de 16): se ve que se desliza sin pintar un velo sobre el fondo con profundidad.
    mx.nexara.mobile.nativeapp.ui.enterprise.NxChipCarousel(
        sangrado = NxMedidas.MargenLateral,
        desvanece = false,
    ) {
        ChatListFilter.entries.forEach { filter ->
            val n = counts[filter] ?: 0
            // «Supervisión» solo sale a quien tiene algo que supervisar.
            if (filter == ChatListFilter.SUPERVISION && n == 0 && selected != filter) return@forEach
            ChatPildora(
                texto = filter.label,
                seleccionado = selected == filter && !mentionsOpen,
                // Tocar el filtro activo vuelve a «Todos».
                onClick = { onSelect(if (selected == filter && !mentionsOpen && filter != ChatListFilter.TODOS) ChatListFilter.TODOS else filter) },
                // «Todos 6», «No leídos 4»: solo lleva número el chip donde contar sirve (maqueta 09).
                conteo = n.takeIf { filter.conConteo },
            )
        }
        ChatPildora(texto = "@ Menciones", seleccionado = mentionsOpen, onClick = onToggleMentions)
    }
}

/** «Nueva conversación»: una hoja con las dos formas de empezar a hablar. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NewConversationSheet(
    onDismiss: () -> Unit,
    onChannel: () -> Unit,
    onDirect: () -> Unit,
) {
    // Hoja única: título de 17 centrado, filas con separador y margen de 16; detent medio (contenido corto).
    NxSheet(onDismiss = onDismiss, titulo = "Nueva conversación") {
        Column(Modifier.fillMaxWidth()) {
            ListItem(
                headlineContent = { Text("Mensaje directo", fontWeight = FontWeight.SemiBold) },
                supportingContent = { Text("Escríbele a una persona del equipo.") },
                leadingContent = { Icon(Icons.Default.Person, contentDescription = null, tint = NxColors.BrandDark) },
                colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent),
                modifier = Modifier.clickable(onClick = onDirect).heightIn(min = NxMedidas.Tactil),
            )
            HorizontalDivider(color = NxColors.BorderSubtle)
            ListItem(
                headlineContent = { Text("Canal", fontWeight = FontWeight.SemiBold) },
                supportingContent = { Text("Un espacio para un tema o un grupo.") },
                leadingContent = { Icon(Icons.Outlined.Tag, contentDescription = null, tint = NxColors.BrandDark) },
                colors = androidx.compose.material3.ListItemDefaults.colors(containerColor = Color.Transparent),
                modifier = Modifier.clickable(onClick = onChannel).heightIn(min = NxMedidas.Tactil),
            )
        }
    }
}
