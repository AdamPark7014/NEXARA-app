package mx.nexara.mobile.nativeapp.ui.chat

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxEnPanelDerecho
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.SessionStore
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.MesaHiloDto
import mx.nexara.mobile.nativeapp.data.api.MesaMensajeDto
import mx.nexara.mobile.nativeapp.data.api.MesaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.MesaPersonalDto
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.chat.ChatRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCoreTopAppBarColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl

// Mesa de clientes en el teléfono (Adam, 16-12-2026): al abrir el canal «Prospectos» no sale el canal corrido sino un
// hilo por prospecto, con un toque para escribirle por WhatsApp y la hoja de quién ve cada hilo. Paridad con la web
// (`apps/web/components/chat/MesaClientes.tsx`) y con iOS (`UI/Chat/ChatMesaViews.swift`). Las reglas de lo que se
// pinta están en [ChatMesa]; la API (`chat/mesa-clientes`) decide quién ve qué. Todo es solo en línea: una nota o un
// cambio de personas que no llegó se dice, no se encola.

private const val SIN_CONEXION = "Revisa tu conexión e intenta de nuevo."

data class ChatMesaUi(
    /** Primera carga, sin nada que enseñar todavía. */
    val cargando: Boolean = true,
    val cargada: Boolean = false,
    /** La persona jaló la lista. */
    val refrescando: Boolean = false,
    val errorDeLista: String? = null,
    /** Quien mira lleva la mesa (gerencia): puede meter y sacar gente de un hilo. */
    val lleva: Boolean = false,
    val hilos: List<MesaHiloDto> = emptyList(),
    /** `leadId` del hilo abierto; null = la lista de prospectos. */
    val elegido: Long? = null,
    /** Notas del hilo abierto; null = todavía cargando. */
    val notas: List<MesaMensajeDto>? = null,
    val errorDeHilo: String? = null,
    val guardando: Boolean = false,
    val errorDeNota: String? = null,
    /** La nota que no se guardó vuelve al redactor. */
    val borradorDeVuelta: String? = null,
    /** Personal de la empresa para «Agregar a alguien»; null = sin pedir o cargando. */
    val personal: List<MesaPersonalDto>? = null,
    /** Hay un cambio de personas en curso (agregar o quitar). */
    val moviendo: Boolean = false,
    /** Lo último que pasó en la hoja de personas, para decirlo ahí mismo. */
    val avisoDePersonas: String? = null,
    val avisoEsError: Boolean = false,
)

class ChatMesaViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ChatRepository(app.applicationContext)
    val yoId: Long = SessionStore(app.applicationContext).load()?.id ?: 0L

    private val _ui = MutableStateFlow(ChatMesaUi())
    val ui: StateFlow<ChatMesaUi> = _ui

    private var leyendo = false

    /**
     * Lee los prospectos y, si hay un hilo abierto, sus notas. La primera vez enseña el esqueleto; después va en
     * silencio (llega con cada mensaje nuevo del canal) salvo que la persona haya jalado la lista.
     */
    fun refrescar(tirando: Boolean = false) {
        if (leyendo) return
        leyendo = true
        _ui.update { it.copy(cargando = !it.cargada, refrescando = tirando) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.mesaClientes() } }
                .onSuccess { r ->
                    _ui.update {
                        it.copy(cargando = false, cargada = true, refrescando = false, errorDeLista = null, lleva = r.lleva, hilos = r.hilos)
                    }
                }
                .onFailure { e ->
                    _ui.update { it.copy(cargando = false, refrescando = false, errorDeLista = e.toUserMessage(SIN_CONEXION)) }
                }
            leyendo = false
            _ui.value.elegido?.let { leerHilo(it, enSilencio = true) }
        }
    }

    fun abrir(leadId: Long) {
        if (_ui.value.elegido == leadId) return
        _ui.update {
            it.copy(elegido = leadId, notas = null, errorDeHilo = null, errorDeNota = null, avisoDePersonas = null, borradorDeVuelta = null)
        }
        leerHilo(leadId, enSilencio = false)
    }

    /** Vuelve a la lista de prospectos. */
    fun cerrarHilo() = _ui.update {
        it.copy(elegido = null, notas = null, errorDeHilo = null, errorDeNota = null, avisoDePersonas = null, borradorDeVuelta = null)
    }

    fun reintentarHilo() {
        val leadId = _ui.value.elegido ?: return
        _ui.update { it.copy(errorDeHilo = null) }
        leerHilo(leadId, enSilencio = false)
    }

    private fun leerHilo(leadId: Long, enSilencio: Boolean) {
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.mesaMensajes(leadId) } }
                .onSuccess { notas ->
                    _ui.update { if (it.elegido == leadId) it.copy(notas = notas, errorDeHilo = null) else it }
                }
                .onFailure { e ->
                    // Un refresco que falla con las notas ya en pantalla no las tapa.
                    _ui.update {
                        if (it.elegido == leadId && !(enSilencio && it.notas != null)) it.copy(errorDeHilo = e.toUserMessage(SIN_CONEXION))
                        else it
                    }
                }
        }
    }

    /** Guarda una nota interna en el hilo abierto. Si no llega, se dice y el texto vuelve al redactor. */
    fun guardarNota(texto: String) {
        val leadId = _ui.value.elegido ?: return
        val limpio = texto.trim()
        if (limpio.isEmpty() || _ui.value.guardando) return
        _ui.update { it.copy(guardando = true, errorDeNota = null) }
        viewModelScope.launch {
            val guardada = runCatching { withContext(Dispatchers.IO) { repo.mesaEscribir(leadId, limpio) } }
            val nota = guardada.getOrNull()?.takeIf { it.id > 0L }
            if (nota != null) {
                _ui.update { if (it.elegido == leadId) it.copy(guardando = false, notas = ChatMesa.trasGuardar(it.notas, nota)) else it.copy(guardando = false) }
                refrescar()
            } else {
                val porque = guardada.exceptionOrNull()?.toUserMessage(SIN_CONEXION) ?: SIN_CONEXION
                _ui.update { it.copy(guardando = false, errorDeNota = "No se guardó tu nota. $porque", borradorDeVuelta = limpio) }
            }
        }
    }

    fun borradorDevuelto() = _ui.update { it.copy(borradorDeVuelta = null) }

    fun quitarErrorDeNota() = _ui.update { it.copy(errorDeNota = null) }

    /** El personal de la empresa, para que gerencia elija a quién agregar. Se pide al abrir la hoja. */
    fun pedirPersonal() {
        if (!_ui.value.lleva || _ui.value.personal != null) return
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.mesaPersonal() } }
                .onSuccess { lista -> _ui.update { it.copy(personal = lista) } }
                .onFailure { e ->
                    _ui.update { it.copy(avisoDePersonas = "No se pudo cargar al personal. ${e.toUserMessage(SIN_CONEXION)}", avisoEsError = true) }
                }
        }
    }

    fun agregar(persona: MesaPersonalDto) {
        val leadId = _ui.value.elegido ?: return
        if (_ui.value.moviendo) return
        _ui.update { it.copy(moviendo = true, avisoDePersonas = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.mesaAgregar(leadId, persona.id) } }
                .onSuccess {
                    _ui.update { it.copy(moviendo = false, avisoDePersonas = ChatMesa.yaVe(persona.nombre), avisoEsError = false) }
                    refrescar()
                }
                .onFailure { e ->
                    _ui.update { it.copy(moviendo = false, avisoDePersonas = "No se pudo agregar. ${e.toUserMessage(SIN_CONEXION)}", avisoEsError = true) }
                }
        }
    }

    fun quitar(persona: MesaPersonaDto) {
        val leadId = _ui.value.elegido ?: return
        if (_ui.value.moviendo) return
        _ui.update { it.copy(moviendo = true, avisoDePersonas = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.mesaQuitar(leadId, persona.id) } }
                .onSuccess {
                    _ui.update { it.copy(moviendo = false, avisoDePersonas = ChatMesa.yaNoVe(persona.nombre), avisoEsError = false) }
                    refrescar()
                }
                .onFailure { e ->
                    _ui.update { it.copy(moviendo = false, avisoDePersonas = "No se pudo quitar. ${e.toUserMessage(SIN_CONEXION)}", avisoEsError = true) }
                }
        }
    }

    fun quitarAvisoDePersonas() = _ui.update { it.copy(avisoDePersonas = null) }
}

