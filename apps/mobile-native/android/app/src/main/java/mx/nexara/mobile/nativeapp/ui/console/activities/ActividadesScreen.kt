package mx.nexara.mobile.nativeapp.ui.console.activities

import android.content.Context
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.VerticalAlignTop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.io.IOException
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.BoardAsignadaPorMiDto
import mx.nexara.mobile.nativeapp.data.api.MyActivitiesResponseDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardResponseDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules
import mx.nexara.mobile.nativeapp.ui.console.util.BuscarRules
import mx.nexara.mobile.nativeapp.ui.console.util.ContactoRules
import mx.nexara.mobile.nativeapp.ui.console.util.abrirContacto
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxRelectura
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.punto
import mx.nexara.mobile.nativeapp.ui.enterprise.texto
import mx.nexara.mobile.nativeapp.util.DeviceLocation

private const val ACTIVIDADES_PREFS = "nexara_actividades"
private const val VISTA_KEY = "vista"
private const val VISTA_MIAS = "mias"
private const val VISTA_EQUIPO = "equipo"
private const val VISTA_TRASLADOS = "traslados"

private data class PendingMove(val item: MyActivityItemDto, val from: Int, val to: Int)

/**
 * «Actividades» de Core — paridad con apps/web/app/(panels)/erp/pizarra/page.tsx.
 *
 * - El CEO solo ve la pizarra del equipo (asigna y revisa, no ejecuta).
 * - Quien tiene gente en su pizarra elige «Mis actividades» o «Mi equipo»
 *   (se recuerda la última).
 * - Todos los demás ven directo su lista.
 *
 * Maqueta v4 (24-12-2026), igual que iOS `ActividadesHomeView`: título con «Asignar» en tinta, UNA sola fila de chips (lo mío, el equipo
 * y su periodo) y listas de renglones.
 */
@Composable
fun ActividadesScreen(
    initialVista: String? = null,
    onOpenActivity: (Long, String?) -> Unit,
    onOpenPerson: (Long) -> Unit,
    onSelfAssign: (() -> Unit)? = null,
    onFormatos: (() -> Unit)? = null,
    /** Abre «Asignar con IA y por voz»; `null` si la API no lo permite a esta cuenta. */
    onAsignarConIa: (() -> Unit)? = null,
    /** Actividad recién auto-asignada: se resalta en «Mis actividades» (`?nueva=` en la web). */
    highlightActivityId: Long? = null,
) {
    val context = LocalContext.current
    val user = remember(context) { AuthRepository(context).loadSession() }
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val prefs = remember(context) { context.getSharedPreferences(ACTIVIDADES_PREFS, Context.MODE_PRIVATE) }
    val isCeo = PlatformAccounts.esDireccion(user?.email, user?.roleKey)

    var vista by rememberSaveable(initialVista) {
        mutableStateOf(
            CoreActivityRules.normalizeVista(initialVista)
                ?: CoreActivityRules.normalizeVista(runCatching { prefs.getString(VISTA_KEY, null) }.getOrNull())
                ?: VISTA_MIAS,
        )
    }

    // Un deep link que llega con la pantalla YA abierta no la vuelve a crear:
    // la clave de `rememberSaveable` cambia, pero el valor guardado se restaura
    // y la pestaña se queda donde estaba. Así, un aviso de «revisa la pizarra»
    // recibido mientras mirabas tus actividades no movía nada y parecía que el
    // enlace estaba roto. Aquí se aplica aunque la pantalla siga viva.
    LaunchedEffect(initialVista) {
        CoreActivityRules.normalizeVista(initialVista)?.let { pedida ->
            if (pedida != vista) vista = pedida
        }
    }
    var board by remember { mutableStateOf<TeamBoardResponseDto?>(null) }
    var boardError by remember { mutableStateOf<String?>(null) }
    var boardLoading by remember { mutableStateOf(true) }
    var boardReload by remember { mutableIntStateOf(0) }
    /** Contrato C: Hoy · Semana · Mes para la pizarra y para «Asignadas por mí». */
    var rango by rememberSaveable { mutableStateOf(BoardRange.HOY) }
    var asignadasPorMi by remember { mutableStateOf<List<BoardAsignadaPorMiDto>>(emptyList()) }
    var porRevisar by remember { mutableStateOf<List<RevisionPendienteDto>>(emptyList()) }
    /** De qué rango son [asignadasPorMi]: las de «Hoy» no se quedan puestas en «Mes». */
    var rangoLeido by remember { mutableStateOf(rango) }

    // Se deshizo una asignación desde el aviso de abajo: la pizarra se vuelve a leer.
    LaunchedEffect(Unit) {
        Deshacer.deshechos.collect { if (it.tipo == Deshacer.TIPO_ACTIVIDAD) boardReload++ }
    }

    val relectura = LocalNxRelectura.current
    LaunchedEffect(boardReload, rango, relectura) {
        boardLoading = true
        val (desde, hasta) = BoardRange.fechas(rango)
        try {
            board = withContext(Dispatchers.IO) { repo.board(desde = desde, hasta = hasta) }
            boardError = null
        } catch (e: Exception) {
            boardError = e.toUserMessage("No se pudo cargar Actividades")
        } finally {
            boardLoading = false
        }
        // El endpoint puede no existir todavía: sin lista, la sección no aparece.
        // Si no se pudo leer se queda lo que ya se veía: desaparecer diría que ya no hay nada.
        val repartidas = leerDeApoyo { repo.boardAsignadasPorMi(desde = desde, hasta = hasta) }
        if (repartidas != null || rangoLeido != rango) asignadasPorMi = repartidas.orEmpty()
        rangoLeido = rango
        // «En espera de revisión» no depende del rango: es todo lo enviado sin aprobar ni devolver.
        leerDeApoyo { repo.revisionesPendientes() }?.let { porRevisar = it }
    }

    val users = board?.users.orEmpty().let { list ->
        val me = user?.id
        if (me == null) list else list.sortedBy { if (it.id == me) 0 else 1 }
    }
    val otros = users.count { it.id != user?.id }
    val tieneEquipo = otros > 0
    // Tere (externa, sin actividades propias) supervisa como dirección: sin «Mías» (web `pestanasDePizarra`).
    val comoDireccion = CoreActivityRules.comoDireccion(
        esDireccion = isCeo,
        sinActividades = PlatformAccounts.sinActividades(user?.email, user?.roleKey),
        tieneEquipo = tieneEquipo,
        cargandoPizarra = board == null && boardError == null,
    )
    val cargandoEquipo = !comoDireccion && board == null && boardError == null
    val conPestanas = !comoDireccion && tieneEquipo
    // Operativo › Traslados (10.8): solo quien ve la pizarra de su equipo (o el CEO).
    val viendoTraslados = vista == VISTA_TRASLADOS && (comoDireccion || conPestanas)
    val viendoEquipo = (comoDireccion && !viendoTraslados) || (conPestanas && vista == VISTA_EQUIPO)
    // Quien no tiene equipo (o mientras se sabe) ve directo lo suyo: no espera a la pizarra.
    val verMias = !comoDireccion && (!conPestanas || vista == VISTA_MIAS)

    // La pizarra se actualiza sola cada 30 s mientras se está viendo, en el rango elegido.
    LaunchedEffect(viendoEquipo, rango) {
        if (!viendoEquipo) return@LaunchedEffect
        val (desde, hasta) = BoardRange.fechas(rango)
        while (true) {
            delay(30_000)
            try {
                board = withContext(Dispatchers.IO) { repo.board(desde = desde, hasta = hasta) }
            } catch (_: Exception) {
                // Sin red: se queda la última pizarra.
            }
        }
    }

    /** «Qué hace cada quien»: solo a quien la API le contesta (dirección, Luis y Tere). */
    val veEnCurso = QueHaceCadaQuienRules.ve(user?.roleKey, user?.isSuperAdmin == true)
    var enCursoAbierto by remember { mutableStateOf(false) }
    if (enCursoAbierto) {
        QueHaceCadaQuienPantalla(
            repo = repo,
            onCerrar = { enCursoAbierto = false },
            onAbrir = { id -> enCursoAbierto = false; onOpenActivity(id, null) },
        )
    }

    fun cambiarVista(v: String) {
        vista = v
        runCatching { prefs.edit().putString(VISTA_KEY, v).apply() }
    }

    fun abrirEquipo(nuevo: BoardRange) {
        rango = nuevo
        cambiarVista(VISTA_EQUIPO)
    }
    // UNA sola fila de chips: en lo mío van mis listas y, al final, el equipo; en el equipo, «Mías» y el periodo.
    val chipsDeEquipo = if (!conPestanas) emptyList() else listOf(
        PastillaDeActividades("Mi equipo", otros, false) { abrirEquipo(BoardRange.HOY) },
        PastillaDeActividades("Traslados", null, false) { cambiarVista(VISTA_TRASLADOS) },
    )
    val chipsDelTablero = buildList {
        if (!comoDireccion) add(PastillaDeActividades("Mías", null, false) { cambiarVista(VISTA_MIAS) })
        add(PastillaDeActividades("Mi equipo", otros.takeIf { it > 0 }, !viendoTraslados && rango == BoardRange.HOY) { abrirEquipo(BoardRange.HOY) })
        listOf(BoardRange.SEMANA, BoardRange.MES).forEach { r ->
            add(PastillaDeActividades(r.etiqueta, null, !viendoTraslados && rango == r) { abrirEquipo(r) })
        }
        add(PastillaDeActividades("Traslados", null, viendoTraslados) { cambiarVista(VISTA_TRASLADOS) })
    }

    val asigna = onFormatos != null && FormatosRules.visible(user)
    NxCabeceraAcciones { ActividadesAsignarBoton(onFormatos = onFormatos.takeIf { asigna }, onIa = onAsignarConIa) }

    Column(Modifier.fillMaxSize().nxFondoDePantalla()) {
        // Cumpleaños y aniversarios de hoy: una línea; sin nada que celebrar no ocupa lugar.
        CelebracionesBanner(
            repo = repo,
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 4.dp),
        )
        when {
            // Solo quien volvió a «Mi equipo» espera a la pizarra.
            cargandoEquipo && vista == VISTA_EQUIPO -> Column(
                Modifier.padding(horizontal = NxMedidas.MargenLateral),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
            ) {
                FilaDePastillas(chipsDelTablero)
                NxSkeletonList(itemCount = 4, itemHeight = 64.dp)
            }
            viendoTraslados -> {
                FilaDePastillas(chipsDelTablero, sangrado = false)
                TrasladosEquipoContent(repo = repo, onOpenActivity = onOpenActivity)
            }
            verMias -> MisActividadesContent(
                user = user,
                repo = repo,
                onOpenActivity = onOpenActivity,
                onOpenPerson = onOpenPerson,
                onSelfAssign = onSelfAssign,
                highlightActivityId = highlightActivityId,
                chipsDeEquipo = chipsDeEquipo,
            )
            else -> TeamBoardContent(
                users = users,
                meId = user?.id,
                loading = boardLoading,
                error = boardError,
                onRefresh = { boardReload++ },
                onOpenPerson = onOpenPerson,
                rango = rango,
                chips = chipsDelTablero,
                asignadasPorMi = asignadasPorMi,
                porRevisar = porRevisar,
                onOpenActivity = onOpenActivity,
                ligarRepo = repo,
                onEnCurso = if (veEnCurso) ({ enCursoAbierto = true }) else null,
            )
        }
    }
}

