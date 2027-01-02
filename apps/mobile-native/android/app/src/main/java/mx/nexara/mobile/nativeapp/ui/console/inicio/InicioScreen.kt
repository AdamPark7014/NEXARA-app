package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.LocationOn
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBellButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import androidx.compose.ui.platform.LocalDensity
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Login
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.ui.semantics.Role
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.nxDesvaneceArriba
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import java.time.LocalDate
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.access.ClientSectors
import mx.nexara.mobile.nativeapp.access.CoreKeys
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionRevision
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.FestivoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.offline.ChecadaEnCola
import mx.nexara.mobile.nativeapp.ui.common.ImageDataUrl
import mx.nexara.mobile.nativeapp.ui.common.NotificationHealthBanner
import mx.nexara.mobile.nativeapp.ui.common.rememberCameraCapture
import mx.nexara.mobile.nativeapp.ui.common.rememberProblemaDeAvisos
import mx.nexara.mobile.nativeapp.ui.console.CoreMenu
import mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules
import mx.nexara.mobile.nativeapp.ui.console.cifrasDeInicio
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.DecisionesRules
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesTiraDeCifras
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesUx
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.EvidenciaApertura
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.activities.NxChip
import mx.nexara.mobile.nativeapp.ui.console.activities.PausarPropiaDialog
import mx.nexara.mobile.nativeapp.ui.console.activities.SesionActividadRules
import mx.nexara.mobile.nativeapp.ui.console.activities.categoryColor
import mx.nexara.mobile.nativeapp.ui.console.screens.AsistenciaEquipoListas
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendancePersona
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendanceUiState
import mx.nexara.mobile.nativeapp.ui.console.screens.ChecadaRechazadaDialog
import mx.nexara.mobile.nativeapp.ui.console.screens.ConsoleAttendanceViewModel
import mx.nexara.mobile.nativeapp.ui.console.screens.fmtHoraCorta
import mx.nexara.mobile.nativeapp.ui.console.screens.transcurridoMs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPalette
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTapaLaHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFlotante
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Inicio (rediseño v2, `.ai/ui-maquetas/movil-inicio.html`): la primera pestaña.
 *
 * De arriba abajo: saludo con la fecha y la campana; la tarjeta de jornada con
 * el botón grande de checar; el único aviso que importa hoy; la actividad de
 * «ahora» con su acción principal; y las siguientes del día. Todo sale de lo
 * que la app ya consulta: `me/activities`, `attendance/current` e
 * `attendance/history`. Lee el tema ([NxTheme]) para que el modo oscuro funcione.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InicioScreen(
    vm: InicioViewModel,
    unreadCount: Int,
    onOpenNotifications: () -> Unit,
    onOpenActivity: (Long, String?) -> Unit,
    onOpenActividades: () -> Unit,
    onOpenAsistencia: () -> Unit,
    onOpenComidas: () -> Unit,
    /** Dirección general: a dónde lleva cada renglón de su tablero (null = el rol no lo abre). */
    onOpenAprobaciones: (() -> Unit)? = null,
    onOpenIncidencia: ((Long) -> Unit)? = null,
    onOpenPagos: (() -> Unit)? = null,
    onOpenDesempeno: (() -> Unit)? = null,
    onOpenPersona: (Long) -> Unit = {},
    /** Dirección v2: módulos que el rol abre (para los accesos rápidos) y a dónde lleva cada uno. */
    extras: List<mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule> = emptyList(),
    onAbrirAcceso: (InicioV2Rules.Acceso) -> Unit = {},
    /** «Asignar con IA y por voz»: null si la API no se lo permite a esta cuenta. */
    onAsignarConIa: (() -> Unit)? = null,
    /** La foto del saludo abre «Mi perfil». */
    onOpenPerfil: (() -> Unit)? = null,
    /** «Registrar regreso» de la unidad que sigue fuera: abre Vehículos directo en el checklist de regreso; null = el rol no abre Vehículos. */
    onRegistrarRegreso: (() -> Unit)? = null,
    /** En tableta y pantalla grande las áreas ya van arriba del «Resumen»: ahí no se repiten. */
    conVertientes: Boolean = true,
    /** En tableta y pantalla grande el logo, la campana y la foto ya van en la barra: aquí queda solo el saludo. */
    soloSaludo: Boolean = false,
    /** Junto a los módulos en tableta acostada: el saludo y la fecha ya están al lado. */
    sinCabecera: Boolean = false,
    /** Una de las tres áreas de arriba (Proyectos, Servicios, Operativo). */
    onAbrirVertiente: (ModulosRules.CuadroVertiente) -> Unit = {},
    /** «Te toca» y «¿Qué sigue?»: abre el módulo de lo que la persona debe. */
    onAbrirModulo: (mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule) -> Unit = {},
    /** «Te toca decidir»: «Revisar» una cotización; null = el rol no abre Cotizaciones y el botón no sale. */
    onOpenCotizacion: ((Long) -> Unit)? = null,
) {
    val context = LocalContext.current
    val c = NxTheme.colors
    val revision by SessionRevision.valor.collectAsState()
    val user = remember(revision) { AuthRepository(context).loadSession() }
    val state by vm.state.collectAsState()
    val tieneAsistencia = remember(user) { CoreMenu.canOpen(user, CoreKeys.ATTENDANCE) }
    val attendanceVm: ConsoleAttendanceViewModel? = if (tieneAsistencia) viewModel() else null
    val attendance = attendanceVm?.state?.collectAsState()?.value
    var pausandoId by remember { mutableStateOf<Long?>(null) }
    val hoy = remember { NxReloj.hoy() }
    val problemaAvisos = rememberProblemaDeAvisos()
    // Dirección administra el material, no lo pide: el servidor se lo rechaza.
    val puedePedirMaterial = remember(user, extras) {
        mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule.HERRAMIENTAS in extras &&
            !mx.nexara.mobile.nativeapp.ui.console.PorRol.direccionQueConsulta(user)
    }
    val decidirVm: TeTocaDecidirViewModel = viewModel()
    val decidir by decidirVm.state.collectAsState()
    // «Asistencia de hoy»: quien lleva gente y no es dirección (su tablero ya la trae) ve cómo va su equipo, con las cifras del módulo.
    val conAsistenciaDelEquipo = attendanceVm?.viewMode?.canManageTeam == true && !state.esDireccion
    val genteLeida = remember(attendance?.personas, user?.id) { attendance?.personas.orEmpty().filter { it.userId != user?.id } }
    // Un fallo de lectura deja las últimas cifras de ese día, igual que la jornada propia: con mala señal no se queda en blanco.
    val genteSabida = remember(user?.id, attendance?.fecha) { mutableStateOf(emptyList<AttendancePersona>()) }
    LaunchedEffect(genteLeida) { if (genteLeida.isNotEmpty()) genteSabida.value = genteLeida }
    val genteDeHoy = if (genteLeida.isEmpty() && attendance?.error != null) genteSabida.value else genteLeida
    val asistenciaDeHoy: @Composable () -> Unit = {
        AsistenciaDeHoy(equipo = genteDeHoy) { clave ->
            AsistenciaEquipoListas.filtroPedido = clave
            onOpenAsistencia()
        }
    }

    // Las tres áreas bajo el saludo, igual que iOS y la web. Sin Clientes: ya no es un módulo del menú (13-12).
    val areas = remember(extras, conVertientes, user?.email) {
        if (!conVertientes) emptyList()
        else InicioVertientesRules.cuadros(
            ModulosRules.vertientes(ModulosRules.visibles(extras, tieneClientes = false)),
            comercialPrimero = ClientSectors.soloComercial(user?.email),
        )
    }
    var recargaDeAreas by remember { mutableIntStateOf(0) }
    val cifrasDeAreas = cifrasDeInicio(remember(areas) { areas.map { it.vertiente }.toSet() }, conDecidir = false, recarga = recargaDeAreas)

    // Al volver a la app se relee todo, sin esperar al siguiente tic.
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, attendanceVm, decidirVm) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                vm.load(initial = false)
                attendanceVm?.refresh(initial = false)
                decidirVm.refrescar()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val actual = state.actual
    val siguientes = state.siguientes
    val puedeFacturar = remember(context) { mx.nexara.mobile.nativeapp.ui.console.PorRol.puedeFacturar(AuthRepository(context).loadSession()) }
    // null: la API no mide a esta persona.
    val conLugar = MiLugarRules.lectura(state.miLugar)?.conLugar
    val tuLugar: @Composable () -> Unit = {
        TuLugarTarjeta(lugar = state.miLugar, periodo = state.periodoLugar, onPeriodo = vm::cambiarPeriodoLugar, onAbrir = onOpenDesempeno)
    }
    val aviso = remember(state.open, user?.id, state.esDireccion) {
        if (state.esDireccion) InicioRules.avisoDeDireccion(state.open, user?.id) else InicioRules.aviso(state.open, user?.id)
    }
    // El tablero de dirección ya trae las firmas del flujo y las evidencias, con su hoja: ahí no se repiten.
    val conTablero = state.esDireccion && state.ceo != null && state.error == null &&
        FestivoRules.estado(state.festivos, CoreActivityKinds.todayInMexico()) != FestivoRules.Estado.DESCANSA
    val sinDecidir = if (conTablero) DECIDE_EL_TABLERO else emptySet()
    val teTocaDecidir: @Composable () -> Unit = {
        TeTocaDecidirSeccion(
            vm = decidirVm,
            sin = sinDecidir,
            abre = abreAlDecidir(cotizacion = onOpenCotizacion != null, firmas = onOpenAprobaciones != null),
            onRevisar = { revisarDecision(it, onOpenActivity, onOpenCotizacion, onOpenAprobaciones, onOpenIncidencia) },
            onDecidida = { vm.load(initial = false) },
        )
    }
    val porDecidir = DecisionesRules.cuantas(decidir.grupos, sinDecidir)
    val hayQueDecidir = porDecidir > 0 || decidir.aviso != null || decidir.error != null || decidir.sinLeer

    NxPullToRefreshBox(
        isRefreshing = state.isRefreshing || attendance?.isRefreshing == true,
        onRefresh = {
            vm.load(initial = false)
            attendanceVm?.refresh(initial = false)
            decidirVm.refrescar()
            recargaDeAreas++
        },
        // Fase 0 del Inicio premium: el fondo de página con dos luces suaves arriba (en vez del gris liso).
        modifier = Modifier.fillMaxSize().nxFondoProfundo(),
    ) {
        val lista = androidx.compose.foundation.lazy.rememberLazyListState()
        LazyColumn(
            state = lista,
            modifier = Modifier.fillMaxSize().nxDesvaneceArriba(lista, androidx.compose.foundation.layout.WindowInsets.statusBars.asPaddingValues().calculateTopPadding()),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            if (sinCabecera) item(key = "header") { Spacer(Modifier.height(4.dp)) } else item(key = "header") {
                InicioHeader(
                    titulo = user?.nombre?.let { "Hola, ${CoreActivityRules.firstName(it)}" } ?: if (state.esDireccion) "Tu equipo hoy" else "Mi día",
                    fecha = InicioRules.fechaLarga(hoy),
                    unreadCount = unreadCount,
                    onOpenNotifications = onOpenNotifications,
                    nombre = user?.nombre,
                    fotoUrl = user?.avatarUrl,
                    onAvatar = onOpenPerfil,
                    soloSaludo = soloSaludo,
                )
            }

            // Maqueta v4: en dirección las áreas van arriba; los demás abren con lo suyo y las llevan al final.
            if (areas.isNotEmpty() && state.esDireccion) {
                item(key = "areas") {
                    InicioVertientes(
                        cuadros = areas,
                        cifras = { v -> InicioCifrasRules.cifrasDe(v, cifrasDeAreas.proyectos, cifrasDeAreas.servicios, cifrasDeAreas.operativo, cifrasDeAreas.resumen) },
                        onAbrir = onAbrirVertiente,
                    )
                }
            }

            problemaAvisos.actual?.let { p ->
                item(key = "avisos-telefono") {
                    NotificationHealthBanner(problema = p, onOcultar = problemaAvisos::ocultar)
                }
            }

            // Festivo (mockup aprobado el 29-10): si descansa, la banda sustituye a la jornada (ese
            // día no se checa); si le toca, la tarjeta del horario lleva el botón de entrada.
            val festivo = FestivoRules.estado(state.festivos, CoreActivityKinds.todayInMexico())
            val festivos = state.festivos
            val puedeChecar = attendanceVm != null && attendance != null && attendanceVm.viewMode.canRegisterSelf
            // La dirección ya con entrada no ve su propia fila en Inicio (se checa y se termina en Asistencia): el Inicio es del equipo.
            // Sin entrada sigue saliendo para poder registrarla. Igual que iOS.
            val direccionYaEntro = state.esDireccion &&
                (attendance?.current?.isOpen == true || attendance?.misChecadas.orEmpty().any { it.type.equals("entrada", true) })
            // «Tu meta de hoy»: cuántas de hoy van terminadas; solo si hoy hay algo que medir.
            val deHoy = state.open.filter { InicioRules.esDeHoy(it, java.time.LocalDate.now(java.time.ZoneId.of("America/Mexico_City"))) }
            val totalHoy = state.hechasHoy + deHoy.size
            // La ya entregada cuenta como hecha: solo falta que su jefe la revise (igual que Desempeño).
            val meta = (state.hechasHoy + deHoy.count(InicioRules::yaEnviada) to totalHoy).takeIf { state.tieneActividades && !state.esDireccion && !state.isLoading && totalHoy > 0 }
            val conEntrada = attendance?.current?.isOpen == true || attendance?.misChecadas.orEmpty().any { it.type.equals("entrada", true) }
            val jornadaHero: (@Composable () -> Unit)? =
                if (puedeChecar && attendanceVm != null && attendance != null) {
                    {
                        JornadaHero(
                            vm = attendanceVm,
                            state = attendance,
                            compacta = true,
                            meta = meta,
                            onComida = onOpenComidas,
                            onVerJornada = onOpenAsistencia,
                            onTerminarActividad = { id ->
                                EvidenciaApertura.pedirCamara(id)
                                onOpenActivity(id, ActividadesUx.TAB_EVIDENCIAS)
                            },
                            festivo = festivos?.festivoHoy?.takeIf { festivo == FestivoRules.Estado.LABORA },
                        )
                    }
                } else {
                    null
                }
            if (festivo == FestivoRules.Estado.DESCANSA && festivos != null) {
                item(key = "festivo") { FestivoDescansaContenido(festivos) }
            } else if (puedeChecar && attendanceVm != null && attendance != null) {
                // Sin entrada, registrarla es lo primero; ya en jornada baja a «Tu día».
                // Recién abierta la app todavía no se sabe si ya entró: ni «Registrar entrada» ni «Sin entrada».
                if (attendance.isLoading && !conEntrada) {
                    item(key = "jornada-cargando") { NxSkeletonList(itemCount = 1, itemHeight = 72.dp) }
                } else if (!direccionYaEntro && !conEntrada) {
                    item(key = "jornada") { jornadaHero?.invoke() }
                }
            } else if (festivo == FestivoRules.Estado.LABORA) {
                // Quien no checa solo necesita saberlo si le pusieron horario: «te toca tu jornada completa» no le dice nada.
                festivos?.festivoHoy?.takeIf { FestivoRules.cifras(it).isNotEmpty() }?.let { f -> item(key = "festivo") { FestivoLaboraTarjeta(f, onEntrada = null) } }
            }

            // Quien no checa (Recursos Humanos) abre con la asistencia de su gente, donde los demás llevan su jornada; quien también checa
            // la lleva junto al mapa de su equipo. En un día de descanso no se checa: no sale.
            val equipoArriba = conAsistenciaDelEquipo && festivo != FestivoRules.Estado.DESCANSA && (!puedeChecar || !state.tieneActividades)
            if (equipoArriba) {
                if (genteDeHoy.isNotEmpty()) {
                    item(key = "asistencia-de-hoy") { asistenciaDeHoy() }
                } else if ((attendance?.isLoading == true || attendance?.isRefreshing == true) && attendance?.miDiaLeido != attendance?.fecha) {
                    // Solo antes de la primera lectura: quien no tiene a nadie a cargo no ve un hueco cada vez que vuelve a la app.
                    item(key = "asistencia-de-hoy") { NxSkeletonList(itemCount = 1, itemHeight = 92.dp) }
                }
            }

            // Dirección lo lleva en su tablero y los demás bajo «Ahora»; en un día de descanso va aquí para todos: quien pidió el dinero o el
            // permiso espera igual.
            val decidirArriba = hayQueDecidir && !conTablero && (festivo == FestivoRules.Estado.DESCANSA || state.esDireccion || !state.tieneActividades)
            if (decidirArriba) {
                item(key = "te-toca-decidir") { teTocaDecidir() }
            }

            // En un día de descanso no se checa (el servidor rechaza la entrada): no se ofrece «Iniciar»
            // ni el aviso de la actividad que sigue; la banda del festivo es todo lo de hoy (igual que iOS).
            aviso?.takeIf { festivo != FestivoRules.Estado.DESCANSA }?.let { a ->
                item(key = "aviso") {
                    AvisoCard(aviso = a, onClick = { a.activityId?.let { onOpenActivity(it, null) } })
                }
            }

            if (festivo == FestivoRules.Estado.DESCANSA && festivos != null) {
                // Descanso: nada más bajo la banda del festivo.
            } else if (state.esDireccion) {
                val ceo = state.ceo
                when {
                    ceo == null && state.isLoading -> item(key = "ceo-cargando") {
                        mx.nexara.mobile.nativeapp.ui.enterprise.NxEsqueletoInicio(filas = 4, bloqueAlto = 120.dp, dosBloques = true)
                    }
                    ceo == null || state.error != null -> item(key = "equipo") {
                        state.error?.let { NxRefreshErrorBanner(message = it, onRetry = { vm.load(initial = false) }) }
                        Spacer(Modifier.height(8.dp))
                        EquipoCard(onVerEquipo = if (state.tieneActividades) onOpenActividades else null)
                    }
                    else -> item(key = "ceo") {
                        // Canvas «App · Inicio CEO» (29-10): lo que ve en la web, con los mismos endpoints.
                        InicioCeoContenido(
                            // Un gasto que ya sale con sus botones no se repite como firma del flujo.
                            ceo = ceo.copy(aprobaciones = ceo.aprobaciones?.let { DecisionesRules.sinRepetir(it, decidir.grupos) }),
                            onPizarra = onOpenActividades,
                            onPendiente = { clave ->
                                when (clave) {
                                    InicioCeoRules.CLAVE_APROBACIONES -> (onOpenAprobaciones ?: onOpenActividades)()
                                    InicioCeoRules.CLAVE_PAGOS -> (onOpenPagos ?: onOpenActividades)()
                                    else -> onOpenActividades()
                                }
                            },
                            onDesempeno = onOpenDesempeno,
                            onPersona = onOpenPersona,
                            onAsignarConIa = onAsignarConIa,
                            onDecidida = { vm.load(initial = false) },
                            miId = state.miId,
                            teTocaDecidir = teTocaDecidir.takeIf { hayQueDecidir },
                        )
                    }
                }
            } else if (state.tieneActividades) {
                // Maqueta v4: primero lo de ahora; luego lo que decide, los accesos rápidos, su lugar, el mapa, su día y lo que sigue.
                // El mapa solo con coordenadas del lugar de ESTA actividad (el detalle trae `destino`).
                val destinoAhora = state.destinoAhora?.takeIf { it.actividadId == actual?.id }?.punto
                // Lo que ya debe (la evidencia de su equipo, la unidad por recoger) va junto a lo que decide, no hasta el final.
                val loSuyo: @Composable () -> Unit = {
                    if (!state.isLoading && !state.esDireccion) {
                        QueSigueSection(
                            onOpenActivity = { onOpenActivity(it, null) },
                            onOpenActividades = onOpenActividades,
                            // Con el reloj andando solo queda lo que ya debe: al iniciar desaparecía el viático por comprobar.
                            hayAgenda = state.siguientes.isNotEmpty() || state.open.any { it.enCurso == true },
                            actualId = actual?.id,
                            onAbrirModulo = onAbrirModulo,
                            modulos = extras,
                            soloLoSuyo = true,
                            recarga = porDecidir,
                        )
                    }
                }
                when {
                    state.isLoading -> item(key = "cargando") {
                        mx.nexara.mobile.nativeapp.ui.enterprise.NxEsqueletoInicio(filas = 3, bloqueAlto = 200.dp)
                    }
                    state.error != null && state.open.isEmpty() -> item(key = "error") {
                        NxRefreshErrorBanner(message = state.error, onRetry = { vm.load(initial = false) })
                    }
                    // Con algo por decidir no está «al día»: esa lista ocupa el lugar (decía «Todo al día» sobre 3 por aprobar).
                    // Lo que ya debe (recoger la unidad, comprobar el viático) va primero: antes decía «Sin actividades» y eso quedaba abajo.
                    // Todavía no se sabe si algo espera: no se afirma que no hay nada.
                    actual == null && !hayQueDecidir && !decidir.leido -> item(key = "cargando-decidir") {
                        NxSkeletonList(itemCount = 1, itemHeight = 76.dp)
                    }
                    actual == null -> if (!hayQueDecidir) item(key = "vacio") {
                        var debeAlgo by androidx.compose.runtime.saveable.rememberSaveable { mutableStateOf(false) }
                        // Lo que pidió y sigue sin autorizar va debajo de «Sin actividades», no en su lugar.
                        var espera by remember { mutableStateOf<mx.nexara.mobile.nativeapp.data.api.EnEsperaDto?>(null) }
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            QueSigueSection(
                                onOpenActivity = { onOpenActivity(it, null) },
                                onOpenActividades = onOpenActividades,
                                onAbrirModulo = onAbrirModulo,
                                modulos = extras,
                                soloLoSuyo = true,
                                recarga = porDecidir,
                                onHay = { debeAlgo = it },
                                onEspera = { espera = it },
                            )
                            if (!debeAlgo) TodoAlDiaCard(hechasHoy = state.hechasHoy, onVerTodas = onOpenActividades)
                            espera?.let { EnEsperaFila(it, extras, onAbrirModulo) }
                        }
                    }
                    else -> {
                        item(key = "ahora-${actual.id}") {
                            Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
                            AhoraTarjeta(
                                a = actual,
                                accionEnCurso = state.accionEnCurso == actual.id,
                                accionError = state.accionError,
                                onPrimary = { accion ->
                                    if (accion.abreCamara) EvidenciaApertura.pedirCamara(actual.id)
                                    when (accion.kind) {
                                        InicioRules.AccionKind.REANUDAR -> vm.reanudar(actual.id) {}
                                        InicioRules.AccionKind.INICIAR ->
                                            if (accion.marcaInicio) {
                                                vm.iniciar(actual.id) { onOpenActivity(actual.id, accion.tab) }
                                            } else {
                                                onOpenActivity(actual.id, accion.tab)
                                            }
                                        else -> onOpenActivity(actual.id, accion.tab)
                                    }
                                },
                                onDetalle = { onOpenActivity(actual.id, null) },
                                onPausar = { pausandoId = actual.id },
                                onTerminar = { onOpenActivity(actual.id, ActividadesUx.TAB_EVIDENCIAS) },
                                vehiculo = state.vehiculoFuera?.takeIf { onRegistrarRegreso != null && InicioRules.regresoDeVehiculo(actual, it) }?.let { InicioRules.unidadTexto(it) },
                                onRegresoVehiculo = onRegistrarRegreso,
                                destino = destinoAhora,
                            )
                            // Dentro del mismo renglón: si no debe nada, no queda el hueco.
                            if (!hayQueDecidir) loSuyo()
                            }
                        }
                        if (state.error != null) {
                            item(key = "error-suave") {
                                NxRefreshErrorBanner(message = state.error, onRetry = { vm.load(initial = false) })
                            }
                        }
                    }
                }
                if (hayQueDecidir) {
                    item(key = if (decidirArriba) "lo-suyo" else "te-toca-decidir") {
                        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
                            if (!decidirArriba) teTocaDecidir()
                            loSuyo()
                        }
                    }
                }
                if (!state.isLoading) {
                    // A la vista sin bajar (Adam, 20-12-2026: «también debería tener accesos rápidos»).
                    item(key = "accesos") { AccesosRapidos(extras = extras, onAbrir = onAbrirAcceso, puedePedirMaterial = puedePedirMaterial, puedeFacturar = puedeFacturar, puesto = mx.nexara.mobile.nativeapp.ui.console.PorRol.puestoDeAccesos(user)) }
                    // «Tu lugar»: solo si la API dice que se mide a esta persona (si no, ni espacio). Sin lugar todavía, va después de «Tu día».
                    if (conLugar == true) item(key = "tu-lugar") { tuLugar() }
                    if (destinoAhora != null && actual != null) {
                        item(key = "a-donde-vas") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                NxSectionTitle("A dónde vas")
                                MapaAhora(destino = destinoAhora, posicion = state.posicionPropia, lugar = InicioRules.lugar(actual))
                            }
                        }
                    }
                }
                // El mapa del equipo solo lo contesta la API a quien lleva gente: va en el mismo renglón que «Tu día» para que, sin mapa, no
                // quede el hueco.
                item(key = "mapa-y-dia") {
                    Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
                        // Quien también checa lleva la asistencia de su gente junto al mapa de su equipo.
                        if (conAsistenciaDelEquipo && !equipoArriba && festivo != FestivoRules.Estado.DESCANSA) asistenciaDeHoy()
                        InicioMapaDelEquipo(miId = state.miId, alcance = if (state.esExterna) "todos" else "tu equipo", onAbrir = onOpenActividades, onPersona = onOpenPersona)
                        // La meta y la jornada en la misma lista.
                        if ((jornadaHero != null && conEntrada) || meta != null) {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                NxSectionTitle("Tu día")
                                if (jornadaHero != null && conEntrada) {
                                    jornadaHero()
                                } else if (meta != null) {
                                    NxGrupo(vidrio = true) { MetaDeHoyFila(hechas = meta.first, total = meta.second) }
                                }
                            }
                        }
                    }
                }
                if (!state.isLoading) {
                    if (conLugar == false) item(key = "tu-lugar") { tuLugar() }
                    if (actual != null && siguientes.isNotEmpty()) {
                        item(key = "despues") {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                SectionTitle("Siguen hoy", action = "Ver todas", onAction = onOpenActividades)
                                SiguientesCard(items = siguientes, onOpen = { onOpenActivity(it.id, null) })
                            }
                        }
                    }
                }
                // Ola 6: lo que puede hacer si no trae nada corriendo, y su lista de pendientes.
                if (!state.isLoading && QueSigueRules.mostrar(state.esDireccion, state.open.any { it.enCurso == true })) {
                    item(key = "que-sigue") {
                        QueSigueSection(
                            onOpenActivity = { onOpenActivity(it, null) },
                            onOpenActividades = onOpenActividades,
                            hayAgenda = siguientes.isNotEmpty(),
                            actualId = actual?.id,
                            onAbrirModulo = onAbrirModulo,
                            modulos = extras,
                            sinLoSuyo = true,
                        )
                    }
                }
            } else if (attendanceVm == null) {
                item(key = "sin-modulos") {
                    TodoAlDiaCard(hechasHoy = 0, onVerTodas = null)
                }
            } else if (jornadaHero != null && conEntrada) {
                item(key = "tu-dia") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSectionTitle("Tu día")
                        jornadaHero()
                    }
                }
            }
            if (areas.isNotEmpty() && !state.esDireccion) {
                item(key = "areas") {
                    InicioVertientes(
                        cuadros = areas,
                        cifras = { v -> InicioCifrasRules.cifrasDe(v, cifrasDeAreas.proyectos, cifrasDeAreas.servicios, cifrasDeAreas.operativo, cifrasDeAreas.resumen) },
                        onAbrir = onAbrirVertiente,
                    )
                }
            }
        }
        NxTapaLaHora()
    }

    pausandoId?.let { id ->
        PausarPropiaDialog(
            activityId = id,
            onDismiss = { pausandoId = null },
            onDone = {
                pausandoId = null
                vm.load(initial = false)
            },
        )
    }
    attendance?.checkInBloqueo?.let { mensaje ->
        ChecadaRechazadaDialog(mensaje = mensaje, onDismiss = { attendanceVm?.clearBloqueo() })
    }
}

