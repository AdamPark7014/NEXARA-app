package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.Photo
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatSearchHitDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl

/*
 * Chat premium (20-12-2026): la búsqueda dentro del chat, a pantalla completa como en la maqueta: atrás y campo, píldoras por tipo
 * (Todo, Mensajes, Archivos, Fotos, Voz, @), «De: …», «3 resultados en # operaciones» con ▲ ▼ y el término resaltado.
 * El API de búsqueda no filtra por tipo ni por persona: se pide el texto y los filtros trabajan EN LA APP sobre esos ≤30 resultados
 * (`ChatBusqueda`). Se dice en pantalla.
 */

private val Resaltado = Color(0xFFF5B83D)

/**
 * La pantalla de búsqueda. Sirve a las dos búsquedas del chat: dentro de una conversación (con «Buscar … en todos los chats») y la global
 * que sale de la lista. [nombreCanal] es el canal donde se busca (`null` = en todos).
 */
@Composable
internal fun ChatBuscarContenido(
    consulta: String,
    onConsulta: (String) -> Unit,
    onBuscar: () -> Unit,
    onVolver: () -> Unit,
    nombreCanal: String?,
    enCanal: Boolean,
    onBuscarEnTodos: () -> Unit,
    cargando: Boolean,
    error: String?,
    resultados: List<ChatSearchHitDto>,
    filtro: FiltroBusqueda,
    onFiltro: (FiltroBusqueda) -> Unit,
    autorId: Long?,
    onAutor: (Long?) -> Unit,
    onAbrir: (ChatSearchHitDto) -> Unit,
    onReintentar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val termino = consulta.trim()
    val visibles = remember(resultados, filtro, autorId) { ChatBusqueda.aplicar(resultados, filtro, autorId) }
    val autores = remember(resultados) { ChatBusqueda.autores(resultados) }
    val listaState = rememberLazyListState()
    var actual by remember(visibles) { mutableIntStateOf(0) }
    LaunchedEffect(actual, visibles) {
        if (visibles.isNotEmpty()) listaState.animateScrollToItem(actual.coerceIn(0, visibles.lastIndex))
    }
    Column(modifier.fillMaxSize()) {
        // Atrás + campo.
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            ChatBotonCircular(Icons.AutoMirrored.Filled.ArrowBack, "Cerrar la búsqueda", onVolver)
            Row(
                Modifier
                    .weight(1f)
                    .heightIn(min = NxMedidas.Tactil)
                    .nxVidrio(NxShapes.Pill)
                    .padding(start = 14.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Default.Search, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
                BasicTextField(
                    value = consulta,
                    onValueChange = onConsulta,
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.fg),
                    cursorBrush = SolidColor(c.brand),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { onBuscar() }),
                    modifier = Modifier.weight(1f).semantics { contentDescription = "Buscar en los mensajes" },
                    decorationBox = { campo ->
                        Box(Modifier.heightIn(min = NxMedidas.Tactil), contentAlignment = Alignment.CenterStart) {
                            if (consulta.isEmpty()) Text("Buscar en los mensajes", style = MaterialTheme.typography.bodyLarge, color = c.muted)
                            campo()
                        }
                    },
                )
                if (consulta.isNotEmpty()) {
                    Box(
                        Modifier.size(NxMedidas.Tactil).clip(CircleShape).clickable(role = Role.Button, onClickLabel = "Borrar lo escrito") { onConsulta("") },
                        contentAlignment = Alignment.Center,
                    ) { Icon(Icons.Default.Close, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp)) }
                }
            }
        }
        // Tipos.
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            FiltroBusqueda.entries.forEach { f ->
                ChatPildora(
                    texto = f.etiqueta,
                    seleccionado = filtro == f,
                    onClick = { onFiltro(f) },
                    conteo = if (resultados.isEmpty() || f == FiltroBusqueda.TODO) null else ChatBusqueda.conteo(resultados, f),
                    nuevo = f == FiltroBusqueda.ARCHIVOS,
                )
            }
        }
        // De: …
        if (autores.size > 1 || autorId != null) {
            ChatFiltroAutor(autores, autorId, onAutor, Modifier.padding(horizontal = NxMedidas.MargenLateral))
        }
        // Resumen y ▲ ▼.
        if (termino.length >= 2 && !cargando && error == null && resultados.isNotEmpty()) {
            Row(
                Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    ChatBusqueda.resumenDeResultados(visibles.size, if (enCanal) nombreCanal else null),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = c.fg2,
                    modifier = Modifier.weight(1f),
                )
                if (visibles.size > 1) {
                    ChatBotonCircular(Icons.Filled.KeyboardArrowUp, "Resultado anterior", { actual = (actual - 1 + visibles.size) % visibles.size })
                    ChatBotonCircular(Icons.Filled.KeyboardArrowDown, "Resultado siguiente", { actual = (actual + 1) % visibles.size })
                }
            }
        }
        // Cuerpo.
        Box(Modifier.weight(1f).fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp)) {
            when {
                termino.length < 2 -> NxEmptyState(
                    icon = Icons.Default.Search,
                    title = "Busca en los mensajes",
                    subtitle = "Escribe al menos dos letras. Puedes filtrar por tipo y por persona.",
                )
                cargando -> NxLoadingBlock("Buscando…")
                error != null -> NxErrorBlock(error, onReintentar)
                resultados.isEmpty() -> NxEmptyState(
                    icon = Icons.Default.Search,
                    title = "Sin resultados",
                    subtitle = "Nada coincide con «$termino»${if (enCanal && nombreCanal != null) " en $nombreCanal" else ""}.",
                )
                visibles.isEmpty() -> NxEmptyState(
                    icon = Icons.Default.Search,
                    title = "Nada de ese tipo",
                    subtitle = "Hay ${resultados.size} ${if (resultados.size == 1) "resultado" else "resultados"} con «$termino», pero ninguno es de «${filtro.etiqueta}»${if (autorId != null) " de esa persona" else ""}.",
                    actionLabel = "Ver todo",
                    onAction = { onFiltro(FiltroBusqueda.TODO); onAutor(null) },
                )
                else -> Column(Modifier.fillMaxWidth().nxVidrio(RoundedCornerShape(20.dp))) {
                    LazyColumn(Modifier.weight(1f, fill = false).fillMaxWidth(), state = listaState) {
                        itemsIndexed(visibles, key = { _, h -> "hit-${h.id}" }) { i, hit ->
                            ChatFilaResultado(hit, termino, mostrarCanal = !enCanal, actual = i == actual, onClick = { actual = i; onAbrir(hit) })
                            if (i < visibles.lastIndex) HorizontalDivider(Modifier.padding(start = 64.dp), color = c.borderSubtle, thickness = 0.5.dp)
                        }
                    }
                    if (resultados.size >= 30) {
                        Text(
                            "Se muestran las 30 coincidencias más recientes; los filtros trabajan sobre ellas.",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.muted,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                    }
                }
            }
        }
        // Buscar en todos los chats.
        if (enCanal && termino.length >= 2) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp)
                    .heightIn(min = NxMedidas.Tactil)
                    .nxVidrio(NxShapes.Pill)
                    .clickable(role = Role.Button, onClickLabel = "Buscar en todos los chats", onClick = onBuscarEnTodos)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "Buscar «$termino» en todos los chats",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = c.brandText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text("›", style = MaterialTheme.typography.titleMedium, color = c.brandText)
            }
        }
    }
}

