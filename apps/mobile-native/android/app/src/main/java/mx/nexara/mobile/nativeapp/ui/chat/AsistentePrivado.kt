package mx.nexara.mobile.nativeapp.ui.chat

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.TopAppBar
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import mx.nexara.mobile.nativeapp.data.api.ChatPropuestaAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.ChatTarjetaLigaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.chat.ChatRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCoreTopAppBarColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import java.time.Instant

// Chat privado con Nexi (Adam, 16-12-2026): fijado arriba de la lista de conversaciones, se guarda en
// el servidor y solo lo ve esa persona. Paridad con `apps/web/components/chat/AsistenteChat.tsx` y con iOS
// `UI/Chat/AsistentePrivado.swift`. Las reglas de lo que se ve están en [AsistenteConversacion] y [ChatAsistente];
// aquí va quién pide qué al servidor y la pantalla.

/** Lo que se espera al asistente: el API corta la IA a los ~16 s (la web espera 25 s). */
private const val ESPERA_MS = 25_000L

/** Cuánto dura «acaba de contestar» (las dos ondas del orbe). */
private const val HABLANDO_MS = 2_400L

private const val NO_RESPONDIO = "El asistente no respondió: intenta de nuevo."
private const val TARDO = "El asistente tardó demasiado en contestar: intenta de nuevo."

data class AsistentePrivadoUi(
    val cargando: Boolean = true,
    /** La conversación no se pudo leer y no hay nada que enseñar. */
    val errorDeCarga: String? = null,
    val turnos: List<TurnoPrivado> = emptyList(),
    val hayMas: Boolean = false,
    val trayendoAnteriores: Boolean = false,
    /** Clave de la pregunta que espera respuesta; mientras, no se manda otra. */
    val esperando: String? = null,
    /** Acaba de contestar: el orbe suelta sus ondas. */
    val hablo: Boolean = false,
    /** Cuántas respuestas llegaron en esta sesión: con cada una se vuelve a leer el cupo del día. */
    val respuestas: Int = 0,
    val propuestas: Map<String, CreacionPropuesta> = emptyMap(),
    val borrando: Boolean = false,
    /** Algo no se pudo (traer anteriores, borrar): se dice sobre el redactor. */
    val aviso: String? = null,
)

class AsistentePrivadoViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ChatRepository(app.applicationContext)
    private val _ui = MutableStateFlow(AsistentePrivadoUi())
    val ui: StateFlow<AsistentePrivadoUi> = _ui

    private var consecutivo = 0
    private var leyendo = false

    private fun ahora(): String = Instant.now().toString()

    /**
     * Lee la conversación guardada. Se llama cada vez que se abre el chat: ahí llega también lo que se preguntó
     * arrobando al asistente en un canal y se contestó en privado. Con una pregunta en el aire no se toca nada.
     */
    fun cargar() {
        if (leyendo || _ui.value.esperando != null) return
        leyendo = true
        _ui.update { it.copy(cargando = it.turnos.isEmpty(), errorDeCarga = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.asistenteConversacion() } }
                .onSuccess { c ->
                    _ui.update { s ->
                        if (s.esperando != null) s.copy(cargando = false)
                        else s.copy(
                            cargando = false,
                            turnos = AsistenteConversacion.alRecargar(s.turnos, c.mensajes),
                            hayMas = c.hayMas,
                        )
                    }
                }
                .onFailure { e ->
                    // Con conversación en pantalla, un refresco que falla no la tapa.
                    _ui.update { s ->
                        s.copy(cargando = false, errorDeCarga = if (s.turnos.isEmpty()) e.toUserMessage("Revisa tu conexión e intenta de nuevo.") else null)
                    }
                }
            leyendo = false
        }
    }

    fun traerAnteriores() {
        val s = _ui.value
        val desde = AsistenteConversacion.masViejoGuardado(s.turnos) ?: return
        if (s.trayendoAnteriores || !s.hayMas) return
        _ui.update { it.copy(trayendoAnteriores = true, aviso = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.asistenteConversacion(desde) } }
                .onSuccess { c ->
                    _ui.update {
                        it.copy(
                            trayendoAnteriores = false,
                            turnos = AsistenteConversacion.conAnteriores(it.turnos, c.mensajes),
                            hayMas = c.hayMas,
                        )
                    }
                }
                .onFailure { e ->
                    _ui.update {
                        it.copy(trayendoAnteriores = false, aviso = e.toUserMessage("No se pudieron traer los mensajes anteriores."))
                    }
                }
        }
    }

    fun preguntar(texto: String) {
        val limpio = texto.trim()
        if (limpio.isEmpty() || _ui.value.esperando != null) return
        consecutivo += 1
        val clave = "l-$consecutivo"
        _ui.update {
            it.copy(
                turnos = AsistenteConversacion.conPregunta(it.turnos, clave, limpio, ahora()),
                esperando = clave,
                hablo = false,
                aviso = null,
            )
        }
        mandar(clave, limpio)
    }

    /** «Reintentar» en una pregunta que falló: sale la misma, sin repetirse en pantalla. */
    fun reintentar(clave: String) {
        val s = _ui.value
        if (s.esperando != null) return
        val turno = s.turnos.firstOrNull { it.clave == clave && it.error != null } ?: return
        _ui.update { it.copy(turnos = AsistenteConversacion.sinError(it.turnos, clave), esperando = clave, hablo = false) }
        mandar(clave, turno.texto)
    }

    private fun mandar(clave: String, texto: String) {
        viewModelScope.launch {
            val resultado = runCatching {
                withTimeoutOrNull(ESPERA_MS) {
                    withContext(Dispatchers.IO) { repo.askAsistente(texto, null, ChatAsistente.MODO_PRIVADO) }
                }
            }
            val r = resultado.getOrNull()
            if (r != null && AsistenteConversacion.sirve(r)) {
                _ui.update {
                    it.copy(
                        turnos = AsistenteConversacion.conRespuesta(it.turnos, "r-$clave", r, ahora()),
                        esperando = null,
                        hablo = true,
                        respuestas = it.respuestas + 1,
                    )
                }
                delay(HABLANDO_MS)
                _ui.update { it.copy(hablo = false) }
            } else {
                val error = when {
                    resultado.isFailure -> resultado.exceptionOrNull()?.toUserMessage(NO_RESPONDIO) ?: NO_RESPONDIO
                    r == null -> TARDO
                    else -> NO_RESPONDIO
                }
                _ui.update { it.copy(turnos = AsistenteConversacion.conError(it.turnos, clave, error), esperando = null) }
            }
        }
    }

    /** «Crear» en una propuesta de «asígnale a…»: `POST activities` con el cuerpo que trajo. Nunca sola. */
    fun crear(turno: String, indice: Int, propuesta: ChatPropuestaAsistenteDto) {
        val clave = clavePropuesta(turno, indice)
        if (_ui.value.propuestas[clave] is CreacionPropuesta.Creando) return
        _ui.update { it.copy(propuestas = it.propuestas + (clave to CreacionPropuesta.Creando)) }
        viewModelScope.launch {
            val estado = runCatching { withContext(Dispatchers.IO) { repo.createProposedActivity(propuesta.payload) } }.fold(
                onSuccess = { r ->
                    when {
                        r.id > 0L -> CreacionPropuesta.Creada(r.id, r.anNumber)
                        r.queued -> CreacionPropuesta.EnCola
                        else -> CreacionPropuesta.Fallo("No se pudo crear la actividad.")
                    }
                },
                onFailure = { e -> CreacionPropuesta.Fallo(e.toUserMessage("No se pudo crear la actividad.")) },
            )
            _ui.update { it.copy(propuestas = it.propuestas + (clave to estado)) }
        }
    }

    fun descartar(turno: String, indice: Int) {
        _ui.update { it.copy(propuestas = it.propuestas + (clavePropuesta(turno, indice) to CreacionPropuesta.Descartada)) }
    }

    /** Borra la conversación guardada. Lo demás de la plataforma no se toca. */
    fun borrar() {
        if (_ui.value.borrando || _ui.value.esperando != null) return
        _ui.update { it.copy(borrando = true, aviso = null) }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { repo.borrarConversacionAsistente() } }
                .onSuccess {
                    _ui.update { it.copy(borrando = false, turnos = emptyList(), hayMas = false, propuestas = emptyMap(), hablo = false) }
                }
                .onFailure { e ->
                    _ui.update { it.copy(borrando = false, aviso = e.toUserMessage("No se pudo borrar la conversación.")) }
                }
        }
    }

    fun quitarAviso() = _ui.update { it.copy(aviso = null) }
}

