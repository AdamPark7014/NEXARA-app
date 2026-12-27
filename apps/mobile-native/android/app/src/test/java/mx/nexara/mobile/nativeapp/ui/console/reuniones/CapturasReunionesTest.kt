package mx.nexara.mobile.nativeapp.ui.console.reuniones

import android.app.Application
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.AccesoReunionDto
import mx.nexara.mobile.nativeapp.data.api.AccesoTableroDto
import mx.nexara.mobile.nativeapp.data.api.ActividadBreveDto
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.AcuerdoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.AhoraReunionDto
import mx.nexara.mobile.nativeapp.data.api.AsistenteDto
import mx.nexara.mobile.nativeapp.data.api.AsuntoMinutaDto
import mx.nexara.mobile.nativeapp.data.api.CifraMinutaDto
import mx.nexara.mobile.nativeapp.data.api.CifrasReunionesDto
import mx.nexara.mobile.nativeapp.data.api.DeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.EsperandoDto
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.FaltaEnReunionDto
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.MinutaParaLeerDto
import mx.nexara.mobile.nativeapp.data.api.NotaAcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.NotaTemaDto
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.NotasTramoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.PersonaHistorialDto
import mx.nexara.mobile.nativeapp.data.api.PuedeAcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.PuedeAhoraDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaMinutaDto
import mx.nexara.mobile.nativeapp.data.api.RepartoDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoRepartoDto
import mx.nexara.mobile.nativeapp.data.api.ReunionBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.TableroReunionesDto
import mx.nexara.mobile.nativeapp.data.api.TemaMinutaDto
import mx.nexara.mobile.nativeapp.reuniones.GrabacionActiva
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.BarraDeEstadoDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.CapturaConVentanas
import mx.nexara.mobile.nativeapp.ui.enterprise.DatosDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBottomTabBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLargeTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxCabeceraEstado
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Reuniones en el teléfono, pintadas en la JVM con el mundo de ejemplo de [DatosDeCaptura] (nadie real). Salen en
 * `app/build/capturas/reuniones` con `./gradlew :app:testDebugUnitTest -Pcapturas=true --tests "*CapturasReuniones*"`. Las que
 * terminan en `-completa` usan una pantalla más alta para ver todo lo que en el teléfono queda bajo el dobladillo.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi", application = Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasReunionesTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Before
    fun reloj() = DatosDeCaptura.fijarReloj()

    @After
    fun soltarReloj() = DatosDeCaptura.restaurarReloj()

    // ── La gente ────────────────────────────────────────────────────────────────────────────────

    private fun persona(id: Long, nombre: String, puesto: String? = null) = PersonaBreveDto(id = id, nombre = nombre, avatarUrl = DatosDeCaptura.foto(nombre), puesto = puesto)

    private val valeria = persona(1, DatosDeCaptura.VALERIA)
    private val diego = persona(2, DatosDeCaptura.DIEGO, "Ingeniero de campo")
    private val mariana = persona(3, DatosDeCaptura.MARIANA, "Coordinadora de proyectos")
    private val rodrigo = persona(4, DatosDeCaptura.RODRIGO, "Ingeniero de redes")
    private val andrea = persona(5, DatosDeCaptura.ANDREA, "Encargada de almacén")
    private val ivan = persona(6, DatosDeCaptura.IVAN, "Técnico de servicio")
    private val joel = persona(7, DatosDeCaptura.JOEL, "Técnico instalador")
    private val brenda = persona(8, DatosDeCaptura.BRENDA, "Ingeniera de soporte")
    private val equipo = listOf(valeria, diego, mariana, rodrigo, andrea, ivan, joel, brenda)

    /** Como llega del servidor: por nombre, y quien usa el teléfono marcado. */
    private val paraElegir = equipo.map { if (it == valeria) it.copy(nombre = "${it.nombre} (tú)") else it }.sortedBy { it.nombre.orEmpty().lowercase() }

    private val santaElena = DeQueEsDto("PROYECTO", 10, "Clínica Santa Elena", "Proyecto · Clínica Santa Elena")
    private val parque = DeQueEsDto("SERVICIO", 11, "Parque Industrial San José", "Cliente de servicio · Parque Industrial San José")

    // ── La agenda, las minutas y las llamadas ───────────────────────────────────────────────────

    private val arranque = ReunionDto(
        id = 41, tipo = "EXTRAORDINARIA", titulo = "Arranque de Clínica Santa Elena", fecha = "2026-12-04", horaInicio = "09:30", estado = "PROGRAMADA",
        facilitador = rodrigo, deQueEs = santaElena, medio = "VIDEO", enCurso = true, asistentes = 4, personas = listOf(rodrigo, valeria, diego, mariana), deFuera = 1,
    )
    private val tablero = TableroReunionesDto(
        hoy = "2026-12-04",
        acceso = AccesoTableroDto(convocar = true),
        cifras = CifrasReunionesDto(reunionesHoy = 3, llamadasAtendidasHoy = 4, minutasPorAprobar = 2, acuerdosAbiertos = 7),
        ahora = listOf(
            AhoraReunionDto(
                id = 41, titulo = "Arranque de Clínica Santa Elena", horaInicio = "09:30", convoco = DatosDeCaptura.RODRIGO, medio = "VIDEO",
                desde = DatosDeCaptura.hace(11).toString(), llamadaId = 900, sonando = false, grabando = true,
                dentro = listOf(rodrigo, valeria),
                faltan = listOf(FaltaEnReunionDto(2, DatosDeCaptura.DIEGO, diego.avatarUrl, sonando = true), FaltaEnReunionDto(3, DatosDeCaptura.MARIANA, mariana.avatarUrl, sonando = false)),
                esperando = listOf(EsperandoDto(71, "Laura Méndez", "Clínica Santa Elena")),
                salaCodigo = "k7m2p9", yoDentro = false, puede = PuedeAhoraDto(entrar = true, timbrar = true, admitir = true),
            ),
        ),
        agenda = listOf(
            arranque,
            ReunionDto(id = 42, tipo = "PLANEACION_SEMANAL", titulo = "Revisión semanal de proyectos", fecha = "2026-12-04", horaInicio = "12:00", estado = "PROGRAMADA", facilitador = valeria, deQueEs = DeQueEsDto("INTERNA"), medio = "PERSONA", asistentes = 5, personas = listOf(valeria, rodrigo, andrea, ivan, mariana), deFuera = 0),
            ReunionDto(id = 43, tipo = "REVISION_AVANCES", titulo = "Avance de cámaras perimetrales", fecha = "2026-12-04", horaInicio = "17:00", estado = "PROGRAMADA", facilitador = rodrigo, deQueEs = parque, medio = "VIDEO", asistentes = 3, personas = listOf(rodrigo, joel, brenda), deFuera = 0),
            ReunionDto(id = 44, tipo = "PLANEACION_SEMANAL", titulo = "Compras de la semana", fecha = "2026-12-07", horaInicio = "09:00", estado = "PROGRAMADA", facilitador = ivan, deQueEs = DeQueEsDto("INTERNA"), medio = "PERSONA", asistentes = 2, personas = listOf(ivan, andrea), deFuera = 0),
        ),
    )
    private val minutas = listOf(
        ReunionDto(id = 38, tipo = "REVISION_AVANCES", titulo = "Cierre de obra, Parque Industrial San José", fecha = "2026-12-03", horaInicio = "16:00", estado = "REALIZADA", facilitador = rodrigo, deQueEs = parque, minuta = "POR_APROBAR", medio = "VIDEO", duracionMin = 34, asistentes = 3, personas = listOf(rodrigo, joel, valeria), deFuera = 1),
        ReunionDto(id = 37, tipo = "PLANEACION_SEMANAL", titulo = "Junta de almacén", fecha = "2026-12-03", horaInicio = "09:00", estado = "REALIZADA", facilitador = ivan, deQueEs = DeQueEsDto("INTERNA"), minuta = "ESCRIBIENDO", medio = "PERSONA", duracionMin = 22, asistentes = 2, personas = listOf(ivan, andrea), deFuera = 0),
        ReunionDto(id = 35, tipo = "PLANEACION_SEMANAL", titulo = "Revisión semanal de proyectos", fecha = "2026-11-27", horaInicio = "12:00", estado = "REALIZADA", facilitador = valeria, deQueEs = DeQueEsDto("INTERNA"), minuta = "APROBADA", medio = "PERSONA", duracionMin = 51, asistentes = 5, personas = listOf(valeria, rodrigo, andrea, ivan, mariana), deFuera = 0),
        ReunionDto(id = 34, tipo = "REVISION_AVANCES", titulo = "Llamada con Hotel Casa Azul", fecha = "2026-11-27", horaInicio = "10:20", estado = "REALIZADA", facilitador = mariana, deQueEs = DeQueEsDto("COMERCIAL", 12, "Hotel Casa Azul"), minuta = "APROBADA", medio = "LLAMADA", duracionMin = 9, asistentes = 1, personas = listOf(mariana), deFuera = 1),
        ReunionDto(id = 33, tipo = "EXTRAORDINARIA", titulo = "Arranque de Grupo Textil del Valle", fecha = "2026-11-26", horaInicio = "11:00", estado = "REALIZADA", facilitador = rodrigo, deQueEs = DeQueEsDto("PROYECTO", 13, "Grupo Textil del Valle"), minuta = null, medio = "PERSONA", asistentes = 2, personas = listOf(rodrigo, brenda), deFuera = 0),
    )
    private val historial = listOf(
        LlamadaHistorialDto(id = 801, origen = "INTERNA", estado = "TERMINADA", video = false, inicio = DatosDeCaptura.hace(26).toString(), contestadaAt = DatosDeCaptura.hace(26).toString(), duracionSeg = 312, meetingId = 40, minuta = "POR_APROBAR", yo = true, personas = listOf(quien(valeria), quien(diego))),
        LlamadaHistorialDto(id = 800, origen = "CLIENTE", carril = "SOPORTE", estado = "TERMINADA", video = false, cliente = "Parque Industrial San José", motivo = "Una cámara sin imagen", ticketFolio = "TK-0088", inicio = DatosDeCaptura.hace(95).toString(), contestadaAt = DatosDeCaptura.hace(94).toString(), duracionSeg = 540, meetingId = 39, minuta = "APROBADA", yo = false, personas = listOf(PersonaHistorialDto(nombre = "Laura Méndez", rol = "CLIENTE"), quien(joel))),
        LlamadaHistorialDto(id = 799, origen = "INTERNA", estado = "PERDIDA", video = true, inicio = DatosDeCaptura.hace(130).toString(), yo = true, personas = listOf(quien(andrea), quien(valeria))),
        LlamadaHistorialDto(id = 798, origen = "REUNION", estado = "TERMINADA", video = true, reunion = "Cierre de obra, Parque Industrial San José", inicio = "2026-12-03T22:00:00Z", contestadaAt = "2026-12-03T22:00:00Z", duracionSeg = 2040, meetingId = 38, minuta = "POR_APROBAR", yo = true, personas = listOf(quien(rodrigo), quien(joel), quien(valeria))),
    )

    private fun quien(p: PersonaBreveDto) = PersonaHistorialDto(userId = p.id, foto = p.avatarUrl, nombre = p.nombre, rol = "INTERNO")

    private fun acciones(convoca: Boolean = true) = AccionesReuniones(
        vista = {}, cifra = {}, filtroMinutas = {}, filtroLlamadas = {}, buscar = {}, refrescar = {}, descartarAviso = {}, abrir = {},
        nueva = if (convoca) ({}) else null, grabar = if (convoca) ({}) else null, porAprobar = {}, lecciones = {}, masMinutas = {}, abrirLlamada = {}, masLlamadas = {},
        ahora = AccionesAhora({ _, _ -> }, { _, _, _ -> }, {}, {}, {}, {}),
    )

    @Composable
    private fun Raiz(s: ReunionesUiState, viendo: ViendoReuniones = ViendoReuniones(), convoca: Boolean = true) {
        Marco("Reuniones", raiz = true) {
            ReunionesPantalla(s, HistorialLlamadasUiState(filas = historial, encendidas = true), viendo, yo = 1, instante = DatosDeCaptura.AHORA, enLlamada = false, grabando = false, acciones = acciones(convoca))
        }
    }

    private val lista = ReunionesUiState(cargando = false, tablero = tablero, minutas = minutas)

    @Test
    fun agendaClaro() = capturar("01-agenda-claro.png", tema = false) { Raiz(lista) }

    @Test
    fun agendaOscuro() = capturar("01-agenda-oscuro.png") { Raiz(lista) }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h1500dp-xxhdpi", application = Application::class)
    fun agendaCompleta() = capturar("01-agenda-claro-completa.png", tema = false) { Raiz(lista) }

    @Test @Config(sdk = [35], qualifiers = "w360dp-h1600dp-xxhdpi", application = Application::class)
    fun agendaLetraGrande() = capturar("01b-agenda-360-letra-grande.png", tema = false, letra = 1.3f) { Raiz(lista) }

    /** Quien no convoca (un técnico): ni «Nueva reunión» ni «Grabar», y en lo de ahora solo entrar. */
    @Test
    fun agendaSinConvocar() = capturar("02-agenda-sin-convocar.png", tema = false) {
        val ahora = tablero.ahora.orEmpty().map { it.copy(puede = PuedeAhoraDto(entrar = true, timbrar = false, admitir = false), esperando = emptyList()) }
        Raiz(lista.copy(tablero = tablero.copy(acceso = AccesoTableroDto(false), ahora = ahora, cifras = CifrasReunionesDto(1, 0, 0, 2), agenda = tablero.agenda.orEmpty().take(2))), convoca = false)
    }

    @Test
    fun agendaVacia() = capturar("03-agenda-vacia.png", tema = false) { Raiz(lista.copy(tablero = TableroReunionesDto(hoy = "2026-12-04", acceso = AccesoTableroDto(true), cifras = CifrasReunionesDto(0, 0, 0, 0)))) }

    @Test
    fun agendaSinSenal() = capturar("04-agenda-sin-senal.png", tema = false) { Raiz(lista.copy(sinSenal = true, tablero = tablero.copy(ahora = emptyList()))) }

    @Test
    fun agendaError() = capturar("05-agenda-error.png", tema = false) { Raiz(ReunionesUiState(cargando = false, error = "No hay conexión. Revisa tu internet.")) }

    @Test
    fun minutasClaro() = capturar("06-minutas-claro.png", tema = false) { Raiz(lista, ViendoReuniones(vista = VistaReuniones.MINUTAS)) }

    @Test
    fun minutasOscuro() = capturar("06-minutas-oscuro.png") { Raiz(lista, ViendoReuniones(vista = VistaReuniones.MINUTAS)) }

    @Test
    fun llamadasClaro() = capturar("07-llamadas-claro.png", tema = false) { Raiz(lista, ViendoReuniones(vista = VistaReuniones.LLAMADAS)) }

    @Test
    fun llamadasOscuro() = capturar("07-llamadas-oscuro.png") { Raiz(lista, ViendoReuniones(vista = VistaReuniones.LLAMADAS)) }

    // ── La reunión por dentro ───────────────────────────────────────────────────────────────────

    private val minuta = MinutaDto(
        tituloSugerido = "Cierre de obra, Parque Industrial San José",
        organizaciones = listOf("Parque Industrial San José"),
        resumenEjecutivo = "La obra queda al 92 %. Faltan dos cámaras de la barda norte, que esperan el poste nuevo, y la capacitación de los guardias. El cliente pidió cerrar antes del 18 de diciembre.",
        loMasImportante = listOf("El poste de la barda norte llega el martes 8.", "El cliente acepta el cierre si la capacitación es antes del 16."),
        temas = listOf(
            TemaMinutaDto("Barda norte", "Dos cámaras siguen sin montarse porque el poste viejo no aguanta el peso.", listOf("El proveedor confirmó el poste para el martes.", "Se montan el mismo día."), "Se terminan el miércoles 9.", "en_seguimiento", "Parque Industrial San José"),
            TemaMinutaDto("Capacitación", "Los guardias de los dos turnos necesitan aprender a buscar en la grabación.", listOf("Una sesión por turno, de 40 minutos."), "Se da el lunes 14.", "decidido", "Parque Industrial San José"),
            TemaMinutaDto("Postes para otras obras", "Conviene comprar tres más para no volver a esperar.", emptyList(), "Iván cotiza.", "abierto", "Almacén"),
        ),
        asuntos = listOf(
            AsuntoMinutaDto("Parque Industrial San José", "La obra queda al 92 %. Faltan dos cámaras y la capacitación.", 26),
            AsuntoMinutaDto("Almacén", "Se compran tres postes de reserva.", 8),
        ),
        decisiones = listOf("El acta se firma el 16 de diciembre."),
        acuerdos = listOf(
            AcuerdoMinutaDto("Montar las dos cámaras de la barda norte", "Joel", ReferenciaMinutaDto(7, DatosDeCaptura.JOEL), null, "2026-12-09", "alta", "Parque Industrial San José"),
            AcuerdoMinutaDto("Capacitar a los guardias de los dos turnos", "la de ingeniería", null, listOf(ReferenciaMinutaDto(8, DatosDeCaptura.BRENDA), ReferenciaMinutaDto(4, DatosDeCaptura.RODRIGO)), "2026-12-14", "media", "Parque Industrial San José"),
            AcuerdoMinutaDto("Cotizar tres postes de reserva", "Iván", ReferenciaMinutaDto(6, DatosDeCaptura.IVAN), null, null, "baja", "Almacén"),
        ),
        riesgos = null,
        cifras = listOf(CifraMinutaDto("92 %", "avance de la obra"), CifraMinutaDto("2", "cámaras por montar")),
        proximosPasos = listOf("Confirmar la hora de la entrega del poste."),
        lecciones = listOf("Revisar los postes antes de programar el montaje."),
        fuente = "transcripcion",
    )
    private val cierre = ReunionDetalleDto(
        id = 38, tipo = "REVISION_AVANCES", titulo = "Cierre de obra, Parque Industrial San José", fecha = "2026-12-03", horaInicio = "16:00", estado = "REALIZADA",
        agenda = "1. Avance de la obra\n2. Lo que falta\n3. Fecha de cierre",
        facilitador = rodrigo,
        asistentes = listOf(asiste(rodrigo, true), asiste(joel, true), asiste(valeria, true), asiste(ivan, false)),
        invitadosExternos = listOf(InvitadoExternoDto("Laura Méndez", "Parque Industrial San José", "Gerente de operaciones", "laura@ejemplo.com")),
        acuerdos = emptyList(), videollamada = true, salaCodigo = "k7m2p9", deQueEs = parque, acceso = AccesoReunionDto(conducir = true, videollamada = true, entrar = true),
        minuta = "POR_APROBAR", medio = "VIDEO", duracionMin = 34, enCurso = false, llamadaId = 798,
    )
    private val grabada = EstadoGrabacionDto(
        disponible = true, existe = true, estado = "LISTA", iniciadaAt = "2026-12-03T22:00:00Z", concluidaAt = "2026-12-03T22:34:00Z", total = 34, listas = 34, pendientes = 0,
        duracionMs = 34 * 60_000L, palabras = 4120, totalNotas = 4, minuta = minuta, minutaAt = "2026-12-03T22:37:00Z",
    )
    private val guardados = listOf(
        AcuerdoDto(id = 501, meetingId = 38, tipo = "ACUERDO", descripcion = "Montar las dos cámaras de la barda norte", estado = "PENDIENTE", responsableId = 7, responsable = joel, fechaCompromiso = "2026-12-09", activity = ActividadBreveDto(171, "AN-0171", "Montar las dos cámaras", "Pendiente")),
        AcuerdoDto(id = 502, meetingId = 38, tipo = "ACUERDO", descripcion = "Capacitar a los guardias de los dos turnos", estado = "EN_PROCESO", responsableId = 8, responsable = brenda, fechaCompromiso = "2026-12-14"),
        AcuerdoDto(id = 503, meetingId = 38, tipo = "ACUERDO", descripcion = "Mandar el plano final", estado = "PENDIENTE", responsableId = 4, responsable = rodrigo, fechaCompromiso = "2026-12-02", vencido = true, diasVencido = 2),
        AcuerdoDto(id = 504, meetingId = 38, tipo = "LECCION", descripcion = "Revisar los postes antes de programar el montaje", estado = "PENDIENTE"),
    )

    private fun asiste(p: PersonaBreveDto, vino: Boolean) = AsistenteDto(id = 100 + (p.id ?: 0), userId = p.id, asistio = vino, user = p)

    private val conduce = ReunionDetalleUiState(
        cargando = false, reunion = cierre, puedeConducir = true, miId = 1, hoy = "2026-12-04", buscandoMinuta = false, videollamadasActivas = true,
        grabacion = grabada, propuestas = MinutaRules.propuestasDe(minuta), personas = paraElegir,
    )
    private val aprobada = conduce.copy(
        reunion = cierre.copy(minuta = "APROBADA", acuerdos = guardados),
        grabacion = grabada.copy(acuerdosConfirmadosAt = DatosDeCaptura.hace(4).toString(), aprobadaPor = ReferenciaMinutaDto(1, DatosDeCaptura.VALERIA), reparto = RepartoDto(true, ResultadoRepartoDto(4, 1, 4, emptyList()))),
        propuestas = emptyList(),
    )
    private val porVenir = conduce.copy(
        reunion = cierre.copy(id = 43, titulo = "Avance de cámaras perimetrales", fecha = "2026-12-04", horaInicio = "17:00", estado = "PROGRAMADA", minuta = null, duracionMin = null, llamadaId = null, asistentes = listOf(asiste(rodrigo, false), asiste(joel, false), asiste(brenda, false))),
        grabacion = EstadoGrabacionDto(disponible = true, existe = false), propuestas = emptyList(),
    )
    private val sinNada = conduce.copy(
        reunion = cierre.copy(id = 33, titulo = "Arranque de Grupo Textil del Valle", fecha = "2026-12-04", horaInicio = "08:30", medio = "PERSONA", videollamada = false, salaCodigo = null, minuta = null, duracionMin = null, deQueEs = DeQueEsDto("PROYECTO", 13, "Grupo Textil del Valle"), invitadosExternos = emptyList()),
        grabacion = EstadoGrabacionDto(disponible = true, existe = false), propuestas = emptyList(),
    )

    private val porTocar = AccionesReunion(
        menu = {}, grabacion = AccionesGrabacion({}, {}, {}, {}, {}, {}, {}, {}, {}, {}), porAprobar = AccionesPorAprobar({ _, _ -> }, {}, {}, {}),
        datos = AccionesDatos({}, {}, {}, {}, {}, {}, {}, {}, {}), aprobar = {}, deshacer = {}, mover = { _, _ -> }, crearActividad = {}, abrirActividad = {}, corregirAcuerdo = {},
        registrar = {}, verCompleta = {}, editarMinuta = {}, pdf = {}, sinVoz = {}, permitirMicrofono = {}, ahoraNo = {}, abrirAjustes = {}, reintentar = {}, reintentarMinuta = {}, descartarAviso = {},
    )

    @Composable
    private fun Cerca(s: ReunionDetalleUiState, local: GrabacionActiva.Estado = GrabacionActiva.Estado(), permiso: PermisoMic = PermisoMic.LIBRE, datosAbiertos: Boolean = false) {
        Marco("Reunión", raiz = false) { ReunionDeCerca(s, local, DatosDeCaptura.AHORA, porTocar, permiso, datosAbiertos) }
    }

    @Test
    fun porAprobarClaro() = capturar("10-por-aprobar-claro.png", tema = false) { Cerca(conduce) }

    @Test
    fun porAprobarOscuro() = capturar("10-por-aprobar-oscuro.png") { Cerca(conduce) }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h2300dp-xxhdpi", application = Application::class)
    fun porAprobarCompleta() = capturar("10-por-aprobar-claro-completa.png", tema = false) { Cerca(conduce) }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h2300dp-xxhdpi", application = Application::class)
    fun porAprobarCompletaOscuro() = capturar("10-por-aprobar-oscuro-completa.png") { Cerca(conduce.copy(falta = 1 to "Falta decir a quién le toca «Capacitar a los guardias de los dos turnos»")) }

    @Test @Config(sdk = [35], qualifiers = "w360dp-h2600dp-xxhdpi", application = Application::class)
    fun porAprobarLetraGrande() = capturar("10b-por-aprobar-360-letra-grande.png", tema = false, letra = 1.3f) { Cerca(conduce) }

    @Test
    fun cuentaRegresiva() = capturar("11-repartiendo-en-7.png", tema = false) { Cerca(conduce.copy(quedan = 7, grabacion = grabada.copy(repartirAt = DatosDeCaptura.AHORA.plusSeconds(7).toString()))) }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h1700dp-xxhdpi", application = Application::class)
    fun aprobadaCompleta() = capturar("12-aprobada-claro-completa.png", tema = false) { Cerca(aprobada) }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h1700dp-xxhdpi", application = Application::class)
    fun aprobadaOscuro() = capturar("12-aprobada-oscuro-completa.png") { Cerca(aprobada) }

    @Test
    fun porVenirConduce() = capturar("13-por-venir-claro.png", tema = false) { Cerca(porVenir) }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h1500dp-xxhdpi", application = Application::class)
    fun porVenirCompleta() = capturar("13-por-venir-oscuro-completa.png") { Cerca(porVenir) }

    /** Solo asiste: entra, y nada de lo demás. */
    @Test
    fun porVenirInvitado() = capturar("13b-por-venir-solo-asiste.png", tema = false) {
        Cerca(porVenir.copy(puedeConducir = false, grabacion = null, reunion = porVenir.reunion?.copy(acceso = AccesoReunionDto(conducir = false, videollamada = false, entrar = true))))
    }

    @Test
    fun sinMinuta() = capturar("14-sin-minuta-claro.png", tema = false) { Cerca(sinNada) }

    @Test
    fun grabandoAqui() = capturar("15-grabando-claro.png", tema = false) { Cerca(sinNada, GrabacionActiva.Estado(reunionId = 33, titulo = "Arranque", fase = GrabacionActiva.Fase.GRABANDO, transcurridoMs = 12 * 60_000L + 41_000, nivel = 0.6f, subidas = 12)) }

    @Test
    fun grabandoOscuro() = capturar("15-grabando-oscuro.png") { Cerca(sinNada, GrabacionActiva.Estado(reunionId = 33, titulo = "Arranque", fase = GrabacionActiva.Fase.GRABANDO, transcurridoMs = 12 * 60_000L + 41_000, nivel = 0.6f, subidas = 10, pendientes = 2, sinSenal = true)) }

    @Test
    fun retomar() = capturar("16-retomar.png", tema = false) { Cerca(sinNada.copy(grabacion = EstadoGrabacionDto(disponible = true, existe = true, estado = "GRABANDO", total = 18, listas = 18, pendientes = 0, ultima = 18, duracionMs = 18 * 60_000L), partesEnTelefono = 2)) }

    @Test
    fun escribiendo() = capturar("17-escribiendo-claro.png", tema = false) { Cerca(sinNada.copy(grabacion = EstadoGrabacionDto(disponible = true, existe = true, estado = "CONCLUYENDO", total = 34, listas = 21, pendientes = 13, duracionMs = 34 * 60_000L))) }

    @Test
    fun escribiendoOscuro() = capturar("17-escribiendo-oscuro.png") { Cerca(sinNada.copy(grabacion = EstadoGrabacionDto(disponible = true, existe = true, estado = "CONCLUYENDO", total = 34, listas = 34, pendientes = 0, duracionMs = 34 * 60_000L))) }

    @Test
    fun falla() = capturar("18-falla.png", tema = false) { Cerca(sinNada.copy(grabacion = EstadoGrabacionDto(disponible = true, existe = true, estado = "ERROR", total = 34, listas = 34, pendientes = 0, duracionMs = 34 * 60_000L, error = "No se pudo escribir la minuta. Intenta de nuevo."))) }

    @Test
    fun permisoMicrofono() = capturar("19-permiso-microfono.png", tema = false) { Cerca(sinNada, permiso = PermisoMic.NEGADO) }

    /** Quien estuvo pero no la conduce: la lee, sin aprobar ni corregir. */
    @Test @Config(sdk = [35], qualifiers = "w412dp-h1700dp-xxhdpi", application = Application::class)
    fun lector() = capturar("20-lector-completa.png", tema = false) {
        Cerca(
            aprobada.copy(
                puedeConducir = false, miId = 7, grabacion = null, leer = MinutaParaLeerDto(true, "LISTA", 34 * 60_000L, minuta, "2026-12-03T22:37:00Z", DatosDeCaptura.hace(60).toString(), ReferenciaMinutaDto(1, DatosDeCaptura.VALERIA)),
                reunion = aprobada.reunion?.copy(acceso = AccesoReunionDto(conducir = false, videollamada = false, entrar = true)),
            ),
            datosAbiertos = true,
        )
    }

    // ── Las hojas ───────────────────────────────────────────────────────────────────────────────

    @Composable
    private fun Sobre(s: ReunionDetalleUiState = conduce, hoja: @Composable () -> Unit) {
        Cerca(s)
        hoja()
    }

    private val abiertos = listOf(
        AcuerdoDto(id = 503, meetingId = 38, tipo = "ACUERDO", descripcion = "Mandar el plano final", estado = "PENDIENTE", responsableId = 1, responsable = valeria, fechaCompromiso = "2026-12-02", vencido = true, diasVencido = 2, meeting = ReunionBreveDto(38, "Cierre de obra, Parque Industrial San José"), mio = true, puede = PuedeAcuerdoDto(mover = true, abrirReunion = true, crearActividad = true)),
        AcuerdoDto(id = 501, meetingId = 38, tipo = "ACUERDO", descripcion = "Montar las dos cámaras de la barda norte", estado = "EN_PROCESO", responsableId = 7, responsable = joel, fechaCompromiso = "2026-12-09", activity = ActividadBreveDto(171, "AN-0171", "Montar las dos cámaras", "En Proceso"), meeting = ReunionBreveDto(38, "Cierre de obra, Parque Industrial San José"), mio = false, puede = PuedeAcuerdoDto(mover = true, abrirReunion = true, crearActividad = false)),
        AcuerdoDto(id = 499, meetingId = 35, tipo = "ACUERDO", descripcion = "Pasar la lista de herramienta que falta", estado = "PENDIENTE", responsableId = 6, responsable = ivan, meeting = ReunionBreveDto(35, "Revisión semanal de proyectos"), cumplidoPorActividad = true, mio = false, puede = PuedeAcuerdoDto(mover = false, abrirReunion = true, crearActividad = false)),
    )

    @Composable
    private fun HojaDeAbiertos() {
        Raiz(lista)
        NxSheet(onDismiss = {}, titulo = "Acuerdos abiertos", subtitulo = "Lo que se quedó de hacer en una reunión y sigue sin cumplirse.", fraccionDeAlto = 0.92f) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                AcuerdosAbiertos(AcuerdosAbiertosUiState(acuerdos = abiertos), {}, { _, _ -> }, {}, {}, {})
            }
        }
    }

    @Test
    fun acuerdosAbiertosClaro() = capturar("30-acuerdos-abiertos-claro.png", tema = false) { HojaDeAbiertos() }

    @Test
    fun acuerdosAbiertosOscuro() = capturar("30-acuerdos-abiertos-oscuro.png") { HojaDeAbiertos() }

    @Test
    fun aQuienLeToca() = capturar("31-a-quien-le-toca.png", tema = false) { Sobre { HojaResponsable(conduce.propuestas[1], conduce, {}, {}, {}) } }

    @Test
    fun corregirPropuesto() = capturar("32-corregir-propuesto.png", tema = false) { Sobre { HojaAcuerdoPropuesto(conduce.propuestas[0], false, { id -> equipo.find { it.id == id } }, conduce, {}, {}, {}, {}) } }

    @Test
    fun acuerdoNuevo() = capturar("33-acuerdo-nuevo.png", tema = false) { Sobre(aprobada) { HojaAcuerdo(null, aprobada, {}, {}, {}, {}) } }

    @Test
    fun acuerdoCorregirConError() = capturar("33b-acuerdo-corregir-error.png") { Sobre(aprobada) { HojaAcuerdo(guardados[0], aprobada.copy(avisoError = "No hay conexión. Revisa tu internet."), {}, {}, {}, {}) } }

    @Test
    fun pasarLista() = capturar("34-pasar-lista.png", tema = false) { Sobre { HojaAsistencia(cierre, conduce, {}, {}, {}) } }

    @Test
    fun invitados() = capturar("35-invitados.png", tema = false) { Sobre { HojaInvitados(cierre.invitadosExternos.orEmpty(), conduce, {}, {}) } }

    @Test
    fun misNotas() = capturar("36-mis-notas.png", tema = false) { Sobre(sinNada) { HojaMisNotas(sinNada, {}, {}) } }

    @Test
    fun notasPorTramo() = capturar("37-notas-por-tramo.png", tema = false) {
        Sobre {
            HojaNotasPorTramo(
                listOf(
                    NotasGuardadasDto(1, 9, 0, 9 * 60_000L, 1100, NotasTramoDto(temas = listOf(NotaTemaDto("Barda norte", listOf("Faltan dos cámaras.", "El poste llega el martes."))), acuerdos = listOf(NotaAcuerdoDto("Montar las dos cámaras", "Joel", "miércoles 9", "alta")))),
                    NotasGuardadasDto(10, 18, 9 * 60_000L, 18 * 60_000L, 900, NotasTramoDto(temas = listOf(NotaTemaDto("Capacitación", listOf("Una sesión por turno."))), decisiones = listOf("El acta se firma el 16."), preguntas = listOf("¿Quién abre el cuarto de monitoreo?"))),
                    NotasGuardadasDto(19, 26, 18 * 60_000L, 26 * 60_000L, 30, NotasTramoDto()),
                ),
                {},
            )
        }
    }

    @Test
    fun editarMinuta() = capturar("38-editar-minuta.png", tema = false) { Sobre { HojaEditarMinuta(minuta, conduce, {}, {}) } }

    @Test
    fun minutaCompleta() = capturar("39-minuta-completa-claro.png", tema = false) { Sobre { HojaMinutaCompleta("Cierre de obra, Parque Industrial San José", minuta, false, {}, {}, {}) } }

    @Test
    fun minutaCompletaOscuro() = capturar("39-minuta-completa-oscuro.png") { Sobre { HojaMinutaCompleta("Cierre de obra, Parque Industrial San José", minuta, false, {}, {}, {}) } }

    @Test
    fun quienesEstan() = capturar("40-quienes-estan.png", tema = false) {
        Raiz(lista)
        HojaPersonas(titulo = "¿Quién está en la reunión?", subtitulo = "Solo ellos y sus jefes verán la reunión, la minuta y los acuerdos. Dirección las ve todas.", personas = paraElegir, elegidas = setOf(2, 4), varias = true, onDismiss = {}, onConfirmar = {}, etiqueta = { "Empezar a grabar" }, nota = "A los de fuera los agregas después, en los datos de la reunión.")
    }

    /** La hoja salía sin nadie: no se podía convocar (26-12-2026). */
    @Test
    fun laHojaDePersonasEnsenaALaGente() {
        capturar("40-quien-va.png", tema = false) {
            HojaPersonas(titulo = "¿Quién va?", personas = paraElegir, elegidas = emptySet(), varias = true, onDismiss = {}, onConfirmar = {})
        }
        compose.onNode(hasText(paraElegir.first().nombre.orEmpty()) and hasClickAction()).assertIsDisplayed()
    }

    @Test @Config(sdk = [35], qualifiers = "w412dp-h1600dp-xxhdpi", application = Application::class)
    fun nueva() = capturar("41-nueva-reunion-completa.png", tema = false) {
        Raiz(lista)
        NuevaReunionScreen(onCreada = {}, onSalir = {})
    }

    // ── El teléfono ─────────────────────────────────────────────────────────────────────────────

    /** La cabecera y la barra de abajo, como las pone la app. */
    @Composable
    private fun Marco(titulo: String, raiz: Boolean, contenido: @Composable () -> Unit) {
        Column(Modifier.fillMaxSize().nxFondoProfundo()) {
            BarraDeEstadoDeCaptura()
            if (raiz) {
                NxLargeTopBar(titulo = titulo, estado = rememberNxCabeceraEstado(), onBack = {}, moduloIcono = IconosModulo.Reuniones, moduloClave = "reuniones")
            } else {
                NxTopBar(title = titulo, onBack = {})
            }
            Column(Modifier.weight(1f).fillMaxWidth()) { contenido() }
            NxBottomTabBar(
                tabs = listOf(
                    NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", dibujo = "tab-inicio"),
                    NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", dibujo = "tab-actividades"),
                    NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", dibujo = "tab-chat"),
                    NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", dibujo = "tab-asistencia"),
                    NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView, dibujo = "tab-modulos"),
                ),
                isSelected = { it == "mas" },
                onTabSelected = {},
            )
        }
    }

    private fun capturar(nombre: String, tema: Boolean = true, letra: Float = 1f, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.activity.setContent {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, fontScale = letra)) {
                NexaraTheme(darkTheme = tema) { contenido() }
            }
        }
        repeat(6) {
            compose.mainClock.advanceTimeBy(400)
            shadowOf(Looper.getMainLooper()).idle()
        }
        CapturaConVentanas.guardar(compose.activity, File("build/capturas/reuniones", nombre))
    }
}