/**
 * Cómo va hoy la asistencia del equipo: las cifras del módulo de Asistencia (con entrada, sin entrada, tarde) y, si faltan pocos,
 * quiénes. Tocar una cifra abre la lista del equipo ya filtrada. Sin gente a cargo no sale nada.
 */
@Composable
private fun AsistenciaDeHoy(equipo: List<AttendancePersona>, onAbrir: (String) -> Unit) {
    val cifras = remember(equipo) { AsistenciaEquipoListas.cifrasDeHoy(equipo) }
    if (cifras.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle("Asistencia de hoy")
        ActividadesTiraDeCifras(items = cifras, seleccion = null, onSelect = onAbrir, pie = AsistenciaEquipoListas.quienFalta(equipo))
    }
}

/** Lo que `InicioCeoContenido` ya enseña por su cuenta. */
private val DECIDE_EL_TABLERO = setOf(DecisionesRules.Clave.FIRMAS, DecisionesRules.Clave.EVIDENCIAS)

// ── Cabecera ────────────────────────────────────────────────────────────────

/**
 * La cabecera de Inicio (Fase 0 del Inicio premium): el logo real de NEXARA, la fecha y el saludo, la campana y la cara de quien usa
 * la app ([NxCabeceraMarca]). Es el mismo orden de siempre —campana y persona a la DERECHA, como en las demás pestañas— con la marca a
 * la izquierda; el saludo ya trae su «Hola, …» o «Tu equipo hoy».
 */