/** «De: Javier ✕» o «De: todos ▾» con la lista de quienes escribieron los resultados. */
@Composable
private fun ChatFiltroAutor(
    autores: List<ChatAuthorDto>,
    autorId: Long?,
    onAutor: (Long?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    var abierto by remember { mutableStateOf(false) }
    val elegido = autores.firstOrNull { it.id == autorId }
    Box(modifier) {
        Row(
            Modifier
                .heightIn(min = NxMedidas.Tactil)
                .clip(NxShapes.Pill)
                .clickable(role = Role.Button, onClickLabel = if (elegido != null) "Quitar el filtro de persona" else "Filtrar por persona") {
                    if (elegido != null) onAutor(null) else abierto = true
                },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                Modifier
                    .heightIn(min = 36.dp)
                    .clip(NxShapes.Pill)
                    .background(if (elegido != null) c.brandSoft else c.sunken, NxShapes.Pill)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    if (elegido != null) "De: ${elegido.nombre.substringBefore(' ')}" else "De: todos",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = if (elegido != null) c.brandText else c.fg2,
                    maxLines = 1,
                )
                Icon(
                    if (elegido != null) Icons.Default.Close else Icons.Filled.KeyboardArrowDown,
                    contentDescription = null,
                    tint = if (elegido != null) c.brandText else c.fg2,
                    modifier = Modifier.size(16.dp),
                )
            }
        }
        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
            autores.forEach { a ->
                DropdownMenuItem(
                    text = { Text(a.nombre, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    onClick = { abierto = false; onAutor(a.id) },
                )
            }
        }
    }
}

