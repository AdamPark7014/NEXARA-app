package mx.nexara.mobile.nativeapp.ui.console.activities

import android.content.Context
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.VerticalAlignTop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.semantics.heading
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
import mx.nexara.mobile.nativeapp.ui.console.util.NxEscribirIcono
import mx.nexara.mobile.nativeapp.ui.console.util.abrirContacto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTituloConRecuento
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
 * La pantalla sigue el contrato de diseño de `.ai/DISENO-FINANZAS.md`: una tira
 * de cifras en vez de tarjetas con resplandor, el estado como punto y palabra,
 * una sola barra de filtros, un único botón primario y ninguna caja dentro de
 * otra caja.
 */
@Composable
fun ActividadesScreen(
    initialVista: String? = null,
    onOpenActivity: (Long, String?) -> Unit,
    onOpenPerson: (Long) -> Unit,
    onSelfAssign: (() -> Unit)? = null,
    onFormatos: (() -> Unit)? = null,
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

    // Se deshizo una asignación desde el aviso de abajo: la pizarra se vuelve a leer.
    LaunchedEffect(Unit) {
        Deshacer.deshechos.collect { if (it.tipo == Deshacer.TIPO_ACTIVIDAD) boardReload++ }
    }

    LaunchedEffect(boardReload, rango) {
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
        asignadasPorMi = runCatching {
            withContext(Dispatchers.IO) { repo.boardAsignadasPorMi(desde = desde, hasta = hasta) }
        }.getOrDefault(emptyList())
        // «En espera de revisión» no depende del rango: es todo lo enviado sin aprobar ni devolver.
        porRevisar = runCatching { withContext(Dispatchers.IO) { repo.revisionesPendientes() } }.getOrDefault(emptyList())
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

    Box(Modifier.fillMaxSize().nxFondoDePantalla()) {
        Column(Modifier.fillMaxSize()) {
            // Cumpleaños y aniversarios de hoy: una línea; sin nada que celebrar no ocupa lugar.
            CelebracionesBanner(
                repo = repo,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 4.dp),
            )
            if (conPestanas || comoDireccion) {
                VistaTabs(vista = vista, conMias = !comoDireccion, onChange = ::cambiarVista)
            }
            when {
                // Solo quien volvió a la pestaña «Mi equipo» espera a la pizarra.
                cargandoEquipo && vista == VISTA_EQUIPO -> NxSkeletonList(
                    itemCount = 4,
                    itemHeight = 96.dp,
                    modifier = Modifier.padding(16.dp),
                )
                viendoTraslados -> TrasladosEquipoContent(repo = repo, onOpenActivity = onOpenActivity)
                verMias -> MisActividadesContent(
                    user = user,
                    repo = repo,
                    onOpenActivity = onOpenActivity,
                    onOpenPerson = onOpenPerson,
                    onSelfAssign = onSelfAssign,
                    highlightActivityId = highlightActivityId,
                )
                else -> TeamBoardContent(
                    users = users,
                    meId = user?.id,
                    loading = boardLoading,
                    error = boardError,
                    onRefresh = { boardReload++ },
                    onOpenPerson = onOpenPerson,
                    rango = rango,
                    onRango = { rango = it },
                    asignadasPorMi = asignadasPorMi,
                    porRevisar = porRevisar,
                    onOpenActivity = onOpenActivity,
                    ligarRepo = repo,
                    onEnCurso = if (veEnCurso) ({ enCursoAbierto = true }) else null,
                )
            }
        }
        // La acción principal de quien reparte: un botón claro, a 56 dp, con la lista dejando
        // sitio abajo para que nunca tape la última fila.
        if (onFormatos != null && FormatosRules.visible(user)) {
            ExtendedFloatingActionButton(
                onClick = onFormatos,
                icon = { Icon(Icons.Outlined.Add, contentDescription = null) },
                text = { Text("Asignar actividad", style = MaterialTheme.typography.labelLarge) },
                containerColor = NxColors.Brand,
                contentColor = Color.White,
                shape = NxShapes.Button,
                elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 2.dp, pressedElevation = 2.dp),
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .padding(end = NxMedidas.MargenLateral, bottom = NxMedidas.MargenLateral),
            )
        }
    }
}

/** Relleno inferior de las listas: deja sitio al botón «Asignar actividad» y a la barra inferior. */
private val RELLENO_INFERIOR = NxMedidas.RellenoFab

/**
 * Pestañas de vista («Mis actividades» · «Mi equipo»): el [NxTabs] único de la app, con subrayado.
 * Es la cabecera fija junto con la barra de título; lo demás se desplaza.
 */