@Composable
internal fun InicioHeader(
    fecha: String,
    titulo: String = "Mi día",
    unreadCount: Int,
    onOpenNotifications: () -> Unit,
    /** La cara de la persona a la derecha, junto a la campana (abre «Mi perfil»), como en las demás pestañas. */
    nombre: String? = null,
    fotoUrl: String? = null,
    onAvatar: (() -> Unit)? = null,
    soloSaludo: Boolean = false,
) {
    NxCabeceraMarca(
        saludo = titulo,
        fecha = fecha,
        unreadCount = unreadCount,
        onOpenNotifications = onOpenNotifications,
        nombre = nombre,
        fotoUrl = fotoUrl,
        onAvatar = onAvatar,
        soloSaludo = soloSaludo,
    )
}

@Composable
private fun SectionTitle(title: String, action: String? = null, onAction: (() -> Unit)? = null) {
    val c = NxTheme.colors
    NxSectionTitle(
        title = title,
        modifier = Modifier.padding(top = 6.dp),
        trailing = if (action != null && onAction != null) {
            {
                Text(
                    action,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = c.brandText,
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .clip(NxShapes.Field)
                        .clickable(onClick = onAction)
                        .padding(horizontal = 8.dp)
                        .wrapContentHeight(Alignment.CenterVertically),
                )
            }
        } else {
            null
        },
    )
}

