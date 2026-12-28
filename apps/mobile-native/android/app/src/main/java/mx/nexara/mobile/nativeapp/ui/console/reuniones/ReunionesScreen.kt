package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.outlined.Lightbulb
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity
import mx.nexara.mobile.nativeapp.llamadas.LlamadaEnCurso
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCifrasCompactas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/** Las tres pestañas, con los nombres de la web. */
internal enum class VistaReuniones(val etiqueta: String) { AGENDA("Agenda"), MINUTAS("Minutas"), LLAMADAS("Llamadas") }

private enum class HojaReuniones { NINGUNA, QUIENES, ACUERDOS, LECCIONES }

/** Lo que se toca en la pantalla. */
internal class AccionesReuniones(
    val vista: (VistaReuniones) -> Unit,
    val cifra: (String) -> Unit,
    val filtroMinutas: (ReunionesTablero.FiltroMinutas) -> Unit,
    val filtroLlamadas: (ReunionesTablero.FiltroLlamadas) -> Unit,
    val buscar: (String) -> Unit,
    val refrescar: () -> Unit,
    val descartarAviso: () -> Unit,
    val abrir: (Long) -> Unit,
    /** `null`: a quien mira no le toca convocar. */
    val nueva: (() -> Unit)?,
    val grabar: (() -> Unit)?,
    val porAprobar: () -> Unit,
    val lecciones: () -> Unit,
    val masMinutas: () -> Unit,
    val abrirLlamada: (LlamadaHistorialDto) -> Unit,
    val masLlamadas: () -> Unit,
    val ahora: AccionesAhora,
)

/** Lo que se está viendo de la pantalla (qué pestaña, qué filtro y qué se busca). */
internal data class ViendoReuniones(
    val vista: VistaReuniones = VistaReuniones.AGENDA,
    val minutas: ReunionesTablero.FiltroMinutas = ReunionesTablero.FiltroMinutas.TODAS,
    val llamadas: ReunionesTablero.FiltroLlamadas = ReunionesTablero.FiltroLlamadas.TODAS,
    val buscar: String = "",
)

/**
 * Reuniones en el teléfono, igual que en la web: lo que está pasando ahora, la agenda por día, las minutas de las que ya
 * pasaron y las llamadas. Quien convoca graba la que está pasando o convoca una nueva; cada quien ve los acuerdos que siguen
 * abiertos. Lo que se puede hacer lo dice el servidor (`acceso`).
 */