/** Relleno inferior de las listas: la barra de abajo ya deja su propio sitio. */
private val RELLENO_INFERIOR = 24.dp

// ── Pizarra del equipo ──────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TeamBoardContent(
    users: List<TeamBoardUserDto>,
    meId: Long?,
    loading: Boolean,
    error: String?,
    onRefresh: () -> Unit,
    onOpenPerson: (Long) -> Unit,
    rango: BoardRange = BoardRange.HOY,
    chips: List<PastillaDeActividades> = emptyList(),
    asignadasPorMi: List<BoardAsignadaPorMiDto> = emptyList(),
    porRevisar: List<RevisionPendienteDto> = emptyList(),
    onOpenActivity: (Long, String?) -> Unit = { _, _ -> },
    /** Con esto cada persona trae «de qué es» lo que hace y se puede ligar (Adam, 17-12-2026). */
    ligarRepo: CoreActivitiesRepository? = null,
    /** Abre «Qué hace cada quien» (solo con «Hoy»); null = la fila no se pinta. */
    onEnCurso: (() -> Unit)? = null,
) {
    var ligando by remember { mutableStateOf<TeamBoardOpenActivityDto?>(null) }
    ligando?.let { a ->
        if (ligarRepo != null) {
            LigarSheet(
                repo = ligarRepo,
                activityId = a.id,
                titulo = a.titulo,
                onCerrar = { ligando = null },
                onListo = { ligando = null; onRefresh() },
            )
        }
    }
    /** Aro elegido en la barra; null = todos. */
    var filtro by rememberSaveable { mutableStateOf<EquipoAro?>(null) }
    // «Esperan tu revisión» enseña las primeras; con «Ver las N», todas.
    var todasPorRevisar by rememberSaveable { mutableStateOf(false) }
    /** Tipo de trabajo o vertiente (6.2, 6.3); null = todo. */
    var ver by rememberSaveable { mutableStateOf<EquipoEstado.Ver?>(null) }
    /** Búsqueda de personas: nombre, puesto y lo que traen abierto. */
    var consulta by rememberSaveable { mutableStateOf("") }
    val opcionesVer = EquipoEstado.opcionesVer(users)
    val visibles = ActividadesUx.buscarEquipo(
        EquipoEstado.filtrarVer(EquipoEstado.filtrar(users, filtro), ver.takeIf { v -> opcionesVer.any { it.first == v } }),
        consulta,
    )
    val estado = nxEstadoPantalla(cargando = loading, error = error, hayDatos = users.isNotEmpty())
    // Los «hace X min» se cuentan contra el último refresco de la pizarra (cada 30 s), como en la web.
    val ahora = remember(users) { NxReloj.ahora() }
    // Las tres listas solo hablan de hoy y de todos: con un filtro, una búsqueda u otro periodo se ve una.
    val porGrupos = rango == BoardRange.HOY && filtro == null && ver == null && consulta.isBlank()
    // El renglón de una persona se marca con su id en negativo.
    val primera = remember(users, ahora) { ActividadesListaRules.grupos(users, ahora).primera }
    mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(primera?.id?.let { -it }.takeIf { porGrupos }) { onOpenPerson(-it) }
    val fila: @Composable (TeamBoardUserDto) -> Unit = { u ->
        EquipoPersonaFila(user = u, meId = meId, ahora = ahora, onClick = { onOpenPerson(u.id) }, onLigar = if (ligarRepo != null) ({ ligando = it }) else null)
    }

    NxPullToRefreshBox(
        isRefreshing = loading && users.isNotEmpty(),
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            contentPadding = PaddingValues(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = RELLENO_INFERIOR),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
            modifier = Modifier.fillMaxSize(),
        ) {
            item(key = "chips-y-cifras") {
                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                    if (chips.isNotEmpty()) FilaDePastillas(chips)
                    // Con la pizarra cargando, vacía o en error no se pinta.
                    if (estado == NxEstadoPantalla.CONTENIDO) {
                        ActividadesTiraDeCifras(
                            items = EquipoEstado.metricas(users),
                            seleccion = filtro?.clave,
                            onSelect = { filtro = ActividadesUx.alternarAro(filtro, it) },
                            pie = EquipoEstado.pieDeCifras(users),
                        )
                    }
                }
            }
            // Los cuatro estados de pantalla son excluyentes: nunca se pintan dos a la vez.
            when (estado) {
                NxEstadoPantalla.CARGANDO -> item { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                NxEstadoPantalla.ERROR -> item { NxErrorState(message = error, onRetry = onRefresh) }
                NxEstadoPantalla.VACIO -> item {
                    NxEmptyState(
                        title = "Nadie en tu equipo por ahora",
                        subtitle = "Cuando alguien quede a tu cargo aparecerá aquí.",
                        icon = Icons.Outlined.Groups,
                        actionLabel = "Actualizar",
                        onAction = onRefresh,
                    )
                }
                NxEstadoPantalla.CONTENIDO -> {
                    // El buscador sale con cuatro personas o más, y se queda mientras haya algo escrito.
                    if (consulta.isNotEmpty() || users.size >= ActividadesUx.MINIMO_PARA_BUSCADOR) {
                        item(key = "buscador") {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar persona", modifier = Modifier.weight(1f))
                                // Tipo de trabajo y vertiente (6.2, 6.3): solo si la API ya los manda.
                                if (opcionesVer.isNotEmpty()) SelectorDeVer(opciones = opcionesVer, ver = ver, onVer = { ver = it })
                            }
                        }
                    }
                    if (porGrupos) {
                        val g = ActividadesListaRules.grupos(users, ahora)
                        if (g.necesitan.isNotEmpty()) item(key = "necesitan") {
                            NxSeccionMaqueta("Necesitan algo") { ActividadesListaCorta(g.necesitan, clave = "necesitan", fila = fila) }
                        }
                        if (g.trabajando.isNotEmpty()) item(key = "trabajando") {
                            NxSeccionMaqueta("Trabajando", accion = if (onEnCurso != null) "Ver tiempos" else null, onAccion = onEnCurso) {
                                ActividadesListaCorta(g.trabajando, clave = "trabajando", fila = fila)
                            }
                        }
                        if (g.porEmpezar.isNotEmpty()) item(key = "por-empezar") {
                            NxSeccionMaqueta("Por empezar") { ActividadesListaCorta(g.porEmpezar, clave = "por-empezar", fila = fila) }
                        }
                        if (g.demas.isNotEmpty()) item(key = "demas") {
                            NxSeccionMaqueta("Los demás") { ActividadesListaCorta(g.demas, clave = "demas", fila = fila) }
                        }
                    } else if (visibles.isEmpty()) {
                        item(key = "sin-personas") {
                            NxEmptyState(
                                title = if (consulta.isNotBlank()) {
                                    BuscarRules.sinResultados(consulta)
                                } else {
                                    "Nadie en «${listOfNotNull(filtro?.etiqueta, ver?.etiqueta).joinToString(" · ")}»"
                                },
                                subtitle = if (consulta.isNotBlank()) "Prueba con otro nombre o suelta los filtros." else "Nadie de tu equipo está así ahora.",
                                actionLabel = "Ver a todos",
                                onAction = { filtro = null; ver = null; consulta = "" },
                                icon = Icons.Outlined.Groups,
                            )
                        }
                    } else {
                        // Una sola lista: la de la cifra elegida, la búsqueda o el periodo.
                        item(key = "personas") {
                            val filtrando = filtro != null || ver != null
                            NxSeccionMaqueta(
                                listOfNotNull(filtro?.etiqueta, ver?.etiqueta).joinToString(" · ").ifEmpty { "Personas" },
                                accion = if (filtrando) "Ver a todos" else null,
                                onAccion = if (filtrando) ({ filtro = null; ver = null }) else null,
                            ) {
                                ActividadesListaCorta(visibles, clave = "personas", visibles = visibles.size, fila = fila)
                            }
                        }
                    }
                }
            }

            // «En espera de revisión» (web, 28-10): «Revisar» abre Evidencias, donde se aprueba o devuelve.
            if (porRevisar.isNotEmpty()) {
                item(key = "por-revisar") {
                    val ahoraRevision = remember(porRevisar) { NxReloj.ahora() }
                    NxSeccionMaqueta("Esperan tu revisión") {
                        NxGrupo(vidrio = true) {
                            (if (todasPorRevisar) porRevisar else porRevisar.take(MAX_POR_REVISAR)).forEachIndexed { i, r ->
                                if (i > 0) DivisorDeLista()
                                PorRevisarRow(r = r, ahora = ahoraRevision, onClick = { onOpenActivity(r.activityId, "evidencias") })
                            }
                            if (!todasPorRevisar && porRevisar.size > MAX_POR_REVISAR) {
                                DivisorDeLista()
                                NxTextButton("Ver las ${porRevisar.size}", onClick = { todasPorRevisar = true }, modifier = Modifier.padding(horizontal = 4.dp))
                            }
                        }
                    }
                }
            }

            // Contrato C: lo que yo asigné en el rango, con persona, estado y semáforo.
            if (asignadasPorMi.isNotEmpty()) {
                item(key = "repartidas") {
                    NxSeccionMaqueta("Las que repartiste") {
                        ActividadesListaCorta(asignadasPorMi, clave = "repartidas") { a -> AsignadaPorMiRow(a = a, onClick = { onOpenActivity(a.id, null) }) }
                    }
                }
            }
        }
    }
}

