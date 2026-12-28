package mx.nexara.mobile.nativeapp.ui.chat

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.InsertDriveFile
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PersonRemove
import androidx.compose.material.icons.outlined.Photo
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDetailDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelMemberDto
import mx.nexara.mobile.nativeapp.data.api.ChatCompartidoItemDto
import mx.nexara.mobile.nativeapp.data.api.ChatConteosCompartidoDto
import mx.nexara.mobile.nativeapp.data.api.ChatLectorDto
import mx.nexara.mobile.nativeapp.data.api.ChatLecturasDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.persona.BotonDeFicha
import mx.nexara.mobile.nativeapp.ui.persona.LocalAbrirPersona

/** Las tres pestañas de lo compartido, con la clave que entiende la API. */
internal enum class TipoCompartido(val clave: String, val etiqueta: String, val vacio: String) {
    FOTOS("fotos", "Fotos", "Aquí van a salir las fotos y videos que se manden."),
    LINKS("links", "Links", "Aquí van a salir los links y las ligas que se manden."),
    ARCHIVOS("archivos", "Archivos", "Aquí van a salir los documentos que se manden."),
}

/** Lo compartido de la conversación abierta, por pestaña; lo que ya se leyó no se vuelve a pedir. */
internal data class ChatCompartidoEstado(
    val conteos: ChatConteosCompartidoDto? = null,
    val porTipo: Map<TipoCompartido, List<ChatCompartidoItemDto>> = emptyMap(),
    val hayMas: Set<TipoCompartido> = emptySet(),
    val cargando: Set<TipoCompartido> = emptySet(),
    val error: String? = null,
)

// ── Info de la conversación ──────────────────────────────────────────────────

/** Lo que se puede hacer desde la info; `null` = no se ofrece. */
internal class ChatInfoAcciones(
    val onVolver: () -> Unit,
    val onBuscar: () -> Unit,
    val onLlamar: ((video: Boolean) -> Unit)? = null,
    val onSilenciar: (() -> Unit)? = null,
    val onVerCompartido: () -> Unit,
    val onAgregar: (() -> Unit)? = null,
    val onQuitar: (ChatChannelMemberDto) -> Unit = {},
    val onFoto: (() -> Unit)? = null,
    val onTema: (() -> Unit)? = null,
    val onSalir: (() -> Unit)? = null,
)

/**
 * La info de un grupo, canal o persona al tocar el encabezado, como en WhatsApp (Adam, 27-12-2026): quién es, llamar, buscar,
 * silenciar, lo que se ha compartido y la gente, con «Agregar al grupo» y quitar.
 */