@Composable
private fun VistaTabs(vista: String, conMias: Boolean, onChange: (String) -> Unit) {
    val ids = listOfNotNull(VISTA_MIAS.takeIf { conMias }, VISTA_EQUIPO, VISTA_TRASLADOS)
    val nombres = listOfNotNull("Mis actividades".takeIf { conMias }, "Mi equipo", "Traslados")
    NxTabs(
        options = nombres,
        selectedIndex = ids.indexOf(vista).coerceAtLeast(0),
        onSelect = { onChange(ids[it]) },
    )
}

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
    onRango: (BoardRange) -> Unit = {},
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
    /** Tipo de trabajo o vertiente (6.2, 6.3); null = todo. */
    var ver by rememberSaveable { mutableStateOf<EquipoEstado.Ver?>(null) }
    /** Búsqueda de personas: nombre, puesto y lo que traen abierto. */
    var consulta by rememberSaveable { mutableStateOf("") }
    val opcionesVer = EquipoEstado.opcionesVer(users)
    val visibles = ActividadesUx.buscarEquipo(
        EquipoEstado.filtrarVer(EquipoEstado.filtrar(users, filtro), ver.takeIf { v -> opcionesVer.any { it.first == v } }),
        consulta,
    )
    val metricas = EquipoEstado.metricas(users)
    val estado = nxEstadoPantalla(cargando = loading, error = error, hayDatos = users.isNotEmpty())
    // Los «hace X min» se cuentan contra el último refresco de la pizarra (cada 30 s), como en la web.
    val ahora = remember(users) { NxReloj.ahora() }
    // «Desde hace cuánto» es de hoy: con Semana o Mes la sección no aplica.
    val paraAtender = if (rango == BoardRange.HOY) EquipoEstado.gruposAtencion(users, ahora) else emptyList()

    Column(Modifier.fillMaxSize()) {
        // Cabecera fija: solo el segmentado (Hoy · Semana · Mes), a todo lo ancho. Las cifras y los
        // chips de filtro viajan dentro de la lista.
        NxSegmented(
            options = BoardRange.entries.map { it.etiqueta },
            selectedIndex = BoardRange.entries.indexOf(rango),
            onSelect = { onRango(BoardRange.entries[it]) },
            modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
        )
        NxPullToRefreshBox(
            isRefreshing = loading && users.isNotEmpty(),
            onRefresh = onRefresh,
            modifier = Modifier.fillMaxSize(),
        ) {
            LazyVerticalGrid(
                // Una columna en el teléfono (cada persona con su nombre y su puesto completos);
                // dos o más en una tableta.
                columns = GridCells.Adaptive(minSize = 320.dp),
                contentPadding = PaddingValues(
                    start = NxMedidas.MargenLateral,
                    end = NxMedidas.MargenLateral,
                    top = 8.dp,
                    bottom = RELLENO_INFERIOR,
                ),
                horizontalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
                modifier = Modifier.fillMaxSize(),
            ) {
                // Los cuatro estados de pantalla son excluyentes: nunca se pintan dos a la vez.
                when (estado) {
                    NxEstadoPantalla.CARGANDO -> item(span = { GridItemSpan(maxLineSpan) }) {
                        NxSkeletonList(itemCount = 4, itemHeight = 96.dp)
                    }
                    NxEstadoPantalla.ERROR -> item(span = { GridItemSpan(maxLineSpan) }) {
                        NxErrorState(message = error, onRetry = onRefresh)
                    }
                    NxEstadoPantalla.VACIO -> item(span = { GridItemSpan(maxLineSpan) }) {
                        NxEmptyState(
                            title = "Nadie en tu equipo por ahora",
                            subtitle = "Cuando alguien quede a tu cargo aparecerá aquí.",
                            icon = Icons.Outlined.Groups,
                        )
                    }
                    NxEstadoPantalla.CONTENIDO -> {
                        // Regla 7: solo con equipo que contar. Una fila de pastillas con su cuenta, que a la vez filtra
                        // (tocarla otra vez la suelta): la misma de iOS, una por aro.
                        item(span = { GridItemSpan(maxLineSpan) }) {
                            NxFilterBar(sangrado = NxMedidas.MargenLateral) {
                                metricas.forEach { m ->
                                    NxFilterPill(
                                        label = m.etiqueta,
                                        count = m.valor.toIntOrNull(),
                                        selected = filtro?.clave == m.clave,
                                        onClick = { filtro = ActividadesUx.alternarAro(filtro, m.clave) },
                                    )
                                }
                            }
                        }
                        // A quién hay que ir a ver hoy y por qué; sin nadie, no ocupa lugar.
                        if (paraAtender.isNotEmpty()) {
                            item(span = { GridItemSpan(maxLineSpan) }) {
                                ParaAtenderHoy(grupos = paraAtender, onOpenPerson = onOpenPerson)
                            }
                        }
                        if (onEnCurso != null && rango == BoardRange.HOY) {
                            item(span = { GridItemSpan(maxLineSpan) }) {
                                NxGrupo {
                                    NxFila(
                                        principal = "Qué hace cada quien",
                                        secundario = "Quién tiene una actividad corriendo ahora y si ya se pasó del tiempo",
                                        onClick = onEnCurso,
                                        separador = false,
                                    )
                                }
                            }
                        }
                        // El buscador sale con cuatro personas o más, y se queda mientras haya algo escrito.
                        if (consulta.isNotEmpty() || users.size >= ActividadesUx.MINIMO_PARA_BUSCADOR) {
                            item(span = { GridItemSpan(maxLineSpan) }) {
                                NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar persona")
                            }
                        }
                        item(span = { GridItemSpan(maxLineSpan) }) {
                            val solo = listOfNotNull(filtro?.etiqueta?.lowercase(), ver?.etiqueta?.lowercase())
                            NxSectionTitle(
                                title = "Personas",
                                subtitle = solo.takeIf { it.isNotEmpty() }?.joinToString(" · ", prefix = "Solo: "),
                                trailing = {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        // Tipo de trabajo y vertiente (6.2, 6.3): solo si la API ya los manda.
                                        if (opcionesVer.isNotEmpty()) SelectorDeVer(opciones = opcionesVer, ver = ver, onVer = { ver = it })
                                        if (filtro != null) NxTextButton(text = "Ver a todos", onClick = { filtro = null })
                                    }
                                },
                            )
                        }
                        if (visibles.isEmpty()) {
                            item(span = { GridItemSpan(maxLineSpan) }) {
                                if (consulta.isNotBlank()) {
                                    NxEmptyState(
                                        title = BuscarRules.sinResultados(consulta),
                                        subtitle = "Prueba con otro nombre o suelta los filtros.",
                                        actionLabel = "Ver a todos",
                                        onAction = { filtro = null; ver = null; consulta = "" },
                                        icon = Icons.Outlined.Groups,
                                    )
                                } else {
                                    NxEmptyState(
                                        title = "Nadie en «${listOfNotNull(filtro?.etiqueta, ver?.etiqueta).joinToString(" · ")}»",
                                        subtitle = "Nadie de tu equipo está así ahora.",
                                        actionLabel = "Ver a todos",
                                        onAction = { filtro = null; ver = null },
                                        icon = Icons.Outlined.Groups,
                                    )
                                }
                            }
                        }
                        // Una sola superficie con un renglón por persona, como en iOS: no diez tarjetas.
                        if (visibles.isNotEmpty()) {
                            item(span = { GridItemSpan(maxLineSpan) }) {
                                NxGrupo {
                                    visibles.forEachIndexed { i, u ->
                                        if (i > 0) HorizontalDivider(modifier = Modifier.padding(start = 78.dp), color = NxColors.BorderSubtle)
                                        PersonBoardCard(user = u, meId = meId, ahora = ahora, onClick = { onOpenPerson(u.id) }, onLigar = if (ligarRepo != null) ({ ligando = it }) else null)
                                    }
                                }
                            }
                        }
                    }
                }

                // «En espera de revisión» (web, 28-10): «Revisar» abre Evidencias, donde se aprueba o devuelve.
                if (porRevisar.isNotEmpty()) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        NxSectionTitle(
                            title = nxTituloConRecuento("En espera de revisión", porRevisar.size),
                            subtitle = "Lo enviado ya cuenta como cumplido: revisarlo no tiene plazo.",
                            modifier = Modifier.padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
                        )
                    }
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        val ahoraRevision = remember(porRevisar) { NxReloj.ahora() }
                        NxCard(contentPadding = PaddingValues(0.dp)) {
                            porRevisar.take(MAX_POR_REVISAR).forEachIndexed { i, r ->
                                if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                                PorRevisarRow(r = r, ahora = ahoraRevision, onClick = { onOpenActivity(r.activityId, "evidencias") })
                            }
                            if (porRevisar.size > MAX_POR_REVISAR) {
                                HorizontalDivider(color = NxColors.BorderSubtle)
                                Text(
                                    "Y ${porRevisar.size - MAX_POR_REVISAR} más en la web (Actividades › En espera de revisión).",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NxColors.Muted,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                                )
                            }
                        }
                    }
                }

                // Contrato C: lo que yo asigné en el rango, con persona, estado y semáforo.
                if (asignadasPorMi.isNotEmpty()) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        NxSectionTitle(
                            title = nxTituloConRecuento("Asignadas por mí", asignadasPorMi.size),
                            subtitle = "Lo que repartiste ${BoardRange.descripcion(rango).replaceFirstChar { it.lowercase() }}.",
                            modifier = Modifier.padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
                        )
                    }
                    // Una sola superficie con filas separadas por una línea: no doce tarjetas.
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        NxCard(contentPadding = PaddingValues(0.dp)) {
                            asignadasPorMi.forEachIndexed { i, a ->
                                if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                                AsignadaPorMiRow(a = a, onClick = { onOpenActivity(a.id, null) })
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Flecha de «esto se abre»: las filas tocables la llevan siempre a la derecha. */
@Composable
private fun Chevron() {
    Icon(
        Icons.AutoMirrored.Outlined.KeyboardArrowRight,
        contentDescription = null,
        tint = NxColors.Muted,
        modifier = Modifier.size(22.dp),
    )
}

/** «Qué actividades ver»: un menú con la cuenta de cada clase («Todas», «De campo · 4»…), igual que en iOS. */
@Composable
private fun SelectorDeVer(opciones: List<Pair<EquipoEstado.Ver, Int>>, ver: EquipoEstado.Ver?, onVer: (EquipoEstado.Ver?) -> Unit) {
    var abierto by remember { mutableStateOf(false) }
    Box {
        Row(
            modifier = Modifier
                .heightIn(min = NxMedidas.Tactil)
                .clip(NxShapes.Pill)
                .clickable(role = Role.Button) { abierto = true }
                .semantics(mergeDescendants = true) { contentDescription = "Qué actividades ver: ${ver?.etiqueta ?: "Todas"}" }
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(ver?.etiqueta ?: "Todas", style = MaterialTheme.typography.labelLarge, color = NxColors.BrandDark)
            Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(18.dp))
        }
        DropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
            DropdownMenuItem(text = { Text("Todas") }, onClick = { abierto = false; onVer(null) })
            opciones.forEach { (v, n) ->
                DropdownMenuItem(text = { Text("${v.etiqueta} · $n") }, onClick = { abierto = false; onVer(v) })
            }
        }
    }
}