// ── Jornada ─────────────────────────────────────────────────────────────────

/**
 * La misma checada que Asistencias (foto + GPS + diálogo de rechazo), a través
 * de `ConsoleAttendanceViewModel`; aquí solo cambia la presentación: tarjeta
 * teal con la cifra grande y el botón de checar al alcance del pulgar.
 */
@Composable
private fun JornadaHero(
    vm: ConsoleAttendanceViewModel,
    state: AttendanceUiState,
    onComida: () -> Unit,
    onVerJornada: () -> Unit,
    /** «Terminar la actividad» de la hoja de salida. */
    onTerminarActividad: (Long) -> Unit,
    /** Festivo que le toca laborar: su horario arriba y, sin entrada, su botón la sustituye. */
    festivo: FestivoDto? = null,
    /** Con una actividad en pantalla, la jornada baja a una línea (dirección v2). */
    compacta: Boolean = false,
    /** La meta del día (hechas, total), en la misma lista que la jornada. */
    meta: Pair<Int, Int>? = null,
) {
    val context = LocalContext.current
    val c = NxTheme.colors
    var preguntandoSalida by remember { mutableStateOf(false) }
    var pendiente by rememberSaveable { mutableStateOf<String?>(null) }
    val tomarFoto = rememberCameraCapture { foto ->
        val tipo = pendiente ?: return@rememberCameraCapture
        pendiente = null
        val dataUrl = ImageDataUrl.fromCaptured(context, foto)
        if (dataUrl.isNullOrBlank()) {
            vm.fotoIlegible()
            return@rememberCameraCapture
        }
        vm.checkIn(tipo, dataUrl, confirmada = tipo == "salida")
    }

    if (preguntandoSalida) {
        TerminarJornadaHoja(
            vm = vm,
            onTerminarActividad = onTerminarActividad,
            onConfirmar = {
                pendiente = "salida"
                tomarFoto()
            },
            onCerrar = { preguntandoSalida = false },
        )
    }

    val abierta = state.current?.isOpen == true
    val entradas = state.misChecadas.filter { it.type.equals("entrada", true) }
    val salidas = state.misChecadas.filter { it.type.equals("salida", true) }
    val hayEntrada = entradas.isNotEmpty()
    val haySalida = salidas.isNotEmpty()
    val jornada = InicioRules.jornada(abierta, hayEntrada, haySalida)
    val inicioIso = state.current?.lastEntryAt ?: entradas.maxByOrNull { it.timestamp }?.timestamp
    val salidaIso = salidas.maxByOrNull { it.timestamp }?.timestamp

    val contextoJornada = LocalContext.current
    var ahoraMs by remember { mutableLongStateOf(NxReloj.ahoraMs()) }
    val minutosDeshacer = if (abierta) null else TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahoraMs)
    LaunchedEffect(abierta, salidaIso) {
        ahoraMs = NxReloj.ahoraMs()
        while (abierta || TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahoraMs) != null) {
            delay(30_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val trabajadoMs = when (jornada) {
        InicioRules.Jornada.EN_JORNADA -> transcurridoMs(inicioIso, null, ahoraMs)
        InicioRules.Jornada.COMPLETADA -> transcurridoMs(inicioIso, salidaIso, ahoraMs)
        InicioRules.Jornada.SIN_ENTRADA -> 0L
    }
    val estadoTexto = when (jornada) {
        InicioRules.Jornada.EN_JORNADA -> "En jornada · entrada ${fmtHoraCorta(inicioIso)}"
        InicioRules.Jornada.COMPLETADA -> "Jornada completada · ${fmtHoraCorta(inicioIso)} – ${fmtHoraCorta(salidaIso)}"
        InicioRules.Jornada.SIN_ENTRADA -> "Sin entrada registrada"
    }
    val subTexto = when {
        jornada == InicioRules.Jornada.EN_JORNADA && state.gpsActivo -> "GPS activo"
        jornada == InicioRules.Jornada.EN_JORNADA -> "GPS apagado"
        jornada == InicioRules.Jornada.COMPLETADA -> "Entrada y salida registradas hoy"
        else -> "Se toma una foto y tu ubicación al checar"
    }
    // El API contesta 400 a la segunda entrada del día: aquí se apaga antes.
    val siguiente = when {
        state.entradaEnCola -> null
        !hayEntrada && !abierta -> "entrada"
        abierta -> "salida"
        else -> null
    }
    val titulo = when (jornada) {
        InicioRules.Jornada.EN_JORNADA -> "Mi jornada"
        InicioRules.Jornada.COMPLETADA -> "Jornada completada · ${fmtHoraCorta(inicioIso)} – ${fmtHoraCorta(salidaIso)}"
        InicioRules.Jornada.SIN_ENTRADA -> estadoTexto
    }
    val detalle = when (jornada) {
        InicioRules.Jornada.SIN_ENTRADA -> subTexto
        InicioRules.Jornada.EN_JORNADA ->
            "Entraste ${fmtHoraCorta(inicioIso)} · ${InicioRules.horasMinutos(trabajadoMs)}" +
                if (state.gpsActivo) "" else " · GPS apagado"
        else -> "${InicioRules.horasMinutos(trabajadoMs)} trabajados · $subTexto"
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (festivo != null) {
            FestivoLaboraTarjeta(
                f = festivo,
                onEntrada = if (siguiente == "entrada") {
                    {
                        pendiente = "entrada"
                        tomarFoto()
                    }
                } else {
                    null
                },
                loading = state.checkInLoading,
                yaEntro = jornada != InicioRules.Jornada.SIN_ENTRADA,
            )
        }
        if (festivo == null || jornada != InicioRules.Jornada.SIN_ENTRADA) JornadaTarjeta(
            jornada = jornada,
            titulo = titulo,
            detalle = detalle,
            loading = state.checkInLoading,
            entradaHabilitada = siguiente == "entrada",
            enCola = state.entradaEnCola || state.salidaEnCola,
            onEntrada = {
                pendiente = "entrada"
                tomarFoto()
            },
            onSalida = { preguntandoSalida = true },
            onComida = onComida,
            onVerJornada = onVerJornada,
            minutosDeshacer = minutosDeshacer,
            onDeshacer = { vm.deshacerSalida() },
            compacta = compacta,
            filaCompacta = InicioV2Rules.filaJornada(jornada == InicioRules.Jornada.EN_JORNADA, fmtHoraCorta(inicioIso), fmtHoraCorta(salidaIso), state.gpsActivo),
            alertaCompacta = jornada == InicioRules.Jornada.EN_JORNADA && !state.gpsActivo,
            meta = meta,
            onActivarUbicacion = { if (!vm.activarGpsManual()) mx.nexara.mobile.nativeapp.ui.common.abrirAjustesDeLaApp(contextoJornada) },
            trabajadoCompacto = InicioRules.tiempoCorrido(trabajadoMs / 1000L),
        )
        state.checkInMessage?.takeIf { it.isNotBlank() }?.let { msg ->
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    if (state.checkInError) Icons.Outlined.ErrorOutline else Icons.Outlined.TaskAlt,
                    contentDescription = null,
                    tint = if (state.checkInError) c.danger else c.success,
                    modifier = Modifier.size(16.dp),
                )
                Text(msg, fontSize = 13.sp, color = if (state.checkInError) c.danger else c.fg2, modifier = Modifier.weight(1f))
            }
        }
    }
}