/**
 * @param estado lo que el asistente tiene encendido y el cupo del día (`null` = aún no se sabe).
 * @param tarjetas caché de tarjetas de ligas del chat; [onPedirLigas] pide las de los textos del asistente.
 * @param nombreDeCanal nombre legible del canal donde se hizo una pregunta arrobándolo (`null` = «un canal»).
 * @param onRespondio el asistente contestó: quien aloja vuelve a leer el estado (le queda una pregunta menos).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun AsistentePrivadoScreen(
    estado: EstadoAsistente?,
    tarjetas: Map<String, ChatTarjetaLigaDto>,
    nombreDeCanal: (Long) -> String?,
    onPedirLigas: (List<String>) -> Unit,
    onVolver: () -> Unit,
    onAbrirDm: (Long) -> Unit,
    onOpenLink: (String) -> Unit,
    onRespondio: () -> Unit,
) {
    val ctx = LocalContext.current
    val vm: AsistentePrivadoViewModel = viewModel(factory = object : ViewModelProvider.Factory {
        override fun <T : ViewModel> create(modelClass: Class<T>): T {
            @Suppress("UNCHECKED_CAST")
            return AsistentePrivadoViewModel(ctx.applicationContext as Application) as T
        }
    })
    val ui by vm.ui.collectAsState()
    var borrador by rememberSaveable { mutableStateOf("") }
    var menuAbierto by remember { mutableStateOf(false) }
    var confirmarBorrar by remember { mutableStateOf(false) }
    val lista = rememberLazyListState()

    // Atrás vuelve a la lista de conversaciones, no sale del Chat.
    BackHandler(onBack = onVolver)
    LaunchedEffect(Unit) { vm.cargar() }
    LaunchedEffect(ui.respuestas) { if (ui.respuestas > 0) onRespondio() }

    val textosDelAsistente = remember(ui.turnos) { ui.turnos.filter { !it.mio }.map { it.texto } }
    LaunchedEffect(textosDelAsistente) { if (textosDelAsistente.isNotEmpty()) onPedirLigas(textosDelAsistente) }

    val esperando = ui.esperando != null
    val presencia = AsistenteConversacion.presencia(esperando = esperando, hablo = ui.hablo, escribiendo = borrador.isNotBlank())
    val filas = remember(ui.turnos) { AsistenteConversacion.conDias(ui.turnos) { chatDayKey(it) } }
    val ultimoDelAsistente = remember(ui.turnos) { AsistenteConversacion.ultimoDelAsistente(ui.turnos) }

    // Lo nuevo entra por abajo: la lista lo sigue. Al traer anteriores el último renglón no cambia y la lista se queda.
    val filasArriba = if (ui.hayMas) 1 else 0
    val totalDeFilas = filasArriba + filas.size + (if (esperando) 1 else 0)
    LaunchedEffect(ui.turnos.lastOrNull()?.clave, esperando) {
        if (totalDeFilas > 0) lista.animateScrollToItem(totalDeFilas - 1)
    }

    val preguntar: (String) -> Unit = { texto ->
        if (!esperando && texto.isNotBlank()) {
            vm.preguntar(texto)
            borrador = ""
        }
    }

    Scaffold(
        containerColor = NxColors.Surface,
        topBar = {
            Column {
                TopAppBar(
                    colors = NxCoreTopAppBarColors(),
                    title = {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            PresenciaAsistente(estado = presencia, talla = 36.dp)
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(
                                        ChatAsistente.NOMBRE,
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.SemiBold,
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
                                            .background(NxColors.BrandSoft, NxShapes.Field)
                                            .padding(horizontal = 6.dp, vertical = 1.dp),
                                    )
                                }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Icon(Icons.Outlined.Lock, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(12.dp))
                                    Text(
                                        ChatAsistente.SOLO_TU_LA_VES,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = NxColors.Muted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = onVolver) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver a la lista de conversaciones")
                        }
                    },
                    actions = {
                        Box {
                            IconButton(onClick = { menuAbierto = true }) {
                                Icon(Icons.Default.MoreVert, "Opciones del asistente")
                            }
                            DropdownMenu(expanded = menuAbierto, onDismissRequest = { menuAbierto = false }) {
                                // Sin conversación no hay nada que borrar: la opción se queda a la vista, apagada.
                                DropdownMenuItem(
                                    text = { Text("Borrar conversación") },
                                    enabled = ui.turnos.isNotEmpty() && !ui.borrando && !esperando,
                                    onClick = {
                                        menuAbierto = false
                                        confirmarBorrar = true
                                    },
                                )
                            }
                        }
                    },
                )
                HorizontalDivider(color = NxColors.Border)
            }
        },
        bottomBar = {
            Column(Modifier.fillMaxWidth()) {
                // Lo que no se pudo va primero; si no, cuántas preguntas abiertas le quedan hoy (solo cuando son pocas).
                val nota = ui.aviso ?: ChatAsistente.notaDeCupo(estado)
                if (nota != null) {
                    Text(
                        nota,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (ui.aviso != null) NxColors.DangerText else NxColors.Muted,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = NxMedidas.MargenLateral + 4.dp, end = NxMedidas.MargenLateral + 4.dp, top = 6.dp)
                            .semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
                ChatRedactorSencillo(
                    valor = borrador,
                    onCambio = {
                        borrador = it
                        if (ui.aviso != null) vm.quitarAviso()
                    },
                    onEnviar = { preguntar(borrador) },
                    placeholder = "Pregúntale a Nexi",
                    etiquetaEnviar = "Preguntar",
                    ocupado = esperando,
                )
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when {
                ui.cargando -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    NxLoadingBlock("Cargando tu conversación…")
                }
                ui.errorDeCarga != null -> NxErrorState(
                    message = ui.errorDeCarga,
                    title = "No se pudo cargar tu conversación",
                    onRetry = { vm.cargar() },
                )
                ui.turnos.isEmpty() -> BienvenidaDelAsistente(estado = estado, presencia = presencia, ocupado = esperando, onEmpezar = preguntar)
                else -> LazyColumn(
                    state = lista,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (ui.hayMas) {
                        item(key = "anteriores") {
                            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                TextButton(
                                    onClick = { vm.traerAnteriores() },
                                    enabled = !ui.trayendoAnteriores,
                                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                                ) {
                                    Text(if (ui.trayendoAnteriores) "Trayendo…" else "Ver mensajes anteriores", color = NxColors.BrandDark)
                                }
                            }
                        }
                    }
                    items(filas, key = { fila -> fila.turno?.clave ?: "dia-${fila.dia}" }) { fila ->
                        val turno = fila.turno
                        if (turno == null) {
                            ChatDateDivider(chatDayLabel(fila.fecha.orEmpty()))
                        } else {
                            TurnoPrivadoView(
                                turno = turno,
                                presencia = when {
                                    turno.mio || turno.clave != ultimoDelAsistente -> null
                                    ui.hablo -> EstadoPresencia.HABLANDO
                                    else -> EstadoPresencia.REPOSO
                                },
                                canal = turno.canalId?.let { nombreDeCanal(it) ?: "un canal" },
                                ocupado = esperando,
                                tarjetas = tarjetas,
                                propuestas = ui.propuestas,
                                onOpenLink = onOpenLink,
                                onAbrirDm = onAbrirDm,
                                onReintentar = { vm.reintentar(turno.clave) },
                                onSugerencia = preguntar,
                                onCrear = { i, p -> vm.crear(turno.clave, i, p) },
                                onDescartar = { i -> vm.descartar(turno.clave, i) },
                            )
                        }
                    }
                    if (esperando) {
                        item(key = "pensando") {
                            Row(
                                Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                PresenciaAsistente(estado = EstadoPresencia.PENSANDO, talla = 28.dp)
                                Surface(shape = NxShapes.Card, color = NxColors.Card, border = BorderStroke(1.dp, NxColors.Border)) {
                                    Text(
                                        "Pensando…",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = NxColors.Muted,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (confirmarBorrar) {
        AlertDialog(
            onDismissRequest = { confirmarBorrar = false },
            title = { Text("¿Borrar tu conversación con el asistente?") },
            text = {
                Text("Se borra lo que le has preguntado y lo que te contestó. Tus actividades y lo demás de la plataforma no se tocan.")
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmarBorrar = false
                    vm.borrar()
                }) { Text("Borrar", color = NxColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { confirmarBorrar = false }) { Text("Cancelar") }
            },
        )
    }
}

/**
 * La fila «Nexi» fijada arriba de la lista de conversaciones: misma altura y mismos márgenes que
 * [FilaCanal], con su presencia en el lugar de la foto. No se desliza: no se silencia, no se desfija y no trae sin leer.
 */