/**
 * @param canal el canal «Prospectos» tal como viene en la lista de conversaciones.
 * @param ultimoMensajeId id del mensaje más nuevo que el chat tiene de este canal: cuando cambia (socket o sondeo),
 *   se vuelven a leer los prospectos y el hilo abierto.
 */
@Composable
internal fun ChatMesaScreen(canal: ChatChannelDto, ultimoMensajeId: Long, onVolver: () -> Unit) {
    val ctx = LocalContext.current
    val vm: ChatMesaViewModel = viewModel(factory = object : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            @Suppress("UNCHECKED_CAST")
            return ChatMesaViewModel(ctx.applicationContext as Application) as T
        }
    })
    val ui by vm.ui.collectAsState()
    val hilo = ChatMesa.hiloVigente(ui.hilos, ui.elegido)

    LaunchedEffect(ultimoMensajeId) { vm.refrescar() }
    // A la persona la sacaron del hilo que leía (o ya no existe): vuelve a la lista en vez de quedarse en blanco.
    val hiloPerdido = ui.elegido != null && hilo == null && ui.cargada
    LaunchedEffect(hiloPerdido) { if (hiloPerdido) vm.cerrarHilo() }

    val salir = {
        vm.cerrarHilo()
        onVolver()
    }
    // Atrás: del hilo a los prospectos; de los prospectos a la lista de conversaciones.
    BackHandler(onBack = { if (hilo != null) vm.cerrarHilo() else salir() })

    if (hilo == null) {
        MesaLista(titulo = canal.name.ifBlank { "Prospectos" }, ui = ui, onVolver = salir, onAbrir = { vm.abrir(it) }, onRefrescar = { vm.refrescar(tirando = true) })
    } else {
        MesaHilo(hilo = hilo, ui = ui, vm = vm)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MesaLista(
    titulo: String,
    ui: ChatMesaUi,
    onVolver: () -> Unit,
    onAbrir: (Long) -> Unit,
    onRefrescar: () -> Unit,
) {
    Scaffold(
        containerColor = NxColors.Surface,
        topBar = {
            Column {
                TopAppBar(
                    colors = NxCoreTopAppBarColors(),
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                titulo,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            if (ui.hilos.isNotEmpty()) NxStatusChip("${ui.hilos.size}", NxTone.Neutral)
                        }
                    },
                    navigationIcon = {
                        if (!LocalNxEnPanelDerecho.current) IconButton(onClick = onVolver) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver a la lista de conversaciones")
                        }
                    },
                )
                HorizontalDivider(color = NxColors.Border)
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                ui.cargando -> NxSkeletonList(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                    itemCount = 5,
                    itemHeight = 84.dp,
                )
                ui.hilos.isEmpty() && ui.errorDeLista != null -> NxErrorState(
                    message = ui.errorDeLista,
                    title = "No se pudieron cargar los prospectos",
                    onRetry = onRefrescar,
                )
                else -> NxPullToRefreshBox(isRefreshing = ui.refrescando, onRefresh = onRefrescar, modifier = Modifier.fillMaxSize()) {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 12.dp, bottom = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
                    ) {
                        ui.errorDeLista?.let { error ->
                            item(key = "error") { NxRefreshErrorBanner(message = error, onRetry = onRefrescar) }
                        }
                        if (ui.hilos.isEmpty()) {
                            item(key = "vacio") {
                                NxEmptyState(
                                    title = ChatMesa.VACIO_TITULO,
                                    subtitle = ChatMesa.VACIO_TEXTO,
                                    icon = Icons.Outlined.PersonSearch,
                                )
                            }
                        } else {
                            item(key = "de-donde") {
                                Text(
                                    "Llegan del asistente del sitio. Cada hilo lo ve gerencia y quien lo atiende.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NxColors.Muted,
                                    modifier = Modifier.padding(horizontal = 4.dp),
                                )
                            }
                            item(key = "prospectos") {
                                NxGrupo {
                                    ui.hilos.forEachIndexed { i, h ->
                                        androidx.compose.runtime.key(h.leadId) {
                                            FilaProspecto(hilo = h, separador = i < ui.hilos.lastIndex, onClick = { onAbrir(h.leadId) })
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
}

/** Un prospecto en la lista: quién es, lo último del hilo y quién lo atiende. Misma altura y márgenes que [FilaCanal]. */
@Composable
private fun FilaProspecto(hilo: MesaHiloDto, separador: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    val atiende = ChatMesa.quienAtiende(hilo.personas)
    val resumen = ChatMesa.resumenDeUltimo(hilo)
    val hora = hilo.ultimo?.cuando?.takeIf { it.isNotBlank() }?.let(::formatChannelTime)?.takeIf { it.isNotBlank() }
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClickLabel = "Abrir el hilo", onClick = onClick)
                .heightIn(min = 72.dp)
                .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp)
                .semantics(mergeDescendants = true) { contentDescription = "${hilo.nombre}. ${atiende.texto}. $resumen" },
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            NxAvatar(hilo.nombre, lado = 48.dp, semilla = hilo.leadId.toString())
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        hilo.nombre,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = c.fg,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    hora?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"), color = c.muted, maxLines = 1)
                    }
                }
                Text(resumen, style = MaterialTheme.typography.bodyMedium, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                // Sin nadie que lo atienda, la fila lo marca: es lo que gerencia tiene que resolver.
                NxStatusChip(atiende.texto, if (atiende.asignado) NxTone.Neutral else NxTone.Warning)
            }
        }
        if (separador) HorizontalDivider(modifier = Modifier.padding(start = 76.dp), color = c.borderSubtle, thickness = 0.5.dp)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MesaHilo(hilo: MesaHiloDto, ui: ChatMesaUi, vm: ChatMesaViewModel) {
    val ctx = LocalContext.current
    var borrador by rememberSaveable(hilo.leadId) { mutableStateOf("") }
    var personasAbierto by remember(hilo.leadId) { mutableStateOf(false) }
    val lista = rememberLazyListState()
    val atiende = ChatMesa.quienAtiende(hilo.personas)
    val filas = remember(ui.notas) { ChatMesa.conDias(ui.notas.orEmpty()) { chatDayKey(it) } }

    // La nota que no se guardó vuelve al redactor (si no se escribió otra cosa mientras).
    LaunchedEffect(ui.borradorDeVuelta) {
        val texto = ui.borradorDeVuelta ?: return@LaunchedEffect
        if (borrador.isBlank()) borrador = texto
        vm.borradorDevuelto()
    }
    // Lo nuevo entra por abajo y la lista lo sigue.
    val filasArriba = if (ui.errorDeHilo != null) 1 else 0
    LaunchedEffect(ui.notas?.lastOrNull()?.id) {
        val total = filasArriba + filas.size
        if (total > 0) lista.animateScrollToItem(total - 1)
    }

    Scaffold(
        containerColor = NxColors.Surface,
        topBar = {
            Column {
                TopAppBar(
                    colors = NxCoreTopAppBarColors(),
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            NxAvatar(hilo.nombre, lado = 40.dp, semilla = hilo.leadId.toString())
                            Column {
                                Text(
                                    hilo.nombre,
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    ChatMesa.contacto(hilo),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NxColors.Muted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = { vm.cerrarHilo() }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver a los prospectos")
                        }
                    },
                )
                // Lo que se hace con el prospecto: escribirle por fuera y ver quién lleva el hilo.
                Column(
                    Modifier
                        .fillMaxWidth()
                        .padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    NxStatusChip(atiende.texto, if (atiende.asignado) NxTone.Neutral else NxTone.Warning)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        val whatsapp = hilo.whatsapp?.takeIf { it.isNotBlank() }
                        val correo = hilo.correo?.takeIf { it.isNotBlank() }
                        when {
                            whatsapp != null -> NxPrimaryButton(
                                text = "Abrir WhatsApp",
                                onClick = { openExternalUrl(ctx, whatsapp) },
                                modifier = Modifier.weight(1f),
                                icon = Icons.AutoMirrored.Outlined.OpenInNew,
                            )
                            correo != null -> NxPrimaryButton(
                                text = "Escribir correo",
                                onClick = { openExternalUrl(ctx, "mailto:$correo") },
                                modifier = Modifier.weight(1f),
                                icon = Icons.Outlined.MailOutline,
                            )
                        }
                        NxSecondaryButton(
                            text = "Personas ${hilo.personas.size}",
                            onClick = {
                                vm.quitarAvisoDePersonas()
                                vm.pedirPersonal()
                                personasAbierto = true
                            },
                            modifier = if (whatsapp == null && correo == null) Modifier.weight(1f) else Modifier,
                            icon = Icons.Outlined.Group,
                        )
                    }
                }
                HorizontalDivider(color = NxColors.Border)
            }
        },
        bottomBar = {
            Column(Modifier.fillMaxWidth()) {
                val error = ui.errorDeNota
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(start = NxMedidas.MargenLateral + 4.dp, end = NxMedidas.MargenLateral + 4.dp, top = 6.dp)
                        .semantics(mergeDescendants = true) { if (error != null) liveRegion = LiveRegionMode.Assertive },
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (error == null) {
                        Icon(Icons.Outlined.Lock, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.padding(top = 2.dp).size(12.dp))
                    }
                    // El prospecto no lee el hilo: se dice siempre, para que nadie le «conteste» aquí.
                    Text(
                        error ?: ChatMesa.avisoInterno(hilo),
                        style = MaterialTheme.typography.bodySmall,
                        color = if (error != null) NxColors.DangerText else NxColors.Muted,
                    )
                }
                ChatRedactorSencillo(
                    valor = borrador,
                    onCambio = {
                        borrador = it
                        if (ui.errorDeNota != null) vm.quitarErrorDeNota()
                    },
                    onEnviar = {
                        vm.guardarNota(borrador)
                        borrador = ""
                    },
                    placeholder = ChatMesa.PLACEHOLDER_NOTA,
                    etiquetaEnviar = "Guardar nota",
                    ocupado = ui.guardando,
                )
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            if (ui.notas == null && ui.errorDeHilo == null) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { NxLoadingBlock("Cargando el hilo…") }
            } else {
                LazyColumn(
                    state = lista,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    ui.errorDeHilo?.let { error ->
                        item(key = "error") { NxErrorBlock("No se pudo cargar este hilo. $error") { vm.reintentarHilo() } }
                    }
                    items(filas, key = { fila -> fila.nota?.id ?: "dia-${fila.dia}" }) { fila ->
                        val nota = fila.nota
                        when {
                            nota == null -> ChatDateDivider(chatDayLabel(fila.fecha.orEmpty()))
                            nota.asistente -> FichaDelProspecto(nota)
                            else -> NotaDelEquipo(nota, mia = ChatMesa.esMia(nota, vm.yoId))
                        }
                    }
                }
            }
        }
    }

    if (personasAbierto) {
        NxModalSheet(
            onDismissRequest = { personasAbierto = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        ) {
            PersonasDelHilo(hilo = hilo, ui = ui, onAgregar = { vm.agregar(it) }, onQuitar = { vm.quitar(it) })
        }
    }
}

/** La ficha que deja el asistente cuando llega el prospecto: quién es y qué preguntó, a todo el ancho. */
@Composable
private fun FichaDelProspecto(nota: MesaMensajeDto) {
    Surface(
        shape = NxShapes.Card,
        color = NxColors.Card,
        border = BorderStroke(1.dp, NxColors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PresenciaAsistente(talla = 24.dp, quieta = true)
                Text(
                    ChatAsistente.NOMBRE,
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                    modifier = Modifier.weight(1f),
                )
                Text(formatMessageTime(nota.cuando), style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
            }
            Text(nota.texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        }
    }
}

/** Una nota interna: la propia a la derecha; la de alguien más, con su cara y su nombre. */
@Composable
private fun NotaDelEquipo(nota: MesaMensajeDto, mia: Boolean) {
    val hora = formatMessageTime(nota.cuando)
    if (mia) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Surface(shape = NxShapes.Card, color = NxColors.BrandSoft, modifier = Modifier.widthIn(max = 300.dp)) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(readableChatText(nota.texto), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    Text(hora, style = MaterialTheme.typography.labelSmall, color = NxColors.Fg2)
                }
            }
        }
    } else {
        val autor = nota.autor.nombre?.trim()?.takeIf { it.isNotEmpty() }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
            NxAvatar(
                autor ?: "Alguien",
                fotoUrl = nota.autor.avatarUrl?.takeIf { it.isNotBlank() }?.let { toAbsoluteAssetUrl(it) },
                lado = 28.dp,
                semilla = nota.autor.id?.toString(),
            )
            Surface(
                shape = NxShapes.Card,
                color = NxColors.Card,
                border = BorderStroke(1.dp, NxColors.Border),
                modifier = Modifier.widthIn(max = 300.dp),
            ) {
                Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        autor ?: "Alguien del equipo",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = NxColors.BrandDark,
                    )
                    Text(readableChatText(nota.texto), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    Text(hora, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                }
            }
        }
    }
}