/**
 * «Por atender hoy» — `AtencionEquipo.tsx` de la web: atrasados, sin actividad y sin entrada hoy. Los grupos van en una
 * sola superficie, cada uno con su punto y su palabra, y enseñan cinco renglones antes de «Ver N más». Tocar un renglón
 * abre a la persona.
 */
@Composable
private fun ParaAtenderHoy(grupos: List<EquipoEstado.GrupoAtencion>, onOpenPerson: (Long) -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        NxSectionTitle(title = "Por atender hoy")
        NxGrupo {
            grupos.forEachIndexed { i, grupo ->
                if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                GrupoParaAtender(grupo = grupo, onOpenPerson = onOpenPerson)
            }
        }
    }
}

@Composable
private fun GrupoParaAtender(grupo: EquipoEstado.GrupoAtencion, onOpenPerson: (Long) -> Unit) {
    var todos by rememberSaveable(grupo.clave) { mutableStateOf(false) }
    val visibles = if (todos) grupo.renglones else grupo.renglones.take(EquipoEstado.VISIBLES_POR_GRUPO)
    val resto = grupo.renglones.size - EquipoEstado.VISIBLES_POR_GRUPO
    val tinta = grupo.color?.let { nxTinta(it) }
    Column(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(tinta ?: NxColors.Muted))
            Text(
                grupo.titulo,
                style = MaterialTheme.typography.titleSmall,
                color = tinta ?: NxColors.Slate,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
        }
        visibles.forEach { r ->
            HorizontalDivider(modifier = Modifier.padding(start = 16.dp), color = NxColors.BorderSubtle)
            RenglonParaAtender(r, onClick = { onOpenPerson(r.persona.id) })
        }
        if (resto > 0) {
            HorizontalDivider(modifier = Modifier.padding(start = 16.dp), color = NxColors.BorderSubtle)
            TextButton(
                onClick = { todos = !todos },
                modifier = Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil),
            ) {
                Text(
                    if (todos) "Ver menos" else "Ver $resto más",
                    style = MaterialTheme.typography.labelLarge,
                    color = NxColors.BrandDark,
                )
            }
        }
    }
}