@Composable
internal fun ChatInfoPantalla(
    canal: ChatChannelDto,
    detalle: ChatChannelDetailDto?,
    yoId: Long,
    compartido: ChatCompartidoEstado,
    silenciado: Boolean,
    ocupado: Boolean,
    error: String?,
    acciones: ChatInfoAcciones,
) {
    val c = NxTheme.colors
    val directo = canal.kind.equals("DIRECT", ignoreCase = true)
    val abrirPersona = LocalAbrirPersona.current
    val miembros = detalle?.members.orEmpty()
    val fotos = compartido.porTipo[TipoCompartido.FOTOS].orEmpty()
    BackHandler(onBack = acciones.onVolver)
    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
        ChatBarraVolver(if (directo) "Info del contacto" else if (canal.kind.equals("PRIVATE", true)) "Info del grupo" else "Info del canal", acciones.onVolver)
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item(key = "quien") {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    AvatarCanal(canal, lado = 104.dp)
                    Text(
                        "${chatPrefijoCanal(canal.kind)}${canal.name}",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = c.fg,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(top = 8.dp).semantics { heading() },
                    )
                    val persona = if (directo) miembros.firstOrNull { it.id != yoId }?.puesto else null
                    val linea = if (directo) persona else listOfNotNull(
                        ChatFormato.etiquetaTipo(canal.kind),
                        personas(detalle?.memberCount ?: canal.memberCount),
                    ).joinToString(" · ")
                    linea?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.muted, textAlign = TextAlign.Center) }
                    if (!directo) (detalle?.topic ?: canal.topic)?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.bodyMedium, color = c.fg2, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
            item(key = "acciones") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    acciones.onLlamar?.let { llamar ->
                        BotonDeFicha(Icons.Outlined.Call, "Llamar", { llamar(false) }, Modifier.weight(1f))
                        BotonDeFicha(Icons.Outlined.Videocam, "Video", { llamar(true) }, Modifier.weight(1f))
                    }
                    BotonDeFicha(Icons.Outlined.Search, "Buscar", acciones.onBuscar, Modifier.weight(1f))
                    acciones.onSilenciar?.let {
                        BotonDeFicha(
                            if (silenciado) Icons.Outlined.Notifications else Icons.Outlined.NotificationsOff,
                            if (silenciado) "Activar" else "Silenciar", it, Modifier.weight(1f), enabled = !ocupado,
                        )
                    }
                }
            }
            error?.let { item(key = "error") { NxErrorBlock(it) } }
            item(key = "compartido") {
                NxGrupo {
                    NxFila(
                        principal = "Fotos, links y archivos",
                        inicio = { Icon(Icons.Outlined.Photo, contentDescription = null, tint = c.brandText, modifier = Modifier.size(24.dp)) },
                        fin = compartido.conteos?.let { n -> { Text("${n.total}", style = MaterialTheme.typography.bodyMedium, color = c.muted) } },
                        onClick = acciones.onVerCompartido,
                        separador = false,
                    )
                    if (fotos.isNotEmpty()) {
                        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            fotos.take(4).forEach { ChatMiniatura(it, Modifier.weight(1f), acciones.onVerCompartido) }
                            repeat(4 - fotos.size.coerceAtMost(4)) { Spacer(Modifier.weight(1f)) }
                        }
                    }
                }
            }
            if (directo) {
                val otro = canal.peer?.id ?: miembros.firstOrNull { it.id != yoId }?.id
                if (abrirPersona != null && otro != null) item(key = "ficha") {
                    NxGrupo {
                        NxFila(
                            principal = "Ver su ficha",
                            secundario = "Su puesto, su jefe y su equipo",
                            inicio = { Icon(Icons.Outlined.Person, contentDescription = null, tint = c.brandText, modifier = Modifier.size(24.dp)) },
                            onClick = { abrirPersona(otro) },
                            separador = false,
                        )
                    }
                }
            } else {
                item(key = "gente") {
                    NxGrupo(titulo = personas(miembros.size).takeIf { detalle != null } ?: "Personas") {
                        acciones.onAgregar?.let { agregar ->
                            NxFila(
                                principal = "Agregar al grupo",
                                inicio = { Icon(Icons.Outlined.PersonAdd, contentDescription = null, tint = c.brandText, modifier = Modifier.padding(horizontal = 8.dp).size(24.dp)) },
                                onClick = agregar,
                                separador = miembros.isNotEmpty(),
                            )
                        }
                        if (detalle == null) NxLoadingBlock("Cargando personas…")
                        // Quien creó el grupo primero; los demás por nombre, para encontrar a alguien de un vistazo.
                        val orden = remember(miembros) { miembros.sortedWith(compareBy({ it.role != "owner" }, { it.nombre.lowercase() })) }
                        orden.forEachIndexed { i, m ->
                            ChatFilaMiembro(
                                m, yo = m.id == yoId, separador = i < orden.lastIndex, ocupado = ocupado,
                                onAbrir = abrirPersona?.let { { it(m.id) } }, onQuitar = { acciones.onQuitar(m) },
                            )
                        }
                    }
                }
                val ajustes = acciones.onFoto != null || acciones.onTema != null || acciones.onSalir != null
                if (ajustes) item(key = "ajustes") {
                    NxGrupo {
                        acciones.onFoto?.let {
                            NxFila("Foto del grupo", inicio = { Icon(Icons.Outlined.PhotoCamera, null, tint = c.brandText, modifier = Modifier.size(24.dp)) }, onClick = it, sangriaSeparador = 56.dp, separador = acciones.onTema != null || acciones.onSalir != null)
                        }
                        acciones.onTema?.let {
                            NxFila("Editar el tema", inicio = { Icon(Icons.Outlined.Edit, null, tint = c.brandText, modifier = Modifier.size(24.dp)) }, onClick = it, sangriaSeparador = 56.dp, separador = acciones.onSalir != null)
                        }
                        acciones.onSalir?.let { salir ->
                            Row(
                                Modifier.fillMaxWidth().clickable(enabled = !ocupado, role = Role.Button, onClick = salir).heightIn(min = 56.dp).padding(horizontal = 16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(16.dp),
                            ) {
                                Icon(Icons.AutoMirrored.Outlined.Logout, contentDescription = null, tint = c.dangerText, modifier = Modifier.size(24.dp))
                                Text("Salir del grupo", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = c.dangerText)
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun personas(n: Int) = if (n == 1) "1 persona" else "$n personas"

@Composable
private fun ChatFilaMiembro(m: ChatChannelMemberDto, yo: Boolean, separador: Boolean, ocupado: Boolean, onAbrir: (() -> Unit)?, onQuitar: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    val c = NxTheme.colors
    NxFila(
        principal = if (yo) "Tú" else m.nombre,
        secundario = listOfNotNull("Creó el grupo".takeIf { m.role == "owner" }, m.puesto).joinToString(" · ").ifBlank { null },
        inicio = { NxAvatar(m.nombre, fotoUrl = m.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 40.dp, semilla = m.id.toString()) },
        onClick = onAbrir,
        separador = separador,
        flecha = false,
        fin = if (!m.sePuedeQuitar) null else ({
            Box {
                IconButton(onClick = { menu = true }, enabled = !ocupado) { Icon(Icons.Default.MoreVert, contentDescription = "Opciones de ${m.nombre}", tint = c.muted) }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(
                        text = { Text("Quitar del grupo", color = c.dangerText) },
                        leadingIcon = { Icon(Icons.Outlined.PersonRemove, contentDescription = null, tint = c.dangerText) },
                        onClick = { menu = false; onQuitar() },
                    )
                }
            }
        }),
    )
}

/** La barra de las pantallas que se abren encima de la conversación: volver y su título. */
@Composable
internal fun ChatBarraVolver(titulo: String, onVolver: () -> Unit, subtitulo: String? = null) {
    val c = NxTheme.colors
    Row(
        Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 8.dp, vertical = 4.dp).heightIn(min = NxMedidas.Tactil),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        ChatBotonCircular(Icons.AutoMirrored.Outlined.KeyboardArrowLeft, "Volver", onVolver, tinte = c.brandText)
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.semantics { heading() })
            subtitulo?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
}

// ── Fotos, links y archivos ──────────────────────────────────────────────────

@Composable
internal fun ChatCompartidoPantalla(
    nombre: String,
    estado: ChatCompartidoEstado,
    onPedir: (TipoCompartido, mas: Boolean) -> Unit,
    onVolver: () -> Unit,
    onAbrirArchivo: (String, String?) -> Unit,
    onAbrirLink: (String) -> Unit,
    onIrAlMensaje: (ChatCompartidoItemDto) -> Unit,
) {
    var pestana by remember { mutableIntStateOf(0) }
    val tipo = TipoCompartido.entries[pestana]
    LaunchedEffect(tipo) { onPedir(tipo, false) }
    BackHandler(onBack = onVolver)
    val items = estado.porTipo[tipo]
    val n = estado.conteos
    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
        ChatBarraVolver("Fotos, links y archivos", onVolver, subtitulo = nombre)
        NxTabs(TipoCompartido.entries.map { it.etiqueta }, pestana, { pestana = it }, conteos = if (n == null) emptyList() else listOf(n.fotos, n.links, n.archivos))
        when {
            items == null && estado.error != null -> Box(Modifier.padding(NxMedidas.MargenLateral)) { NxErrorBlock(estado.error) { onPedir(tipo, false) } }
            items == null -> NxLoadingBlock("Cargando…")
            items.isEmpty() -> NxEmptyState(title = "Nada todavía", subtitle = tipo.vacio, icon = if (tipo == TipoCompartido.LINKS) Icons.Outlined.Link else Icons.Outlined.Photo)
            tipo == TipoCompartido.FOTOS -> LazyVerticalGrid(
                GridCells.Adaptive(108.dp), Modifier.fillMaxSize(),
                contentPadding = PaddingValues(NxMedidas.MargenLateral),
                horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                items(items, key = { it.id }) { f -> ChatMiniatura(f, Modifier) { f.url?.let { onAbrirArchivo(it, f.nombre) } } }
                item(span = { GridItemSpan(maxLineSpan) }) { ChatVerMas(tipo, estado, onPedir) }
            }
            else -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(items, key = { it.id }) { x ->
                    NxGrupo {
                        val pie = "${x.autor} · ${ChatBusqueda.fecha(x.createdAt)}"
                        val links = if (tipo == TipoCompartido.LINKS) x.links.map { it.texto to { onAbrirLink(it.href) } } else listOf((x.nombre ?: "Archivo") to { x.url?.let { onAbrirArchivo(it, x.nombre) } ?: Unit })
                        links.forEach { (texto, abrir) ->
                            NxFila(
                                principal = texto,
                                secundario = pie,
                                inicio = { Icon(if (tipo == TipoCompartido.LINKS) Icons.Outlined.Link else Icons.AutoMirrored.Outlined.InsertDriveFile, null, tint = NxTheme.colors.brandText, modifier = Modifier.size(24.dp)) },
                                onClick = abrir, flecha = false, sangriaSeparador = 56.dp,
                            )
                        }
                        TextButton(onClick = { onIrAlMensaje(x) }, modifier = Modifier.padding(start = 44.dp)) { Text("Ver en el chat") }
                    }
                }
                item { ChatVerMas(tipo, estado, onPedir) }
            }
        }
    }
}

@Composable
private fun ChatVerMas(tipo: TipoCompartido, estado: ChatCompartidoEstado, onPedir: (TipoCompartido, Boolean) -> Unit) {
    if (tipo !in estado.hayMas) return
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        TextButton(onClick = { onPedir(tipo, true) }, enabled = tipo !in estado.cargando) { Text(if (tipo in estado.cargando) "Cargando…" else "Ver más antiguos") }
    }
}

@Composable
private fun ChatMiniatura(x: ChatCompartidoItemDto, modifier: Modifier, onClick: () -> Unit) {
    val video = x.clase == "video"
    Box(
        modifier
            .aspectRatio(1f)
            .clip(RoundedCornerShape(10.dp))
            .background(if (video) Color(0xFF1B2430) else NxTheme.colors.sunken)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = "${if (video) "Video" else "Foto"} de ${x.autor}, ${ChatBusqueda.fecha(x.createdAt)}" },
        contentAlignment = Alignment.Center,
    ) {
        if (video) Icon(Icons.Default.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(32.dp))
        else NxAsyncImage(model = toAbsoluteAssetUrl(x.url), contentDescription = null, modifier = Modifier.fillMaxSize())
    }
}