/**
 * Tarjeta blanca compacta de la jornada (canvas «Mi día»): el estado y su único botón, y la
 * fila de comida mientras la jornada está abierta. Sin estado propio, para la pantalla y para
 * las capturas en la JVM (`CapturasMiDiaTest`).
 */
@Composable
internal fun JornadaTarjeta(
    jornada: InicioRules.Jornada,
    titulo: String,
    detalle: String,
    loading: Boolean,
    entradaHabilitada: Boolean,
    onEntrada: () -> Unit,
    onSalida: () -> Unit,
    onComida: () -> Unit,
    onVerJornada: () -> Unit,
    /** La checada de hoy espera señal en el teléfono: el botón lo dice y no se ofrece otra. */
    enCola: Boolean = false,
    /** Minutos que le quedan para deshacer su salida; null si ya no se puede. */
    minutosDeshacer: Int? = null,
    onDeshacer: () -> Unit = {},
    /** «Tu día»: la meta y la jornada como filas («En jornada desde 08:52») y sus dos acciones debajo. */
    compacta: Boolean = false,
    filaCompacta: Pair<String, String>? = null,
    trabajadoCompacto: String? = null,
    /** La línea de abajo en ámbar: el GPS está apagado y la jornada no cuenta bien. */
    alertaCompacta: Boolean = false,
    meta: Pair<Int, Int>? = null,
    /** Con el GPS apagado y la jornada abierta: se enciende aquí, sin buscarlo en Asistencia. */
    onActivarUbicacion: (() -> Unit)? = null,
) {
    val c = NxTheme.colors
    if (compacta && jornada != InicioRules.Jornada.SIN_ENTRADA && filaCompacta != null) {
        val abierta = jornada == InicioRules.Jornada.EN_JORNADA
        Column(Modifier.fillMaxWidth().nxVidrio(NxShapes.Card)) {
            if (meta != null) {
                MetaDeHoyFila(hechas = meta.first, total = meta.second)
                HorizontalDivider(Modifier.padding(start = 62.dp), color = c.borderSubtle, thickness = 0.5.dp)
            }
            JornadaLinea(titulo = filaCompacta.first, detalle = filaCompacta.second, trabajado = trabajadoCompacto, alerta = alertaCompacta)
            if (abierta && alertaCompacta && onActivarUbicacion != null) {
                NxSecondaryButton(
                    text = "Activar ubicación",
                    onClick = onActivarUbicacion,
                    modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, bottom = 8.dp),
                    icon = Icons.Outlined.LocationOn,
                    compacto = true,
                )
            }
            if (!abierta) {
                TextButton(onClick = onVerJornada, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Icon(Icons.Outlined.Schedule, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Ver jornada", color = c.brandText, style = MaterialTheme.typography.labelLarge)
                }
            } else {
                // Con letra grande los dos botones se apilan (igual que en iOS).
                val comida: @Composable (Modifier) -> Unit = { m -> NxSecondaryButton(text = "Comida", onClick = onComida, modifier = m, icon = Icons.Outlined.Restaurant, contentColor = c.fg, compacto = true) }
                val cerrar: @Composable (Modifier) -> Unit = { m -> NxSecondaryButton(text = ChecadaEnCola.letrero("salida", loading, enCola), onClick = onSalida, modifier = m, enabled = !loading && !enCola, contentColor = c.dangerText, compacto = true) }
                val hueco = Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, bottom = 10.dp)
                if (LocalDensity.current.fontScale >= 1.3f) {
                    Column(hueco, verticalArrangement = Arrangement.spacedBy(4.dp)) { comida(Modifier.fillMaxWidth()); cerrar(Modifier.fillMaxWidth()) }
                } else {
                    Row(hueco, horizontalArrangement = Arrangement.spacedBy(8.dp)) { comida(Modifier.weight(1f)); cerrar(Modifier.weight(1f)) }
                }
            }
            if (minutosDeshacer != null) {
                HorizontalDivider(color = c.border)
                TextButton(onClick = onDeshacer, enabled = !loading, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text("¿Fue un error? Deshacer · quedan $minutosDeshacer min", color = c.brandText, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
        return
    }
    val shape = RoundedCornerShape(NxDimens.PanelRadius)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .nxVidrio(shape),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(if (jornada == InicioRules.Jornada.SIN_ENTRADA) c.sunken else c.successSoft),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    if (jornada == InicioRules.Jornada.SIN_ENTRADA) Icons.Outlined.Schedule else Icons.Outlined.TaskAlt,
                    contentDescription = null,
                    tint = if (jornada == InicioRules.Jornada.SIN_ENTRADA) c.fg2 else c.success,
                    modifier = Modifier.size(19.dp),
                )
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(titulo, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(detalle, fontSize = 13.sp, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            when (jornada) {
                // Sin entrada, el botón va abajo a todo lo ancho (maqueta de teléfono: la acción grande y verde).
                InicioRules.Jornada.SIN_ENTRADA -> Unit
                InicioRules.Jornada.EN_JORNADA -> JornadaBoton(
                    text = ChecadaEnCola.letrero("salida", loading, enCola),
                    icon = null,
                    primario = false,
                    loading = loading,
                    enabled = !enCola,
                    onClick = onSalida,
                )
                InicioRules.Jornada.COMPLETADA -> JornadaBoton(
                    text = "Ver",
                    icon = Icons.Outlined.Schedule,
                    primario = false,
                    onClick = onVerJornada,
                )
            }
        }
        if (jornada == InicioRules.Jornada.SIN_ENTRADA) {
            // Adam 21-12 («la distribución de arriba no me encanta»): como la maqueta, la entrada es LA acción grande de la mañana.
            NxBotonMarca(
                text = ChecadaEnCola.letrero("entrada", loading, enCola),
                onClick = onEntrada,
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                enabled = entradaHabilitada,
                loading = loading,
                icon = Icons.AutoMirrored.Outlined.Login,
            )
        }
        if (minutosDeshacer != null) {
            HorizontalDivider(color = c.borderSubtle)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(enabled = !loading, onClick = onDeshacer)
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("¿Fue un error?", fontSize = 15.sp, color = c.fg2, modifier = Modifier.weight(1f))
                Text(
                    "Deshacer · quedan $minutosDeshacer min",
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = c.brand,
                )
            }
        }
        if (jornada == InicioRules.Jornada.EN_JORNADA) {
            HorizontalDivider(color = c.borderSubtle)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(onClick = onComida)
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(Icons.Outlined.Restaurant, contentDescription = null, tint = c.fg2, modifier = Modifier.size(18.dp))
                Text("Comida", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg, modifier = Modifier.weight(1f))
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = c.fg4)
            }
        }
    }
}