@Composable
fun ReunionesScreen(
    vm: ReunionesViewModel = viewModel(),
    onOpenReunion: (Long) -> Unit = {},
    onNueva: (() -> Unit)? = null,
    /** Abre la reunión recién creada y empieza a grabarla. */
    onGrabar: ((Long) -> Unit)? = null,
    onAbrirActividad: (Long) -> Unit = {},
    /** Una reunión creada o cambiada en otra pantalla: se vuelve a leer la lista al regresar. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
) {
    val state by vm.state.collectAsState()
    val historial: HistorialLlamadasViewModel = viewModel()
    val llamadas by historial.state.collectAsState()
    val grabacion by GrabacionActiva.estado.collectAsState()
    val llamada by LlamadaEnCurso.estado.collectAsState()
    val ctx = LocalContext.current
    val haptics = rememberNxHaptics()
    val snackbar = rememberNxSnackbarHostState()
    var vista by rememberSaveable { mutableStateOf(VistaReuniones.AGENDA) }
    var filtroMinutas by rememberSaveable { mutableStateOf(ReunionesTablero.FiltroMinutas.TODAS) }
    var filtroLlamadas by rememberSaveable { mutableStateOf(ReunionesTablero.FiltroLlamadas.TODAS) }
    var buscar by rememberSaveable { mutableStateOf("") }
    var hoja by remember { mutableStateOf(HojaReuniones.NINGUNA) }
    var deCerca by remember { mutableStateOf<LlamadaHistorialDto?>(null) }
    val enLlamada = llamada.llamadaId > 0 && !llamada.terminada

    // Solo mientras se ve la pantalla: seguido si algo está pasando, de vez en cuando si no.
    val dueno = LocalLifecycleOwner.current
    LaunchedEffect(dueno, vm) { dueno.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) { vm.vigilar() } }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    LaunchedEffect(vista, state.hoy) {
        when (vista) {
            VistaReuniones.MINUTAS -> vm.verMinutas()
            VistaReuniones.LLAMADAS -> historial.cargar()
            VistaReuniones.AGENDA -> Unit
        }
    }
    LaunchedEffect(state.mensaje) {
        state.mensaje?.let {
            snackbar.showSnackbar(it)
            vm.descartarMensaje()
        }
    }

    val verPorAprobar = {
        buscar = ""
        filtroMinutas = ReunionesTablero.FiltroMinutas.POR_APROBAR
        vista = VistaReuniones.MINUTAS
    }
    ReunionesPantalla(
        s = state,
        llamadas = llamadas,
        viendo = ViendoReuniones(vista, filtroMinutas, filtroLlamadas, buscar),
        yo = vm.miId,
        instante = NxReloj.ahora(),
        enLlamada = enLlamada,
        grabando = grabacion.activa,
        acciones = AccionesReuniones(
            vista = { haptics.tick(); vista = it },
            cifra = {
                haptics.tick()
                when (it) {
                    ReunionesTablero.CIFRA_AGENDA -> vista = VistaReuniones.AGENDA
                    ReunionesTablero.CIFRA_LLAMADAS -> vista = VistaReuniones.LLAMADAS
                    ReunionesTablero.CIFRA_POR_APROBAR -> verPorAprobar()
                    ReunionesTablero.CIFRA_ACUERDOS -> hoja = HojaReuniones.ACUERDOS
                }
            },
            filtroMinutas = { filtroMinutas = it },
            filtroLlamadas = { filtroLlamadas = it },
            buscar = { buscar = it },
            refrescar = { vm.refrescar(); if (vista == VistaReuniones.LLAMADAS) historial.cargar() },
            descartarAviso = vm::descartarAviso,
            abrir = onOpenReunion,
            nueva = onNueva.takeIf { state.convoca },
            grabar = if (state.convoca && onGrabar != null) ({ vm.cargarPersonas(); hoja = HojaReuniones.QUIENES }) else null,
            porAprobar = verPorAprobar,
            lecciones = { hoja = HojaReuniones.LECCIONES },
            masMinutas = vm::masAntiguas,
            abrirLlamada = { deCerca = it },
            masLlamadas = historial::masAntiguas,
            ahora = AccionesAhora(
                timbrar = { a, p -> haptics.tick(); vm.timbrar(a, p) },
                admitir = { a, e, pasa -> haptics.tick(); vm.admitir(a, e, pasa) },
                entrar = { id -> ctx.startActivity(LlamadaActivity.reunion(ctx, id)) },
                abrir = onOpenReunion,
                copiar = { copiarLiga(ctx, it) },
                compartir = { compartirLiga(ctx, it) },
            ),
        ),
        pie = { NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter)) },
    )

    when (hoja) {
        HojaReuniones.QUIENES -> HojaPersonas(
            titulo = "¿Quién está en la reunión?",
            subtitulo = "Solo ellos y sus jefes verán la reunión, la minuta y los acuerdos. Dirección las ve todas.",
            personas = state.personas,
            elegidas = setOf(vm.miId).filterTo(HashSet()) { it > 0 },
            varias = true,
            onDismiss = { hoja = HojaReuniones.NINGUNA },
            onConfirmar = { ids ->
                haptics.tick()
                vm.crearParaGrabar(ids) { id ->
                    hoja = HojaReuniones.NINGUNA
                    onGrabar?.invoke(id)
                }
            },
            cargando = state.cargandoPersonas,
            error = state.errorPersonas,
            onReintentar = vm::cargarPersonas,
            etiqueta = { "Empezar a grabar" },
            guardando = state.empezando,
            motivoSinNadie = "Elige al menos a una persona.",
            nota = "A los de fuera los agregas después, en los datos de la reunión.",
        )
        HojaReuniones.ACUERDOS -> HojaAcuerdosAbiertos(
            onDismiss = { hoja = HojaReuniones.NINGUNA },
            onAbrirReunion = { id -> hoja = HojaReuniones.NINGUNA; onOpenReunion(id) },
            onAbrirActividad = { id -> hoja = HojaReuniones.NINGUNA; onAbrirActividad(id) },
            onCambio = vm::refrescar,
        )
        HojaReuniones.LECCIONES -> HojaLecciones(
            onDismiss = { hoja = HojaReuniones.NINGUNA },
            onAbrirReunion = { id -> hoja = HojaReuniones.NINGUNA; onOpenReunion(id) },
        )
        HojaReuniones.NINGUNA -> Unit
    }
    deCerca?.let { elegida ->
        // La fila puede haber cambiado mientras la hoja está abierta (se contestó, ya tiene minuta).
        val f = llamadas.filas?.find { it.id == elegida.id } ?: elegida
        HojaLlamada(
            f = f,
            yo = historial.miId,
            hoy = state.hoy,
            puedeLlamar = llamadas.encendidas == true && !enLlamada,
            onDismiss = { deCerca = null },
            onLlamar = { ids, video -> deCerca = null; ctx.startActivity(LlamadaActivity.llamar(ctx, ids, video)) },
            onVerReunion = { id -> deCerca = null; onOpenReunion(id) },
        )
    }
}

/** La pantalla sin su ViewModel: así la pintan también las capturas. */
@Composable
internal fun ReunionesPantalla(
    s: ReunionesUiState,
    llamadas: HistorialLlamadasUiState,
    viendo: ViendoReuniones,
    yo: Long,
    instante: Instant,
    enLlamada: Boolean,
    grabando: Boolean,
    acciones: AccionesReuniones,
    pie: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit = {},
) {
    // Con la agenda vacía no hay qué elegir: en tableta la pantalla usa todo el ancho.
    NxSoloLista(viendo.vista == VistaReuniones.AGENDA && s.tablero != null && s.tablero.agenda.isNullOrEmpty() && s.tablero.ahora.isNullOrEmpty())
    if (viendo.vista == VistaReuniones.AGENDA) {
        val primera = s.tablero?.ahora?.firstOrNull()?.id ?: s.tablero?.agenda?.firstOrNull()?.id
        mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(primera) { acciones.abrir(it) }
    }
    // «Grabar» y «Nueva reunión» en la barra, igual que en iPhone: lo primero que se ve es la agenda.
    if (acciones.grabar != null || acciones.nueva != null) {
        NxCabeceraAcciones {
            acciones.grabar?.let {
                IconButton(onClick = it, enabled = !grabando) {
                    Icon(Icons.Filled.Mic, contentDescription = if (grabando) "Grabando" else "Grabar", tint = if (grabando) NxTheme.colors.muted else NxTheme.colors.brandText)
                }
            }
            acciones.nueva?.let {
                IconButton(onClick = it) { Icon(Icons.Filled.Add, contentDescription = "Nueva reunión", tint = NxTheme.colors.brandText) }
            }
        }
    }
    NxScreenScaffold(
        isRefreshing = s.refrescando,
        onRefresh = acciones.refrescar,
        cabeceraFija = {
            NxTabs(
                options = VistaReuniones.entries.map { it.etiqueta },
                selectedIndex = viendo.vista.ordinal,
                onSelect = { acciones.vista(VistaReuniones.entries[it]) },
            )
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (s.tablero == null) {
                item(key = "carga") {
                    if (s.error == null) {
                        NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
                    } else {
                        NxEmptyState(title = s.error, subtitle = "", actionLabel = "Reintentar", onAction = acciones.refrescar, icon = IconosModulo.Reuniones)
                    }
                }
                return@LazyColumn
            }
            s.aviso?.let { item(key = "aviso") { MoreAvisoDesactualizado(it, onCerrar = acciones.descartarAviso) } }
            if (s.sinSenal) item(key = "sin-senal") { NxInfoNote("Sin conexión: ves lo último que se guardó en tu teléfono.") }
            val cifras = ReunionesTablero.cifras(s.tablero)
            if (cifras.any { it.valor != "0" }) {
                item(key = "cifras") {
                    NxCifrasCompactas(
                        cifras,
                        seleccion = when {
                            viendo.vista == VistaReuniones.AGENDA -> ReunionesTablero.CIFRA_AGENDA
                            viendo.vista == VistaReuniones.LLAMADAS -> ReunionesTablero.CIFRA_LLAMADAS
                            viendo.minutas == ReunionesTablero.FiltroMinutas.POR_APROBAR -> ReunionesTablero.CIFRA_POR_APROBAR
                            else -> null
                        },
                        onSelect = acciones.cifra,
                    )
                }
            }
            when (viendo.vista) {
                VistaReuniones.AGENDA -> agenda(s, instante, enLlamada, acciones)
                VistaReuniones.MINUTAS -> minutas(s, viendo, acciones)
                VistaReuniones.LLAMADAS -> llamadas(
                    s = llamadas,
                    yo = yo,
                    hoy = s.hoy,
                    filtro = viendo.llamadas,
                    onFiltro = acciones.filtroLlamadas,
                    onAbrir = acciones.abrirLlamada,
                    onMas = acciones.masLlamadas,
                    onReintentar = acciones.refrescar,
                )
            }
        }
        pie()
    }
}

private fun LazyListScope.agenda(s: ReunionesUiState, instante: Instant, enLlamada: Boolean, acciones: AccionesReuniones) {
    val agenda = s.tablero?.agenda.orEmpty()
    val ahora = s.tablero?.ahora.orEmpty()
    ahora.forEach { a -> item(key = "ahora-${a.id}") { AhoraTarjeta(a, instante, s.ocupado, enLlamada, acciones.ahora) } }
    if (s.convoca) {
        ReunionesTablero.avisoDeOtrosDias(s.tablero?.cifras?.minutasPorAprobar, agenda)?.let { texto ->
            item(key = "otros-dias") { AvisoConAccion(texto, accion = "Verlas", onAccion = acciones.porAprobar) }
        }
    }
    if (agenda.isEmpty()) {
        if (ahora.isEmpty()) {
            item(key = "vacio") {
                NxEmptyState(
                    title = "Nada en la agenda",
                    subtitle = if (s.convoca) "Convoca una reunión o graba la que está pasando: al concluir, NEXARA escribe la minuta." else "Cuando te convoquen a una reunión, aparece aquí.",
                    actionLabel = if (acciones.nueva != null) "Convocar reunión" else "Ver las que ya pasaron",
                    onAction = { acciones.nueva?.invoke() ?: acciones.vista(VistaReuniones.MINUTAS) },
                    icon = IconosModulo.Reuniones,
                )
            }
        }
        return
    }
    val porId = ahora.associateBy { it.id }
    ReunionesTablero.porDia(agenda, s.hoy) { ReunionesTablero.claveDia(it.fecha) }.forEach { dia ->
        item(key = "dia-${dia.clave}") { DiaDeReuniones(dia.titulo, dia.filas, s.hoy, porId, acciones.abrir) }
    }
}

private fun LazyListScope.minutas(s: ReunionesUiState, viendo: ViendoReuniones, acciones: AccionesReuniones) {
    s.errorMinutas?.let { item(key = "min-error") { NxErrorBlock(it, onRetry = acciones.refrescar) } }
    val todas = s.minutas
    if (todas == null) {
        if (s.errorMinutas == null) item(key = "min-carga") { NxSkeletonList(itemCount = 5, itemHeight = 72.dp) }
        return
    }
    val pasadas = todas.filter { ReunionesTablero.yaPaso(it, s.hoy) }
    val encontradas = ReunionesTablero.buscar(pasadas, viendo.buscar)
    item(key = "min-filtros") {
        NxEncabezadoDeModulo(
            pastillas = ReunionesTablero.filtrosDeMinutas(encontradas, viendo.minutas).map { (f, n) ->
                NxPastilla(etiqueta = f.etiqueta, conteo = n, seleccionada = f == viendo.minutas, onClick = { acciones.filtroMinutas(f) })
            },
            consulta = viendo.buscar,
            onConsulta = acciones.buscar,
            placeholderBusqueda = "Título, proyecto, cliente o persona",
            comoMenu = true,
        )
    }
    val visibles = encontradas.filter(viendo.minutas.pasa)
    if (visibles.isEmpty()) {
        val q = viendo.buscar.trim()
        item(key = "min-vacio") {
            NxEmptyState(
                title = when {
                    q.isNotEmpty() -> "Nada coincide con «$q»"
                    viendo.minutas == ReunionesTablero.FiltroMinutas.POR_APROBAR -> "Ninguna minuta por aprobar"
                    pasadas.isNotEmpty() -> "Ninguna con este filtro"
                    else -> "Aún no hay reuniones"
                },
                subtitle = "",
                actionLabel = "Ver todas".takeIf { q.isNotEmpty() || viendo.minutas != ReunionesTablero.FiltroMinutas.TODAS },
                onAction = {
                    acciones.buscar("")
                    acciones.filtroMinutas(ReunionesTablero.FiltroMinutas.TODAS)
                },
                icon = IconosModulo.Reuniones,
            )
        }
    }
    ReunionesTablero.porDia(visibles, s.hoy) { ReunionesTablero.claveDia(it.fecha) }.forEach { dia ->
        item(key = "min-${dia.clave}") { DiaDeReuniones(dia.titulo, dia.filas, s.hoy, onAbrir = acciones.abrir) }
    }
    if (s.hayMas) {
        item(key = "min-mas") { NxSecondaryButton(text = "Ver más antiguas", onClick = acciones.masMinutas, loading = s.cargandoMas, enabled = !s.cargandoMas, modifier = Modifier.fillMaxWidth()) }
    }
    item(key = "min-lecciones") { NxTextButton(text = "Lecciones aprendidas", onClick = acciones.lecciones, icon = Icons.Outlined.Lightbulb, modifier = Modifier.fillMaxWidth()) }
}

internal fun copiarLiga(ctx: android.content.Context, texto: String) {
    runCatching {
        val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
        cm.setPrimaryClip(android.content.ClipData.newPlainText("Enlace de la videollamada", texto))
    }
}

internal fun compartirLiga(ctx: android.content.Context, texto: String) {
    runCatching {
        val i = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, "Entra a la videollamada de la reunión: $texto")
        ctx.startActivity(Intent.createChooser(i, "Compartir enlace").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