// ── Info del mensaje ─────────────────────────────────────────────────────────

/** Deslizar un mensaje a la izquierda: a quién le llegó y quién ya lo vio. En lo de otra persona, quién lo mandó y cuándo. */
@Composable
internal fun ChatInfoMensajeContenido(msg: ChatMessageDto, propio: Boolean, lecturas: ChatLecturasDto?, error: String?, onReintentar: () -> Unit) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Column(Modifier.fillMaxWidth().clip(NxShapes.Card).background(if (propio) c.brandSoft else c.sunken).padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(ChatFijados.resumen(msg), style = MaterialTheme.typography.bodyMedium, color = c.fg, maxLines = 4, overflow = TextOverflow.Ellipsis)
            Text("Enviado ${ChatBusqueda.fecha(msg.createdAt)}", style = MaterialTheme.typography.bodySmall, color = c.muted)
        }
        if (!propio) {
            NxGrupo(titulo = "Lo mandó") { ChatFilaLector(ChatLectorDto(msg.authorId, msg.portalAutor ?: msg.author?.nombre ?: "Usuario", msg.author?.avatarUrl), null, false, tocable = msg.portalAutor == null && !msg.asistente) }
            return@Column
        }
        when {
            lecturas == null && error != null -> NxErrorBlock(error, onReintentar)
            lecturas == null -> NxLoadingBlock("Viendo quién lo leyó…")
            else -> {
                val (llego, falta) = lecturas.pending.partition { it.delivered }
                listOf("Lo vieron" to lecturas.seen, "Les llegó, no lo han visto" to llego, "Todavía no les llega" to falta).forEach { (titulo, gente) ->
                    if (gente.isNotEmpty()) NxGrupo(titulo = "$titulo · ${gente.size}") {
                        gente.forEachIndexed { i, p -> ChatFilaLector(p, p.readAt?.let { ChatBusqueda.fecha(it) }, separador = i < gente.lastIndex) }
                    }
                }
                if (lecturas.seen.isEmpty() && lecturas.pending.isEmpty()) Text("No hay nadie más en esta conversación.", style = MaterialTheme.typography.bodyMedium, color = c.muted)
            }
        }
    }
}

