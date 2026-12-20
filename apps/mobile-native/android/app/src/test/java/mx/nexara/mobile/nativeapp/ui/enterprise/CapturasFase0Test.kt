package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.KpisEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.WfDefinicionDto
import mx.nexara.mobile.nativeapp.data.api.WfInstanciaDto
import mx.nexara.mobile.nativeapp.data.api.WfPasoDto
import mx.nexara.mobile.nativeapp.data.api.WfPersonaDto
import mx.nexara.mobile.nativeapp.data.api.WfRolDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.inicio.AccesosRapidos
import mx.nexara.mobile.nativeapp.ui.console.inicio.AhoraTarjeta
import mx.nexara.mobile.nativeapp.ui.console.inicio.CeoInicio
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioCeoContenido
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioHeader
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.JornadaTarjeta
import mx.nexara.mobile.nativeapp.ui.console.inicio.SiguientesCard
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
 * Capturas de la Fase 0 del Inicio premium (20-12-2026): el Inicio del técnico (con la jornada abierta y sin entrada) y el de dirección,
 * en claro y en oscuro, con el fondo con profundidad, las superficies de vidrio, el botón de marca y la cabecera con el logo. Cada pantalla
 * se compone como la compone `InicioScreen` (el mismo orden y los mismos composables). Solo con `-Pcapturas=true`; deja los PNG en
 * `app/build/capturas/fase0/`. Las de «antes» salen de `CapturasV2Test` (`7-inicio-tecnico`, `6-inicio-director`) corrida SIN estos cambios.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasFase0Test {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private fun pestanas(tecnico: Boolean) = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = if (tecnico) 3 else null, badgeNeutro = true),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = 1),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    /** 390 × 844 dp con su barra de estado, el fondo con profundidad que pone `InicioScreen` y la barra inferior. Con [completa] y en claro, además, 1180 dp. */
    private fun capturar(nombre: String, oscuro: Boolean, tecnico: Boolean, completa: Boolean = false, contenido: @Composable () -> Unit) {
        val alto = mutableIntStateOf(CapturaMarco.PANTALLA_DP)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                    Column(Modifier.fillMaxWidth().height(alto.intValue.dp)) {
                        BarraDeEstadoDeCaptura()
                        Column(
                            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) { contenido() }
                        NxBottomTabBar(tabs = pestanas(tecnico), isSelected = { it == "inicio" }, onTabSelected = {})
                    }
                }
            }
        }
        avanzar()
        guardar(nombre, oscuro, CapturaMarco.PANTALLA_DP, "")
        if (completa && !oscuro) {
            alto.intValue = CapturaMarco.COMPLETA_DP
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
            compose.waitForIdle()
            avanzar()
            guardar(nombre, oscuro, CapturaMarco.COMPLETA_DP, "-completa")
        }
    }

    private fun avanzar() {
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(1200)
    }

    private fun guardar(nombre: String, oscuro: Boolean, altoDp: Int, sufijo: String) {
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, minOf(bitmap.height, (altoDp * raiz.resources.displayMetrics.density).toInt()))
        val dir = File("build/capturas/fase0").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}$sufijo.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // ── Técnico ─────────────────────────────────────────────────────────────

    // Programada a las 09:00, empezó a las 09:05 (36 min de reloj) después de entrar a las 08:52: la jornada lleva 49 min.
    private val enCurso = MyActivityItemDto(
        id = 156, anNumber = "AN-0156", titulo = DatosDeCaptura.ACTIVIDAD_EN_CURSO, estatus = "En Proceso", coreKind = "tarea",
        cliente = DatosDeCaptura.CLIENTE_SANTA_ELENA, fechaInicio = DatosDeCaptura.hoyA(9, 0),
        evidenceStatus = "EVIDENCE_PHOTOS", aceptacion = "ACEPTADA", inicioRealAt = DatosDeCaptura.hace(36).toString(),
        minutosPlan = 120.0, minutosReales = 36.0, semaforo = "verde", enCurso = true,
        sesionAbiertaDesde = DatosDeCaptura.hace(36).toString(),
    )

    private val siguientes = listOf(
        MyActivityItemDto(id = 157, titulo = "Revisión de cámaras perimetrales", estatus = "Pendiente", coreKind = "tarea", cliente = "Parque Industrial San José", fechaInicio = DatosDeCaptura.hoyA(11, 30), minutosPlan = 60.0),
        MyActivityItemDto(id = 158, titulo = "Instalación de lector facial", estatus = "Pendiente", coreKind = "servicio", cliente = "Hotel Casa Azul", fechaInicio = DatosDeCaptura.hoyA(13, 30), minutosPlan = 90.0),
    )

    private val extras = listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS)

    @Composable
    private fun CabeceraTecnico() {
        InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Diego", unreadCount = 2, onOpenNotifications = {}, nombre = DatosDeCaptura.DIEGO, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO), onAvatar = {})
    }

    @Composable
    private fun InicioTecnico() {
        CabeceraTecnico()
        // La jornada abierta (cápsula de vidrio: la línea y «Comida» · «Registrar salida»).
        JornadaTarjeta(
            jornada = InicioRules.Jornada.EN_JORNADA, titulo = "Mi jornada", detalle = "Entraste 08:52", loading = false, entradaHabilitada = false,
            onEntrada = {}, onSalida = {}, onComida = {}, onVerJornada = {},
            compacta = true, lineaCompacta = "En jornada · entrada 08:52 · GPS activo", trabajadoCompacto = "49 min",
        )
        AhoraTarjeta(a = enCurso, accionEnCurso = false, accionError = null, onPrimary = {}, onDetalle = {}, onPausar = {}, onTerminar = {})
        AccesosRapidos(extras = extras, onAbrir = {})
        Text("Lo que sigue hoy", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
        SiguientesCard(items = siguientes, onOpen = {})
    }

    @Test fun tecnicoClaro() = capturar("tecnico", false, tecnico = true, completa = true) { InicioTecnico() }
    @Test fun tecnicoOscuro() = capturar("tecnico", true, tecnico = true) { InicioTecnico() }

    /** Sin entrada registrada: la acción del día es «Entrada», con el botón de marca (versión de 48 dentro de la tarjeta de la jornada). */
    @Composable
    private fun InicioSinEntrada() {
        CabeceraTecnico()
        JornadaTarjeta(
            jornada = InicioRules.Jornada.SIN_ENTRADA, titulo = "Sin entrada registrada", detalle = "Se toma una foto y tu ubicación al checar", loading = false, entradaHabilitada = true,
            onEntrada = {}, onSalida = {}, onComida = {}, onVerJornada = {},
        )
        AccesosRapidos(extras = extras, onAbrir = {})
    }

    @Test fun sinEntradaClaro() = capturar("tecnico-sin-entrada", false, tecnico = true) { InicioSinEntrada() }
    @Test fun sinEntradaOscuro() = capturar("tecnico-sin-entrada", true, tecnico = true) { InicioSinEntrada() }

    // ── Dirección ───────────────────────────────────────────────────────────

    private fun kpis(pct: Double): KpisEquipoDto =
        moshi.adapter(KpisEquipoDto::class.java).fromJson("""{"equipo":{"totales":{"cumplimientoPct":$pct,"entregas":{"medidas":14,"aTiempo":12}}}}""")!!

    private fun aprobacion(id: Long, tipo: String, entidad: Long, monto: String?, quien: String, rol: String, minutos: Long, base: Instant = DatosDeCaptura.AHORA) = AprobacionPendienteDto(
        id = id,
        createdAt = base.minus(minutos, ChronoUnit.MINUTES).toString(),
        step = WfPasoDto(id = 1, stepNumber = 1, name = "Autorización Dirección"),
        instance = WfInstanciaDto(
            id = id * 10, entityId = entidad, entityType = tipo, currentStep = 1, amount = monto,
            startedBy = WfPersonaDto(id = 5, nombre = quien, role = WfRolDto(rol), avatarUrl = DatosDeCaptura.foto(quien)),
            workflow = WfDefinicionDto(name = "Autorización", steps = listOf(WfPasoDto(id = 1, stepNumber = 1, name = "Autorización Dirección"))),
        ),
    )

    private val equipo = listOf(
        TeamBoardUserDto(id = 1, nombre = DatosDeCaptura.JOEL, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.JOEL), status = "atrasado", currentLateMinutes = 45.0, currentLateReason = "inicio", clockInAt = DatosDeCaptura.hoyA(7, 50)),
        TeamBoardUserDto(id = 2, nombre = DatosDeCaptura.BRENDA, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.BRENDA), status = "sin_actividad", clockInAt = DatosDeCaptura.hoyA(8, 10), idleSinceAt = DatosDeCaptura.hoyA(8, 21)),
        TeamBoardUserDto(id = 3, nombre = DatosDeCaptura.DIEGO, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO), status = "activo", clockInAt = DatosDeCaptura.hoyA(8, 52)),
        TeamBoardUserDto(id = 4, nombre = DatosDeCaptura.MARIANA, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.MARIANA), status = "activo", clockInAt = DatosDeCaptura.hoyA(8, 30)),
        TeamBoardUserDto(id = 5, nombre = DatosDeCaptura.RODRIGO, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.RODRIGO), status = "activo", clockInAt = DatosDeCaptura.hoyA(8, 15)),
        TeamBoardUserDto(id = 6, nombre = DatosDeCaptura.ANDREA, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.ANDREA), status = "activo", clockInAt = DatosDeCaptura.hoyA(8, 40)),
    )

    private val ceo = CeoInicio(
        equipo = equipo,
        revisiones = listOf(RevisionPendienteDto(activityId = 91, titulo = "Mantenimiento de cámaras, bodega", enviadaAt = DatosDeCaptura.hace(70).toString())),
        aprobaciones = listOf(
            aprobacion(1, "PURCHASE_ORDER", 1187, "48720.50", DatosDeCaptura.IVAN, "Almacén", 17 * 60),
            aprobacion(2, "EXPENSE", 482, "1840.00", DatosDeCaptura.RODRIGO, "Técnico", 90),
            aprobacion(3, "VIATIC", 311, "950.00", DatosDeCaptura.BRENDA, "Técnica", 65),
            aprobacion(4, "EXPENSE", 490, "3200.00", DatosDeCaptura.JOEL, "Técnico", 26 * 60),
            aprobacion(5, "QUOTE", 10, "51063.20", DatosDeCaptura.MARIANA, "Ventas", 60),
        ),
        pagos = emptyList(),
        kpis = kpis(86.0),
        kpisAnterior = kpis(82.0),
    )

    @Composable
    private fun InicioDireccion() {
        InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 4, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
        InicioCeoContenido(ceo = ceo, onPizarra = {}, onPendiente = {}, onDesempeno = {}, onPersona = {}, onAsignarConIa = {})
    }

    @Test fun direccionClaro() = capturar("direccion", false, tecnico = false, completa = true) { InicioDireccion() }
    @Test fun direccionOscuro() = capturar("direccion", true, tecnico = false) { InicioDireccion() }
}