/** «Quién ve este hilo»: las personas, quién es gerencia y, para quien lleva la mesa, agregar o quitar. */
@Composable
private fun PersonasDelHilo(
    hilo: MesaHiloDto,
    ui: ChatMesaUi,
    onAgregar: (MesaPersonalDto) -> Unit,
    onQuitar: (MesaPersonaDto) -> Unit,
) {
    var porQuitar by remember { mutableStateOf<MesaPersonaDto?>(null) }
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            ChatMesa.QUIEN_VE,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
            color = NxColors.Slate,
            modifier = Modifier.semantics { heading() },
        )
        Text(hilo.nombre, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

        ui.avisoDePersonas?.let { aviso ->
            Spacer(Modifier.height(4.dp))
            Text(
                aviso,
                style = MaterialTheme.typography.bodySmall,
                color = if (ui.avisoEsError) NxColors.DangerText else NxColors.SuccessText,
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { liveRegion = if (ui.avisoEsError) LiveRegionMode.Assertive else LiveRegionMode.Polite },
            )
        }
        Spacer(Modifier.height(4.dp))

        hilo.personas.forEach { p ->
            androidx.compose.runtime.key(p.id) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    NxAvatar(p.nombre, lado = 36.dp, semilla = p.id.toString())
                    Column(Modifier.weight(1f)) {
                        Text(
                            p.nombre?.trim()?.takeIf { it.isNotEmpty() } ?: "Persona ${p.id}",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = NxColors.Slate,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        p.puesto?.trim()?.takeIf { it.isNotEmpty() }?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    NxStatusChip(if (p.gerencia) "Gerencia" else "Atiende", if (p.gerencia) NxTone.Brand else NxTone.Neutral)
                    if (ChatMesa.sePuedeQuitar(ui.lleva, p)) {
                        TextButton(onClick = { porQuitar = p }, enabled = !ui.moviendo, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                            Text("Quitar", color = NxColors.DangerText)
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        HorizontalDivider(color = NxColors.Border)
        Spacer(Modifier.height(8.dp))

        if (ui.lleva) {
            Text("Agregar a alguien", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)
            Text(ChatMesa.AYUDA_AGREGAR, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            Spacer(Modifier.height(4.dp))
            val personal = ui.personal
            val candidatos = remember(personal, hilo.personas) { ChatMesa.porAgregar(personal.orEmpty(), hilo) }
            when {
                personal == null && ui.avisoEsError && ui.avisoDePersonas != null -> Unit
                personal == null -> Text("Cargando al personal…", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                candidatos.isEmpty() -> Text("Ya está todo el personal.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                else -> candidatos.forEach { p ->
                    androidx.compose.runtime.key(p.id) {
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(
                                ChatMesa.renglonDePersonal(p),
                                style = MaterialTheme.typography.bodyMedium,
                                color = NxColors.Slate,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(onClick = { onAgregar(p) }, enabled = !ui.moviendo, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                                Text("Agregar al hilo", fontWeight = FontWeight.SemiBold, color = NxColors.BrandDark)
                            }
                        }
                    }
                }
            }
        } else {
            Text(ChatMesa.SOLO_GERENCIA, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        }
    }

    porQuitar?.let { p ->
        AlertDialog(
            onDismissRequest = { porQuitar = null },
            title = { Text(ChatMesa.tituloQuitar(p)) },
            text = { Text(ChatMesa.textoQuitar(p)) },
            confirmButton = {
                TextButton(onClick = {
                    porQuitar = null
                    onQuitar(p)
                }) { Text("Quitar del hilo", color = NxColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { porQuitar = null }) { Text("Cancelar") }
            },
        )
    }
}