/** «Qué actividades ver»: un menú con la cuenta de cada clase («Todas», «De campo · 4»…), igual que en iOS. */
@Composable
private fun SelectorDeVer(opciones: List<Pair<EquipoEstado.Ver, Int>>, ver: EquipoEstado.Ver?, onVer: (EquipoEstado.Ver?) -> Unit) {
    var abierto by remember { mutableStateOf(false) }
    Box {
        BotonIconoConInsignia(Icons.Outlined.Tune, "Qué actividades ver: ${ver?.etiqueta ?: "Todas"}", marcado = ver != null) { abierto = true }
        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }, containerColor = NxColors.Card) {
            DropdownMenuItem(text = { Text("Todas") }, onClick = { abierto = false; onVer(null) })
            opciones.forEach { (v, n) ->
                DropdownMenuItem(text = { Text("${v.etiqueta} · $n") }, onClick = { abierto = false; onVer(v) })
            }
        }
    }
}

/** En el teléfono se enseñan las que más llevan esperando; el resto, en la web. */
private const val MAX_POR_REVISAR = 30

@Composable
private fun PorRevisarRow(r: RevisionPendienteDto, ahora: Instant, onClick: () -> Unit) {
    val c = NxTheme.colors
    NxFilaMaqueta(
        titulo = r.titulo?.trim()?.takeIf { it.isNotEmpty() } ?: EnEsperaRevision.titulo(r),
        subtitulo = EnEsperaRevision.detalle(r, ahora),
        izquierda = { NxIconoTintado("aprobaciones") },
        derecha = {
            Text(
                "Revisar",
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.brandText,
                modifier = Modifier.clip(NxShapes.Pill).background(c.brandSoft).padding(horizontal = 12.dp, vertical = 7.dp),
            )
        },
        modifier = Modifier.nxRenglonAbierto(r.activityId).clickable(role = Role.Button, onClick = onClick),
    )
}