@Composable
private fun ChatFilaLector(p: ChatLectorDto, cuando: String?, separador: Boolean, tocable: Boolean = true) {
    val abrir = LocalAbrirPersona.current
    NxFila(
        principal = p.nombre,
        secundario = cuando,
        inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 40.dp, semilla = p.id.toString()) },
        onClick = if (tocable && abrir != null && p.id > 0L) ({ abrir(p.id) }) else null,
        separador = separador,
    )
}

// ── Aviso del grupo, lista de la @ y menciones ───────────────────────────────

/** «Ana agregó a Luis»: al centro, sin burbuja, como en WhatsApp. */
@Composable
internal fun ChatAvisoDelGrupo(texto: String) {
    val c = NxTheme.colors
    Box(Modifier.fillMaxWidth().padding(vertical = 2.dp), contentAlignment = Alignment.Center) {
        Text(
            texto,
            style = MaterialTheme.typography.bodySmall,
            color = c.fg2,
            textAlign = TextAlign.Center,
            modifier = Modifier.clip(NxShapes.Pill).background(c.sunken).padding(horizontal = 14.dp, vertical = 6.dp),
        )
    }
}

/** La lista que sale arriba del redactor al escribir @: Nexi destacada primero y luego la gente. */
@Composable
internal fun ChatListaArroba(sugerencias: List<ChatArroba.Sugerencia>, onElegir: (ChatArroba.Sugerencia) -> Unit, modifier: Modifier = Modifier) {
    if (sugerencias.isEmpty()) return
    val c = NxTheme.colors
    LazyColumn(
        modifier.fillMaxWidth().padding(bottom = 6.dp).heightIn(max = 280.dp).clip(NxShapes.Card).background(c.card),
    ) {
        items(sugerencias, key = { it.id }) { s ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .then(if (s.esNexi) Modifier.background(c.brandSoft) else Modifier)
                    .clickable(role = Role.Button, onClickLabel = "Mencionar a ${s.nombre}") { onElegir(s) }
                    .heightIn(min = 56.dp)
                    .padding(horizontal = 14.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (s.esNexi) PresenciaAsistente(talla = 36.dp, quieta = true)
                else NxAvatar(s.nombre, fotoUrl = s.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 36.dp, semilla = s.id.toString())
                Column(Modifier.weight(1f)) {
                    Text(s.nombre, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = if (s.esNexi) c.brandText else c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    s.detalle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                }
            }
        }
    }
}

/** «@ Menciones»: los mensajes donde me arrobaron. Tocar uno lleva a ese mensaje exacto en su conversación. */
@Composable
internal fun ChatMisMenciones(cargando: Boolean, error: String?, menciones: List<ChatSearchHitDto>, onAbrir: (ChatSearchHitDto) -> Unit, onReintentar: () -> Unit) {
    when {
        menciones.isNotEmpty() -> NxGrupo(vidrio = true) {
            menciones.forEach { ChatFilaResultado(it, termino = "", mostrarCanal = true, actual = false, onClick = { onAbrir(it) }) }
        }
        cargando -> NxLoadingBlock("Buscando tus menciones…")
        error != null -> NxErrorBlock(error, onReintentar)
        else -> NxEmptyState(title = "Nadie te ha mencionado", subtitle = "Cuando alguien escriba @ y tu nombre, su mensaje sale aquí y lo abres con un toque.")
    }
}