@Composable
internal fun FilaAsistente(onClick: () -> Unit) {
    val c = NxTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClickLabel = "Abrir el chat con el asistente", onClick = onClick)
            .heightIn(min = 72.dp)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = "${ChatAsistente.NOMBRE}, inteligencia artificial, fijado. ${ChatAsistente.SOLO_TU_LA_VES}"
            },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // 48 dp como la foto de las demás filas; el orbe va un poco menor para que su halo quepa.
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { PresenciaAsistente(talla = 40.dp) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    ChatAsistente.NOMBRE,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = c.fg,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    "IA",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = c.brandText,
                    modifier = Modifier
                        .background(c.brandSoft, NxShapes.Field)
                        .padding(horizontal = 6.dp, vertical = 1.dp),
                )
                Icon(Icons.Outlined.PushPin, contentDescription = null, tint = c.muted, modifier = Modifier.size(14.dp))
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(Icons.Outlined.Lock, contentDescription = null, tint = c.muted, modifier = Modifier.size(13.dp))
                Text(
                    ChatAsistente.SOLO_TU_LA_VES,
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Renglón sobre el redactor de un canal mientras el asistente contesta una mención. */
@Composable
internal fun AsistenteContestando() {
    Row(
        Modifier
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 4.dp)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        PresenciaAsistente(estado = EstadoPresencia.PENSANDO, talla = 18.dp)
        Text(ChatAsistente.CONTESTANDO, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
    }
}

/** Conversación vacía: el asistente se presenta y propone por dónde empezar. */
@Composable
private fun BienvenidaDelAsistente(
    estado: EstadoAsistente?,
    presencia: EstadoPresencia,
    ocupado: Boolean,
    onEmpezar: (String) -> Unit,
) {
    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 28.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        // El halo del orbe se sale de su caja: el aire de alrededor es suyo.
        Box(Modifier.padding(20.dp)) { PresenciaAsistente(estado = presencia, talla = 96.dp) }
        Text(
            ChatAsistente.BIENVENIDA_TITULO,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.SemiBold,
            color = NxColors.Slate,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.height(8.dp))
        Text(
            ChatAsistente.textoDeBienvenida(estado),
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Fg2,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(20.dp))
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ChatAsistente.preguntasParaEmpezar(estado).forEach { pregunta ->
                NxFilterChip(
                    selected = false,
                    onClick = { onEmpezar(pregunta) },
                    enabled = !ocupado,
                    label = { Text(pregunta, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                )
            }
        }
    }
}

/** Un renglón de la conversación: lo que la persona preguntó (a la derecha) o lo que el asistente contestó. */
@Composable
private fun TurnoPrivadoView(
    turno: TurnoPrivado,
    /** Solo el último renglón del asistente lleva su presencia al lado; `null` = sin ella. */
    presencia: EstadoPresencia?,
    canal: String?,
    ocupado: Boolean,
    tarjetas: Map<String, ChatTarjetaLigaDto>,
    propuestas: Map<String, CreacionPropuesta>,
    onOpenLink: (String) -> Unit,
    onAbrirDm: (Long) -> Unit,
    onReintentar: () -> Unit,
    onSugerencia: (String) -> Unit,
    onCrear: (Int, ChatPropuestaAsistenteDto) -> Unit,
    onDescartar: (Int) -> Unit,
) {
    val hora = formatMessageTime(turno.createdAt)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (turno.mio) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                Surface(shape = NxShapes.Card, color = NxColors.BrandSoft, modifier = Modifier.widthIn(max = 300.dp)) {
                    Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(turno.texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                        Text(
                            listOfNotNull(canal?.let { "Lo preguntaste en $it" }, hora).joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall,
                            color = NxColors.Fg2,
                        )
                    }
                }
            }
        } else {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // El hueco se guarda aunque no lleve presencia: todas las respuestas quedan alineadas.
                Box(Modifier.size(28.dp)) {
                    if (presencia != null) PresenciaAsistente(estado = presencia, talla = 28.dp)
                }
                Surface(
                    shape = NxShapes.Card,
                    color = NxColors.Card,
                    border = BorderStroke(1.dp, NxColors.Border),
                    modifier = Modifier.weight(1f, fill = false),
                ) {
                    val (cuerpo, archivo) = remember(turno.texto) { ChatAsistente.separarArchivo(turno.texto) }
                    val ctx = LocalContext.current
                    Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        ChatMessageBodyText(
                            body = cuerpo,
                            primaryColor = NxColors.Slate,
                            linkColor = NxColors.BrandDark,
                            mentionColor = NxColors.BrandDark,
                            onOpenEntityLink = onOpenLink,
                        )
                        archivo?.let { a ->
                            // El PDF que hizo Nexi: se abre con el visor del teléfono, como un adjunto del chat.
                            Surface(
                                shape = NxShapes.Card,
                                color = NxColors.Card,
                                border = BorderStroke(1.dp, NxColors.Border),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = NxMedidas.Tactil)
                                    .clickable {
                                        runCatching {
                                            ctx.startActivity(
                                                android.content.Intent(
                                                    android.content.Intent.ACTION_VIEW,
                                                    android.net.Uri.parse(mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl(a.url)),
                                                ),
                                            )
                                        }
                                    },
                            ) {
                                Row(
                                    Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                                ) {
                                    Icon(androidx.compose.material.icons.Icons.Outlined.Description, contentDescription = null, tint = NxColors.BrandDark)
                                    Text(
                                        a.nombre,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = NxColors.Slate,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text("Abrir PDF", style = MaterialTheme.typography.labelLarge, color = NxColors.BrandDark)
                                }
                            }
                        }
                        ChatLigaCards(body = cuerpo, tarjetas = tarjetas, onOpen = onOpenLink)
                        turno.vivo?.accion?.propuestas?.forEachIndexed { i, p ->
                            PropuestaView(
                                propuesta = p,
                                estado = propuestas[clavePropuesta(turno.clave, i)],
                                onCrear = { onCrear(i, p) },
                                onDescartar = { onDescartar(i) },
                                onOpenLink = onOpenLink,
                            )
                        }
                        turno.vivo?.contacto?.takeIf { it.id > 0L }?.let { contacto ->
                            TextButton(
                                onClick = { onAbrirDm(contacto.id) },
                                modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                            ) {
                                Text("Preguntarle a ${contacto.nombre}", fontWeight = FontWeight.SemiBold, color = NxColors.BrandDark)
                            }
                        }
                        Text(
                            listOfNotNull(
                                turno.fuente?.let { ChatAsistente.fuenteEnPalabras(it, turno.vivo?.base) },
                                hora,
                            ).joinToString(" · "),
                            style = MaterialTheme.typography.labelSmall,
                            color = NxColors.Muted,
                        )
                    }
                }
            }
        }

        turno.error?.let { error ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .background(NxColors.DangerSoft, NxShapes.Button)
                    .padding(start = 12.dp, end = 4.dp)
                    .semantics { liveRegion = LiveRegionMode.Assertive },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(error, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.weight(1f))
                TextButton(onClick = onReintentar, enabled = !ocupado, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text("Reintentar", fontWeight = FontWeight.SemiBold, color = NxColors.DangerText)
                }
            }
        }

        val sugerencias = turno.vivo?.sugerencias.orEmpty()
        if (sugerencias.isNotEmpty()) {
            Row(
                Modifier
                    .padding(start = 36.dp)
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                sugerencias.forEach { s ->
                    NxFilterChip(
                        selected = false,
                        onClick = { onSugerencia(s) },
                        enabled = !ocupado,
                        label = { Text(s, maxLines = 1) },
                    )
                }
            }
        }
    }
}