/** Un resultado: la cara, quién y cuándo, y el texto con lo buscado resaltado. */
@Composable
internal fun ChatFilaResultado(
    hit: ChatSearchHitDto,
    termino: String,
    mostrarCanal: Boolean,
    actual: Boolean,
    onClick: () -> Unit,
) {
    val c = NxTheme.colors
    val autor = hit.author?.nombre?.takeIf { it.isNotBlank() } ?: "Usuario"
    val fecha = remember(hit.createdAt) { ChatBusqueda.fecha(hit.createdAt) }
    val texto = remember(hit.id, hit.body, hit.attachmentName) { ChatBusqueda.textoDe(hit) }
    val tipo = ChatAdjuntos.tipo(hit.attachmentName, hit.attachmentUrl)
    val anotado = remember(texto, termino, c.isDark) {
        buildAnnotatedString {
            var desde = 0
            ChatBusqueda.rangos(texto, termino).forEach { r ->
                append(texto.substring(desde, r.first))
                withStyle(SpanStyle(background = Resaltado.copy(alpha = if (c.isDark) 0.38f else 0.45f), fontWeight = FontWeight.SemiBold)) {
                    append(texto.substring(r.first, r.last + 1))
                }
                desde = r.last + 1
            }
            append(texto.substring(desde))
        }
    }
    Row(
        Modifier
            .fillMaxWidth()
            .then(if (actual) Modifier.background(c.brand.copy(alpha = if (c.isDark) 0.16f else 0.08f)) else Modifier)
            .heightIn(min = 64.dp)
            .clickable(role = Role.Button, onClickLabel = "Ir al mensaje", onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp)
            .semantics(mergeDescendants = true) { contentDescription = "$autor, $fecha. $texto" },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        NxAvatar(autor, fotoUrl = hit.author?.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 36.dp, semilla = hit.authorId.toString())
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    autor,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = c.fg,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(fecha, style = MaterialTheme.typography.labelSmall, color = c.muted, maxLines = 1)
            }
            if (mostrarCanal) {
                hit.channel?.let { ch ->
                    Text(
                        "${chatPrefijoCanal(ch.kind)}${ch.name}",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = c.brandText,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                tipo.icono()?.let { Icon(it, contentDescription = null, tint = c.muted, modifier = Modifier.size(16.dp)) }
                Text(anotado, style = MaterialTheme.typography.bodyMedium, color = c.fg2, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            }
        }
    }
}

private fun TipoAdjunto.icono(): ImageVector? = when (this) {
    TipoAdjunto.NINGUNO -> null
    TipoAdjunto.VOZ -> Icons.Outlined.Mic
    TipoAdjunto.FOTO -> Icons.Outlined.Photo
    TipoAdjunto.PDF, TipoAdjunto.ARCHIVO -> Icons.Outlined.AttachFile
}

/**
 * La pantalla de búsqueda atada al estado del chat. Busca sola cuando se deja de escribir (y con «Buscar» del teclado); los filtros por
 * tipo y por persona son locales a la pantalla. [enCanal] = se busca solo en la conversación abierta; si no, en todas.
 */
@Composable
internal fun ChatBuscarPantalla(
    state: ChatUiState,
    vm: ChatViewModel,
    enCanal: Boolean,
    nombreCanal: String?,
    onVolver: () -> Unit,
    onConsulta: (String) -> Unit = {},
) {
    var filtro by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(FiltroBusqueda.TODO) }
    var autorId by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf<Long?>(null) }
    var ultima by remember { mutableStateOf(if (state.searchResults.isNotEmpty()) state.searchQuery.trim() else "") }
    LaunchedEffect(state.searchQuery) {
        val q = state.searchQuery.trim()
        if (q.length >= 2 && q != ultima) {
            kotlinx.coroutines.delay(350)
            ultima = q
            vm.runSearch()
        }
    }
    ChatBuscarContenido(
        consulta = state.searchQuery,
        onConsulta = {
            vm.setSearchQuery(it)
            onConsulta(it)
        },
        onBuscar = {
            ultima = state.searchQuery.trim()
            vm.runSearch()
        },
        onVolver = onVolver,
        nombreCanal = nombreCanal,
        enCanal = enCanal,
        onBuscarEnTodos = { vm.setSearchInChannel(false) },
        cargando = state.searchLoading,
        error = state.searchError,
        resultados = state.searchResults,
        filtro = filtro,
        onFiltro = { filtro = it },
        autorId = autorId,
        onAutor = { autorId = it },
        onAbrir = { vm.openSearchHit(it) },
        onReintentar = { vm.runSearch() },
    )
}
