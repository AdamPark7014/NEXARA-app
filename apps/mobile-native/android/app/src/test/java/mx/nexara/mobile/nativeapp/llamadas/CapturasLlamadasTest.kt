package mx.nexara.mobile.nativeapp.llamadas

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color as AColor
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.AtiendeDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.ChatPeerDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaClienteDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto
import mx.nexara.mobile.nativeapp.data.api.PaseDto
import mx.nexara.mobile.nativeapp.data.api.ResumenClienteDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.TurnoDto
import mx.nexara.mobile.nativeapp.ui.chat.ChatCabeceraTitulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.reuniones.HojaInvitarCliente
import mx.nexara.mobile.nativeapp.ui.console.reuniones.HojaResumenCliente
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ResumenClienteBloque
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ReunionDetalleUiState
import mx.nexara.mobile.nativeapp.ui.console.reuniones.VideollamadaBloque
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCoreTopAppBarColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Llamadas pintadas en la JVM, sin sesión, sin red y sin LiveKit, para enseñarlas antes de subir. No corre en las
 * pruebas normales: `./gradlew :app:testDebugUnitTest -Pcapturas=true --tests "*CapturasLlamadasTest*"`.
 * Deja los PNG en `app/build/capturas/llamadas/`. La pantalla de llamada siempre es oscura (como la del teléfono);
 * el chat y Reuniones se pintan en claro y oscuro. El menú del chat y la tarjeta de Reuniones se arman con las mismas
 * piezas que la pantalla real (la pantalla completa necesita su ViewModel y el servidor).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w412dp-h915dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasLlamadasTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val ahora = System.currentTimeMillis()

    private val llamadaCliente = LlamadaDto(
        id = 41,
        origen = "CLIENTE",
        carril = "SOPORTE",
        estado = "EN_CURSO",
        video = false,
        motivo = "La cámara 4 no graba desde ayer",
        cliente = "Farmacias Aurora",
        participantes = listOf(
            ParticipanteDto(id = 1, userId = 900, nombre = "Luis Hernández", estado = "DENTRO"),
            ParticipanteDto(id = 2, userId = 901, nombre = "Rosa Méndez", empresa = "Farmacias Aurora", estado = "DENTRO"),
        ),
    )

    private val llamadaReunion = LlamadaDto(
        id = 42,
        origen = "REUNION",
        estado = "EN_CURSO",
        video = true,
        motivo = "Revisión semanal de proyectos",
        meetingId = 7,
    )

    @Test
    fun entrante() = capturar("01-entrante.png") { pantallaEntrante() }

    @Composable
    private fun pantallaEntrante() {
        Fondo {
            Entrante(
                de = "Farmacias Aurora · Sucursal 102",
                nota = "Soporte · La cámara 4 no graba desde ayer",
                video = false,
                ocupado = false,
                aviso = null,
                contestar = {},
                rechazar = {},
            )
        }
    }

    @Test
    fun entranteVideo() = capturar("01b-entrante-video.png") {
        Fondo {
            Entrante(de = "Luis Hernández", nota = null, video = true, ocupado = false, aviso = null, contestar = {}, rechazar = {})
        }
    }

    @Test
    fun vozEnCurso() = capturar("02-voz-en-curso.png") { pantallaVoz() }

    @Composable
    private fun pantallaVoz(camara: Boolean = false) {
        Fondo {
            EnCurso(
                SesionLlamada(
                    llamadaId = 41,
                    llamada = llamadaCliente,
                    conectado = true,
                    microfono = true,
                    camara = camara,
                    contestadaMs = ahora - 134_000,
                    mosaico = listOf(
                        Cuadro("yo", "Tú", null, local = true, hablando = false),
                        Cuadro("900", "Luis Hernández", null, local = false, hablando = true),
                        Cuadro("901", "Rosa Méndez · Farmacias Aurora", null, local = false, hablando = false),
                    ),
                ),
                ocupado = false,
                aviso = null,
                repo = LlamadasRepository(compose.activity),
                onCerrar = {},
            )
        }
    }

    @Test
    fun videoMosaico() = capturar("03-video-mosaico.png") { pantallaVideo() }

    @Composable
    private fun pantallaVideo() {
        Fondo {
            EnCurso(
                SesionLlamada(
                    llamadaId = 42,
                    llamada = llamadaReunion,
                    conectado = true,
                    microfono = false,
                    camara = true,
                    contestadaMs = ahora - 1_265_000,
                    mosaico = listOf(
                        Cuadro("yo", "Tú", null, local = true, hablando = false),
                        Cuadro("900", "Luis Hernández", null, local = false, hablando = true),
                        Cuadro("902", "Teresa Ruiz", null, local = false, hablando = false),
                        Cuadro("903", "Antonio Gómez", null, local = false, hablando = false),
                    ),
                ),
                ocupado = false,
                aviso = null,
                repo = LlamadasRepository(compose.activity),
                onCerrar = {},
            )
        }
    }

    // Acostada: teléfono horizontal (844 × 390), tableta (1280 × 800) y pantalla de sala (1920 × 1080).
    @Test @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    fun entranteHorizontal() = capturar("07-horizontal-entrante.png") { pantallaEntrante() }

    @Test @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    fun vozHorizontal() = capturar("07-horizontal-voz.png") { pantallaVoz() }

    @Test @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    fun videoHorizontal() = capturar("07-horizontal-video.png") { pantallaVideo() }

    @Test @Config(sdk = [35], qualifiers = "w1280dp-h800dp-xhdpi", application = android.app.Application::class)
    fun entranteTableta() = capturar("08-tableta-entrante.png") { pantallaEntrante() }

    @Test @Config(sdk = [35], qualifiers = "w1280dp-h800dp-xhdpi", application = android.app.Application::class)
    fun videoTableta() = capturar("08-tableta-video.png") { pantallaVideo() }

    @Test @Config(sdk = [35], qualifiers = "w1920dp-h1080dp-mdpi", application = android.app.Application::class)
    fun vozSala() = capturar("09-sala-voz.png") { pantallaVoz() }

    @Test @Config(sdk = [35], qualifiers = "w800dp-h1280dp-xhdpi", application = android.app.Application::class)
    fun videoTabletaDePie() = capturar("08-tableta-de-pie-video.png") { pantallaVideo() }

    private val equipo = listOf(
        ColegaDto(id = 910, nombre = "Teresa Ruiz", puesto = "Soporte técnico", area = "SOPORTE", areaNombre = "Soporte", enLlamada = false),
        ColegaDto(id = 911, nombre = "Antonio Gómez", puesto = "Técnico de campo", area = "SOPORTE", areaNombre = "Soporte", enLlamada = true),
        ColegaDto(id = 912, nombre = "Liz Paredes", puesto = "Ventas", area = "COMERCIAL", areaNombre = "Clientes y cotizaciones", enLlamada = false),
        ColegaDto(id = 913, nombre = "Miguel Ángel Torres", puesto = "Director", area = "DIRECCION", areaNombre = "Dirección", enLlamada = false),
        ColegaDto(id = 914, nombre = "Daniela Cruz", puesto = "Recursos humanos", enLlamada = false),
        ColegaDto(id = 915, nombre = "Luis Hernández", puesto = "Almacén", enLlamada = true),
    )

    @Test
    fun agregarPersona() = capturar("04-agregar-persona.png") { hojaElegir("sumar", elegido = null) }

    @Test
    fun agregarElegido() = capturar("04a-agregar-elegido.png") { hojaElegir("sumar", elegido = equipo[2]) }

    @Test
    fun pasarLlamada() = capturar("04b-pasar-sin-elegir.png") { hojaElegir("pasar", elegido = null) }

    @Test
    fun pasarElegido() = capturar("04c-pasar-presentar-o-directo.png") { hojaElegir("pasar", elegido = equipo[0]) }

    @Test
    @Config(qualifiers = "w360dp-h780dp-xxhdpi")
    fun pasarElegido360() = capturar("04d-pasar-360.png") { hojaElegir("pasar", elegido = equipo[0]) }

    @Test
    @Config(qualifiers = "w844dp-h390dp-land-xxhdpi")
    fun pasarHorizontal() = capturar("04e-pasar-horizontal.png") { hojaElegir("pasar", elegido = equipo[0]) }

    @Test
    @Config(qualifiers = "w360dp-h780dp-xxhdpi")
    fun vozConCamara360() = capturar("02b-voz-360-seis-botones.png") { pantallaVoz(camara = true) }

    /** Clientes de ejemplo (nombres inventados) para «Clientes · cuenta principal» (18-12-2026). */
    private val clientes = listOf(
        ClienteInvitableDto(clienteId = 31, nombre = "Clínica Norte", contacto = "Laura Méndez", conPortal = true, conCorreo = true),
        ClienteInvitableDto(clienteId = 32, nombre = "Farmacias del Valle", contacto = "Óscar Ibarra", conPortal = false, conCorreo = true),
    )

    @Test
    fun agregarConClientes() = capturar("04f-agregar-con-clientes.png") { hojaElegir("sumar", elegido = null, conClientes = true) }

    @Test
    fun agregarClienteElegido() = capturar("04g-agregar-cliente-elegido.png") {
        hojaElegir("sumar", elegido = null, conClientes = true, cliente = clientes[0])
    }

    @OptIn(ExperimentalMaterial3Api::class)
    @Composable
    private fun hojaElegir(modo: String, elegido: ColegaDto?, conClientes: Boolean = false, cliente: ClienteInvitableDto? = null) {
        Fondo { Box(Modifier.fillMaxSize()) }
        // Igual que EnCurso: la hoja oscura sobre la llamada.
        ModalBottomSheet(
            onDismissRequest = {},
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Superficie,
            sheetMaxWidth = 640.dp,
        ) {
            AgregarPersona(
                llamadaId = 41,
                modo = modo,
                yaEstan = setOf(900L, 901L),
                repo = LlamadasRepository(compose.activity),
                conClientes = conClientes,
                colegasIniciales = if (conClientes) equipo.take(3) else equipo,
                elegidoInicial = elegido,
                clientesIniciales = if (conClientes) clientes else null,
                clienteInicial = cliente,
            ) {}
        }
    }

    // ── 24-12-2026: minuta, sala de espera y detalles, como en la web ──

    private val llamadaConEspera = LlamadaDto(
        id = 43,
        origen = "REUNION",
        estado = "EN_CURSO",
        video = true,
        motivo = "Avance de obra Clínica Norte",
        meetingId = 8,
        participantes = listOf(
            ParticipanteDto(id = 1, userId = 1, nombre = "Miguel Ángel Torres", puesto = "Director", rol = "PERSONAL", estado = "DENTRO"),
            ParticipanteDto(id = 2, userId = 900, nombre = "Luis Hernández", puesto = "Supervisor de obra", rol = "PERSONAL", estado = "DENTRO"),
            ParticipanteDto(id = 3, userId = 902, nombre = "Teresa Ruiz", puesto = "Soporte técnico", rol = "PERSONAL", estado = "SONANDO"),
            ParticipanteDto(id = 4, nombre = "Óscar Ibarra", empresa = "Constructora del Valle", rol = "INVITADO", estado = "ESPERANDO"),
        ),
    )

    private val notas = listOf(
        "Decisión: el rack se queda en el cuarto de sistemas",
        "Acuerdo: mandar el plano corregido (Luis)",
        "Cámaras: faltan dos en el acceso de urgencias",
    )

    private fun sesionConMinuta(l: LlamadaDto, vararg cuadros: Cuadro) = SesionLlamada(
        llamadaId = l.id ?: 0,
        llamada = l,
        conectado = true,
        contestadaMs = ahora - 754_000,
        minuta = true,
        grabando = true,
        notas = notas,
        mosaico = cuadros.toList(),
    )

    @Composable
    private fun pantallaMinuta(l: LlamadaDto) {
        Fondo {
            EnCurso(
                sesionConMinuta(
                    l,
                    Cuadro("yo", "Tú", null, local = true, hablando = false),
                    Cuadro("900", "Luis Hernández", null, local = false, hablando = true),
                ),
                ocupado = false,
                aviso = null,
                repo = LlamadasRepository(compose.activity),
                onCerrar = {},
            )
        }
    }

    @Test
    fun minutaYEspera() = capturar("10-minuta-y-sala-de-espera.png") { pantallaMinuta(llamadaConEspera) }

    @Test @Config(sdk = [35], qualifiers = "w360dp-h640dp-xxhdpi", application = android.app.Application::class)
    fun minutaYEspera360() = capturar("10b-minuta-y-sala-de-espera-360.png") { pantallaMinuta(llamadaConEspera) }

    @Test @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    fun minutaHorizontal() = capturar("10c-minuta-horizontal.png") { pantallaMinuta(llamadaConEspera.copy(participantes = llamadaConEspera.participantes?.take(3))) }

    @Test
    fun detallesReunion() = capturar("11-detalles-reunion.png") { hojaDetalles(sesionConMinuta(llamadaConEspera)) }

    @Test
    fun detallesCliente() = capturar("11b-detalles-cliente.png") {
        hojaDetalles(
            sesionConMinuta(
                llamadaCliente.copy(
                    ticketFolio = "TK-0102",
                    recepcion = listOf(
                        TurnoDto("ia", "Hola, soy el asistente de NEXARA. ¿En qué le ayudo?"),
                        TurnoDto("cliente", "La cámara 4 no graba desde ayer"),
                        TurnoDto("ia", "Lo comunico con Soporte."),
                    ),
                ),
            ).copy(notas = emptyList()),
        )
    }

    @OptIn(ExperimentalMaterial3Api::class)
    @Composable
    private fun hojaDetalles(sesion: SesionLlamada) {
        Fondo { Box(Modifier.fillMaxSize()) }
        ModalBottomSheet(onDismissRequest = {}, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Superficie, sheetMaxWidth = 640.dp) {
            DetallesLlamada(sesion, yoId = 1L, admitiendo = null, alAdmitir = { _, _ -> }) {}
        }
    }

    // ── El cliente llama desde su portal ──

    private val recepcion = SesionCliente(
        abierta = true,
        llamada = LlamadaClienteDto(id = 50, estado = "RECEPCION"),
        dice = "Hola, soy el asistente de NEXARA. ¿En qué le ayudo?",
        botones = true,
        hablando = true,
    )

    @Composable
    private fun pantallaCliente(s: SesionCliente) { Fondo { LlamadaClientePantalla(s, sala = null, acciones = AccionesCliente()) } }

    @Test
    fun clienteAsistente() = capturar("12-cliente-asistente.png") { pantallaCliente(recepcion) }

    @Test @Config(sdk = [35], qualifiers = "w360dp-h640dp-xxhdpi", application = android.app.Application::class)
    fun clienteAsistente360() = capturar("12b-cliente-asistente-360.png") { pantallaCliente(recepcion) }

    @Test @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    fun clienteAsistenteHorizontal() = capturar("12c-cliente-asistente-horizontal.png") { pantallaCliente(recepcion) }

    @Test
    fun clienteHablando() = capturar("12d-cliente-hablando.png") { pantallaCliente(recepcion.copy(botones = false, hablando = false, escuchando = true)) }

    @Test
    fun clienteComunicando() = capturar("13-cliente-comunicando.png") {
        pantallaCliente(SesionCliente(abierta = true, llamada = LlamadaClienteDto(id = 50, estado = "SONANDO", carril = "SOPORTE", area = "Soporte", pase = PaseDto("wss://ejemplo", "x")), sala = EstadoSala(conectado = true)))
    }

    @Test
    fun clienteEnLlamada() = capturar("14-cliente-en-llamada.png") {
        pantallaCliente(
            SesionCliente(
                abierta = true,
                llamada = LlamadaClienteDto(id = 50, estado = "EN_CURSO", carril = "SOPORTE", area = "Soporte", atiende = listOf(AtiendeDto("Teresa", "Soporte técnico")), pase = PaseDto("wss://ejemplo", "x")),
                desdeMs = ahora - 92_000,
                sala = EstadoSala(
                    conectado = true,
                    mosaico = listOf(Cuadro("u:902", "Teresa Ruiz", null, local = false, hablando = true), Cuadro("c:30", "Tú", null, local = true, hablando = false)),
                ),
            ),
        )
    }

    @Test
    fun clienteNadieContesto() = capturar("15-cliente-nadie-contesto.png") { pantallaCliente(SesionCliente(abierta = true, llamada = LlamadaClienteDto(id = 50, estado = "PERDIDA", carril = "SOPORTE"))) }

    // ── Reuniones: invitar cliente y resumen para el cliente ──

    @Test
    fun reunionInvitarClaro() = capturar("16-reunion-videollamada-claro.png", tema = false) { bloqueReunion() }

    @Test
    fun reunionInvitarOscuro() = capturar("16-reunion-videollamada-oscuro.png", tema = true) { bloqueReunion() }

    @Composable
    private fun bloqueReunion() {
        Column(Modifier.fillMaxSize().background(NxTheme.colors.surface).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            VideollamadaBloque(
                ReunionDetalleDto(id = 8, titulo = "Avance de obra Clínica Norte", estado = "PROGRAMADA", videollamada = true, salaCodigo = "K7P-42Q"),
                conduce = true,
                s = ReunionDetalleUiState(
                    clientesInvitables = clientes,
                    videollamadasActivas = true,
                    invitacion = ClienteInvitadoDto(cliente = "Clínica Norte", enSala = true, porCorreo = true),
                ),
                onEntrar = {}, onAlternar = {}, onCopiar = {}, onCompartir = {}, onInvitarCliente = {},
            )
            ResumenClienteBloque(resumen, carril = null) {}
        }
    }

    private val resumen = ResumenClienteDto(
        llamadaId = 41,
        meetingId = 9,
        terminada = true,
        minuta = "LISTA",
        borrador = "Gracias por su llamada. Revisamos la cámara 4: el disco del grabador estaba lleno.\n\nQuedamos en:\n· Cambiar el disco el viernes por la mañana.\n· Avisarle a Laura Méndez cuando quede grabando.",
    )

    @Test
    fun invitarCliente() = capturar("17-invitar-cliente.png", tema = false) {
        HojaInvitarCliente(clientes, enviando = false, error = null, onDismiss = {}, onInvitar = {}, elegidoInicial = clientes[0].clienteId)
    }

    @Test
    fun resumenCliente() = capturar("18-resumen-cliente.png", tema = false) {
        HojaResumenCliente(resumen, guardia = null, enviando = false, error = null, onDismiss = {}, onCorregir = {}, onMandar = { _, _ -> })
    }

    @Test
    fun resumenGuardia() = capturar("18b-resumen-cliente-guardia.png", tema = true) {
        HojaResumenCliente(resumen, guardia = "El texto menciona un precio. Al cliente solo se le mandan precios en su cotización.", enviando = false, error = null, onDismiss = {}, onCorregir = {}, onMandar = { _, _ -> })
    }

    @Test
    fun chatMenuClaro() = capturar("05-chat-menu-llamar-claro.png", tema = false) { chatMenu() }

    @Test
    fun chatMenuOscuro() = capturar("05-chat-menu-llamar-oscuro.png", tema = true) { chatMenu() }

    /** Sala de un cliente: la misma regla que ChatScreen (`destinatarios` + `conversacionConCliente`) quita los dos íconos. */
    @Test
    fun chatSalaCliente() = capturar("05c-chat-sala-cliente-sin-llamar.png", tema = false) {
        chatMenu(
            ChatChannelDto(id = 14, name = "Clínica Norte", kind = "PRIVATE", slug = "servicio-30"),
            "Sala del cliente",
            miembros = listOf(1L, 8L, 13L),
        )
    }

    @OptIn(ExperimentalMaterial3Api::class)
    @Composable
    private fun chatMenu(
        canal: ChatChannelDto = ChatChannelDto(id = 3, name = "Luis Hernández", kind = "DIRECT", peer = ChatPeerDto(id = 900, nombre = "Luis Hernández")),
        subtitulo: String = "Mensaje directo",
        miembros: List<Long>? = null,
    ) {
        // La misma regla que ChatScreen: sin destinatarios (por ejemplo, con un cliente) no salen los íconos.
        val aQuien = LlamadaTextos.destinatarios(
            kind = canal.kind,
            peerId = canal.peer?.id,
            miembros = miembros,
            yoId = 1L,
            supervisada = false,
            conCliente = LlamadaTextos.conversacionConCliente(null, canal.slug),
        )
        Column(Modifier.fillMaxSize().background(NxTheme.colors.surface)) {
            TopAppBar(
                colors = NxCoreTopAppBarColors(),
                title = { ChatCabeceraTitulo(canal, subtitulo) },
                navigationIcon = { IconButton(onClick = {}) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver") } },
                // Igual que ChatScreen (18-12-2026): llamar y videollamada a la vista, sin menú de por medio.
                actions = {
                    if (aQuien.isNotEmpty()) {
                        IconButton(onClick = {}) { Icon(Icons.Default.Call, "Llamar") }
                        IconButton(onClick = {}) { Icon(Icons.Default.Videocam, "Videollamada") }
                    }
                },
            )
        }
    }

    @Test
    fun reunionClaro() = capturar("06-reunion-entrar-claro.png", tema = false) { reunion() }

    @Test
    fun reunionOscuro() = capturar("06-reunion-entrar-oscuro.png", tema = true) { reunion() }

    @Composable
    private fun reunion() {
        Column(
            Modifier.fillMaxSize().background(NxTheme.colors.surface).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            MoreTarjeta {
                Text("Revisión semanal de proyectos", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
                Text("mié 17 dic · 10:00 a. m.", style = MaterialTheme.typography.labelMedium, color = NxColors.Slate)
                NxStatusChip("Programada", NxTone.Info)
                Text("Conduce: Luis Hernández", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            NxPrimaryButton(text = "Entrar a la videollamada", onClick = {}, icon = Icons.Outlined.Videocam)
        }
    }

    /** Pinta la pantalla y encima las ventanas que abrió (menú, hoja, diálogo), como se verían en el teléfono. */
    private fun capturar(nombre: String, tema: Boolean = true, contenido: @Composable () -> Unit) {
        compose.mainClock.autoAdvance = false
        // Directo en la actividad: el diálogo de «Pasar» trae un campo con cursor que nunca deja la prueba «quieta».
        compose.activity.setContent { NexaraTheme(darkTheme = tema) { contenido() } }
        repeat(6) {
            compose.mainClock.advanceTimeBy(400)
            shadowOf(Looper.getMainLooper()).idle()
        }
        val base = compose.activity.window.decorView.rootView
        val ancho = base.width
        val alto = base.height
        val bitmap = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
        val lienzo = Canvas(bitmap)
        base.draw(lienzo)
        for ((vista, p) in ventanasEncima(base)) {
            if (vista.width == 0 || vista.height == 0) continue
            if (p.flags and WindowManager.LayoutParams.FLAG_DIM_BEHIND != 0) {
                lienzo.drawColor(AColor.argb((p.dimAmount * 255).toInt(), 0, 0, 0))
            }
            val h = p.gravity and Gravity.HORIZONTAL_GRAVITY_MASK
            val v = p.gravity and Gravity.VERTICAL_GRAVITY_MASK
            val x = when {
                vista.width >= ancho -> 0
                h == Gravity.CENTER_HORIZONTAL -> (ancho - vista.width) / 2 + p.x
                h == Gravity.RIGHT || h == Gravity.END -> ancho - vista.width - p.x
                else -> p.x
            }
            val y = when {
                vista.height >= alto -> 0
                v == Gravity.CENTER_VERTICAL -> (alto - vista.height) / 2 + p.y
                v == Gravity.BOTTOM -> alto - vista.height - p.y
                else -> p.y
            }
            lienzo.save()
            lienzo.translate(x.toFloat(), y.toFloat())
            vista.draw(lienzo)
            lienzo.restore()
        }
        val dir = File("build/capturas/llamadas").apply { mkdirs() }
        File(dir, nombre).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Suppress("UNCHECKED_CAST")
    private fun ventanasEncima(base: View): List<Pair<View, WindowManager.LayoutParams>> {
        val clase = Class.forName("android.view.WindowManagerGlobal")
        val global = clase.getMethod("getInstance").invoke(null)
        val vistas = clase.getDeclaredField("mViews").apply { isAccessible = true }.get(global) as List<View>
        val params = clase.getDeclaredField("mParams").apply { isAccessible = true }.get(global) as List<WindowManager.LayoutParams>
        return vistas.zip(params).filter { it.first !== base }
    }
}