@Composable
private fun JornadaBoton(
    text: String,
    icon: ImageVector?,
    primario: Boolean,
    onClick: () -> Unit,
    loading: Boolean = false,
    enabled: Boolean = true,
) {
    val c = NxTheme.colors
    if (primario) {
        // El botón principal del día lleva el degradado de marca (Fase 0 del Inicio premium); aquí en su versión de 48.
        NxBotonMarca(text = text, onClick = onClick, modifier = Modifier, enabled = enabled, loading = loading, icon = icon, compacto = true)
        return
    }
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        shape = NxShapes.Button,
        colors = ButtonDefaults.buttonColors(containerColor = c.card, contentColor = c.fg),
        border = androidx.compose.foundation.BorderStroke(1.dp, c.border),
        modifier = Modifier.heightIn(min = 48.dp),
        contentPadding = PaddingValues(horizontal = 14.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(
                modifier = Modifier.size(16.dp),
                strokeWidth = 2.dp,
                color = c.brand,
            )
        } else if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
        }
        if (loading || icon != null) Spacer(Modifier.width(6.dp))
        Text(if (loading) "…" else text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

// ── Aviso ───────────────────────────────────────────────────────────────────

@Composable
internal fun AvisoCard(aviso: InicioRules.Aviso, onClick: () -> Unit) {
    val c = NxTheme.colors
    val tinta = when (aviso.tono) {
        InicioRules.Tono.DANGER -> c.danger
        InicioRules.Tono.WARNING -> c.warning
        InicioRules.Tono.SUCCESS -> c.success
        InicioRules.Tono.INFO -> c.info
        InicioRules.Tono.NEUTRAL -> c.fg2
    }
    val fondo = when (aviso.tono) {
        InicioRules.Tono.DANGER -> c.dangerSoft
        InicioRules.Tono.WARNING -> c.warningSoft
        InicioRules.Tono.SUCCESS -> c.successSoft
        InicioRules.Tono.INFO -> c.infoSoft
        InicioRules.Tono.NEUTRAL -> c.sunken
    }
    val texto = when (aviso.tono) {
        InicioRules.Tono.DANGER -> c.dangerText
        InicioRules.Tono.WARNING -> c.warningText
        else -> c.fg
    }
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(fondo)
            .clickable(enabled = aviso.activityId != null, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier.size(36.dp).background(c.card.copy(alpha = 0.7f), RoundedCornerShape(8.dp)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                when (aviso.tono) {
                    InicioRules.Tono.WARNING -> Icons.Outlined.Pause
                    InicioRules.Tono.INFO -> Icons.Outlined.CalendarMonth
                    else -> Icons.Outlined.WarningAmber
                },
                contentDescription = null,
                tint = tinta,
                modifier = Modifier.size(20.dp),
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(aviso.titulo, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = texto, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(aviso.detalle, fontSize = 13.sp, color = texto.copy(alpha = 0.85f), maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (aviso.activityId != null) {
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = texto.copy(alpha = 0.7f))
        }
    }
}

// ── Ahora ───────────────────────────────────────────────────────────────────

/**
 * La actividad de ahora en la banda oscura con resplandor (canvas «App · Mi día»): estado y
 * folio, título, el reloj grande, plan y hora compromiso, el avance contra el plan, y dos
 * botones: pausar (o ver el detalle) y la acción principal.
 */
@Composable
internal fun ActualCard(
    a: MyActivityItemDto,
    accionEnCurso: Boolean,
    accionError: String?,
    onPrimary: (InicioRules.Accion) -> Unit,
    onDetalle: () -> Unit,
    onPausar: () -> Unit,
) {
    val accion = InicioRules.accion(a)
    val lugar = InicioRules.lugar(a)
    val pausable = a.despachador != true && SesionActividadRules.puedePausar(a.sesion(), a.estatus)
    // `minutosReales` viene calculado al consultar; desde ahí el reloj corre en el teléfono.
    val cargadoMs = remember(a) { NxReloj.ahoraMs() }
    var ahoraMs by remember(a) { mutableLongStateOf(NxReloj.ahoraMs()) }
    LaunchedEffect(a, a.enCurso) {
        while (a.enCurso == true) {
            delay(1_000)
            ahoraMs = NxReloj.ahoraMs()
        }
    }
    val segundos = InicioRules.segundosTrabajados(a, cargadoMs, ahoraMs)
    val avancePlan = InicioRules.avancePlan(a, segundos)
    val pie = InicioRules.pieBanda(a)
    val shape = RoundedCornerShape(NxDimens.PanelRadius)
    val tenue = BandaTenue

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .nxFlotante(shape, 14.dp)
            .clip(shape)
            .background(BandaFondo)
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                InicioRules.etiquetaBanda(a).uppercase(),
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.5.sp,
                color = NxTokens.Dark.Fg3,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            // El estado ya va en la etiqueta: la pastilla dice cómo va contra el límite.
            InicioRules.pastillaBanda(a)?.let { pastilla ->
                Text(
                    pastilla,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = BandaTexto,
                    maxLines = 1,
                    modifier = Modifier
                        .clip(NxShapes.Pill)
                        .background(BandaTexto.copy(alpha = 0.12f))
                        .padding(horizontal = 9.dp, vertical = 3.dp),
                )
            }
        }
        Column(
            modifier = Modifier.clickable(onClick = onDetalle),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                InicioRules.titulo(a),
                fontFamily = LetraNexara,
                fontSize = 22.sp,
                lineHeight = 28.sp,
                fontWeight = FontWeight.Bold,
                color = BandaTexto,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            listOfNotNull(lugar, a.periodo?.etiqueta?.takeIf { it.isNotBlank() }).joinToString(" · ").takeIf { it.isNotEmpty() }?.let {
                Text(it, fontSize = 15.sp, color = tenue, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                segundos?.let { InicioRules.reloj(it) } ?: (InicioRules.horaDe(a.fechaInicio) ?: "—"),
                fontFamily = LetraNexara,
                fontSize = 28.sp,
                lineHeight = 34.sp,
                fontWeight = FontWeight.Bold,
                color = BandaTexto,
                style = TextStyle(fontFeatureSettings = "tnum"),
                modifier = Modifier.semantics {
                    contentDescription = segundos?.let { "Tiempo trabajado ${InicioRules.reloj(it)}" } ?: "Programada"
                },
            )
            (pie ?: if (segundos == null) "Programada para hoy" else null)?.let {
                Text(it, fontSize = 13.sp, color = tenue, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        if (avancePlan != null) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp))
                    .background(BandaTexto.copy(alpha = 0.14f)),
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(avancePlan)
                        .height(6.dp)
                        .clip(RoundedCornerShape(3.dp))
                        .background(if (a.excedida == true) NxTokens.Dark.WarningText else BandaAcento),
                )
            }
        }
        accionError?.let {
            Text(it, fontSize = 13.sp, color = NxTokens.Dark.DangerText)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            BandaBoton(
                text = if (pausable) "Pausar" else "Detalle",
                icon = if (pausable) Icons.Outlined.Pause else Icons.Outlined.Info,
                claro = false,
                onClick = if (pausable) onPausar else onDetalle,
                modifier = Modifier.weight(0.7f),
            )
            BandaBoton(
                text = InicioRules.etiquetaCorta(accion),
                icon = when (accion.kind) {
                    InicioRules.AccionKind.INICIAR, InicioRules.AccionKind.REANUDAR -> Icons.Filled.PlayArrow
                    InicioRules.AccionKind.CONTINUAR, InicioRules.AccionKind.CORREGIR -> NxGlyph.PHOTO.icon
                    InicioRules.AccionKind.REPARTIR -> NxGlyph.DISPATCH.icon
                    else -> Icons.Outlined.Info
                },
                claro = true,
                loading = accionEnCurso,
                onClick = { onPrimary(accion) },
                // «Terminar actividad» no se puede cortar: es la palabra que evita la confusión.
                modifier = Modifier.weight(1.3f),
            )
        }
        InicioRules.notaAccion(accion, a)?.let {
            Text(it, fontSize = 12.sp, color = tenue)
        }
    }
}