/**
 * Redactor de una sola cosa: texto y enviar. Lo usan el chat privado del asistente y las notas de la mesa de
 * clientes, que no llevan adjuntos, ligas ni nota de voz. Misma tarjeta que el redactor del chat.
 */
@Composable
internal fun ChatRedactorSencillo(
    valor: String,
    onCambio: (String) -> Unit,
    onEnviar: () -> Unit,
    placeholder: String,
    etiquetaEnviar: String,
    /** Hay un envío en curso: se puede seguir escribiendo, pero no mandar otro. */
    ocupado: Boolean,
) {
    val puedeEnviar = valor.isNotBlank() && !ocupado
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
        shape = NxShapes.Card,
        color = NxColors.Card,
        border = BorderStroke(1.dp, NxColors.BorderStrong),
    ) {
        Row(
            modifier = Modifier.padding(start = 14.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BasicTextField(
                value = valor,
                onValueChange = onCambio,
                modifier = Modifier
                    .weight(1f)
                    .heightIn(min = 40.dp, max = 120.dp)
                    .padding(vertical = 8.dp)
                    .semantics { contentDescription = placeholder },
                textStyle = MaterialTheme.typography.bodyMedium.copy(color = NxColors.Slate),
                cursorBrush = SolidColor(NxColors.Brand),
                maxLines = 4,
                decorationBox = { inner ->
                    if (valor.isEmpty()) {
                        Text(placeholder, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                    }
                    inner()
                },
            )
            Spacer(Modifier.width(4.dp))
            // Enviar: 40 dp visibles dentro de 48 dp tocables.
            Box(
                modifier = Modifier
                    .size(NxMedidas.Tactil)
                    .clip(CircleShape)
                    .clickable(enabled = puedeEnviar, onClickLabel = etiquetaEnviar, onClick = onEnviar),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(if (puedeEnviar) NxColors.Brand else NxColors.Sunken),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.AutoMirrored.Filled.Send,
                        contentDescription = etiquetaEnviar,
                        tint = if (puedeEnviar) Color.White else NxColors.Muted,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }
    }
}
