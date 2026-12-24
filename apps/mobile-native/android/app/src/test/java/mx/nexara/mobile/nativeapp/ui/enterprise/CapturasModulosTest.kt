package mx.nexara.mobile.nativeapp.ui.enterprise

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import java.io.File
import kotlinx.coroutines.flow.MutableStateFlow
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.SessionStore
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.api.ActivityAssigneeRefDto
import mx.nexara.mobile.nativeapp.data.api.ActivityClientDto
import mx.nexara.mobile.nativeapp.data.api.ActivityDestinoDto
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceCurrentDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceEventDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.GpsUserDto
import mx.nexara.mobile.nativeapp.data.api.GuardiaDto
import mx.nexara.mobile.nativeapp.data.api.GuardiasRangoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.PersonaGuardiaDto
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityDock
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityDockRules
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityHeaderV2
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityPlaceCard
import mx.nexara.mobile.nativeapp.ui.console.activities.ActivityStepsCard
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadTiempoCard
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesBuscador
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesPremiumRules
import mx.nexara.mobile.nativeapp.ui.console.activities.ChipsDeFiltros
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.activities.FiltrosContenido
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesListaRules
import mx.nexara.mobile.nativeapp.ui.console.activities.OpenActivityCard
import mx.nexara.mobile.nativeapp.ui.console.activities.RutaDelDiaContenido
import mx.nexara.mobile.nativeapp.ui.console.activities.RutaEstado
import mx.nexara.mobile.nativeapp.ui.console.guardias.GuardiasViewModel
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.screens.AsistenciaPremiumRules
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendancePersona
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendanceEstado
import mx.nexara.mobile.nativeapp.ui.console.screens.AttendanceUiState
import mx.nexara.mobile.nativeapp.ui.console.screens.attendanceCanSeeTrajectory
import mx.nexara.mobile.nativeapp.ui.console.screens.attendanceViewMode
import mx.nexara.mobile.nativeapp.ui.console.screens.ConsoleAttendanceScreen
import mx.nexara.mobile.nativeapp.ui.console.screens.ConsoleAttendanceViewModel
import mx.nexara.mobile.nativeapp.ui.console.screens.HistorialSemanaCard
import mx.nexara.mobile.nativeapp.ui.console.screens.LocalUbicacionPropiaFija
import mx.nexara.mobile.nativeapp.ui.console.screens.UbicacionPropia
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
 * Capturas de los módulos ACTIVIDADES y ASISTENCIA (A1 «Obra», Adam 20-12-2026): lista, ruta del día, filtros y ficha; entrada, jornada, equipo,
 * trayecto, semana y guardias. Cada pantalla se compone con los MISMOS composables de la app; en Asistencia, con la pantalla real y su
 * `ConsoleAttendanceViewModel` sin red (el estado se pone a mano). Claro y oscuro. Solo con `-Pcapturas=true`; deja los PNG en
 * `app/build/capturas/modulos/`.
 *
 * OJO con el mapa: Robolectric no carga Google Play Services ni mosaicos, así que el mapa real (`GoogleMap`) se sustituye, SOLO aquí, por un
 * dibujo ([MapaDeCapturaModulo]) con el mismo encuadre, los mismos pines, la misma línea de ruta y el mismo círculo de precisión. Sirve para
 * revisar la distribución; NO es una captura de los mosaicos reales. Los datos son de ejemplo (personas y clientes del juego de capturas).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
class CapturasModulosTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private val mapaInicio: @Composable (List<NxPinMapa>, Modifier, PaddingValues) -> Unit = { pines, modifier, relleno ->
        MapaDeCapturaModulo(NxMapaModuloSpec(pines = pines), modifier, relleno)
    }
    private val mapaModulo: @Composable (NxMapaModuloSpec, Modifier, PaddingValues, ((Int) -> Unit)?) -> Unit = { spec, modifier, relleno, _ ->
        MapaDeCapturaModulo(spec, modifier, relleno)
    }

    private fun pestanas(seleccion: String) = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = if (seleccion == "act") null else 3, badgeNeutro = true),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = 1),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    private val dondeEstoy = UbicacionPropia(NxPuntoMapa(19.0508, -98.2090), precisionM = 12f)

    private fun avanzar() {
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(1200)
    }

    private fun guardar(nombre: String, oscuro: Boolean, altoDp: Int, sufijo: String = "") {
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, minOf(bitmap.height, (altoDp * raiz.resources.displayMetrics.density).toInt()))
        val dir = File("build/capturas/modulos").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}$sufijo.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** 390 × 844 dp: barra de estado, el fondo con profundidad, el contenido que se desplaza y la barra inferior. En claro, además, 1180 dp. */
    private fun capturar(
        nombre: String,
        oscuro: Boolean,
        seleccion: String = "act",
        completa: Boolean = false,
        fontScale: Float = 1f,
        contenido: @Composable () -> Unit,
    ) {
        val alto = mutableIntStateOf(CapturaMarco.PANTALLA_DP)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(
                LocalNxMapaInicio provides mapaInicio,
                LocalNxMapaModulo provides mapaModulo,
                LocalUbicacionPropiaFija provides dondeEstoy,
                LocalDensity provides Density(d.density, fontScale),
            ) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        Column(Modifier.fillMaxWidth().height(alto.intValue.dp)) {
                            BarraDeEstadoDeCaptura()
                            Column(
                                Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) { contenido() }
                            NxBottomTabBar(tabs = pestanas(seleccion), isSelected = { it == seleccion }, onTabSelected = {})
                        }
                    }
                }
            }
        }
        avanzar()
        guardar(nombre, oscuro, CapturaMarco.PANTALLA_DP)
        if (completa && !oscuro) {
            alto.intValue = CapturaMarco.COMPLETA_DP
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
            compose.waitForIdle()
            avanzar()
            guardar(nombre, oscuro, CapturaMarco.COMPLETA_DP, "-completa")
        }
    }

    // ═════════════════════════════════════════════════════════════════════════
    //  ACTIVIDADES
    // ═════════════════════════════════════════════════════════════════════════

    private val clinica = InicioMapaRules.Destino(NxPuntoMapa(19.0436, -98.1982), "Av. Juárez 1520, Col. La Paz, Puebla")
    private val parque = InicioMapaRules.Destino(NxPuntoMapa(19.0612, -98.2290), "Blvd. Atlixcáyotl 4100, Parque Industrial")
    private val hotel = InicioMapaRules.Destino(NxPuntoMapa(19.0301, -98.1940), "Calle 5 Poniente 311, Centro Histórico")
    private val destinos = mapOf(156L to clinica, 157L to parque, 158L to hotel)

    private val enCurso = MyActivityItemDto(
        id = 156, anNumber = "AN-0156", titulo = DatosDeCaptura.ACTIVIDAD_EN_CURSO, estatus = "En Proceso", coreKind = "tarea",
        cliente = DatosDeCaptura.CLIENTE_SANTA_ELENA, fechaInicio = DatosDeCaptura.hoyA(9, 0),
        evidenceStatus = "EVIDENCE_PHOTOS", aceptacion = "ACEPTADA", inicioRealAt = DatosDeCaptura.hace(36).toString(),
        minutosPlan = 120.0, minutosReales = 36.0, semaforo = "verde", enCurso = true,
        sesionAbiertaDesde = DatosDeCaptura.hace(36).toString(),
    )
    private val cola = listOf(
        enCurso,
        MyActivityItemDto(id = 157, anNumber = "AN-0157", titulo = "Revisión de cámaras perimetrales", estatus = "Pendiente", coreKind = "tarea", prioridad = "Urgente", cliente = "Parque Industrial San José", fechaInicio = DatosDeCaptura.hoyA(11, 30), minutosPlan = 60.0, semaforo = "amarillo"),
        MyActivityItemDto(id = 158, anNumber = "AN-0158", titulo = "Instalación de lector facial", estatus = "Pendiente", coreKind = "servicio", cliente = "Hotel Casa Azul", fechaInicio = DatosDeCaptura.hoyA(13, 30), minutosPlan = 90.0, semaforo = "verde"),
        MyActivityItemDto(id = 159, anNumber = "AN-0159", titulo = "Mantenimiento de bodega norte", estatus = "Pendiente", coreKind = "obra", cliente = "Grupo Textil del Valle", fechaInicio = "2026-12-05T15:00:00Z", minutosPlan = 180.0, semaforo = "verde"),
    )

    @Composable
    private fun CabeceraActividades() {
        NxLargeTopBar(
            titulo = "Actividades",
            estado = rememberNxCabeceraEstado(),
            acciones = { mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesAsignarBoton(onFormatos = {}, onIa = {}) },
        )
    }

    @Composable
    private fun ListaActividades(filtros: ActividadesPremiumRules.Filtros = ActividadesPremiumRules.Filtros()) {
        val hoy = NxReloj.hoyEn(NxFormat.ZONA_MEXICO)
        val vista = ActividadesPremiumRules.aplicar(cola, filtros, hoy)
        val ahora = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules.actividadActual(cola)
        mx.nexara.mobile.nativeapp.ui.console.activities.FilaDePastillas(
            ActividadesListaRules.chips(hoy = cola.size, proximas = 0, hechas = 2, seguimiento = 0).map {
                mx.nexara.mobile.nativeapp.ui.console.activities.PastillaDeActividades(it.etiqueta, it.conteo, it.clave == null) {}
            },
        )
        ActividadesBuscador(consulta = "", onConsulta = {}, filtros = filtros, onFiltros = {}, onRuta = {})
        if (!filtros.vacio) {
            ChipsDeFiltros(filtros, ActividadesPremiumRules.resumenFiltrado(vista.size, cola.size), onQuitar = {}, onLimpiar = {})
        }
        ahora?.takeIf { p -> vista.any { it.id == p.id } }?.let { p ->
            OpenActivityCard(
                a = p,
                index = cola.indexOfFirst { it.id == p.id },
                total = cola.size,
                highlighted = false,
                esProtagonista = true,
                destino = clinica.punto,
                direccion = clinica.direccion,
                posicion = dondeEstoy.punto,
                canReorder = true,
                onOpen = {},
                onRepartir = {},
                onMove = { _, _ -> },
            )
        }
        NxSeccionMaqueta("Siguen hoy") {
            NxGrupo(vidrio = true) {
                vista.filter { it.id != ahora?.id }.forEachIndexed { i, a ->
                    if (i > 0) mx.nexara.mobile.nativeapp.ui.console.activities.DivisorDeLista()
                    OpenActivityCard(
                        a = a,
                        index = cola.indexOfFirst { it.id == a.id },
                        total = cola.size,
                        highlighted = false,
                        canReorder = false,
                        onOpen = {},
                        onRepartir = {},
                        onMove = { _, _ -> },
                    )
                }
            }
        }
    }

    @Test fun actividadesListaClaro() = capturar("actividades-lista", false, completa = true) { CabeceraActividades(); ListaActividades() }
    @Test fun actividadesListaOscuro() = capturar("actividades-lista", true) { CabeceraActividades(); ListaActividades() }

    /** Letra grande (130 %): el anillo y los datos del protagonista se apilan; nada se corta. */
    @Test fun actividadesListaLetraGrandeClaro() = capturar("actividades-lista-letra-grande", false, fontScale = 1.3f) { CabeceraActividades(); ListaActividades() }

    private fun rutaEstado() = RutaEstado(
        paradas = ActividadesPremiumRules.paradas(cola) { destinos[it] },
        sinUbicacion = ActividadesPremiumRules.sinUbicacion(cola) { destinos[it] },
        consultando = false,
        huboFallo = false,
    )

    private fun rutaDelDia(oscuro: Boolean, seleccion: Int, nombre: String) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalNxMapaModulo provides mapaModulo) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                            RutaDelDiaContenido(
                                estado = rutaEstado(),
                                posicion = dondeEstoy.punto,
                                onCerrar = {},
                                onReintentar = {},
                                onAbrir = {},
                                onComoLlegar = {},
                                modifier = Modifier.weight(1f),
                                seleccionInicial = seleccion,
                            )
                        }
                    }
                }
            }
        }
        avanzar()
        guardar(nombre, oscuro, CapturaMarco.PANTALLA_DP)
    }

    @Test fun actividadesMapaClaro() = rutaDelDia(false, 0, "actividades-mapa")
    @Test fun actividadesMapaOscuro() = rutaDelDia(true, 0, "actividades-mapa")

    /** Una parada elegida del carrusel (la segunda): el pin crece y el mapa se centra en ella. */
    @Test fun actividadesMapaSegundaParadaClaro() = rutaDelDia(false, 1, "actividades-mapa-parada-2")

    private fun hojaDeFiltros(oscuro: Boolean, filtros: ActividadesPremiumRules.Filtros) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalNxMapaModulo provides mapaModulo, LocalNxMapaInicio provides mapaInicio, LocalUbicacionPropiaFija provides dondeEstoy) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                            BarraDeEstadoDeCaptura()
                            val visibles = ActividadesPremiumRules.aplicar(cola, filtros, NxReloj.hoyEn(NxFormat.ZONA_MEXICO)).size
                            HojaDeCaptura(
                                titulo = "Filtros",
                                subtitulo = "Solo cambian lo que ves; el orden de tu cola sigue igual.",
                                etiquetaAccion = ActividadesPremiumRules.textoVer(visibles),
                                fondo = {
                                    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                        CabeceraActividades()
                                        ListaActividades(filtros)
                                    }
                                },
                            ) { FiltrosContenido(filtros, {}, cola) }
                        }
                    }
                }
            }
        }
        avanzar()
        guardar("actividades-filtros", oscuro, CapturaMarco.PANTALLA_DP)
    }

    @Test fun actividadesFiltrosClaro() = hojaDeFiltros(false, ActividadesPremiumRules.Filtros(urgentes = true, cuando = ActividadesPremiumRules.Cuando.HOY))
    @Test fun actividadesFiltrosOscuro() = hojaDeFiltros(true, ActividadesPremiumRules.Filtros(urgentes = true, cuando = ActividadesPremiumRules.Cuando.HOY))

    // La ficha: lo que `ActivityDetailScreen` pone en la pestaña «Detalle» (cabecera, tiempo y evidencia, lugar y contacto, pasos y el dock).
    private val detalle = ActivityDto(
        id = 156, titulo = DatosDeCaptura.ACTIVIDAD_EN_CURSO, anNumber = "AN-0156", estatus = "En Proceso", coreKind = "tarea", prioridad = "media",
        semaforo = "verde", minutosPlan = 120.0, minutosReales = 36.0, fechaInicio = DatosDeCaptura.hoyA(9, 0),
        client = ActivityClientDto(id = 8, name = DatosDeCaptura.CLIENTE_SANTA_ELENA, contactPhone = "2221234567", contactEmail = "mantenimiento@santaelena.test"),
        destino = ActivityDestinoDto(direccion = clinica.direccion, lat = clinica.punto.lat, lng = clinica.punto.lng),
        evidencePhotoRequired = 4,
        assignees = listOf(ActivityAssigneeRefDto(id = 1, rol = "ejecucion", sesionAbiertaDesde = DatosDeCaptura.hace(36).toString())),
    )

    private val pasosFicha = listOf(
        ActivityDockRules.Paso(CoreActivityRules.STEP_ENTRY, "Foto de entrada", ActivityDockRules.PasoEstado.HECHO, "Hecha 09:05"),
        ActivityDockRules.Paso(CoreActivityRules.STEP_PHOTOS, "Fotos en sitio", ActivityDockRules.PasoEstado.ACTUAL, "2 de 4 fotos"),
        ActivityDockRules.Paso(CoreActivityRules.STEP_DATA, "Formulario", ActivityDockRules.PasoEstado.PENDIENTE, "Pendiente"),
        ActivityDockRules.Paso(CoreActivityRules.STEP_EXIT, "Foto de salida", ActivityDockRules.PasoEstado.PENDIENTE, "Pendiente"),
    )

    @Composable
    private fun Ficha() {
        ActivityHeaderV2(detail = detalle, sesion = null, modifier = Modifier.padding(vertical = 8.dp))
        ActivityPlaceCard(detail = detalle, onOpenMap = {}, posicion = dondeEstoy.punto)
        ActividadTiempoCard(detail = detalle, miFila = null, avanceEvidencia = 0.5f, pasosTexto = "2/4")
        ActivityStepsCard(pasos = pasosFicha, onOpen = {})
        // El dock de la pantalla real (en la app va fijo abajo; aquí, al final de la lista): la acción principal con el botón de marca.
        ActivityDock(label = "Tomar fotos\n2 de 4", onPrimary = {}, icon = NxGlyph.PHOTO.icon, hint = "Faltan 2 fotos para seguir.")
    }

    private fun ficha(oscuro: Boolean, completa: Boolean = false, fontScale: Float = 1f, nombre: String = "actividades-ficha") {
        capturar(nombre, oscuro, completa = completa, fontScale = fontScale) { Ficha() }
    }

    @Test fun actividadesFichaClaro() = ficha(false, completa = true)
    @Test fun actividadesFichaOscuro() = ficha(true)
    @Test fun actividadesFichaLetraGrandeClaro() = ficha(false, fontScale = 1.3f, nombre = "actividades-ficha-letra-grande")

    // ═════════════════════════════════════════════════════════════════════════
    //  ASISTENCIA — la pantalla real con su ViewModel sin red
    // ═════════════════════════════════════════════════════════════════════════

    private fun entrar(app: Application, usuario: SessionUser) {
        SessionStore(app).save(usuario)
        org.robolectric.Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION)
    }

    private val tecnico = SessionUser(
        id = 3, nombre = DatosDeCaptura.DIEGO, email = "diego@ejemplo.test", role = "Técnico", department = "Instalaciones", token = "ejemplo",
        roleKey = "tecnico", permissions = listOf("attendance.view", "attendance.register"),
    )
    private val direccion = SessionUser(
        id = 99, nombre = DatosDeCaptura.VALERIA, email = PlatformAccounts.CEO_EMAIL, role = "Dirección", department = "Dirección", token = "ejemplo",
        roleKey = "ceo", permissions = listOf("attendance.view", "attendance.manage"),
    )

    private fun semana(): List<AsistenciaPremiumRules.DiaSemana> = AsistenciaPremiumRules.semana(
        listOf(
            AttendanceDayDto(date = "2026-11-30", totalMinutes = 480),
            AttendanceDayDto(date = "2026-12-01", totalMinutes = 455),
            AttendanceDayDto(date = "2026-12-02", totalMinutes = 492),
            AttendanceDayDto(date = "2026-12-03", totalMinutes = 471),
            AttendanceDayDto(date = "2026-12-04", totalMinutes = 49, isOpen = true),
        ),
        DatosDeCaptura.HOY,
    )

    private fun persona(id: Long, nombre: String, puesto: String, estado: AttendanceEstado, entrada: String?) = AttendancePersona(
        userId = id, nombre = nombre, subtitulo = puesto, estado = estado, avatarUrl = DatosDeCaptura.foto(nombre),
        entradaIso = entrada, salidaIso = null, fotoEntrada = null, fotoSalida = null, mapaEntrada = null, mapaSalida = null,
    )

    private val personas = listOf(
        persona(1, DatosDeCaptura.JOEL, "Técnico de campo", AttendanceEstado.AUSENTE, null),
        persona(2, DatosDeCaptura.BRENDA, "Técnica de soporte", AttendanceEstado.PRESENTE, DatosDeCaptura.hoyA(8, 10)),
        persona(3, DatosDeCaptura.DIEGO, "Ingeniero de campo", AttendanceEstado.PRESENTE, DatosDeCaptura.hoyA(8, 52)),
        persona(4, DatosDeCaptura.MARIANA, "Coordinadora de operaciones", AttendanceEstado.PRESENTE, DatosDeCaptura.hoyA(8, 30)),
        persona(5, DatosDeCaptura.RODRIGO, "Técnico de campo", AttendanceEstado.PRESENTE, DatosDeCaptura.hoyA(8, 15)),
        persona(6, DatosDeCaptura.ANDREA, "Ventas", AttendanceEstado.PRESENTE, DatosDeCaptura.hoyA(8, 40)),
        persona(7, DatosDeCaptura.IVAN, "Almacén", AttendanceEstado.AUSENTE, null),
    )

    private fun gps(id: Long, nombre: String, lat: Double, lng: Double) = GpsLocationDto(
        id = id, usuarioId = id, latitud = lat, longitud = lng, usuario = GpsUserDto(id, nombre), ultimaActualizacion = DatosDeCaptura.hace(3).toString(),
    )

    private val ubicaciones = listOf(
        gps(2, DatosDeCaptura.BRENDA, 19.0420, -98.2610),
        gps(3, DatosDeCaptura.DIEGO, 19.0436, -98.1982),
        gps(4, DatosDeCaptura.MARIANA, 19.0605, -98.1480),
        gps(5, DatosDeCaptura.RODRIGO, 19.0300, -98.2240),
        gps(6, DatosDeCaptura.ANDREA, 19.0510, -98.2380),
    )

    private val entrada = DatosDeCaptura.hace(49).toString()

    private fun estadoJornadaAbierta() = AttendanceUiState(
        isLoading = false,
        current = AttendanceCurrentDto(isOpen = true, lastEntryAt = entrada, checkIn = entrada),
        misChecadas = listOf(AttendanceEventDto(type = "entrada", timestamp = entrada)),
        gpsActivo = true,
        semana = semana(),
    )

    // Sin entrada hoy: la semana trae de lunes a jueves y hoy todavía en cero.
    private fun estadoSinEntrada() = AttendanceUiState(
        isLoading = false,
        current = AttendanceCurrentDto(isOpen = false),
        semana = AsistenciaPremiumRules.semana(
            listOf(
                AttendanceDayDto(date = "2026-11-30", totalMinutes = 480),
                AttendanceDayDto(date = "2026-12-01", totalMinutes = 455),
                AttendanceDayDto(date = "2026-12-02", totalMinutes = 492),
                AttendanceDayDto(date = "2026-12-03", totalMinutes = 471),
            ),
            DatosDeCaptura.HOY,
        ),
    )

    private fun estadoEquipo() = AttendanceUiState(isLoading = false, personas = personas, equipoGps = ubicaciones)

    /**
     * Entre dos pruebas con personas distintas (técnico y dirección) el ViewModel recién creado leía la sesión de la prueba anterior (algo del
     * arnés de Robolectric guarda la sesión un instante): se le pone la de esta prueba, con las mismas reglas de la app, para que cada captura
     * sea de quien dice ser.
     */
    private fun fijarSesionDelVm(vm: ConsoleAttendanceViewModel, usuario: SessionUser) {
        val clase = ConsoleAttendanceViewModel::class.java
        fun poner(campo: String, valor: Any?) = clase.getDeclaredField(campo).apply { isAccessible = true }.set(vm, valor)
        val modo = attendanceViewMode(usuario)
        val trayectoria = attendanceCanSeeTrajectory(usuario)
        poner("sesion", usuario)
        poner("viewMode", modo)
        poner("puedeVerTrayectoria", trayectoria)
        poner("puedeVerMiRecorrido", trayectoria && modo.canRegisterSelf && !PlatformAccounts.isNonEmployeeEmail(usuario.email))
    }

    private fun asistencia(
        nombre: String,
        oscuro: Boolean,
        usuario: SessionUser,
        estado: () -> AttendanceUiState,
        pestana: String? = null,
        completa: Boolean = false,
        fontScale: Float = 1f,
        antesDeGuardar: (() -> Unit)? = null,
    ) {
        val app = compose.activity.application
        entrar(app, usuario)
        val vm = ViewModelProvider(compose.activity)[ConsoleAttendanceViewModel::class.java]
        fijarSesionDelVm(vm, usuario)
        val flujo = ConsoleAttendanceViewModel::class.java.getDeclaredField("_state").apply { isAccessible = true }.get(vm) as MutableStateFlow<AttendanceUiState>
        fun poner() { flujo.value = estado() }
        poner()
        val alto = mutableIntStateOf(CapturaMarco.PANTALLA_DP)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(
                LocalNxMapaInicio provides mapaInicio,
                LocalNxMapaModulo provides mapaModulo,
                LocalUbicacionPropiaFija provides dondeEstoy,
                LocalDensity provides Density(d.density, fontScale),
            ) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        Column(Modifier.fillMaxWidth().height(alto.intValue.dp)) {
                            BarraDeEstadoDeCaptura()
                            NxLargeTopBar(
                                titulo = "Asistencia",
                                estado = rememberNxCabeceraEstado(),
                                avatar = { NxAvatar(usuario.nombre, fotoUrl = DatosDeCaptura.foto(usuario.nombre), lado = 40.dp) },
                                onAvatar = {},
                            )
                            Column(Modifier.weight(1f).fillMaxWidth()) { ConsoleAttendanceScreen() }
                            NxBottomTabBar(tabs = pestanas("asis"), isSelected = { it == "asis" }, onTabSelected = {})
                        }
                    }
                }
            }
        }
        repeat(8) { poner(); compose.mainClock.advanceTimeByFrame() }
        if (pestana != null) {
            compose.onNodeWithText(pestana).performClick()
            repeat(6) { poner(); compose.mainClock.advanceTimeByFrame() }
        }
        poner()
        compose.mainClock.advanceTimeBy(300)
        poner()
        compose.mainClock.advanceTimeByFrame()
        antesDeGuardar?.invoke()
        guardar(nombre, oscuro, CapturaMarco.PANTALLA_DP)
        if (completa && !oscuro) {
            alto.intValue = CapturaMarco.COMPLETA_DP
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
            poner()
            repeat(8) { poner(); compose.mainClock.advanceTimeByFrame() }
            poner()
            compose.mainClock.advanceTimeByFrame()
            guardar(nombre, oscuro, CapturaMarco.COMPLETA_DP, "-completa")
        }
    }

    // Entrada: sin jornada abierta, con tu ubicación y su precisión sobre el mapa y «Registrar entrada» con el botón de marca.
    @Test fun asistenciaEntradaClaro() = asistencia("asistencia-entrada", false, tecnico, ::estadoSinEntrada, completa = true)
    @Test fun asistenciaEntradaOscuro() = asistencia("asistencia-entrada", true, tecnico, ::estadoSinEntrada)

    // Jornada: abierta, anillo de las horas del día, línea del día, «Tu semana» y «Registrar salida».
    @Test fun asistenciaJornadaClaro() = asistencia("asistencia-jornada", false, tecnico, ::estadoJornadaAbierta, completa = true)
    @Test fun asistenciaJornadaOscuro() = asistencia("asistencia-jornada", true, tecnico, ::estadoJornadaAbierta)
    @Test fun asistenciaJornadaLetraGrandeClaro() = asistencia("asistencia-jornada-letra-grande", false, tecnico, ::estadoJornadaAbierta, fontScale = 1.3f)

    // Equipo (dirección): el anillo de quienes ya entraron, las cuentas y el mapa del equipo en campo, sobre la lista.
    @Test fun asistenciaEquipoClaro() = asistencia("asistencia-equipo", false, direccion, ::estadoEquipo, completa = true)
    @Test fun asistenciaEquipoOscuro() = asistencia("asistencia-equipo", true, direccion, ::estadoEquipo)
    @Test fun asistenciaEquipoLetraGrandeClaro() = asistencia("asistencia-equipo-letra-grande", false, direccion, ::estadoEquipo, fontScale = 1.3f)

    // Trayecto (dirección): el mapa del equipo con sus pines y, debajo, quién está dónde.
    @Test fun asistenciaTrayectoriaClaro() = asistencia("asistencia-trayectoria", false, direccion, ::estadoEquipo, pestana = "Trayecto", completa = true)
    @Test fun asistenciaTrayectoriaOscuro() = asistencia("asistencia-trayectoria", true, direccion, ::estadoEquipo, pestana = "Trayecto")

    // Historial: «Tu semana» sola (la misma tarjeta que va bajo la jornada), con su semana completa y la de hoy resaltada.
    @Composable
    private fun Historial() {
        Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            HistorialSemanaCard(semana())
            HistorialSemanaCard(
                AsistenciaPremiumRules.semana(
                    listOf(
                        AttendanceDayDto(date = "2026-11-23", totalMinutes = 480),
                        AttendanceDayDto(date = "2026-11-24", totalMinutes = 0),
                        AttendanceDayDto(date = "2026-11-25", totalMinutes = 512),
                        AttendanceDayDto(date = "2026-11-26", totalMinutes = 466),
                        AttendanceDayDto(date = "2026-11-27", totalMinutes = 301),
                    ),
                    java.time.LocalDate.of(2026, 11, 29),
                ),
            )
        }
    }

    @Test fun asistenciaHistorialClaro() = capturar("asistencia-historial", false, seleccion = "asis") { Historial() }
    @Test fun asistenciaHistorialOscuro() = capturar("asistencia-historial", true, seleccion = "asis") { Historial() }

    // Guardias (jefes): los fines de semana con quién tiene guardia, en vidrio como el resto.
    private fun estadoGuardias(): GuardiasRangoDto {
        val sabado = java.time.LocalDate.of(2026, 12, 5)
        fun g(id: Long, dia: java.time.LocalDate, nombre: String, estado: String) = GuardiaDto(
            id = id, userId = id, fecha = dia.toString(), persona = PersonaGuardiaDto(id = id, nombre = nombre, puesto = "Técnico"), puedeQuitar = true, estado = estado,
        )
        return GuardiasRangoDto(
            desde = "2026-11-27", hasta = "2027-01-08", hoy = DatosDeCaptura.HOY.toString(), puedeProgramar = true,
            personas = listOf(PersonaGuardiaDto(id = 2, nombre = DatosDeCaptura.BRENDA), PersonaGuardiaDto(id = 5, nombre = DatosDeCaptura.RODRIGO)),
            items = listOf(
                g(1, sabado, DatosDeCaptura.RODRIGO, "PROXIMA"),
                g(2, sabado.plusDays(1), DatosDeCaptura.BRENDA, "PROXIMA"),
                g(3, sabado.plusDays(7), DatosDeCaptura.JOEL, "PROXIMA"),
            ),
        )
    }

    private fun guardias(oscuro: Boolean) {
        val app = compose.activity.application
        entrar(app, direccion)
        val vm = ViewModelProvider(compose.activity)[GuardiasViewModel::class.java]
        val flujo = GuardiasViewModel::class.java.getDeclaredField("_estado").apply { isAccessible = true }.get(vm) as MutableStateFlow<CargaUiState<GuardiasRangoDto>>
        fun poner() { flujo.value = CargaUiState(cargando = false, datos = estadoGuardias()) }
        val vmAsistencia = ViewModelProvider(compose.activity)[ConsoleAttendanceViewModel::class.java]
        fijarSesionDelVm(vmAsistencia, direccion)
        val flujoAsistencia = ConsoleAttendanceViewModel::class.java.getDeclaredField("_state").apply { isAccessible = true }.get(vmAsistencia) as MutableStateFlow<AttendanceUiState>
        fun ponerAsistencia() { flujoAsistencia.value = estadoEquipo() }
        poner(); ponerAsistencia()
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalNxMapaInicio provides mapaInicio, LocalNxMapaModulo provides mapaModulo, LocalUbicacionPropiaFija provides dondeEstoy) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                            BarraDeEstadoDeCaptura()
                            NxLargeTopBar(
                                titulo = "Asistencia",
                                estado = rememberNxCabeceraEstado(),
                                avatar = { NxAvatar(direccion.nombre, fotoUrl = DatosDeCaptura.foto(direccion.nombre), lado = 40.dp) },
                                onAvatar = {},
                            )
                            Column(Modifier.weight(1f).fillMaxWidth()) { ConsoleAttendanceScreen() }
                            NxBottomTabBar(tabs = pestanas("asis"), isSelected = { it == "asis" }, onTabSelected = {})
                        }
                    }
                }
            }
        }
        repeat(8) { poner(); ponerAsistencia(); compose.mainClock.advanceTimeByFrame() }
        compose.onNodeWithText("Guardias").performClick()
        repeat(8) { poner(); ponerAsistencia(); compose.mainClock.advanceTimeByFrame() }
        poner(); ponerAsistencia()
        compose.mainClock.advanceTimeBy(300)
        poner(); ponerAsistencia()
        compose.mainClock.advanceTimeByFrame()
        guardar("asistencia-guardias", oscuro, CapturaMarco.PANTALLA_DP)
    }

    @Test fun asistenciaGuardiasClaro() = guardias(false)
    @Test fun asistenciaGuardiasOscuro() = guardias(true)
}