/**
 * La banda oscura usa los tokens OSCUROS en los dos temas: superficie oscura a propósito, sin
 * degradados ni franja de colores. Nada fijo: todo sale de [NxTokens].
 */
private val BandaFondo = NxTokens.Dark.Surface
private val BandaTexto = NxTokens.Dark.Fg
private val BandaTenue = NxTokens.Dark.Fg2
private val BandaAcento = NxTokens.Dark.BrandText

@Composable
private fun BandaBoton(
    text: String,
    icon: ImageVector,
    claro: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    loading: Boolean = false,
) {
    Button(
        onClick = onClick,
        enabled = !loading,
        shape = NxShapes.Button,
        colors = if (claro) {
            ButtonDefaults.buttonColors(
                containerColor = BandaTexto,
                contentColor = NxTokens.Dark.Bg,
                disabledContainerColor = BandaTexto.copy(alpha = 0.7f),
                disabledContentColor = NxTokens.Dark.Bg.copy(alpha = 0.6f),
            )
        } else {
            ButtonDefaults.buttonColors(containerColor = Color.Transparent, contentColor = BandaTexto)
        },
        border = if (claro) null else androidx.compose.foundation.BorderStroke(1.dp, BandaTexto.copy(alpha = 0.28f)),
        modifier = modifier.heightIn(min = 48.dp),
        contentPadding = PaddingValues(horizontal = 12.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = NxTokens.Dark.Bg)
        } else {
            Icon(icon, contentDescription = null, modifier = Modifier.size(19.dp))
        }
        Spacer(Modifier.width(8.dp))
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

// ── Después, hoy ─────────────────────────────────────────────────────────────

@Composable
internal fun SiguientesCard(items: List<MyActivityItemDto>, onOpen: (MyActivityItemDto) -> Unit) {
    val c = NxTheme.colors
    // Lista agrupada sin borde (dirección v2): como el resto de las listas de Inicio; ahora de vidrio (Fase 0 del Inicio premium).
    NxGrupo(vidrio = true) {
        items.forEachIndexed { i, a ->
            if (i > 0) HorizontalDivider(Modifier.padding(start = 62.dp), color = c.borderSubtle, thickness = 0.5.dp)
            NxFilaMaqueta(
                titulo = InicioRules.titulo(a),
                subtitulo = listOfNotNull(
                    "En revisión".takeIf { InicioRules.yaEnviada(a) } ?: InicioRules.horaDe(a.fechaInicio) ?: a.periodo?.dia?.let { "Día $it" },
                    InicioRules.detalleSinRepetir(a),
                ).filter { it.isNotBlank() }.joinToString(" · "),
                izquierda = { NxIconoTintado(mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesPremiumRules.dibujo(a)) },
                derecha = { Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp)) },
                modifier = Modifier.clickable(role = Role.Button) { onOpen(a) },
            )
        }
    }
}