/** Una actividad que yo repartí: a quién, cómo va y, en color, lo que pide atención. */
@Composable
private fun AsignadaPorMiRow(a: BoardAsignadaPorMiDto, onClick: () -> Unit) {
    val linea = ActividadesListaRules.repartida(a)
    val quien = a.quien?.nombre?.takeIf { it.isNotBlank() }?.let { CoreActivityRules.shortName(it) }
    NxFilaMaqueta(
        titulo = a.titulo?.trim()?.takeIf { it.isNotEmpty() } ?: "Actividad",
        subtitulo = listOfNotNull(quien, linea.texto).joinToString(" · "),
        colorSubtitulo = linea.tono?.texto() ?: NxTheme.colors.muted,
        izquierda = { NxIconoTintado("actividades") },
        derecha = { FlechaDeFila() },
        modifier = Modifier.nxRenglonAbierto(a.id).clickable(role = Role.Button, onClick = onClick),
    )
}

// ── Mis actividades ─────────────────────────────────────────────────────────

/** Paridad con apps/web/components/pizarra/MisActividadesView.tsx. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MisActividadesContent(
    user: SessionUser?,
    repo: CoreActivitiesRepository,
    onOpenActivity: (Long, String?) -> Unit,
    onOpenPerson: (Long) -> Unit,
    onSelfAssign: (() -> Unit)?,
    highlightActivityId: Long? = null,
    /** «Mi equipo 14» y «Traslados», al final de la misma fila de chips (quien no tiene equipo no los ve). */
    chipsDeEquipo: List<PastillaDeActividades> = emptyList(),
) {
    var data by remember { mutableStateOf<MyActivitiesResponseDto?>(null) }
    var loading by remember { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    // Cifra tocada (filtra a su lista) y búsqueda (lupa): tanda 1 de «funciones que faltan», 20-12-2026.
    var seleccion by rememberSaveable { mutableStateOf<String?>(null) }
    var consulta by rememberSaveable { mutableStateOf("") }
    var highlightId by remember(highlightActivityId) { mutableStateOf(highlightActivityId) }
    var pendingMove by remember { mutableStateOf<PendingMove?>(null) }
    // «Anteriores»: lo ya terminado por rango y paginado (tanda 2). Estado aparte: no pisa `data`.
    val anteriores = rememberAnteriores(repo)
    // Regla del 18-09: lo que te asignan no se acepta ni se rechaza, únicamente se inicia.
    val scope = rememberCoroutineScope()
    var iniciandoId by remember { mutableStateOf<Long?>(null) }
    var iniciarError by remember { mutableStateOf<String?>(null) }
    var iniciarErrorId by remember { mutableStateOf<Long?>(null) }
    // A1 «Obra»: filtros, «Ruta del día» y el mapa de la actividad de ahora. `GET me/activities` no trae coordenadas: el lugar sale del
    // detalle (`destino`), de la actividad de ahora al abrir la lista y de las primeras de la cola solo al abrir la ruta.
    var filtros by remember { mutableStateOf(ActividadesPremiumRules.Filtros()) }
    var filtrosAbiertos by remember { mutableStateOf(false) }
    var rutaAbierta by remember { mutableStateOf(false) }
    val contexto = LocalContext.current
    val destinos = remember {
        val repoConsola = ConsoleRepository(contexto.applicationContext)
        ActividadesDestinos(consulta = { id -> withContext(Dispatchers.IO) { InicioMapaRules.destinoDe(repoConsola.activityById(id)) } })
    }
    var versionDestinos by remember { mutableIntStateOf(0) }
    var posicion by remember { mutableStateOf<NxPuntoMapa?>(null) }

    LaunchedEffect(Unit) {
        Deshacer.deshechos.collect { if (it.tipo == Deshacer.TIPO_ACTIVIDAD) reload++ }
    }

    val relectura = LocalNxRelectura.current
    LaunchedEffect(reload, relectura) {
        try {
            data = withContext(Dispatchers.IO) { repo.myActivities() }
            error = null
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar tus actividades")
        } finally {
            loading = false
            refreshing = false
        }
    }

    val open = data?.open.orEmpty()
    val done = data?.doneToday.orEmpty()
    val seguimiento = data?.seguimiento.orEmpty()
    val canReorder = ActividadesUx.puedeReordenar(data?.canReorder == true && open.size > 1, consulta, seleccion)
    val canSelfAssign = data?.canSelfAssign == true && onSelfAssign != null
    val hayAlgo = open.isNotEmpty() || done.isNotEmpty() || seguimiento.isNotEmpty()
    val estado = nxEstadoPantalla(cargando = loading && data == null, error = error, hayDatos = hayAlgo)
    val proximas = open.count { ActividadesListaRules.esProxima(it) }
    val chips = ActividadesListaRules.chips(hoy = open.size - proximas, proximas = proximas, hechas = done.size, seguimiento = seguimiento.size)
    // Un chip elegido que ya no existe (se vació «En seguimiento») se suelta: vuelve a «Hoy», que enseña todo.
    val seleccionVigente = seleccion?.takeIf { s -> chips.any { it.clave == s } }
    val secciones = ActividadesUx.seccionesVisibles(seleccionVigente)
    val hoy = NxReloj.hoyEn(NxFormat.ZONA_MEXICO)
    val abiertasVista = ActividadesPremiumRules.aplicar(ActividadesUx.buscarMias(open, consulta), filtros, hoy)
        .filter { seleccionVigente != ActividadesListaRules.CHIP_PROXIMAS || ActividadesListaRules.esProxima(it) }
    val seguimientoVista = ActividadesPremiumRules.aplicar(ActividadesUx.buscarMias(seguimiento, consulta), filtros, hoy)
    val hechasVista = ActividadesPremiumRules.aplicar(ActividadesUx.buscarMias(done, consulta), filtros, hoy)
    // La actividad de ahora (la misma que el Inicio): el reloj corriendo, si no la pausada, si no la empezada, si no la #1.
    // En tableta acostada no hay protagonista: su detalle está abierto al lado y habría dos «Iniciar actividad» a la vez.
    val conDetalleAlLado = mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle.current != null
    val ahoraActividad = InicioRules.actividadActual(open)?.takeIf { p -> !conDetalleAlLado && abiertasVista.any { it.id == p.id } }
    mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero((InicioRules.actividadActual(open) ?: open.firstOrNull() ?: seguimiento.firstOrNull() ?: done.firstOrNull())?.id) { onOpenActivity(it, null) }
    // Sin ninguna actividad no hay qué elegir: la pantalla usa todo el ancho.
    mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista(data != null && !hayAlgo)
    val idAhora = ahoraActividad?.id
    LaunchedEffect(idAhora, reload) {
        if (idAhora != null && destinos.asegurar(listOf(idAhora))) versionDestinos++
        val c = withContext(Dispatchers.IO) { DeviceLocation.ultimaConocida(contexto.applicationContext) }
        posicion = InicioMapaRules.posicionPropia(c)
    }
    val destinoAhora = remember(idAhora, versionDestinos) { idAhora?.let { destinos.destino(it) } }
    val nadaQueMostrar = (!secciones.porHacer || abiertasVista.isEmpty()) &&
        (!secciones.seguimiento || seguimientoVista.isEmpty()) &&
        (!secciones.hechasHoy || hechasVista.isEmpty())
    // Sin búsqueda, chip ni filtros: se ve todo (el pliegue de «Hechas hoy» y lo del final dependen de esto).
    val viendoTodo = seleccionVigente == null && consulta.isBlank() && filtros.vacio
    val soltarFiltros = { seleccion = null; consulta = ""; filtros = ActividadesPremiumRules.Filtros() }

    NxPullToRefreshBox(
        isRefreshing = refreshing,
        onRefresh = {
            refreshing = true
            reload++
            anteriores.refrescar()
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().nxFondoDePantalla(),
            contentPadding = PaddingValues(
                start = NxMedidas.MargenLateral,
                end = NxMedidas.MargenLateral,
                bottom = RELLENO_INFERIOR,
            ),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            item(key = "chips") {
                FilaDePastillas(
                    chips.map { chip -> PastillaDeActividades(chip.etiqueta, chip.conteo, seleccionVigente == chip.clave) { seleccion = chip.clave } } + chipsDeEquipo,
                )
            }

            // El buscador siempre a la vista, con «Ruta del día»; «Filtros» solo cuando la lista es larga o ya hay alguno puesto.
            if (hayAlgo) {
                item(key = "buscador") {
                    ActividadesBuscador(
                        consulta = consulta,
                        onConsulta = { consulta = it },
                        filtros = filtros,
                        onFiltros = { filtrosAbiertos = true },
                        onRuta = if (open.isNotEmpty()) ({ rutaAbierta = true }) else null,
                        conFiltros = !filtros.vacio || consulta.isNotEmpty() ||
                            open.size + seguimiento.size + done.size >= ActividadesUx.MINIMO_PARA_BUSCADOR,
                    )
                }
                if (!filtros.vacio) {
                    item {
                        ChipsDeFiltros(
                            filtros = filtros,
                            resumen = ActividadesPremiumRules.resumenFiltrado(abiertasVista.size, open.size),
                            onQuitar = { filtros = ActividadesPremiumRules.quitar(filtros, it) },
                            onLimpiar = { filtros = ActividadesPremiumRules.Filtros() },
                        )
                    }
                }
            }

            // Cola vacía pero hay hechas hoy o seguimiento: la pantalla no está
            // «vacía», así que el botón del estado vacío no sale. Este sí.
            if (ActividadesUx.autoasignarProminente(canSelfAssign, open.size) &&
                estado == NxEstadoPantalla.CONTENIDO
            ) {
                item {
                    NxPrimaryButton(
                        text = ActividadesUx.TEXTO_AUTOASIGNAR_UNA,
                        onClick = { onSelfAssign?.invoke() },
                    )
                }
            }

            when (estado) {
                NxEstadoPantalla.CARGANDO -> item { NxSkeletonList(itemCount = 3, itemHeight = 128.dp) }
                NxEstadoPantalla.ERROR -> item { NxErrorState(message = error, onRetry = { reload++ }) }
                NxEstadoPantalla.VACIO -> item {
                    NxEmptyState(
                        title = "Todo al día",
                        subtitle = "Cuando te asignen algo aparecerá aquí.",
                        actionLabel = if (canSelfAssign) ActividadesUx.TEXTO_AUTOASIGNAR_UNA else null,
                        onAction = if (canSelfAssign) ({ onSelfAssign?.invoke() }) else null,
                        icon = NxGlyph.APPROVED.icon,
                    )
                }
                NxEstadoPantalla.CONTENIDO -> {
                    // Una cifra o una búsqueda que no deja nada a la vista: se dice y hay salida (no una pantalla en blanco).
                    if (nadaQueMostrar) {
                        item {
                            NxEmptyState(
                                title = when {
                                    consulta.isNotBlank() -> BuscarRules.sinResultados(consulta)
                                    !filtros.vacio -> ActividadesPremiumRules.TITULO_SIN_COINCIDENCIAS
                                    else -> ActividadesUx.tituloVacio(seleccionVigente)
                                },
                                subtitle = if (consulta.isNotBlank() || !filtros.vacio) "Prueba con otra palabra o suelta el filtro." else "Toca «Hoy» para ver todo.",
                                actionLabel = "Ver todo",
                                onAction = soltarFiltros,
                                icon = NxGlyph.APPROVED.icon,
                            )
                        }
                    }
                    // El lugar de cada una es el de la cola completa (no el de la lista filtrada): la #1 sigue siendo la #1.
                    // La actividad de ahora va primero, como protagonista; el resto, en renglones y en el orden de la cola.
                    val enCola = if (secciones.porHacer) abiertasVista.filter { it.id != idAhora } else emptyList()
                    val (siguientes, deHoy) = enCola.partition { ActividadesListaRules.esProxima(it) }
                    val pintar: @Composable (MyActivityItemDto) -> Unit = { a ->
                        val index = open.indexOfFirst { it.id == a.id }.coerceAtLeast(0)
                        OpenActivityCard(
                            a = a,
                            index = index,
                            total = open.size,
                            highlighted = highlightId == a.id,
                            esProtagonista = a.id == idAhora,
                            destino = if (a.id == idAhora) destinoAhora?.punto else null,
                            direccion = if (a.id == idAhora) destinoAhora?.direccion else null,
                            posicion = if (a.id == idAhora) posicion else null,
                            onPausado = { reload++ },
                            canReorder = canReorder,
                            iniciando = iniciandoId == a.id,
                            iniciarError = iniciarError?.takeIf { iniciarErrorId == a.id },
                            onIniciar = { tab ->
                                scope.launch {
                                    iniciandoId = a.id
                                    iniciarError = null
                                    try {
                                        withContext(Dispatchers.IO) { repo.iniciarActividad(a.id) }
                                        EvidenciaApertura.pedirCamara(a.id)
                                        reload++
                                        onOpenActivity(a.id, tab)
                                    } catch (e: CancellationException) {
                                        throw e
                                    } catch (e: IOException) {
                                        // Sin señal no se inventa la hora: la foto de entrada marca el inicio al subirse.
                                        onOpenActivity(a.id, tab)
                                    } catch (e: Exception) {
                                        iniciarErrorId = a.id
                                        iniciarError = e.toUserMessage("No se pudo iniciar la actividad")
                                    } finally {
                                        iniciandoId = null
                                    }
                                }
                            },
                            onOpen = { tab -> onOpenActivity(a.id, tab) },
                            onRepartir = { user?.id?.let(onOpenPerson) },
                            onMove = { from, to -> if (to in open.indices && to != from) pendingMove = PendingMove(a, from, to) },
                        )
                    }
                    if (secciones.porHacer && ahoraActividad != null) {
                        item(key = "open-${ahoraActividad.id}") { pintar(ahoraActividad) }
                    }
                    listOf((if (ahoraActividad == null) "Hoy" else "Siguen hoy") to deHoy, "Próximas" to siguientes).forEach { (titulo, filas) ->
                        if (filas.isNotEmpty()) {
                            item(key = "cola-$titulo") {
                                NxSeccionMaqueta(titulo, modifier = Modifier.padding(top = 4.dp)) {
                                    NxGrupo(vidrio = true) {
                                        filas.forEachIndexed { i, a ->
                                            if (i > 0) DivisorDeLista()
                                            androidx.compose.runtime.key(a.id) { pintar(a) }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (secciones.seguimiento && seguimientoVista.isNotEmpty()) {
                        item(key = "seguimiento") {
                            NxSeccionMaqueta("En seguimiento", modifier = Modifier.padding(top = 4.dp)) {
                                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                                    seguimientoVista.forEach { s ->
                                        androidx.compose.runtime.key(s.id) {
                                            SeguimientoCard(
                                                s = s,
                                                onOpenHistory = { onOpenActivity(s.id, "historial") },
                                                onReprogramado = { reload++ },
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (secciones.hechasHoy && hechasVista.isNotEmpty()) {
                        item(key = "hechas") {
                            NxSeccionMaqueta("Hechas hoy", modifier = Modifier.padding(top = 4.dp)) {
                                // Con el chip «Hechas» o una búsqueda se ven todas.
                                ActividadesListaCorta(hechasVista, clave = "hechas", visibles = if (viendoTodo) 3 else hechasVista.size) { a ->
                                    HechaFila(a, onClick = { onOpenActivity(a.id, null) })
                                }
                            }
                        }
                    }
                }
            }

            // «Anteriores»: al final y también con la cola vacía (justo entonces se busca lo de antes). Con un chip, un filtro o una búsqueda, espera
            // a que se suelten.
            if ((estado == NxEstadoPantalla.CONTENIDO || estado == NxEstadoPantalla.VACIO) && viendoTodo) {
                // Lo de vez en cuando, al final y en una sola lista: autoasignarse, pedirle algo a un compañero y lo ya cerrado.
                val puedeAsignarse = ActividadesUx.muestraAutoasignar(canSelfAssign) && open.isNotEmpty()
                item(key = "otras-acciones") {
                    SolicitudesCompanerosBloque(
                        refreshKey = reload,
                        onOpenActivity = { id -> onOpenActivity(id, null) },
                        onCambio = { reload++ },
                        antes = {
                            if (puedeAsignarse) {
                                NxFilaMaqueta(
                                    titulo = ActividadesUx.TEXTO_AUTOASIGNAR,
                                    subtitulo = "Eliges qué y cuándo",
                                    izquierda = { NxIconoTintado("actividades") },
                                    derecha = { FlechaDeFila() },
                                    modifier = Modifier.clickable(role = Role.Button) { onSelfAssign?.invoke() },
                                )
                                DivisorDeLista()
                            }
                        },
                        despues = {
                            if (!anteriores.abierto) {
                                DivisorDeLista()
                                NxFilaMaqueta(
                                    titulo = AnterioresRules.TITULO,
                                    subtitulo = "Lo que ya terminaste, por fecha",
                                    izquierda = { NxIconoTintado("asistencia") },
                                    derecha = { FlechaDeFila() },
                                    modifier = Modifier.clickable(role = Role.Button) { anteriores.alternar() },
                                )
                            }
                        },
                    )
                }
                if (anteriores.abierto) seccionAnteriores(anteriores, onOpen = { id -> onOpenActivity(id, null) })
            }
        }
    }

    if (filtrosAbiertos) {
        ActividadesFiltrosHoja(
            filtros = filtros,
            onFiltros = { filtros = it },
            cola = ActividadesUx.buscarMias(open + seguimiento + done, consulta),
            onCerrar = { filtrosAbiertos = false },
        )
    }
    if (rutaAbierta) {
        RutaDelDiaPantalla(
            open = open,
            destinos = destinos,
            posicion = posicion,
            onCerrar = { rutaAbierta = false },
            onAbrir = { id -> rutaAbierta = false; onOpenActivity(id, null) },
        )
    }

    pendingMove?.let { move ->
        ReorderDialog(
            move = move,
            onDismiss = { pendingMove = null },
            onSave = save@{ reason ->
                val ids = CoreActivityRules.reorderIds(open.map { it.id }, move.from, move.to) ?: return@save
                val next = withContext(Dispatchers.IO) { repo.reorder(ids, move.item.id, reason) }
                if (next.open != null) {
                    data = next
                } else {
                    // Quedó en la cola sin conexión: se vuelve a leer cuando haya red.
                    reload++
                }
                highlightId = move.item.id
                pendingMove = null
            },
        )
    }
}

/** Una ya terminada hoy: qué, de quién y a qué hora se cerró. */
@Composable
private fun HechaFila(a: MyActivityItemDto, onClick: () -> Unit) {
    NxFilaMaqueta(
        titulo = a.titulo.orEmpty(),
        subtitulo = ActividadesListaRules.clienteYFolio(a),
        izquierda = { NxIconoTintado("aprobaciones") },
        derecha = {
            // El estado con el vocabulario único si no hay hora de cierre.
            Text(
                a.fechaFinalizacion?.let { CoreActivityRules.formatClock(it) } ?: CoreActivityRules.estatusUi(a.estatus).label,
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
                color = NxTheme.colors.brandText,
                maxLines = 1,
            )
        },
        modifier = Modifier.nxRenglonAbierto(a.id).clickable(role = Role.Button, onClick = onClick),
    )
}

/**
 * Una actividad de la cola. La de ahora ([esProtagonista]) va como tarjeta; las demás, como renglón (maqueta v4, igual que iOS `ColaFila`):
 * dibujo de su vertiente, título y «10:30 · IPADE Santa Fe», con una palabra de color por delante SOLO si algo pide atención. A la derecha,
 * la flecha, el menú «···» del orden (encargados) o, en la #1 cuando otra va corriendo, su botón chico. Tocar el renglón abre el detalle;
 * dejar el dedo puesto ofrece «Cómo llegar».
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun OpenActivityCard(
    a: MyActivityItemDto,
    index: Int,
    total: Int,
    highlighted: Boolean,
    canReorder: Boolean,
    /** Abre el detalle en la pestaña indicada (null = Detalle). */
    onOpen: (String?) -> Unit,
    onRepartir: () -> Unit,
    onMove: (Int, Int) -> Unit,
    iniciando: Boolean = false,
    iniciarError: String? = null,
    /** «Iniciar actividad»: guarda la hora real y abre la pestaña indicada. */
    onIniciar: (String?) -> Unit = {},
    /** A1 «Obra»: la actividad de ahora se pinta como protagonista (mapa del lugar, anillo, un botón de marca). */
    esProtagonista: Boolean = false,
    destino: NxPuntoMapa? = null,
    direccion: String? = null,
    posicion: NxPuntoMapa? = null,
    onPausado: () -> Unit = {},
) {
    val accion = ActividadesUx.primaryAction(a)
    val alPulsar: () -> Unit = {
        when {
            accion.kind == ActividadesUx.PrimaryKind.REPARTIR -> onRepartir()
            accion.kind == ActividadesUx.PrimaryKind.ABRIR -> onOpen(null)
            accion.marcaInicio -> onIniciar(accion.tab)
            else -> onOpen(accion.tab)
        }
    }
    if (esProtagonista) {
        ProtagonistaActividad(
            a = a,
            accion = accion,
            onAccion = alPulsar,
            onAbrir = { onOpen(null) },
            iniciando = iniciando,
            iniciarError = iniciarError,
            destino = destino,
            direccion = direccion,
            posicion = posicion,
            destacada = highlighted,
            onPausado = onPausado,
            control = if (canReorder && total > 1) ({ llegar ->
                ControlDeOrden(
                    lugar = index + 1,
                    total = total,
                    onSubir = if (index > 0) ({ onMove(index, index - 1) }) else null,
                    onBajar = if (index < total - 1) ({ onMove(index, index + 1) }) else null,
                    onPrimero = if (index > 1) ({ onMove(index, 0) }) else null,
                    onComoLlegar = llegar,
                )
            }) else null,
        )
        return
    }
    val c = NxTheme.colors
    val contexto = LocalContext.current
    val ordena = canReorder && total > 1
    // La acción llena siempre fue de la #1: si otra va corriendo (la protagonista), la #1 la conserva aquí.
    // Con el detalle al lado, la acción vive allá; «Repartir» solo está aquí.
    val conBoton = index == 0 && (mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle.current == null || accion.kind == ActividadesUx.PrimaryKind.REPARTIR)
    val boton = if (conBoton) ActividadesListaRules.botonDeFila(accion.kind) else null
    val alerta = ActividadesListaRules.alerta(a)
    val detalle = ActividadesListaRules.detalle(a)
    // La lista solo trae el nombre del cliente o del proyecto: Maps busca por ese nombre (las coordenadas vienen en el detalle).
    val lugar = InicioRules.lugar(a)
    val llegar = remember(lugar) { ContactoRules.comoLlegar(null, null, null, lugar) }
    var menu by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().background(if (highlighted) c.brandSoft else Color.Transparent).nxRenglonAbierto(a.id)) {
        Row(
            Modifier
                .fillMaxWidth()
                .combinedClickable(
                    role = Role.Button,
                    onClickLabel = "Abre el detalle",
                    onClick = { onOpen(null) },
                    onLongClickLabel = if (llegar != null) "Cómo llegar" else null,
                    onLongClick = if (llegar != null) ({ menu = true }) else null,
                )
                .semantics {
                    if (accion.kind == ActividadesUx.PrimaryKind.REPARTIR) {
                        customActions = listOf(CustomAccessibilityAction("Repartir") { onRepartir(); true })
                    }
                }
                .heightIn(min = 56.dp)
                .padding(start = 14.dp, end = if (ordena) 0.dp else 14.dp, top = if (ordena) 4.dp else 10.dp, bottom = if (ordena) 4.dp else 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            NxIconoTintado(ActividadesPremiumRules.dibujo(a))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(a.titulo.orEmpty(), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                val palabra = alerta?.tono?.texto()
                // Sin nada que decir no se pinta: el renglón vacío subía el título.
                if (detalle.isNotEmpty() || palabra != null) Text(
                    buildAnnotatedString {
                        if (alerta != null && palabra != null) {
                            withStyle(SpanStyle(color = palabra, fontWeight = FontWeight.SemiBold)) { append(alerta.texto) }
                            if (detalle.isNotEmpty()) append(" · ")
                        }
                        append(detalle)
                    },
                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp, fontFeatureSettings = "tnum"),
                    color = c.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (boton != null) NxBotonDeFila(boton, onClick = alPulsar, habilitado = !iniciando)
            if (ordena) {
                ControlDeOrden(
                    lugar = index + 1,
                    total = total,
                    onSubir = if (index > 0) ({ onMove(index, index - 1) }) else null,
                    onBajar = if (index < total - 1) ({ onMove(index, index + 1) }) else null,
                    onPrimero = if (index > 1) ({ onMove(index, 0) }) else null,
                )
            } else if (boton == null) {
                FlechaDeFila()
            }
            if (llegar != null) {
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }, containerColor = c.card) {
                    DropdownMenuItem(
                        text = { Text("Cómo llegar") },
                        leadingIcon = { Icon(Icons.Outlined.Navigation, contentDescription = null) },
                        onClick = {
                            menu = false
                            abrirContacto(contexto, ContactoRules.Accion(ContactoRules.Tipo.MAPA, llegar))
                        },
                    )
                }
            }
        }
        iniciarError?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = c.dangerText, modifier = Modifier.padding(start = 14.dp, end = 14.dp, bottom = 10.dp))
        }
    }
}

/**
 * Cambiar el orden de la cola: UN botón discreto (ícono de subir y bajar en gris, 48 dp) a la derecha del estado, que abre un menú con «Subir al lugar N»,
 * «Hacerla primera» y «Bajar al lugar N». Antes eran tres flechas en cada tarjeta: con varias tarjetas la pantalla se llenaba de controles que pesaban como la
 * acción principal, y reordenar es algo de vez en cuando. Lo que no aplica sale apagado en el menú (la primera no sube). TalkBack lee el lugar y, además de
 * abrir el menú, ofrece las tres acciones directas en la tarjeta.
 */
@Composable
internal fun ControlDeOrden(
    lugar: Int,
    total: Int,
    onSubir: (() -> Unit)?,
    onBajar: (() -> Unit)?,
    onPrimero: (() -> Unit)?,
    modifier: Modifier = Modifier,
    onComoLlegar: (() -> Unit)? = null,
) {
    var abierto by remember { mutableStateOf(false) }
    val acciones = buildList {
        onSubir?.let { add(CustomAccessibilityAction("Subir al lugar ${lugar - 1}") { it(); true }) }
        onPrimero?.let { add(CustomAccessibilityAction("Hacerla primera") { it(); true }) }
        onBajar?.let { add(CustomAccessibilityAction("Bajar al lugar ${lugar + 1}") { it(); true }) }
    }
    Box(modifier) {
        androidx.compose.material3.IconButton(
            onClick = { abierto = true },
            modifier = Modifier
                .size(NxMedidas.Tactil)
                .semantics {
                    contentDescription = "Cambiar orden, lugar $lugar de $total"
                    customActions = acciones
                },
        ) {
            Icon(Icons.Outlined.MoreHoriz, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(22.dp))
        }
        androidx.compose.material3.DropdownMenu(
            expanded = abierto,
            onDismissRequest = { abierto = false },
            containerColor = NxColors.Card,
        ) {
            Text(
                "Lugar $lugar de $total",
                style = MaterialTheme.typography.labelMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            if (onComoLlegar != null) OpcionDeOrden(Icons.Outlined.Navigation, "Cómo llegar", onComoLlegar) { abierto = false }
            OpcionDeOrden(Icons.Outlined.ArrowUpward, if (lugar > 1) "Subir al lugar ${lugar - 1}" else "Subir", onSubir) { abierto = false }
            OpcionDeOrden(Icons.Outlined.VerticalAlignTop, "Hacerla primera", onPrimero) { abierto = false }
            OpcionDeOrden(Icons.Outlined.ArrowDownward, if (lugar < total) "Bajar al lugar ${lugar + 1}" else "Bajar", onBajar) { abierto = false }
        }
    }
}

@Composable
private fun OpcionDeOrden(
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    texto: String,
    onClick: (() -> Unit)?,
    cerrar: () -> Unit,
) {
    androidx.compose.material3.DropdownMenuItem(
        text = { Text(texto, style = MaterialTheme.typography.bodyMedium) },
        leadingIcon = { Icon(icono, contentDescription = null, modifier = Modifier.size(20.dp)) },
        onClick = { cerrar(); onClick?.invoke() },
        enabled = onClick != null,
        colors = androidx.compose.material3.MenuDefaults.itemColors(
            textColor = NxColors.Slate,
            leadingIconColor = NxColors.BrandDark,
            disabledTextColor = NxColors.Muted,
            disabledLeadingIconColor = NxColors.Muted,
        ),
        modifier = Modifier.heightIn(min = NxMedidas.Tactil),
    )
}

/** Texto con una línea vertical a la izquierda: agrupa sin dibujar otra caja. */
@Composable
private fun NotaConMargen(text: String, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier.fillMaxWidth().height(IntrinsicSize.Min),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.width(2.dp).fillMaxHeight().background(NxColors.BorderStrong))
        Text(text, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SeguimientoCard(
    s: MyActivityItemDto,
    onOpenHistory: () -> Unit,
    onReprogramado: () -> Unit,
) {
    val pasadaA = s.pasadaA.orEmpty()
    val ejecutor = pasadaA.reversed().firstOrNull { !it.rol.equals("LEAD", ignoreCase = true) }
    val primera = pasadaA.firstOrNull()
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(s.titulo.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    NxIconText(
                        text = listOfNotNull(
                            CoreActivityRules.kindLabel(s.coreKind, s.ticketTypeCustom),
                            s.anNumber?.takeIf { it.isNotBlank() }?.let { "Folio $it" },
                        ).joinToString(" · "),
                        icon = CoreActivityRules.kindGlyph(s.coreKind).icon,
                        fontSize = 13.sp,
                        color = NxColors.Muted,
                        iconSize = 16.dp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                TextButton(onClick = onOpenHistory, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                    Text("Ver registro", style = MaterialTheme.typography.labelLarge, color = NxColors.BrandDark)
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                val estatus = CoreActivityRules.estatusUi(s.estatus)
                NxStatusChip(estatus.label, ActividadesUx.tonoDeEstatus(estatus))
                if (ejecutor != null) {
                    val avance = CoreActivityRules.avanceUi(ejecutor.evidenceStatus)
                    NxStatusChip(
                        "${CoreActivityRules.shortName(ejecutor.nombre)}: ${avance.label}",
                        if (avance.color == CoreActivityRules.VERDE) NxTone.Success else NxTone.Neutral,
                    )
                } else {
                    NxStatusChip("Falta que la asignen", NxTone.Warning)
                }
            }
            if (pasadaA.isNotEmpty()) {
                NxIconText(
                    text = "Enviada a ${pasadaA.joinToString(" › ") { CoreActivityRules.shortName(it.nombre) }}" +
                        (primera?.at?.let { CoreActivityRules.formatWhen(it) }?.let { " · $it" } ?: ""),
                    icon = NxGlyph.DISPATCH.icon,
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                    iconSize = 16.dp,
                )
            }
            s.ultimaReprogramacion?.let { r ->
                NxIconText(
                    text = "Reprogramada por ${CoreActivityRules.shortName(r.por).ifBlank { "alguien" }} · " +
                        CoreActivityRules.formatWhen(r.at).orEmpty(),
                    icon = Icons.Outlined.Schedule,
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                    iconSize = 16.dp,
                )
            }
            ReprogramarDespachoInline(activityId = s.id, fechaActual = s.fechaInicio, onDone = onReprogramado)
        }
    }
}

@Composable
private fun ReorderDialog(
    move: PendingMove,
    onDismiss: () -> Unit,
    onSave: suspend (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var reason by remember(move) { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val min = CoreActivityRules.MIN_REORDER_REASON

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        containerColor = NxColors.Card,
        shape = NxShapes.Card,
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Cambiar orden", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                Text(
                    "«${move.item.titulo.orEmpty()}» pasa del lugar #${move.from + 1} al #${move.to + 1}",
                    style = MaterialTheme.typography.titleMedium,
                    color = NxColors.Slate,
                )
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it.take(500) },
                    label = { Text("¿Por qué la harás en ese lugar?") },
                    placeholder = { Text("Ej. El cliente la necesita antes de las 12; la otra puede esperar a la tarde.") },
                    minLines = 3,
                    enabled = !saving,
                    isError = error != null,
                    shape = NxShapes.Field,
                    modifier = Modifier.fillMaxWidth(),
                )
                // La duda se resuelve bajo el control, al capturar, no después del error (regla 5).
                Text(
                    error ?: "Mínimo $min caracteres · queda guardado junto a la actividad.",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (error != null) NxColors.DangerText else NxColors.Muted,
                )
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (saving) "Guardando…" else "Guardar orden",
                onClick = {
                    val text = reason.trim()
                    if (text.length < min) {
                        error = "Escribe al menos $min caracteres: por qué la harás en ese lugar."
                    } else {
                        scope.launch {
                            saving = true
                            error = null
                            try {
                                onSave(text)
                            } catch (e: Exception) {
                                error = e.toUserMessage("No se pudo guardar el orden")
                            } finally {
                                saving = false
                            }
                        }
                    }
                },
                enabled = !saving && reason.trim().length >= min,
                modifier = Modifier,
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !saving, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text("Cancelar", color = NxColors.Fg2)
            }
        },
    )
}
