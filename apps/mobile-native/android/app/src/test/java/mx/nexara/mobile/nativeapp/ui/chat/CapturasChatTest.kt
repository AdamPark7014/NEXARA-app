package mx.nexara.mobile.nativeapp.ui.chat

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.Spacer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatPeerDto
import mx.nexara.mobile.nativeapp.data.api.ChatReactionDto
import mx.nexara.mobile.nativeapp.data.api.ChatReceiptDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.ui.enterprise.BarraDeEstadoDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.CapturaMarco
import mx.nexara.mobile.nativeapp.ui.enterprise.DatosDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.HojaDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTabBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLargeTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxCabeceraEstado
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Capturas del CHAT premium (Adam, 20-12-2026): la lista, la conversación con su franja de «Fijado», el menú del mensaje, «Adjuntar», «Reenviar»,
 * la ubicación compartida y la búsqueda con filtros por tipo. Cada pantalla se compone con los mismos composables que `ChatScreen`; las hojas y el
 * menú modal no se pintan en Robolectric, así que aquí se dibujan sus contenidos sobre la pantalla atenuada (`HojaDeCaptura`).
 * Solo con `-Pcapturas=true`; deja los PNG en `app/build/capturas/chat/`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasChatTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private val ahora: Instant = DatosDeCaptura.AHORA

    // ── Marco ───────────────────────────────────────────────────────────────

    private fun capturar(nombre: String, oscuro: Boolean, fontScale: Float = 1f, conBarra: Boolean = false, contenido: @Composable ColumnScope.() -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        BarraDeEstadoDeCaptura()
                        Column(Modifier.weight(1f).fillMaxWidth()) { contenido() }
                        if (conBarra) NxBottomTabBar(tabs = pestanas(), isSelected = { it == "chat" }, onTabSelected = {})
                    }
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(1200)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas/chat").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun pestanas() = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = null, badgeNeutro = true),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = 3),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    // ── El mundo de ejemplo ─────────────────────────────────────────────────

    private fun hace(min: Long) = ahora.minus(min, ChronoUnit.MINUTES).toString()

    private fun directo(id: Long, nombre: String, preview: String, min: Long, sinLeer: Int = 0) = ChatChannelDto(
        id, nombre, "DIRECT", peer = ChatPeerDto(id = id, nombre = nombre, avatarUrl = DatosDeCaptura.foto(nombre)), unreadCount = sinLeer,
        lastMessageAt = hace(min), lastMessagePreview = preview,
    )

    private val canales = listOf(
        ChatChannelDto(1, "operaciones", "PUBLIC", slug = "operaciones", memberCount = 9, lastMessageAt = hace(2), lastMessagePreview = "Tú: Sí, en un momento la reviso."),
        directo(2, DatosDeCaptura.DIEGO, "Empecé con los nodos de planta baja", 25, sinLeer = 1),
        ChatChannelDto(3, "clinica-santa-elena", "PUBLIC", slug = "clinica-santa-elena", unreadCount = 2, lastMessageAt = hace(30), lastMessagePreview = "Rodrigo: Rack listo, falta etiquetar"),
        directo(4, DatosDeCaptura.ANDREA, "Aprobado, que salga hoy", 95),
        ChatChannelDto(5, "almacén", "PUBLIC", slug = "almacen", lastMessageAt = hace(100), lastMessagePreview = "Iván: Llegó el pedido de cable UTP"),
        ChatChannelDto(6, "dirección", "PRIVATE", slug = "direccion", lastMessageAt = hace(20 * 60), lastMessagePreview = "Andrea: La revisó y la aprobó"),
        ChatChannelDto(7, "anuncios", "PUBLIC", slug = "anuncios", lastMessageAt = hace(26 * 60), lastMessagePreview = "Recordatorio: el cierre de nómina es el viernes"),
    )

    // ── 1 · La lista ────────────────────────────────────────────────────────

    @Composable
    private fun ColumnScope.Lista() {
        NxLargeTopBar(
            titulo = "Chat",
            estado = rememberNxCabeceraEstado(),
            avatar = null,
            onAvatar = null,
            acciones = { ChatBotonNuevo(onClick = {}) },
        )
        Column(Modifier.weight(1f).padding(horizontal = NxMedidas.MargenLateral).padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
            ChatSearchField(value = "", onValueChange = {}, placeholder = "Buscar conversación o mensaje", onClear = {}, onSearch = {}, modifier = Modifier.fillMaxWidth())
            ChatFilterRow(
                selected = ChatListFilter.TODOS,
                counts = ChatListFilter.entries.associateWith { ChatListFiltering.count(canales, it, setOf(1L, 4L)) },
                mentionsOpen = false, onSelect = {}, onToggleMentions = {},
            )
            val fijados = canales.filter { it.id == 1L || it.id == 4L }
            val resto = canales.filter { it.id != 1L && it.id != 4L }
            NxGrupo(vidrio = true) { FilaAsistente(onClick = {}) }
            NxGrupo(titulo = "Fijados", vidrio = true) {
                fijados.forEachIndexed { i, ch -> FilaCanal(ch, esFavorito = true, separador = i < fijados.lastIndex, onToggleFavorite = {}, onMarcarLeido = {}, onSilenciar = {}, onClick = {}) }
            }
            NxGrupo(titulo = "Recientes", vidrio = true) {
                resto.forEachIndexed { i, ch -> FilaCanal(ch, esFavorito = false, separador = i < resto.lastIndex, onToggleFavorite = {}, onMarcarLeido = {}, onSilenciar = {}, onClick = {}) }
            }
        }
    }

    @Test fun listaClaro() = capturar("chat-lista", false, conBarra = true) { Lista() }
    @Test fun listaOscuro() = capturar("chat-lista", true, conBarra = true) { Lista() }
    @Test fun listaLetraGrandeClaro() = capturar("chat-lista-letra-grande", false, fontScale = 1.3f, conBarra = true) { Lista() }

    // ── 2 · La conversación ─────────────────────────────────────────────────

    private fun mensaje(
        id: Long, autor: Long, nombre: String, texto: String, hace: Long, adjunto: String? = null, reacciones: List<ChatReactionDto> = emptyList(),
        recibo: String? = null, fijado: Boolean = false,
    ) = ChatMessageDto(
        id = id, channelId = 1, authorId = autor, body = texto, attachmentUrl = adjunto, attachmentName = adjunto?.substringAfterLast('/'),
        createdAt = hace(hace), author = ChatAuthorDto(autor, nombre, avatarUrl = DatosDeCaptura.foto(nombre)), reactions = reacciones,
        pinnedAt = if (fijado) hace(1_000) else null,
        receipt = recibo?.let { ChatReceiptDto(messageId = id, state = it, readCount = if (it == "read") 1 else 0, recipientCount = 1) },
    )

    private val ubicacion = ChatUbicacion.cuerpo(19.0436, -98.1982)!!

    private val mensajes = listOf(
        mensaje(1, 5, DatosDeCaptura.RODRIGO, "Buenos días. Ya llegamos a Santa Elena: son 6 nodos en planta baja.", 85, fijado = true),
        mensaje(2, 4, DatosDeCaptura.MARIANA, "Valeria, ¿me confirmas el acceso por el estacionamiento?", 60),
        mensaje(3, 3, DatosDeCaptura.DIEGO, ubicacion, 40),
        mensaje(4, 3, DatosDeCaptura.DIEGO, "", 20, adjunto = "/uploads/chat/nota-de-voz-1733300000000-23s.m4a"),
        mensaje(5, 1, DatosDeCaptura.VALERIA, "Perfecto. Cuando termines, mándame la foto del rack.", 16, reacciones = listOf(ChatReactionDto("👍", 2, listOf(3, 4))), recibo = "read"),
        mensaje(6, 1, DatosDeCaptura.VALERIA, ChatReenvio.ENCABEZADO + "Andrea · almacén\nLlegó el pedido de cable UTP: 305 m, caja completa.", 8, recibo = "delivered"),
        mensaje(7, 1, DatosDeCaptura.VALERIA, "Sí, en un momento la reviso.", 2, recibo = "sent"),
    )

    private val fijadosEjemplo = listOf(
        mensajes[0],
        mensaje(8, 1, DatosDeCaptura.VALERIA, "Acceso a Santa Elena: entrar por el estacionamiento y avisar en recepción.", 3_000, fijado = true),
    )

    @Composable
    private fun ColumnScope.Conversacion(llamadas: Boolean = false, escribiendo: Boolean = false, conFranja: Boolean = true) {
        val canal = canales[0]
        ChatCabeceraConversacion(
            canal = canal,
            subtitulo = if (escribiendo) "Diego escribe…" else ChatFormato.subtituloCabecera(kind = canal.kind, topic = null, miembros = canal.memberCount, silenciado = false, soloLectura = false),
            escribiendo = escribiendo,
            onVolver = {},
        ) {
            if (llamadas) {
                ChatBotonCircular(Icons.Default.Call, "Llamar", {})
                ChatBotonCircular(Icons.Default.Videocam, "Videollamada", {})
            } else {
                ChatBotonCircular(Icons.Default.Search, "Buscar en el chat", {})
            }
            ChatBotonCircular(Icons.Default.MoreHoriz, "Opciones del canal", {})
        }
        if (conFranja) ChatFranjaFijado(fijados = fijadosEjemplo, indice = 0, onIr = {}, onVerTodos = {})
        LazyColumn(
            Modifier.weight(1f).padding(horizontal = NxMedidas.MargenLateral),
            reverseLayout = true,
            verticalArrangement = Arrangement.spacedBy(8.dp, androidx.compose.ui.Alignment.Top),
        ) {
            items(mensajes.reversed(), key = { it.id }) { m ->
                ChatMessageCard(
                    msg = m, currentUserId = 1L, onOpenThread = {}, onReply = {}, onReact = { _, _ -> }, onEdit = {}, onPin = {},
                    onOpenAttachment = { _, _ -> }, onOpenEntityLink = {}, onCrearActividad = {}, onReenviar = {},
                )
            }
            item { ChatDateDivider("Hoy") }
        }
        ChatComposeBar(
            draft = "", onDraftChange = {}, onSend = {}, onPickActivity = {}, onPickEvidence = {}, attachMenuExpanded = false,
            onAttachClick = {}, onAttachMenuDismiss = {}, onPickImage = {}, onPickPdf = {}, placeholder = "Escribe un mensaje", sending = false, uploading = false,
            nota = rememberNotaDeVoz { _, _ -> }, adjuntarEnHoja = true, arroba = ChatArrobaEnBarra(emptyList(), conNexi = true, mutableListOf()), onPickCamera = {}, onGrabarVideo = {}, onStickers = {},
        )
    }

    @Test fun conversacionClaro() = capturar("chat-conversacion", false) { Conversacion() }
    @Test fun conversacionOscuro() = capturar("chat-conversacion", true) { Conversacion() }
    @Test fun conversacionLetraGrandeClaro() = capturar("chat-conversacion-letra-grande", false, fontScale = 1.3f) { Conversacion() }
    @Test fun conversacionLlamadasEscribiendoClaro() = capturar("chat-conversacion-llamadas", false) { Conversacion(llamadas = true, escribiendo = true) }

    // ── 3 · El menú del mensaje ─────────────────────────────────────────────

    @Composable
    private fun MenuMensaje(masAbiertas: Boolean = false) {
        Box(Modifier.fillMaxSize()) {
            Column(Modifier.fillMaxSize()) { Conversacion() }
            val msg = mensajes[4]
            ChatMenuMensajeContenido(
                msg = msg,
                acciones = ChatMenuMensaje.acciones(msg, esPropio = true, puedeCopiar = true, puedeCrearActividad = true, puedeEliminar = true),
                misReacciones = setOf("👍"), propio = true, onReaccionar = {}, onAccion = {}, onCerrar = {}, masAbiertas = masAbiertas,
            )
        }
    }

    @Test fun menuClaro() = capturar("chat-menu-mensaje", false) { MenuMensaje() }
    @Test fun menuOscuro() = capturar("chat-menu-mensaje", true) { MenuMensaje() }
    @Test fun menuLetraGrandeClaro() = capturar("chat-menu-mensaje-letra-grande", false, fontScale = 1.3f) { MenuMensaje() }

    // ── 4 · Adjuntar ────────────────────────────────────────────────────────

    @Composable
    private fun Adjuntar() {
        HojaDeCaptura(titulo = "Adjuntar", subtitulo = null, fondo = { Column(Modifier.fillMaxSize()) { Conversacion() } }) {
            ChatAdjuntarContenido(onCamara = {}, onFotos = {}, onArchivo = {}, onUbicacion = {}, onCotizacion = {}, onActividad = {}, onEvidencia = {}, onMasLigas = {}, onVideo = {}, onStickers = {})
            Spacer(Modifier.height(12.dp))
        }
    }

    @Test fun adjuntarClaro() = capturar("chat-adjuntar", false) { Box(Modifier.fillMaxSize()) { Adjuntar() } }
    @Test fun adjuntarOscuro() = capturar("chat-adjuntar", true) { Box(Modifier.fillMaxSize()) { Adjuntar() } }
    @Test fun adjuntarLetraGrandeClaro() = capturar("chat-adjuntar-letra-grande", false, fontScale = 1.3f) { Box(Modifier.fillMaxSize()) { Adjuntar() } }

    // ── Stickers ────────────────────────────────────────────────────────────

    @Composable
    private fun Stickers(recortando: Boolean) {
        HojaDeCaptura(titulo = if (recortando) "Crear sticker" else "Stickers", subtitulo = null, fondo = { Column(Modifier.fillMaxSize()) { Conversacion() } }) {
            if (recortando) {
                val foto = android.graphics.Bitmap.createBitmap(400, 300, android.graphics.Bitmap.Config.ARGB_8888).apply { eraseColor(0xFF2F8A5B.toInt()) }
                ChatRecortarSticker(foto, RecorteSticker(circulo = true), {}, null)
            } else {
                ChatStickersContenido(emptyList(), null, {}, {}, {}, {})
            }
        }
    }

    @Test fun stickersClaro() = capturar("chat-stickers", false) { Box(Modifier.fillMaxSize()) { Stickers(false) } }
    @Test fun stickersOscuro() = capturar("chat-stickers", true) { Box(Modifier.fillMaxSize()) { Stickers(false) } }
    @Test fun recortarStickerClaro() = capturar("chat-sticker-recorte", false) { Box(Modifier.fillMaxSize()) { Stickers(true) } }
    @Test fun recortarStickerLetraGrandeClaro() = capturar("chat-sticker-recorte-letra-grande", false, fontScale = 1.3f) { Box(Modifier.fillMaxSize()) { Stickers(true) } }

    // ── 5 · Reenviar ────────────────────────────────────────────────────────

    @Composable
    private fun Reenviar(consulta: String = "") {
        val msg = mensajes[4]
        HojaDeCaptura(titulo = "Reenviar a…", subtitulo = null, fondo = { Column(Modifier.fillMaxSize()) { Conversacion() } }) {
            ChatReenviarContenido(
                msg = msg,
                destinos = ChatReenvio.destinos(canales, consulta, excluirId = 1L),
                consulta = consulta, onConsulta = {}, enviandoA = null, error = null, onElegir = {},
            )
            Spacer(Modifier.height(12.dp))
        }
    }

    @Test fun reenviarClaro() = capturar("chat-reenviar", false) { Box(Modifier.fillMaxSize()) { Reenviar() } }
    @Test fun reenviarOscuro() = capturar("chat-reenviar", true) { Box(Modifier.fillMaxSize()) { Reenviar() } }

    // ── 6 · Búsqueda ────────────────────────────────────────────────────────

    private fun hit(id: Long, autor: Long, nombre: String, texto: String, hace: Long, adjunto: String? = null) = ChatSearchHitDto(
        id = id, channelId = 1, authorId = autor, body = texto, attachmentUrl = adjunto, attachmentName = adjunto?.substringAfterLast('/'),
        createdAt = hace(hace), author = ChatAuthorDto(autor, nombre, avatarUrl = DatosDeCaptura.foto(nombre)),
        channel = ChatSearchChannelDto(1, "operaciones", "PUBLIC", "operaciones"),
    )

    private val resultados = listOf(
        hit(21, 5, DatosDeCaptura.RODRIGO, "Rack listo en Santa Elena, falta etiquetar los patch panel.", 30),
        hit(22, 3, DatosDeCaptura.DIEGO, "Foto del rack terminado", 120, adjunto = "/uploads/chat/rack-santa-elena.jpg"),
        hit(23, 4, DatosDeCaptura.MARIANA, "Les paso el plano del rack y la lista de materiales.", 26 * 60, adjunto = "/uploads/chat/plano-rack.pdf"),
        hit(24, 5, DatosDeCaptura.RODRIGO, "El rack de almacén ya quedó nivelado.", 3 * 24 * 60),
        hit(25, 3, DatosDeCaptura.DIEGO, "", 8 * 24 * 60, adjunto = "/uploads/chat/nota-de-voz-1733000000000-14s.m4a"),
    )

    @Composable
    private fun Busqueda(filtro: FiltroBusqueda = FiltroBusqueda.TODO, lista: List<ChatSearchHitDto> = resultados, cargando: Boolean = false, error: String? = null, enCanal: Boolean = true) {
        ChatBuscarContenido(
            consulta = "rack", onConsulta = {}, onBuscar = {}, onVolver = {},
            nombreCanal = "# operaciones", enCanal = enCanal, onBuscarEnTodos = {},
            cargando = cargando, error = error, resultados = lista,
            filtro = filtro, onFiltro = {}, autorId = null, onAutor = {}, onAbrir = {}, onReintentar = {},
        )
    }

    @Test fun busquedaClaro() = capturar("chat-busqueda", false) { Busqueda() }
    @Test fun busquedaOscuro() = capturar("chat-busqueda", true) { Busqueda() }
    @Test fun busquedaArchivosClaro() = capturar("chat-busqueda-archivos", false) { Busqueda(filtro = FiltroBusqueda.ARCHIVOS) }
    @Test fun busquedaArchivosOscuro() = capturar("chat-busqueda-archivos", true) { Busqueda(filtro = FiltroBusqueda.ARCHIVOS) }
    @Test fun busquedaVaciaClaro() = capturar("chat-busqueda-vacia", false) { Busqueda(lista = emptyList()) }
    @Test fun busquedaErrorOscuro() = capturar("chat-busqueda-error", true) { Busqueda(lista = emptyList(), error = "No se pudo buscar. Revisa tu conexión.") }
    @Test fun busquedaLetraGrandeClaro() = capturar("chat-busqueda-letra-grande", false, fontScale = 1.3f) { Busqueda() }
}