/** Inicio de dirección general: no tiene cola propia; su día es el del equipo. */
@Composable
private fun EquipoCard(onVerEquipo: (() -> Unit)?) {
    val c = NxTheme.colors
    NxTarjetaVidrio {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(
                    modifier = Modifier.size(44.dp).background(c.brandSoft, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Outlined.Groups, contentDescription = null, tint = c.brandText, modifier = Modifier.size(24.dp))
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Tu equipo", style = MaterialTheme.typography.titleMedium, color = c.fg)
                    Text(
                        "Quién está en campo, qué lleva cada persona y qué va atrasado.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.muted,
                    )
                }
            }
            if (onVerEquipo != null) {
                NxBotonMarca(text = "Ver al equipo", onClick = onVerEquipo)
            }
        }
    }
}

@Composable
internal fun TodoAlDiaCard(hechasHoy: Int, onVerTodas: (() -> Unit)?) {
    val c = NxTheme.colors
    // Un renglón, no una tarjeta grande y vacía (Adam 21-12: las apps «híper básicas»; maqueta: lo de hoy, compacto).
    NxTarjetaVidrio {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                modifier = Modifier.size(44.dp).background(c.successSoft, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.TaskAlt, contentDescription = null, tint = c.successText, modifier = Modifier.size(24.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(if (hechasHoy > 0) "Sin actividades pendientes" else "Sin actividades asignadas", style = MaterialTheme.typography.titleMedium, color = c.fg)
                Text(
                    when {
                        hechasHoy == 1 -> "Terminaste 1 actividad hoy."
                        hechasHoy > 1 -> "Terminaste $hechasHoy actividades hoy."
                        else -> "Lo que te asignen aparece aquí."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = c.fg2,
                )
            }
            if (onVerTodas != null) {
                TextButton(onClick = onVerTodas) {
                    Text("Ver todas", color = c.brandText, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
    }
}

/** Colores de la pizarra que Inicio comparte con el detalle (para que ambos lean igual). */
@Suppress("unused")
private fun NxPalette.tonoDe(tono: InicioRules.Tono): Color = when (tono) {
    InicioRules.Tono.INFO -> info
    InicioRules.Tono.WARNING -> warning
    InicioRules.Tono.DANGER -> danger
    InicioRules.Tono.SUCCESS -> success
    InicioRules.Tono.NEUTRAL -> fg2
}
