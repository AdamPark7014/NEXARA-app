package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import androidx.activity.ComponentActivity
import androidx.compose.foundation.Canvas as ComposeCanvas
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlin.math.cos
import kotlin.random.Random
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.GpsUserDto
import mx.nexara.mobile.nativeapp.data.api.KpisEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarSinLugarDto
import mx.nexara.mobile.nativeapp.data.api.MiLugarTendenciaDto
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
import mx.nexara.mobile.nativeapp.ui.console.inicio.MapaAhora
import mx.nexara.mobile.nativeapp.ui.console.inicio.CeoInicio
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioCeoContenido
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioHeader
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.JornadaTarjeta
import mx.nexara.mobile.nativeapp.ui.console.inicio.SiguientesCard
import mx.nexara.mobile.nativeapp.ui.console.inicio.TuLugarTarjeta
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
 * Capturas del Inicio A1 «Obra» (Adam, 20-12-2026): el técnico con la franja de MAPA en «Ahora», los accesos en una fila de cuatro y «Tu
 * lugar»; y dirección con el equipo en campo sobre un mapa. Cada pantalla se compone como `InicioScreen` (mismo orden, mismos composables).
 * Solo con `-Pcapturas=true`; deja los PNG en `app/build/capturas/obra/`.
 *
 * OJO con el mapa: Robolectric no puede cargar Google Play Services ni descargar mosaicos, así que aquí el mapa real (`GoogleMap` en modo
 * lite) se sustituye, SOLO en estas capturas, por un mapa dibujado ([MapaDeCaptura]) con el mismo encuadre, el mismo relleno y el logo
 * «Google» aproximado donde Google lo pone. Sirve para revisar la distribución (chips, pines, pliegue); NO es una captura de los mosaicos reales.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasObraTest {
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

    private val mapaDeCaptura: @Composable (List<NxPinMapa>, Modifier, PaddingValues) -> Unit = { pines, modifier, relleno ->
        MapaDeCaptura(pines, modifier, relleno)
    }

    /** 390 × 844 dp con su barra de estado, el fondo con profundidad y la barra inferior. Con [completa] y en claro, además, 1180 dp. */
    private fun capturar(
        nombre: String,
        oscuro: Boolean,
        tecnico: Boolean,
        completa: Boolean = false,
        fontScale: Float = 1f,
        contenido: @Composable () -> Unit,
    ) {
        val alto = mutableIntStateOf(CapturaMarco.PANTALLA_DP)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(
                LocalNxMapaInicio provides mapaDeCaptura,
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
                            NxBottomTabBar(tabs = pestanas(tecnico), isSelected = { it == "inicio" }, onTabSelected = {})
                        }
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
        val dir = File("build/capturas/obra").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}$sufijo.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // ── Técnico ─────────────────────────────────────────────────────────────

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

    // La clínica (Puebla centro) y la persona a ~1.1 km: se ven los dos pines.
    private val lugarClinica = NxPuntoMapa(19.0436, -98.1982)
    private val yo = NxPuntoMapa(19.0529, -98.2051)

    private val miLugar = MiLugarDto(
        periodo = "semana", desde = "2026-12-14", hasta = "2026-12-20", grupo = "campo", tituloGrupo = "Campo y soporte",
        posicion = 3, total = 8, indice = 92.0, nivel = "EN_TIEMPO", promedioGrupo = 85.0, mejorIndice = 120.0, medidas = 6, minimoMedidas = 3,
        tendencia = MiLugarTendenciaDto(indiceAnterior = 88.0, delta = 4.0, sentido = "sube"),
    )

    @Composable
    private fun CabeceraTecnico() {
        InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Diego", unreadCount = 2, onOpenNotifications = {}, nombre = DatosDeCaptura.DIEGO, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO), onAvatar = {})
    }

    @Composable
    private fun InicioTecnico(destino: NxPuntoMapa?, posicion: NxPuntoMapa?, lugar: MiLugarDto? = miLugar) {
        CabeceraTecnico()
        JornadaTarjeta(
            jornada = InicioRules.Jornada.EN_JORNADA, titulo = "Mi jornada", detalle = "Entraste 08:52", loading = false, entradaHabilitada = false,
            onEntrada = {}, onSalida = {}, onComida = {}, onVerJornada = {},
            compacta = true, filaCompacta = "En jornada desde 08:52" to "GPS activo", trabajadoCompacto = "49 min",
        )
        AhoraTarjeta(
            a = enCurso, accionEnCurso = false, accionError = null, onPrimary = {}, onDetalle = {}, onPausar = {}, onTerminar = {},
            destino = destino,
        )
        if (destino != null) MapaAhora(destino = destino, posicion = posicion, lugar = "Clínica San José")
        AccesosRapidos(extras = extras, onAbrir = {})
        TuLugarTarjeta(lugar = lugar, periodo = lugar?.periodo ?: "semana", onPeriodo = {}, onAbrir = null)
        Text("Lo que sigue hoy", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
        SiguientesCard(items = siguientes, onOpen = {})
    }

    @Test fun tecnicoClaro() = capturar("tecnico", false, tecnico = true, completa = true) { InicioTecnico(lugarClinica, yo) }
    @Test fun tecnicoOscuro() = capturar("tecnico", true, tecnico = true, completa = false) { InicioTecnico(lugarClinica, yo) }

    /** La actividad no tiene coordenadas: la tarjeta queda como siempre (sin mapa), ya compacta. */
    @Test fun tecnicoSinMapaClaro() = capturar("tecnico-sin-mapa", false, tecnico = true) { InicioTecnico(null, null) }
    @Test fun tecnicoSinMapaOscuro() = capturar("tecnico-sin-mapa", true, tecnico = true) { InicioTecnico(null, null) }

    /** Sin permiso de ubicación: solo el pin del lugar. */
    @Test fun tecnicoSoloLugarClaro() = capturar("tecnico-solo-lugar", false, tecnico = true) { InicioTecnico(lugarClinica, null) }

    /** Letra grande (130 %): el anillo y los datos se apilan, los accesos pasan a lista; nada se corta. */
    @Test fun tecnicoLetraGrandeClaro() = capturar("tecnico-letra-grande", false, tecnico = true, completa = true, fontScale = 1.3f) { InicioTecnico(lugarClinica, yo) }

    /** «Tu lugar» en sus tres estados: con lugar (semana), mes con baja y «sin lugar aún». */
    @Composable
    private fun EstadosDeTuLugar() {
        Text("Tu lugar", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
        TuLugarTarjeta(lugar = miLugar, periodo = "semana", onPeriodo = {}, onAbrir = {})
        TuLugarTarjeta(
            lugar = miLugar.copy(periodo = "mes", posicion = 1, indice = 118.0, mejorIndice = 118.0, tendencia = MiLugarTendenciaDto(124.0, -6.0, "baja")),
            periodo = "mes", onPeriodo = {}, onAbrir = null,
        )
        TuLugarTarjeta(
            lugar = miLugar.copy(
                posicion = null, indice = 100.0, medidas = 1, tendencia = null,
                sinLugar = MiLugarSinLugarDto("pocas_actividades", "Llevas 1 de 3 actividades medidas esta semana; con 3 entras al ranking."),
            ),
            periodo = "semana", onPeriodo = {}, onAbrir = null,
        )
    }

    @Test fun tuLugarClaro() = capturar("tu-lugar-estados", false, tecnico = true) { EstadosDeTuLugar() }
    @Test fun tuLugarOscuro() = capturar("tu-lugar-estados", true, tecnico = true) { EstadosDeTuLugar() }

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

    private fun gps(id: Long, nombre: String, lat: Double, lng: Double) =
        GpsLocationDto(id = id, usuarioId = id, latitud = lat, longitud = lng, usuario = GpsUserDto(id, nombre))

    private val ubicaciones = listOf(
        gps(1, DatosDeCaptura.JOEL, 19.0612, -98.2290),
        gps(2, DatosDeCaptura.BRENDA, 19.0301, -98.1940),
        gps(3, DatosDeCaptura.DIEGO, 19.0436, -98.1982),
        gps(4, DatosDeCaptura.MARIANA, 19.0705, -98.1760),
        gps(5, DatosDeCaptura.RODRIGO, 19.0188, -98.2205),
        gps(6, DatosDeCaptura.ANDREA, 19.0489, -98.2410),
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
        ubicaciones = ubicaciones,
    )

    @Composable
    private fun InicioDireccion(conMapa: Boolean = true) {
        InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 4, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
        InicioCeoContenido(
            ceo = if (conMapa) ceo else ceo.copy(ubicaciones = null),
            onPizarra = {}, onPendiente = {}, onDesempeno = {}, onPersona = {}, onAsignarConIa = {}, miId = 99L,
        )
    }

    @Test fun direccionClaro() = capturar("direccion", false, tecnico = false, completa = true) { InicioDireccion() }
    @Test fun direccionOscuro() = capturar("direccion", true, tecnico = false) { InicioDireccion() }

    /** Sin ubicaciones (sin permiso, sin señal o nadie con jornada abierta): el mapa no sale y todo lo demás queda igual. */
    @Test fun direccionSinMapaClaro() = capturar("direccion-sin-mapa", false, tecnico = false) { InicioDireccion(conMapa = false) }
}

// ── El mapa dibujado de las capturas (no son mosaicos de Google) ─────────────

@Composable
private fun MapaDeCaptura(pines: List<NxPinMapa>, modifier: Modifier, relleno: PaddingValues) {
    val oscuro = NxTheme.colors.isDark
    ComposeCanvas(modifier.clipToBounds()) {
        val tierra = if (oscuro) Color(0xFF192A2A) else Color(0xFFDCE8DF)
        val manzana = if (oscuro) Color(0xFF1B2831) else Color(0xFFEEF2EA)
        val calle = if (oscuro) Color(0xFF2A3A45) else Color(0xFFFFFFFF)
        val avenida = if (oscuro) Color(0xFF3D5560) else Color(0xFFFCE9B8)
        val agua = if (oscuro) Color(0xFF0D1B25) else Color(0xFFBFDDE6)
        drawRect(tierra, size = size)
        // Manzanas, calles y un río: siempre iguales (semilla fija) para que las capturas se comparen.
        val azar = Random(7)
        repeat(26) {
            val x = azar.nextFloat() * size.width
            val y = azar.nextFloat() * size.height
            drawRect(manzana, topLeft = Offset(x, y), size = Size(30.dp.toPx() + azar.nextFloat() * 50.dp.toPx(), 18.dp.toPx() + azar.nextFloat() * 30.dp.toPx()))
        }
        val rio = Path().apply {
            moveTo(-10f, size.height * 0.15f)
            cubicTo(size.width * 0.3f, size.height * 0.9f, size.width * 0.6f, -size.height * 0.2f, size.width + 10f, size.height * 0.7f)
        }
        drawPath(rio, agua, style = Stroke(width = 14.dp.toPx(), cap = StrokeCap.Round))
        repeat(9) {
            val y = azar.nextFloat() * size.height
            drawLine(calle, Offset(0f, y), Offset(size.width, y + (azar.nextFloat() - 0.5f) * 70.dp.toPx()), strokeWidth = 4.dp.toPx())
        }
        repeat(8) {
            val x = azar.nextFloat() * size.width
            drawLine(calle, Offset(x, 0f), Offset(x + (azar.nextFloat() - 0.5f) * 90.dp.toPx(), size.height), strokeWidth = 4.dp.toPx())
        }
        drawLine(avenida, Offset(0f, size.height * 0.55f), Offset(size.width, size.height * 0.4f), strokeWidth = 7.dp.toPx())

        // El encuadre: el MISMO zoom que calcula `NxMapaGoogle` (zoomPara) sobre el área que deja libre el relleno, con el mismo margen.
        val d = density
        val arriba = relleno.calculateTopPadding().toPx()
        val abajo = relleno.calculateBottomPadding().toPx()
        val altoArea = size.height - arriba - abajo
        val puntos = pines.map { it.punto }
        val margen = if (pines.any { it.tipo != NxPinTipo.LUGAR && it.tipo != NxPinTipo.PROPIA }) 16f else 8f
        val zoom = NxMapaMedidas.zoomPara(puntos, size.width / d, altoArea / d, margen)
        val centro = NxMapaMedidas.centro(puntos)
        val pxPorGrado = (NxMapaMedidas.dpPorGradoLng(zoom) * d).toFloat()
        val k = cos(Math.toRadians(centro.lat)).toFloat()
        fun donde(p: NxPuntoMapa) = Offset(
            x = size.width / 2f + (p.lng - centro.lng).toFloat() * pxPorGrado,
            y = arriba + altoArea / 2f - (p.lat - centro.lat).toFloat() * pxPorGrado / k,
        )

        val pintura = Paint(Paint.ANTI_ALIAS_FLAG)
        // Los pines propios encima de los demás, como el zIndex del mapa real.
        pines.sortedBy { if (it.tipo == NxPinTipo.PROPIA) 1 else 0 }.forEach { pin ->
            val c = donde(pin.punto)
            when (pin.tipo) {
                NxPinTipo.LUGAR -> {
                    val r = 11.dp.toPx()
                    val tip = c
                    val cabeza = Offset(c.x, c.y - 26.dp.toPx())
                    val teal = Color(0xFF1AAE8E)
                    val cola = Path().apply {
                        moveTo(cabeza.x - r * 0.8f, cabeza.y + r * 0.6f)
                        lineTo(tip.x, tip.y)
                        lineTo(cabeza.x + r * 0.8f, cabeza.y + r * 0.6f)
                        close()
                    }
                    drawPath(cola, teal)
                    drawCircle(teal, r, cabeza)
                    drawCircle(Color.White, r * 0.42f, cabeza)
                }
                NxPinTipo.PROPIA -> {
                    drawCircle(Color(0xFF3AA9CC).copy(alpha = 0.28f), 14.dp.toPx(), c)
                    drawCircle(Color.White, 8.dp.toPx(), c)
                    drawCircle(Color(0xFF3AA9CC), 6.dp.toPx(), c)
                }
                else -> {
                    val fondo = when (pin.tipo) {
                        NxPinTipo.PERSONA_ATRASADA -> Color(0xFFC93C3C)
                        NxPinTipo.PERSONA_SIN_ACTIVIDAD -> Color(0xFFB7791F)
                        else -> Color(0xFF168570)
                    }
                    drawCircle(Color.White, 15.dp.toPx(), c)
                    drawCircle(fondo, 13.dp.toPx(), c)
                    pintura.color = android.graphics.Color.WHITE
                    pintura.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                    pintura.textAlign = Paint.Align.CENTER
                    pintura.textSize = 11.dp.toPx()
                    val base = c.y - (pintura.descent() + pintura.ascent()) / 2f
                    drawContext.canvas.nativeCanvas.drawText(InicioMapaIniciales.de(pin.iniciales), c.x, base, pintura)
                }
            }
        }
        // El logo de Google se pone abajo a la izquierda, por encima del relleno: aquí, una marca de texto en el mismo lugar.
        pintura.color = (if (oscuro) android.graphics.Color.argb(200, 230, 235, 240) else android.graphics.Color.argb(190, 95, 99, 104))
        pintura.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        pintura.textAlign = Paint.Align.LEFT
        pintura.textSize = 13.dp.toPx()
        drawContext.canvas.nativeCanvas.drawText("Google", 6.dp.toPx(), size.height - abajo - 6.dp.toPx(), pintura)
    }
}

private object InicioMapaIniciales {
    fun de(iniciales: String?): String = iniciales?.takeIf { it.isNotBlank() } ?: "?"
}