@Composable
private fun RenglonParaAtender(r: EquipoEstado.RenglonAtencion, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PersonAvatar(r.persona.nombre, r.persona.avatarUrl, 36.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    r.persona.nombre ?: "—",
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                r.meta?.let {
                    Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted, maxLines = 1)
                }
            }
            Text(
                r.principal,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = if (r.colorPrincipal != null) FontWeight.SemiBold else FontWeight.Normal,
                color = r.colorPrincipal?.let { nxTinta(it) } ?: NxColors.Fg2,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            r.secundaria?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = if (r.colorSecundaria != null) FontWeight.SemiBold else FontWeight.Normal,
                    color = r.colorSecundaria?.let { c -> nxTinta(c) } ?: NxColors.Muted,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Chevron()
    }
}

/** En el teléfono se enseñan las que más llevan esperando; el resto, en la web. */
private const val MAX_POR_REVISAR = 30

@Composable
private fun PorRevisarRow(r: RevisionPendienteDto, ahora: Instant, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                EnEsperaRevision.titulo(r),
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                EnEsperaRevision.detalle(r, ahora),
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text("Revisar", style = MaterialTheme.typography.labelLarge, color = NxColors.BrandDark)
        Chevron()
    }
}

/** Una actividad que yo repartí: a quién, cómo va y su semáforo. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AsignadaPorMiRow(a: BoardAsignadaPorMiDto, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                listOfNotNull(a.anNumber, a.titulo).joinToString(" · ").ifBlank { "Actividad #${a.id}" },
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            a.quien?.nombre?.takeIf { it.isNotBlank() }?.let {
                NxIconText(
                    text = CoreActivityRules.shortName(it),
                    icon = NxGlyph.PERSON.icon,
                    fontSize = 13.sp,
                    color = NxColors.Muted,
                    iconSize = 16.dp,
                )
            }
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                // Una sola señal por renglón: lo atrasado o por vencer pesa más que el estatus.
                val luz = ActivitySemaforo.luz(a.semaforo)
                val estatus = CoreActivityRules.estatusUi(a.estatus)
                if (luz != null && luz.clave != ActivitySemaforo.VERDE) {
                    NxStatusChip(luz.etiqueta, ActividadesUx.tonoDe(ActividadesUx.colorSemaforo(a.semaforo)))
                } else {
                    NxStatusChip(estatus.label, ActividadesUx.tonoDeEstatus(estatus))
                }
                if (ActivitySemaforo.sinIniciar(a.aceptacion, a.inicioRealAt, a.estatus)) {
                    NxStatusChip(ActivitySemaforo.CHIP_SIN_INICIAR, NxTone.Warning)
                }
            }
            ActivitySemaforo.planRealTexto(a.minutosPlan, a.minutosReales)?.let { texto ->
                Text(
                    texto,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (a.excedida == true) NxColors.DangerText else NxColors.Muted,
                    maxLines = 1,
                )
            }
            if (ActivitySemaforo.fueRechazada(a.aceptacion)) {
                Text(
                    ActivitySemaforo.rechazadaTexto(a.motivoRechazo),
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.DangerText,
                )
            }
        }
        Chevron()
    }
}

/**
 * Una persona en la pizarra como RENGLÓN de la lista agrupada, igual que en iOS: el aro de color de la foto dice su estado y a
 * la derecha se lee qué está haciendo y en qué situación está, un dato por renglón. «Escribir» va a un toque; «Llamar»,
 * dejando el dedo puesto en la fila. Lo detallado vive en el día de esa persona.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
internal fun PersonBoardCard(
    user: TeamBoardUserDto,
    meId: Long?,
    ahora: Instant = NxReloj.ahora(),
    onClick: () -> Unit,
    onLigar: ((TeamBoardOpenActivityDto) -> Unit)? = null,
) {
    val aro = EquipoEstado.aro(user.status)
    val abierta = user.openActivities.orEmpty().firstOrNull()
    val contexto = LocalContext.current
    val llamar = ContactoRules.llamarA(user.id, meId, user.telefono)
    var menu by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(
                onClick = onClick,
                onLongClick = if (llamar != null) ({ menu = true }) else null,
                onLongClickLabel = "Llamar",
            )
            .padding(start = 16.dp, end = 4.dp, top = 12.dp, bottom = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        // El aro ES el estado: no hace falta además una pastilla. Para el lector de pantalla va dicho en palabras.
        Box(
            Modifier
                .size(50.dp)
                .border(3.dp, nxTinta(aro.color), CircleShape)
                .semantics { contentDescription = aro.estado },
            contentAlignment = Alignment.Center,
        ) { PersonAvatar(user.nombre, user.avatarUrl, 44.dp) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                user.nombre?.takeIf { it.isNotBlank() } ?: "—",
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            user.puesto?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text(
                EquipoEstado.queHace(user),
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.Medium,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            // Dos etiquetas como la web: «De campo» o «Administrativa», y de qué es (Proyecto, Servicio, Traslado, Tarea).
            val etiquetas = EquipoEstado.etiquetas(abierta)
            if (etiquetas.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    etiquetas.forEach { NxStatusChip(it, NxTone.Neutral) }
                }
            }
            // De qué cliente o proyecto es (Adam, 17-12-2026): se toca para cambiarlo, o «+ Ligar…» si no tiene.
            val deQuien = LigarRules.deQuienTexto(abierta) ?: EquipoEstado.lugar(user)
            if (abierta != null && onLigar != null) {
                TextButton(
                    onClick = { onLigar(abierta) },
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                    contentPadding = PaddingValues(horizontal = 0.dp),
                ) {
                    Text(
                        deQuien ?: "+ Ligar a cliente o proyecto",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = if (deQuien != null) NxColors.Muted else NxColors.BrandDark,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            } else {
                deQuien?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            }
            // Folio, encargo y atraso, o la entrada y el tiempo sin actividad: uno por renglón; solo el último se tiñe.
            val lineas = EquipoEstado.contexto(user, ahora).lines().filter { it.isNotBlank() }
            lineas.forEachIndexed { i, linea ->
                val tarde = aro == EquipoAro.ATRASADO && i == lineas.lastIndex
                Text(
                    linea,
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = if (tarde) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (tarde) NxColors.DangerText else NxColors.Muted,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            // Sin nada abierto: folio y hora de lo último que terminó.
            EquipoEstado.ultimaDeTarjeta(user, ahora)?.let { ultima ->
                Text(ultima, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            // El avance de lo que trae entre manos: es dato, no adorno.
            abierta?.progressPct?.let { pct ->
                val v = pct.coerceIn(0.0, 100.0)
                LinearProgressIndicator(
                    progress = { (v / 100.0).toFloat() },
                    modifier = Modifier.padding(top = 4.dp).fillMaxWidth().height(4.dp).clip(NxShapes.Pill),
                    color = if (v >= 100.0) NxColors.Success else NxColors.Brand,
                    trackColor = NxColors.BorderSubtle,
                    drawStopIndicator = {},
                )
            }
            val marcas = EquipoEstado.marcas(user, meId)
            if (marcas.isNotEmpty()) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    marcas.forEach { m -> NxStatusDot(m.texto, color = m.color, fontSize = 12.sp) }
                }
            }
        }
        Box {
            // «Escribir»: su mensaje directo en Chat (sin Chat en la cuenta o siendo uno mismo, no se pinta).
            NxEscribirIcono(personaId = user.id, yoId = meId, nombre = user.nombre)
            if (llamar != null) {
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(
                        text = { Text("Llamar") },
                        leadingIcon = { Icon(Icons.Outlined.Call, contentDescription = null) },
                        onClick = {
                            menu = false
                            abrirContacto(contexto, ContactoRules.Accion(ContactoRules.Tipo.LLAMAR, llamar))
                        },
                    )
                }
            }
        }
    }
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
) {
    var data by remember { mutableStateOf<MyActivitiesResponseDto?>(null) }
    var loading by remember { mutableStateOf(true) }
    var refreshing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var showDone by remember { mutableStateOf(false) }
    // Cifra tocada (filtra a su lista) y búsqueda (lupa): tanda 1 de «funciones que faltan», 20-12-2026.
    var seleccion by rememberSaveable { mutableStateOf<String?>(null) }
    var consulta by rememberSaveable { mutableStateOf("") }
    var buscando by rememberSaveable { mutableStateOf(false) }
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

    LaunchedEffect(reload) {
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
    val urgentes = open.count { CoreActivityRules.isUrgent(it.prioridad) }
    val canReorder = ActividadesUx.puedeReordenar(data?.canReorder == true && open.size > 1, consulta, seleccion)
    val canSelfAssign = data?.canSelfAssign == true && onSelfAssign != null
    val firstName = CoreActivityRules.firstName(user?.nombre)
    val hayAlgo = open.isNotEmpty() || done.isNotEmpty() || seguimiento.isNotEmpty()
    val estado = nxEstadoPantalla(cargando = loading && data == null, error = error, hayDatos = hayAlgo)
    // Regla 7: sin nada que contar, la tira no se pinta; y una cifra elegida que ya no existe (se vació «En seguimiento») se suelta.
    val metricas = ActividadesUx.metricas(open.size, urgentes, done.size, seguimiento.size)
    val seleccionVigente = seleccion?.takeIf { s -> metricas.any { it.clave == s } }
    val secciones = ActividadesUx.seccionesVisibles(seleccionVigente)
    val buscandoAbierto = buscando || consulta.isNotEmpty()
    val hoy = NxReloj.hoyEn(NxFormat.ZONA_MEXICO)
    val abiertasVista = ActividadesPremiumRules.aplicar(ActividadesUx.buscarMias(open, consulta), filtros, hoy)
    val seguimientoVista = ActividadesPremiumRules.aplicar(ActividadesUx.buscarMias(seguimiento, consulta), filtros, hoy)
    val hechasVista = ActividadesPremiumRules.aplicar(ActividadesUx.buscarMias(done, consulta), filtros, hoy)
    // La actividad de ahora (la misma que el Inicio): el reloj corriendo, si no la pausada, si no la empezada, si no la #1.
    val ahoraActividad = InicioRules.actividadActual(open)?.takeIf { p -> abiertasVista.any { it.id == p.id } }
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
    val soltarFiltros = { seleccion = null; consulta = ""; buscando = false; filtros = ActividadesPremiumRules.Filtros() }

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
                top = NxMedidas.MargenLateral,
                bottom = RELLENO_INFERIOR,
            ),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            // Lo primero que se tiene que ver es la actividad, no la bienvenida.
            if (ActividadesUx.muestraAutoasignar(canSelfAssign)) item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    // Sin saludo ni instrucción (capataz 13-12: repetía Inicio). Solo «Tomar actividad» y la lupa.
                    Spacer(Modifier.weight(1f))
                    // Siempre visible: con cola es secundario (el primario es la #1);
                    // con la cola vacía también tiene que estar, aunque haya hechas hoy.
                    TextButton(
                        onClick = { onSelfAssign?.invoke() },
                        modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                    ) {
                        Text(
                            ActividadesUx.TEXTO_AUTOASIGNAR,
                            style = MaterialTheme.typography.labelLarge,
                            color = NxColors.BrandDark,
                        )
                    }
                }
            }

            // Cada cifra abre su lista (tocar la elegida otra vez la suelta).
            if (metricas.isNotEmpty()) {
                item {
                    // Maqueta 21-12: chips como Chat, igual que iOS.
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxChipsCifras(
                        items = metricas,
                        seleccion = seleccionVigente,
                        onSelect = { seleccion = ActividadesUx.alternarSeleccion(seleccionVigente, it) },
                    )
                }
            }

            // A1 «Obra»: el buscador siempre a la vista, con «Filtros» (insignia con los puestos) y «Ruta del día».
            if (hayAlgo) {
                item {
                    ActividadesBuscador(
                        consulta = consulta,
                        onConsulta = { consulta = it },
                        filtros = filtros,
                        onFiltros = { filtrosAbiertos = true },
                        onRuta = if (open.isNotEmpty()) ({ rutaAbierta = true }) else null,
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
                                subtitle = if (consulta.isNotBlank() || !filtros.vacio) "Prueba con otra palabra o suelta el filtro." else "Toca la cifra otra vez para ver todo.",
                                actionLabel = "Ver todo",
                                onAction = soltarFiltros,
                                icon = NxGlyph.APPROVED.icon,
                            )
                        }
                    }
                    // El lugar de cada una es el de la cola completa (no el de la lista filtrada): la #1 sigue siendo la #1.
                    // La actividad de ahora va primero, como protagonista; el resto, en el orden de la cola.
                    val colaMostrada = if (!secciones.porHacer) emptyList() else {
                        ahoraActividad?.let { p -> listOf(p) + abiertasVista.filter { it.id != p.id } } ?: abiertasVista
                    }
                    val enCola = colaMostrada.size - if (ahoraActividad != null) 1 else 0
                    colaMostrada.forEachIndexed { lugarEnVista, a ->
                        // «En cola · 3» separa a la protagonista de lo que sigue, como en iOS.
                        if (enCola > 0 && lugarEnVista == colaMostrada.size - enCola) {
                            item(key = "titulo-cola") {
                                NxSectionTitle(title = ActividadesPremiumRules.tituloCola(enCola), modifier = Modifier.padding(top = 4.dp))
                            }
                        }
                        item(key = "open-${a.id}") {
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
                    }
                    if (secciones.porHacer && !canReorder && open.size > 1 && consulta.isBlank() && seleccionVigente == null) {
                        item(key = "nota-orden") {
                            Text(
                                "El orden sale de la prioridad y la fecha. Si algo no cuadra, avísale a tu encargado.",
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                    }

                    if (secciones.seguimiento && seguimientoVista.isNotEmpty()) {
                        item {
                            NxSectionTitle(
                                title = nxTituloConRecuento("En seguimiento", seguimientoVista.size),
                                subtitle = "Ya las repartiste: aquí ves a quién y cómo va quien las ejecuta.",
                                modifier = Modifier.padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
                            )
                        }
                        items(seguimientoVista, key = { "seg-${it.id}" }) { s ->
                            SeguimientoCard(
                                s = s,
                                onOpenHistory = { onOpenActivity(s.id, "historial") },
                                onReprogramado = { reload++ },
                            )
                        }
                    }

                    if (secciones.hechasHoy && hechasVista.isNotEmpty()) {
                        // Con la cifra «Hechas hoy» elegida la lista llega abierta; sin ella, se abre con «Ver».
                        val hechasAbiertas = showDone || secciones.hechasHoyAbiertas || consulta.isNotBlank()
                        item {
                            NxSectionTitle(
                                title = nxTituloConRecuento("Hechas hoy", hechasVista.size),
                                modifier = Modifier.padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
                                trailing = {
                                    if (!secciones.hechasHoyAbiertas && consulta.isBlank()) {
                                        TextButton(
                                            onClick = { showDone = !showDone },
                                            modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                                        ) {
                                            Text(
                                                if (showDone) "Ocultar" else "Ver",
                                                style = MaterialTheme.typography.labelLarge,
                                                color = NxColors.BrandDark,
                                            )
                                        }
                                    }
                                },
                            )
                        }
                        if (hechasAbiertas) {
                            item {
                                NxCard(contentPadding = PaddingValues(0.dp)) {
                                    hechasVista.forEachIndexed { i, a ->
                                        if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .heightIn(min = NxMedidas.Tactil)
                                                .clickable { onOpenActivity(a.id, null) }
                                                .padding(horizontal = 16.dp, vertical = 12.dp),
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            NxIconText(
                                                text = a.titulo.orEmpty(),
                                                icon = NxGlyph.DONE.icon,
                                                fontSize = 15.sp,
                                                color = NxColors.Slate,
                                                iconTint = NxColors.SuccessText,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f),
                                            )
                                            Text(
                                                a.fechaFinalizacion?.let { CoreActivityRules.formatClock(it) }
                                                    ?: CoreActivityRules.estatusUi(a.estatus).label,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = NxColors.Muted,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // «Anteriores»: al final y también con la cola vacía (justo entonces se busca lo de antes). Con una cifra de «Por atender» o
            // «En seguimiento» elegida, o con una búsqueda, no estorba.
            if ((estado == NxEstadoPantalla.CONTENIDO || estado == NxEstadoPantalla.VACIO) && secciones.hechasHoy && consulta.isBlank()) {
                item(key = "solicitudes-companeros") {
                    SolicitudesCompanerosBloque(refreshKey = reload, onOpenActivity = { id -> onOpenActivity(id, null) }, onCambio = { reload++ })
                }
                seccionAnteriores(anteriores, onOpen = { id -> onOpenActivity(id, null) })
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

/**
 * Una actividad de la cola, en TRES líneas (Ola 2 de UI/UX de teléfono, 19-12-2026, punto 3: la tarjeta tenía siete bloques y un botón
 * en cada una):
 *  1. el título;
 *  2. tipo · lugar · cuándo («Tarea · Clínica Santa Elena · vie 4 dic · 09:00»);
 *  3. el estado (una señal, con su punto de color; si es urgente, «Urgente») y quién la mandó.
 * El botón con el siguiente paso es solo de la primera (la de ahora); las demás se abren con un toque en la fila y se reordenan con el
 * control de la derecha. Ya no hay chip de estado aparte (repetía lo de la tercera línea) ni «Ahora» sobre el título: la primera lo dice
 * con su círculo verde y su botón. El folio, las indicaciones y el «por qué va aquí» viven en el detalle.
 */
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
    val first = index == 0
    val estatus = CoreActivityRules.estatusUi(a.estatus)
    val luz = ActivitySemaforo.luz(a.semaforo)
    val urgente = CoreActivityRules.isUrgent(a.prioridad)
    // UNA señal de estado: lo que pide acción manda sobre el estatus.
    val (estado, tono) = when {
        a.porRepartir == true -> "Te toca repartirla" to NxTone.Warning
        luz != null && luz.clave != ActivitySemaforo.VERDE -> luz.etiqueta to ActividadesUx.tonoDe(ActividadesUx.colorSemaforo(a.semaforo))
        else -> estatus.label to ActividadesUx.tonoDeEstatus(estatus)
    }
    val quien = when {
        a.autoAsignada == true -> "Auto-asignada"
        else -> ActivitySemaforo.asignadaPorTexto(a.quienAsigno?.nombre)
    }
    // Varios días: «Día 3 de 10 · termina vie 25 sep» en vez de la hora del primer día.
    val cuandoLargo = CoreActivityRules.formatWhen(a.fechaInicio ?: a.fechaMaxima)
    // De hoy basta la hora («hoy 09:00»): deja sitio al lugar en una línea y la hora nunca queda cortada.
    val hoyPrefijo = remember { CoreActivityRules.formatWhen(NxReloj.ahora().toString())?.substringBefore(" · ") }
    val cuandoCorto = if (cuandoLargo != null && hoyPrefijo != null && cuandoLargo.startsWith("$hoyPrefijo · ")) "hoy " + cuandoLargo.substringAfter(" · ") else cuandoLargo
    val cuando = ActivityPeriodo.cuandoTexto(a.periodo, cuandoCorto) ?: "Sin fecha"
    val lugar = (a.cliente ?: a.proyecto)?.takeIf { it.isNotBlank() }
    // La hora antes que el lugar: si la línea no cabe, se recorta el lugar y no la hora.
    val tipoLugarHora = listOfNotNull(CoreActivityRules.kindLabel(a.coreKind, a.ticketTypeCustom), cuando, lugar).joinToString(" · ")
    val titulo = a.titulo.orEmpty()
    // Una sola acción principal: la de la primera. (Una por repartir pide su propia acción aunque no sea la primera.)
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
            control = if (canReorder && total > 1) ({
                ControlDeOrden(
                    lugar = index + 1,
                    total = total,
                    onSubir = if (index > 0) ({ onMove(index, index - 1) }) else null,
                    onBajar = if (index < total - 1) ({ onMove(index, index + 1) }) else null,
                    onPrimero = if (index > 1) ({ onMove(index, 0) }) else null,
                )
            }) else null,
        )
        return
    }
    NxCard(
        onClick = { onOpen(null) },
        // Sin filo gris (relieve sutil del sistema); solo la recién movida lleva el filo verde.
        borderColor = if (highlighted) NxColors.Brand else Color.Unspecified,
        contentPadding = PaddingValues(start = 16.dp, end = 4.dp, top = 12.dp, bottom = 12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            // Maqueta 21-12 (igual que iOS): el dibujo de su vertiente con su lugar real en una placa chica.
            Box {
                mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(ActividadesPremiumRules.dibujo(a), lado = 44.dp)
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .offset(x = 5.dp, y = 5.dp)
                        .size(18.dp)
                        .clip(CircleShape)
                        .background(if (first) NxColors.Brand else NxTheme.colors.card)
                        .border(1.dp, NxTheme.colors.borderSubtle, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        "${index + 1}",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (first) Color.White else NxTheme.colors.fg2,
                    )
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(tipoLugarHora, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(tono.punto()))
                    Text(
                        buildAnnotatedString {
                            withStyle(SpanStyle(color = tono.texto(), fontWeight = FontWeight.SemiBold)) { append(estado) }
                            if (urgente) withStyle(SpanStyle(color = NxColors.DangerText, fontWeight = FontWeight.SemiBold)) { append(" · Urgente") }
                            quien?.let { append(" · $it") }
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            // «Cómo llegar» a un toque desde la lista (antes el cliente era solo texto): abre el mapa con el cliente o el proyecto.
            val llegar = remember(lugar) { ContactoRules.comoLlegar(null, null, null, lugar) }
            if (llegar != null && lugar != null) {
                val contexto = LocalContext.current
                androidx.compose.material3.IconButton(
                    onClick = { abrirContacto(contexto, ContactoRules.Accion(ContactoRules.Tipo.MAPA, llegar)) },
                    modifier = Modifier.size(NxMedidas.Tactil).semantics { contentDescription = "Cómo llegar a $lugar" },
                ) {
                    Icon(Icons.Outlined.Navigation, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(22.dp))
                }
            }
            if (canReorder && total > 1) {
                ControlDeOrden(
                    lugar = index + 1,
                    total = total,
                    onSubir = if (index > 0) ({ onMove(index, index - 1) }) else null,
                    onBajar = if (index < total - 1) ({ onMove(index, index + 1) }) else null,
                    onPrimero = if (index > 1) ({ onMove(index, 0) }) else null,
                )
            } else {
                Spacer(Modifier.width(12.dp))
            }
        }
        if (first) {
            Box(Modifier.padding(end = 12.dp, top = 12.dp)) {
                NxPrimaryButton(text = accion.label, onClick = alPulsar, loading = iniciando)
            }
        } else if (accion.kind == ActividadesUx.PrimaryKind.REPARTIR) {
            Row(Modifier.fillMaxWidth().padding(end = 8.dp), horizontalArrangement = Arrangement.End) {
                NxTextButton(text = accion.label, onClick = alPulsar, enabled = !iniciando)
            }
        }
        iniciarError?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText, modifier = Modifier.padding(top = 4.dp, end = 12.dp))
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
