package mx.nexara.mobile.nativeapp.ui.enterprise

import mx.nexara.mobile.nativeapp.ui.console.activities.LigarContenido
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.down
import androidx.compose.ui.test.moveBy
import androidx.compose.ui.test.up
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.deshacer.AvisoDeshacerHost
import androidx.compose.ui.unit.dp
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File
import java.time.Instant
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.ChatChannelDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.KpisEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.WfDefinicionDto
import mx.nexara.mobile.nativeapp.data.api.WfInstanciaDto
import mx.nexara.mobile.nativeapp.data.api.WfPasoDto
import mx.nexara.mobile.nativeapp.data.api.WfPersonaDto
import mx.nexara.mobile.nativeapp.data.api.WfRolDto
import mx.nexara.mobile.nativeapp.data.api.ChatAuthorDto
import mx.nexara.mobile.nativeapp.data.api.ChatLigaMontoDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatReactionDto
import mx.nexara.mobile.nativeapp.data.api.ChatTarjetaLigaDto
import mx.nexara.mobile.nativeapp.ui.chat.ChatComposeBar
import mx.nexara.mobile.nativeapp.ui.chat.ChatCabeceraTitulo
import mx.nexara.mobile.nativeapp.ui.chat.ChatFormato
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Search
import mx.nexara.mobile.nativeapp.ui.chat.ChatDateDivider
import mx.nexara.mobile.nativeapp.ui.chat.ChatMessageCard
import mx.nexara.mobile.nativeapp.ui.chat.FilaCanal
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.ConsoleRoutes
import mx.nexara.mobile.nativeapp.ui.console.NxBarraSuperiorEscritorio
import mx.nexara.mobile.nativeapp.ui.console.DatosDeInicio
import mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules
import mx.nexara.mobile.nativeapp.ui.console.InicioDeEscritorio
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteControl
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteUiState
import mx.nexara.mobile.nativeapp.ui.console.asistente.FaseAsistente
import mx.nexara.mobile.nativeapp.ui.console.asistente.Entrada
import mx.nexara.mobile.nativeapp.ui.console.asistente.Grabando
import mx.nexara.mobile.nativeapp.ui.console.asistente.NoDisponible
import mx.nexara.mobile.nativeapp.ui.console.asistente.Propuestas
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.BotonNueva
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.partidasDeCotizacion
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.cifrasMetricas
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.FilaDeCotizacion
import mx.nexara.mobile.nativeapp.ui.console.inicio.AccesosRapidos
import mx.nexara.mobile.nativeapp.ui.console.inicio.AprobacionHojaContenido
import mx.nexara.mobile.nativeapp.ui.console.inicio.AhoraTarjeta
import mx.nexara.mobile.nativeapp.ui.console.inicio.CeoInicio
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioCeoContenido
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioHeader
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.inicio.JornadaLinea
import mx.nexara.mobile.nativeapp.ui.console.inicio.MiniReproductor
import mx.nexara.mobile.nativeapp.ui.console.inicio.SiguientesCard
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosContenido
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosUiState
import mx.nexara.mobile.nativeapp.ui.console.more.MoreHubRules
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilAcceso
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilAccesos
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilAjustes
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilFirma
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilHero
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilSemana
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilV2Rules
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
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
 * La dirección v2 pintada en la JVM (claro y oscuro) con datos de ejemplo, para mirarla sin teléfono ni sesión.
 * Solo con `-Pcapturas=true`; deja los PNG en `app/build/capturas/v2/`. Cada pantalla es el MISMO composable
 * que usa la app (o su contenido sin estado), puesto entre su cabecera y su barra inferior.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasV2Test {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /** Todas las capturas cuentan la misma mañana (viernes 4 de diciembre, 09:41): el reloj de la interfaz se congela ahí. */
    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()

    @After fun soltarElReloj() {
        DatosDeCaptura.restaurarReloj()
        // El aviso «Deshacer» es global: lo que una captura dejó abierto no puede verse en la siguiente.
        Deshacer.oferta.value?.let { Deshacer.descartar(it.clave) }
    }

    // ── Marco ───────────────────────────────────────────────────────────────

    /** La insignia del Chat cuadra con el estado de la pantalla: sin conversaciones o con error, no hay conteo. */
    /**
     * Las insignias de la barra son de QUIEN mira: Diego (técnico) tiene sus 3 actividades abiertas y los chats sin leer de sus canales; Valeria (directora) no
     * tiene actividades propias y lee los suyos.
     */
    private fun pestanasCon(chat: Int?, actividades: Int?) = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = actividades, badgeNeutro = true),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = chat),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    private fun chatSinLeer(tecnico: Boolean) = (if (tecnico) canalesDiego else canales).count { it.unreadCount > 0 }

    private fun actividadesAbiertas(tecnico: Boolean): Int? = if (tecnico) 3 else null

    /**
     * Pinta [contenido] en un teléfono de 390 × 844 dp (la pantalla real, con su barra de estado de 28 dp) y deja el PNG.
     * Con [completa] y en claro deja además `-completa`: el mismo contenido en 1180 dp, para ver lo que queda bajo el
     * pliegue de una lista que se desplaza.
     */
    private fun capturar(
        nombre: String,
        oscuro: Boolean,
        completa: Boolean = false,
        /** Escala de letra del teléfono (1.3 = «letra grande» de Ajustes). */
        letra: Float = 1f,
        alto: Int = CapturaMarco.PANTALLA_DP,
        /** La pestaña que marca el riel lateral cuando el teléfono va acostado. */
        pestana: String = "inicio",
        /** La pantalla es de Diego (técnico): cambian las insignias de la barra y del riel. */
        tecnico: Boolean = false,
        /** Lo que se hace sobre la pantalla ya pintada antes de la foto (un deslizamiento a medias, por ejemplo). */
        antesDeGuardar: () -> Unit = {},
        contenido: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
    ) {
        val altoActual = mutableIntStateOf(alto)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = androidx.compose.ui.platform.LocalDensity.current
            val cfg = androidx.compose.ui.platform.LocalConfiguration.current
            // La altura de PANTALLA que ven los componentes (el 35 % de un vacío, el modo acostado) es la del teléfono
            // capturado, no la de los 1180 dp del lienzo de Robolectric.
            val cfgTelefono = remember(alto) { android.content.res.Configuration(cfg).apply { screenHeightDp = alto } }
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.ui.platform.LocalDensity provides androidx.compose.ui.unit.Density(d.density, fontScale = letra),
                androidx.compose.ui.platform.LocalConfiguration provides cfgTelefono,
            ) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
                        Column(Modifier.fillMaxWidth().height(altoActual.intValue.dp)) {
                            BarraDeEstadoDeCaptura()
                            if (nxModoEscritorio()) {
                                // Tableta grande y pantalla (≥ 740 × 500 dp): como la web, sin riel ni barra lateral.
                                val persona = if (tecnico) DatosDeCaptura.DIEGO else DatosDeCaptura.VALERIA
                                NxBarraSuperiorEscritorio(
                                    onInicio = {}, onBack = null, onBuscar = {}, onAsignar = {}, unreadCount = 3, onCampana = {},
                                    nombre = persona, fotoUrl = DatosDeCaptura.foto(persona), semilla = null, onAvatar = {},
                                    onChat = {}, chatSinLeer = chatSinLeer(tecnico), conAsistente = true,
                                )
                                Box(Modifier.weight(1f).fillMaxWidth()) {
                                    Column(Modifier.fillMaxSize().nxTopeLegible()) { contenido() }
                                }
                            } else if (nxUsaRiel()) {
                                // Acostado o pantalla ancha: riel a la izquierda (como ConsoleNavHost), la pantalla sin
                                // barra inferior y, si sobra ancho, centrada con su tope.
                                androidx.compose.foundation.layout.Row(Modifier.weight(1f)) {
                                    NxRailTabs(tabs = pestanasCon(chatSinLeer(tecnico), actividadesAbiertas(tecnico)), isSelected = { it == pestana }, onTabSelected = {})
                                    Column(Modifier.weight(1f).nxTopeLegible()) { contenido() }
                                }
                            } else {
                                contenido()
                            }
                        }
                    }
                }
            }
        }
        avanzar()
        antesDeGuardar()
        guardar(nombre, oscuro, alto, "")
        if (completa && !oscuro) {
            altoActual.intValue = CapturaMarco.COMPLETA_DP
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
            compose.waitForIdle()
            avanzar()
            guardar(nombre, oscuro, CapturaMarco.COMPLETA_DP, "-completa")
        }
    }

    private fun avanzar() {
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(500)
    }

    private fun guardar(nombre: String, oscuro: Boolean, altoDp: Int, sufijo: String) {
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, minOf(bitmap.height, (altoDp * raiz.resources.displayMetrics.density).toInt()))
        val dir = File("build/capturas/v2").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}$sufijo.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    
    @Composable
    private fun CabeceraGrande(titulo: String, persona: String = DatosDeCaptura.VALERIA, acciones: (@Composable androidx.compose.foundation.layout.RowScope.() -> Unit)? = null) {
        NxLargeTopBar(
            titulo = titulo,
            estado = rememberNxCabeceraEstado(),
            avatar = { NxAvatar(persona, fotoUrl = DatosDeCaptura.foto(persona), lado = 40.dp) },
            onAvatar = {},
            acciones = acciones,
        )
    }

    @Composable
    private fun BarraInferior(seleccionada: String, tecnico: Boolean = false, chat: Int? = chatSinLeer(tecnico)) {
        // Acostado o en pantalla ancha la navegación es el riel lateral: no hay barra inferior.
        if (nxUsaRiel()) return
        NxBottomTabBar(tabs = pestanasCon(chat, actividadesAbiertas(tecnico)), isSelected = { it == seleccionada }, onTabSelected = {})
    }

    // ── 1 · Módulos ─────────────────────────────────────────────────────────

    private val todosLosModulos = ModulosRules.visibles(CoreExtraModule.entries.toList(), tieneClientes = true)
    // La misma cifra que muestra la pantalla de Cotizaciones (una sola fuente), no un número escrito a mano.
    private val cifras get() = mapOf(
        CoreExtraModule.APROBACIONES.key to ModulosRules.cifraAprobaciones(InicioV2Rules.esperas(ceo.aprobaciones, ceo.revisiones, ceo.pagos).size),
        CoreExtraModule.COTIZACIONES.key to ModulosRules.cifraCotizaciones(CotizacionesRules.cifras(cotizaciones)),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Modulos(
        lista: Boolean = false, editando: Boolean = false, consulta: String = "",
        /** Lo que contestaron las fuentes remotas (personas, clientes y folios de `cotizaciones/core?search=`). */
        remotos: List<ModulosRules.Resultado> = emptyList(),
    ) {
        CabeceraGrande("Módulos")
        Box(Modifier.weight(1f)) {
            ModulosContenido(
                visibles = todosLosModulos,
                favoritos = ModulosRules.favoritos(null, todosLosModulos),
                state = ModulosUiState(cifras = cifras, remotos = remotos),
                rol = MoreHubRules.Rol(direccion = true),
                lista = lista || ModulosRules.usaLista(androidx.compose.ui.platform.LocalDensity.current.fontScale),
                consulta = consulta,
                onConsulta = {},
                editando = editando,
                onEditando = {},
                hayGuardados = false,
                onAlternar = {},
                onAbrir = {},
                onAbrirCotizacion = {},
                onAbrirPersona = {},
                onAbrirCliente = {},
                vertientes = ModulosRules.vertientes(todosLosModulos, tieneActividades = true),
            )
        }
        BarraInferior("mas")
    }

    @Test fun modulosClaro() = capturar("1-modulos", false, completa = true) { Modulos() }
    @Test fun modulosOscuro() = capturar("1-modulos", true) { Modulos() }
    @Test fun modulosLista() = capturar("1-modulos-lista-letra-grande", false) { Modulos(lista = true) }
    @Test fun modulosEditando() = capturar("1-modulos-editando", false) { Modulos(editando = true) }
    @Test fun modulosBusqueda() = capturar("1-modulos-busqueda", false) { Modulos(consulta = "alm") }
    // Los folios los busca el servidor: «NEX-00» trae las cotizaciones con su cliente, junto a módulos, personas y clientes.
    @Test fun modulosBusquedaFolio() = capturar("1-modulos-busqueda-folio", false) {
        Modulos(
            consulta = "NEX-00",
            remotos = cotizaciones.filter { it.folio?.startsWith("NEX-00") == true }.map {
                // Cliente · estado · monto: lo mismo que arma la lanzadera.
                ModulosRules.Resultado(
                    ModulosRules.TipoResultado.COTIZACION, it.id!!, "cotizacion-${it.id}", it.folio!!,
                    listOf(CotizacionesRules.clienteTexto(it), CotizacionesRules.etiquetaEstado(it), CotizacionesRules.montoDeFila(it)).joinToString(" · "),
                )
            },
        )
    }

    // ── 2 · Asignar con IA y por voz ────────────────────────────────────────

    private val control = object : AsistenteControl {
        override fun escribir(texto: String) {}
        override fun interpretar() {}
        override fun empezarAGrabar(bloqueado: Boolean) {}
        override fun bloquearGrabacion() {}
        override fun terminarDeGrabar() {}
        override fun cancelarGrabacion() {}
        override fun microfonoNegado() {}
        override fun microfonoPermitido() {}
        override fun volverAEscribir() {}
        override fun editar(indice: Int, cambio: (AsistenteIaRules.Propuesta) -> AsistenteIaRules.Propuesta) {}
        override fun elegirPersona(indice: Int, persona: PersonaAsignableDto) {}
        override fun elegirCliente(indice: Int, cliente: ReferenciaDto?) {}
        override fun crear(indice: Int) {}
        override fun permitidosPara(p: AsistenteIaRules.Propuesta): List<String>? = null
    }

    private val propuestaJson = """
        {"propuestas":[{"tipo":"servicio","razonTipo":"Es una visita a un cliente","titulo":"Revisión de cámaras",
        "textoResponsable":"Diego","responsable":{"id":7,"nombre":"Diego Ramírez Soto"},"cliente":{"id":12,"nombre":"Clínica Santa Elena"},
        "agenda":{"dia":"2026-12-05","hora":"09:00","horaDicha":true},"duracionMin":120,"duracionOrigen":"estimada",
        "duracionDetalle":"Servicio típico: 2 h","prioridad":"Alta","complejidad":"ESTANDAR","indicaciones":"Llevar escalera",
        "herramientas":[{"descripcion":"Escalera","cantidad":1}],"avisos":["Revisa que Diego entre a las 09:00"],
        "payload":{"responsableId":7,"clientId":12,"titulo":"Revisión de cámaras","ticketType":"CORRECTIVO"}}],
        "opciones":{"clientes":[{"id":12,"nombre":"Clínica Santa Elena"}]}}
    """.trimIndent()

    /** La hoja COMPLETA (asa, título centrado, contenido que se desplaza) sobre la pantalla atenuada, como se ve en el teléfono. */
    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Composable
    private fun HojaIa(estado: AsistenteUiState, contenido: @Composable () -> Unit) {
        HojaDeCaptura(
            titulo = "Asignar con IA",
            subtitulo = if (estado.fase == FaseAsistente.PROPUESTAS) "Revisa y corrige lo que haga falta" else null,
            etiquetaAccion = if (estado.fase == FaseAsistente.PROPUESTAS && estado.propuestas.size == 1) "Asignar" else null,
            fondo = { Column(Modifier.fillMaxSize()) { InicioDirectorSinBarra() } },
        ) { contenido() }
    }

    private fun propuestasDeEjemplo(): AsistenteUiState {
        val r = moshi.adapter(mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto::class.java).fromJson(propuestaJson)!!
        return AsistenteUiState(
            fase = FaseAsistente.PROPUESTAS,
            propuestas = r.propuestas!!.mapIndexed { i, d -> AsistenteIaRules.aPropuesta(d, i) },
            personas = listOf(PersonaAsignableDto(7, DatosDeCaptura.DIEGO, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO))),
            clientes = r.opciones!!.clientes!!,
        )
    }


    @Test fun iaReposoClaro() = capturar("2-asignar-ia-entrada", false) {
        val e = AsistenteUiState(fase = FaseAsistente.REPOSO, texto = "Asigna a Diego revisar las cámaras de Santa Elena mañana a las 9")
        HojaIa(e) { Entrada(e, control) }
    }
    @Test fun iaReposoOscuro() = capturar("2-asignar-ia-entrada", true) {
        val e = AsistenteUiState(fase = FaseAsistente.REPOSO)
        HojaIa(e) { Entrada(e, control) }
    }
    @Test fun iaGrabandoClaro() = capturar("2-asignar-ia-grabando", false) {
        val e = AsistenteUiState(fase = FaseAsistente.GRABANDO, msGrabados = 7_400, ondas = List(AsistenteIaRules.BARRAS_ONDA) { (0.12f + 0.78f * kotlin.math.abs(kotlin.math.sin(it * 0.9f + 1f)) * (0.55f + 0.45f * kotlin.math.cos(it * 0.31f))).coerceIn(0.08f, 1f) })
        HojaIa(e) { Grabando(e, onTerminar = {}, onCancelar = {}) }
    }
    @Test fun iaGrabandoBloqueadoOscuro() = capturar("2-asignar-ia-grabando-manos-libres", true) {
        val e = AsistenteUiState(fase = FaseAsistente.GRABANDO, bloqueado = true, msGrabados = 32_000, ondas = List(AsistenteIaRules.BARRAS_ONDA) { (0.10f + 0.70f * kotlin.math.abs(kotlin.math.sin(it * 0.6f + 2f)) * (0.6f + 0.4f * kotlin.math.sin(it * 0.17f))).coerceIn(0.08f, 1f) })
        HojaIa(e) { Grabando(e, onTerminar = {}, onCancelar = {}) }
    }
    @Test fun iaPensandoClaro() = capturar("2-asignar-ia-pensando", false) {
        val e = AsistenteUiState(fase = FaseAsistente.PENSANDO, texto = "Asigna a Diego revisar las cámaras de Santa Elena mañana a las 9")
        HojaIa(e) { Entrada(e, control) }
    }
    @Test fun iaPropuestaClaro() = capturar("2-asignar-ia-propuesta", false) {
        val e = propuestasDeEjemplo()
        HojaIa(e) { Propuestas(e, control, onDismiss = {}, onFormularioNormal = {}) }
    }
    @Test fun iaPropuestaOscuro() = capturar("2-asignar-ia-propuesta", true) {
        val e = propuestasDeEjemplo()
        HojaIa(e) { Propuestas(e, control, onDismiss = {}, onFormularioNormal = {}) }
    }
    @Test fun iaSinIaClaro() = capturar("2-asignar-ia-sin-ia", false) {
        val e = AsistenteUiState(fase = FaseAsistente.NO_DISPONIBLE)
        HojaIa(e) { NoDisponible("La IA no está disponible ahora. Puedes asignar con el formulario normal.", {}, {}) }
    }
    @Test fun iaSinMicrofonoOscuro() = capturar("2-asignar-ia-sin-microfono", true) {
        val e = AsistenteUiState(
            fase = FaseAsistente.REPOSO,
            microfonoNegado = true,
            falla = AsistenteIaRules.Falla.SIN_MICROFONO,
            mensajeFalla = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_MICROFONO),
        )
        HojaIa(e) { Entrada(e, control) }
    }
    @Test fun iaSinConexionClaro() = capturar("2-asignar-ia-sin-conexion", false) {
        val e = AsistenteUiState(
            fase = FaseAsistente.REPOSO,
            texto = "Asigna a Diego revisar las cámaras mañana",
            falla = AsistenteIaRules.Falla.SIN_CONEXION,
            mensajeFalla = AsistenteIaRules.mensaje(AsistenteIaRules.Falla.SIN_CONEXION),
        )
        HojaIa(e) { Entrada(e, control) }
    }

    // ── 3 · Chat ────────────────────────────────────────────────────────────

    /** «Ahora» de todas las capturas: las 09:41 de hoy en México (la mañana que cuenta la maqueta). */
    private val ahoraCaptura: Instant = DatosDeCaptura.AHORA

    // Lo que se dijo en cada conversación cuadra con la mañana: Rodrigo y Diego están en Santa Elena, Mariana pidió aprobar NEX-0010, Andrea aprobó una compra.
    private val canales = listOf(
        ChatChannelDto(1, "operaciones", "PUBLIC", lastMessageAt = ahoraCaptura.minus(2, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Tú: Sí, en un momento la reviso."),
        ChatChannelDto(2, DatosDeCaptura.DIEGO, "DIRECT", peer = mx.nexara.mobile.nativeapp.data.api.ChatPeerDto(id = 2, nombre = DatosDeCaptura.DIEGO, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO)), unreadCount = 1, lastMessageAt = ahoraCaptura.minus(25, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Empecé con los nodos de planta baja"),
        ChatChannelDto(3, "clinica-santa-elena", "PUBLIC", unreadCount = 2, lastMessageAt = ahoraCaptura.minus(30, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Rodrigo: Rack listo, falta etiquetar"),
        ChatChannelDto(4, DatosDeCaptura.ANDREA, "DIRECT", peer = mx.nexara.mobile.nativeapp.data.api.ChatPeerDto(id = 4, nombre = DatosDeCaptura.ANDREA, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.ANDREA)), lastMessageAt = ahoraCaptura.minus(95, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Aprobado, que salga hoy"),
        ChatChannelDto(5, "almacén", "PUBLIC", lastMessageAt = ahoraCaptura.minus(100, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Iván: Llegó el pedido de cable UTP"),
        ChatChannelDto(6, "dirección", "PRIVATE", lastMessageAt = ahoraCaptura.minus(20, ChronoUnit.HOURS).toString(), lastMessagePreview = "Andrea: La revisó y la aprobó"),
    )

    /** Lo que ve Diego en SU Chat: los mismos canales, desde su lado (lo último que dijo Valeria, lo que le escribió Rodrigo, su mensaje a ella). */
    private val canalesDiego = listOf(
        ChatChannelDto(1, "operaciones", "PUBLIC", lastMessageAt = ahoraCaptura.minus(2, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Valeria: Sí, en un momento la reviso."),
        ChatChannelDto(2, DatosDeCaptura.VALERIA, "DIRECT", peer = mx.nexara.mobile.nativeapp.data.api.ChatPeerDto(id = 2, nombre = DatosDeCaptura.VALERIA, avatarUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA)), lastMessageAt = ahoraCaptura.minus(25, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Tú: Empecé con los nodos de planta baja"),
        ChatChannelDto(3, "clinica-santa-elena", "PUBLIC", unreadCount = 2, lastMessageAt = ahoraCaptura.minus(30, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Rodrigo: Rack listo, falta etiquetar"),
        ChatChannelDto(5, "almacén", "PUBLIC", lastMessageAt = ahoraCaptura.minus(100, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Iván: Llegó el pedido de cable UTP"),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.ChatLista(conMiniReproductor: Boolean = false) {
        // El mini-reproductor es de quien tiene la actividad en curso: es el chat de Diego, no el de la directora.
        val lista = if (conMiniReproductor) canalesDiego else canales
        // El mini-reproductor es de quien tiene la actividad en curso (Diego): la cabecera lleva su cara.
        CabeceraGrande("Chat", persona = if (conMiniReproductor) DatosDeCaptura.DIEGO else DatosDeCaptura.VALERIA) { NxAccionCabecera(Icons.Outlined.Edit, "Nueva conversación", onClick = {}) }
        Column(Modifier.weight(1f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSearchField(value = "", onValueChange = {}, placeholder = "Buscar conversación o mensaje")
            NxChipCarousel(modifier = Modifier.nxSangrado(NxMedidas.MargenLateral)) {
                listOf("Todos ${lista.size}", "No leídos ${lista.count { it.unreadCount > 0 }}", "Favoritos", "Directos").forEachIndexed { i, t -> NxFilterChip(selected = i == 0, onClick = {}, label = { androidx.compose.material3.Text(t) }) }
            }
            NxGrupo {
                lista.forEachIndexed { i, ch ->
                    FilaCanal(ch, esFavorito = ch.id == 1L, separador = i < lista.lastIndex, onToggleFavorite = {}, onMarcarLeido = {}, onSilenciar = {}, onClick = {})
                }
            }
        }
        // Con una actividad corriendo, el mini-reproductor se sienta sobre la barra inferior de cualquier pestaña.
        if (conMiniReproductor) MiniReproductor(a = enCurso, onAbrir = {}, onPausar = {})
        BarraInferior("chat", tecnico = conMiniReproductor)
    }

    @Test fun chatClaro() = capturar("3-chat-lista", false) { ChatLista() }
    @Test fun chatOscuro() = capturar("3-chat-lista", true) { ChatLista() }


    // ── 3b · Chat: la conversación ───────────────────────────────────────────

    private fun mensaje(
        id: Long, autor: Long, nombre: String, texto: String, hace: Long, adjunto: String? = null, reacciones: List<ChatReactionDto> = emptyList(),
        /** Solo en lo mío: `sent` · `delivered` · `read`, como lo contaría la API. */
        recibo: String? = null,
    ) = ChatMessageDto(
        id = id, channelId = 1, authorId = autor, body = texto, attachmentUrl = adjunto, attachmentName = adjunto?.substringAfterLast('/'),
        createdAt = ahoraCaptura.minus(hace, ChronoUnit.MINUTES).toString(), author = ChatAuthorDto(autor, nombre, avatarUrl = DatosDeCaptura.foto(nombre)), reactions = reacciones,
        receipt = recibo?.let { mx.nexara.mobile.nativeapp.data.api.ChatReceiptDto(messageId = id, state = it, readCount = if (it == "read") 1 else 0, recipientCount = 1) },
    )

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.ChatConversacion(grabando: Boolean = false) {
        val canal = ChatChannelDto(1, "operaciones", "PUBLIC", memberCount = 9)
        androidx.compose.material3.TopAppBar(
            colors = NxCoreTopAppBarColors(),
            title = { ChatCabeceraTitulo(canal, ChatFormato.subtituloCabecera(kind = canal.kind, topic = canal.topic, miembros = canal.memberCount, silenciado = false, soloLectura = false)) },
            navigationIcon = { androidx.compose.material3.IconButton(onClick = {}) { androidx.compose.material3.Icon(Icons.AutoMirrored.Filled.ArrowBack, "Volver") } },
            actions = {
                androidx.compose.material3.IconButton(onClick = {}) { androidx.compose.material3.Icon(Icons.Default.Search, "Buscar mensajes") }
                androidx.compose.material3.IconButton(onClick = {}) { androidx.compose.material3.Icon(Icons.Default.MoreHoriz, "Opciones del canal") }
            },
        )
        androidx.compose.material3.HorizontalDivider(color = NxColors.Border)
        val tarjetas = mapOf(
            "/erp/cotizaciones/10" to ChatTarjetaLigaDto(
                ref = "/erp/cotizaciones/10", tipo = "cotizacion", acceso = true, folio = "NEX-0010", titulo = "Clínica Santa Elena",
                estado = "Borrador", detalle = listOf("CCTV para recepción y estacionamiento"), monto = ChatLigaMontoDto(total = 51063.20, moneda = "MXN"), href = "/erp/cotizaciones/10",
            ),
        )
        val mensajes = listOf(
            mensaje(1, 5, DatosDeCaptura.RODRIGO, "Buenos días. Ya llegamos a Santa Elena: son 6 nodos en planta baja.", 85),
            mensaje(2, 4, DatosDeCaptura.MARIANA, "Valeria, ¿la puedes aprobar hoy? [NEX-0010](/erp/cotizaciones/10)", 60),
            // La duración viaja en el nombre del archivo («...-23s.m4a»): la burbuja dice «0:23» antes de bajar el audio.
            mensaje(3, 3, DatosDeCaptura.DIEGO, "", 20, adjunto = "/uploads/chat/nota-de-voz-1733300000000-23s.m4a"),
            mensaje(4, 1, DatosDeCaptura.VALERIA, "Perfecto. Cuando termines, mándame la foto del rack.", 16, reacciones = listOf(ChatReactionDto("👍", 2, listOf(3, 4))), recibo = "read"),
            // Mis palomitas: leído arriba, entregado (nota de voz mía) y enviado abajo.
            mensaje(6, 1, DatosDeCaptura.VALERIA, "", 8, adjunto = "/uploads/chat/nota-de-voz-1733300100000-9s.m4a", recibo = "delivered"),
            mensaje(7, 1, DatosDeCaptura.VALERIA, "Sí, en un momento la reviso.", 2, recibo = "sent"),
        )
        // Como el chat real: la lista nace pegada abajo (lo último a la vista) y lo viejo se pierde por arriba.
        androidx.compose.foundation.lazy.LazyColumn(
            Modifier.weight(1f).padding(horizontal = 16.dp),
            reverseLayout = true,
            verticalArrangement = Arrangement.spacedBy(8.dp, androidx.compose.ui.Alignment.Top),
        ) {
            items(mensajes.reversed(), key = { it.id }) { m ->
                ChatMessageCard(
                    msg = m, currentUserId = 1L, onOpenThread = {}, onReply = {}, onReact = { _, _ -> }, onEdit = {}, onPin = {},
                    onOpenAttachment = { _, _ -> }, onOpenEntityLink = {}, tarjetas = tarjetas, onCrearActividad = {},
                )
            }
            item { ChatDateDivider("Hoy") }
        }
        if (grabando) {
            // El compositor mientras se mantiene pulsado el micrófono: punto rojo, reloj, onda y qué gesto hace qué.
            androidx.compose.material3.Surface(
                modifier = Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
                shape = NxShapes.Card,
                color = NxColors.Card,
                border = androidx.compose.foundation.BorderStroke(1.dp, NxColors.BorderStrong),
            ) {
                androidx.compose.foundation.layout.Row(Modifier.padding(4.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    mx.nexara.mobile.nativeapp.ui.chat.BarraGrabandoContenido(
                        bloqueada = false,
                        ms = 14_000L,
                        ondas = List(mx.nexara.mobile.nativeapp.ui.chat.NotaDeVozRules.BARRAS) { i -> (0.2f + 0.7f * kotlin.math.abs(kotlin.math.sin(i * 0.55f))).coerceIn(0.08f, 1f) },
                        onCancelar = {},
                        modifier = Modifier.weight(1f),
                    )
                    Box(Modifier.size(NxMedidas.Tactil), contentAlignment = androidx.compose.ui.Alignment.Center) {
                        Box(Modifier.size(40.dp).clip(androidx.compose.foundation.shape.CircleShape).background(NxColors.Brand), contentAlignment = androidx.compose.ui.Alignment.Center) {
                            androidx.compose.material3.Icon(Icons.Filled.Mic, contentDescription = "Soltar para enviar", tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(22.dp))
                        }
                    }
                }
            }
        } else {
            ChatComposeBar(
                draft = "", onDraftChange = {}, onSend = {}, onPickActivity = {}, onPickEvidence = {}, attachMenuExpanded = false,
                onAttachClick = {}, onAttachMenuDismiss = {}, onPickImage = {}, onPickPdf = {}, placeholder = "Escribe un mensaje", sending = false, uploading = false,
                nota = mx.nexara.mobile.nativeapp.ui.chat.rememberNotaDeVoz { _, _ -> },
            )
        }
    }

    /** Una sesión de dirección de ejemplo: la tarjeta de la cotización ofrece «Aprobar» solo a quien le toca. */
    private fun sesionDeDireccion() {
        runCatching {
            mx.nexara.mobile.nativeapp.data.SessionStore(compose.activity).save(
                mx.nexara.mobile.nativeapp.data.SessionUser(
                    id = 1, nombre = DatosDeCaptura.VALERIA, email = "valeria@ejemplo.test", role = "CEO", department = "Dirección", token = "ejemplo",
                    isSuperAdmin = true, roleKey = "CEO",
                ),
            )
        }
    }

    @Test fun conversacionClaro() { sesionDeDireccion(); capturar("3-chat-conversacion", false) { ChatConversacion() } }
    @Test fun conversacionOscuro() { sesionDeDireccion(); capturar("3-chat-conversacion", true) { ChatConversacion() } }
    @Test fun conversacionGrabandoClaro() { sesionDeDireccion(); capturar("11-chat-nota-de-voz-grabando", false) { ChatConversacion(grabando = true) } }
    @Test fun conversacionGrabandoOscuro() { sesionDeDireccion(); capturar("11-chat-nota-de-voz-grabando", true) { ChatConversacion(grabando = true) } }

    // ── 4 · Perfil ──────────────────────────────────────────────────────────

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Perfil(direccion: Boolean) {
        NxTopBar(title = "Mi perfil", onBack = {})
        val oscuroPerfil = NxTheme.colors.isDark
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (direccion) PerfilHero(DatosDeCaptura.VALERIA, DatosDeCaptura.foto(DatosDeCaptura.VALERIA), "Directora general", "Dirección · Puebla")
            else PerfilHero(DatosDeCaptura.DIEGO, DatosDeCaptura.foto(DatosDeCaptura.DIEGO), "Técnico de campo", "Instalaciones · Puebla")
            if (direccion) {
                // Lo que cuenta el servidor (`workflow/mi-firma`): esta semana 9 aprobadas y 1 rechazada, seis personas destrabadas, 18 min de respuesta.
                val vistaFirma = mx.nexara.mobile.nativeapp.ui.console.screens.MiFirmaReglas.vista(
                        mx.nexara.mobile.nativeapp.data.api.MiFirmaDto(
                            semanas = listOf(
                                mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(semana = "2026-10-26", aprobadas = 7, rechazadas = 1),
                                mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(semana = "2026-11-02", aprobadas = 5, rechazadas = 0),
                                mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(semana = "2026-11-09", aprobadas = 8, rechazadas = 2),
                                mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(semana = "2026-11-16", aprobadas = 6, rechazadas = 1),
                                mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(semana = "2026-11-23", aprobadas = 10, rechazadas = 0),
                                mx.nexara.mobile.nativeapp.data.api.MiFirmaSemanaDto(
                                    semana = "2026-11-30", aprobadas = 9, rechazadas = 1, personasDestrabadas = 6, montoAprobado = "184500.5", esperaPromedioHoras = 0.3,
                                ),
                            ),
                        ),
                    DatosDeCaptura.HOY,
                )
                mx.nexara.mobile.nativeapp.ui.console.screens.PerfilCifras(vistaFirma?.cifras.orEmpty())
                PerfilFirma(vista = vistaFirma, onVerPendientes = {})
            }
            val dias = if (direccion) {
                listOf(AttendanceDayDto("2026-11-30", 545), AttendanceDayDto("2026-12-01", 520), AttendanceDayDto("2026-12-02", 555), AttendanceDayDto("2026-12-03", 530), AttendanceDayDto("2026-12-04", 49))
            } else {
                // Vie 49 min = lo que lleva hoy desde las 08:52 (la misma cifra del Inicio y de Asistencia).
                listOf(AttendanceDayDto("2026-11-30", 480), AttendanceDayDto("2026-12-01", 465), AttendanceDayDto("2026-12-02", 500), AttendanceDayDto("2026-12-03", 440), AttendanceDayDto("2026-12-04", 49))
            }
            // Dirección no checa (no lleva «Tu semana»): la pantalla real solo la pinta a quien checa.
            if (!direccion) {
                mx.nexara.mobile.nativeapp.ui.console.screens.PerfilCifras(PerfilV2Rules.cifrasDeSemana(PerfilV2Rules.semana(dias, DatosDeCaptura.HOY)))
                PerfilSemana(PerfilV2Rules.semana(dias, DatosDeCaptura.HOY))
            }
            val oscuroTema = NxTheme.colors.isDark
            PerfilAccesos(
                listOf(
                    PerfilAcceso("Mi asistencia y horas", "Entradas, salidas y comidas", Icons.Outlined.Schedule, ModulosRules.tintaDe(CoreExtraModule.KPIS_EQUIPO.key, oscuroTema)) {},
                    PerfilAcceso("Mis viáticos", "Lo que pediste y su estado", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Viaticos, ModulosRules.tintaDe(CoreExtraModule.VIATICOS.key, oscuroTema)) {},
                    PerfilAcceso("Mis recibos de nómina", "Cada quincena", mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Nomina, ModulosRules.tintaDe(CoreExtraModule.PAGOS_EMPLEADOS.key, oscuroTema)) {},
                ),
            )
            NxGrupo {
                NxFila(
                    principal = "Mis datos", secundario = if (direccion) "Todo al día" else "Faltan 3: teléfono, CURP y RFC",
                    inicio = { NxMosaico(ModulosRules.tintaDe(CoreExtraModule.KPIS_EQUIPO.key, oscuroTema), Icons.Outlined.Edit, lado = 40.dp) },
                    onClick = {}, separador = false,
                )
            }
            PerfilAjustes()
            NxSecondaryButton(text = "Cerrar sesión", onClick = {}, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
        }
    }

    @Test fun perfilClaro() = capturar("4-perfil", false, completa = true) { Perfil(direccion = false) }
    @Test fun perfilOscuro() = capturar("4-perfil", true) { Perfil(direccion = false) }
    @Test fun perfilDireccionClaro() = capturar("4-perfil-direccion", false, completa = true) { Perfil(direccion = true) }

    // ── 5 · Cotizaciones ────────────────────────────────────────────────────

    private val hoyIso = DatosDeCaptura.HOY.toString()
    private val cotizaciones = listOf(
        CotizacionResumenDto(id = 1, folio = "NEX-0013", clienteEmpresa = "Corporativo Atlixco", projectName = "Control de acceso, 12 puertas", estado = "ENVIADA", total = "154512.00", currency = "MXN", sentAt = hoyIso, validUntil = DatosDeCaptura.HOY.plusDays(2).toString()),
        CotizacionResumenDto(id = 10, folio = "NEX-0010", clienteEmpresa = "Clínica Santa Elena", projectName = "CCTV para recepción y estacionamiento", estado = "BORRADOR", total = "51063.20", currency = "MXN", createdAt = hoyIso),
        CotizacionResumenDto(id = 3, folio = "NEX-0009", clienteEmpresa = "Parque Industrial San José", projectName = "Alumbrado perimetral LED", estado = "BORRADOR", total = "247312.00", currency = "MXN", createdAt = hoyIso),
        CotizacionResumenDto(id = 4, folio = "NEX-0007", clienteEmpresa = "Hotel Casa Azul", projectName = "Videovigilancia IP, 24 cámaras", estado = "ENVIADA", total = "142540.00", currency = "MXN", sentAt = DatosDeCaptura.HOY.minusDays(10).toString(), validUntil = DatosDeCaptura.HOY.plusDays(6).toString()),
        CotizacionResumenDto(id = 6, folio = "NEX-0005", clienteEmpresa = "Bodega del Valle", projectName = "Cableado estructurado, 2 naves", estado = "RECHAZADA", total = "83520.00", currency = "MXN", sentAt = DatosDeCaptura.HOY.minusDays(20).toString()),
        CotizacionResumenDto(id = 5, folio = "NEX-0008", clienteEmpresa = "Residencial Los Cedros", projectName = "Cercas eléctricas y alarma", estado = "APROBADA", total = "180960.00", currency = "MXN", sentAt = DatosDeCaptura.HOY.minusDays(12).toString()),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Cotizaciones() {
        // Ola 1 de UI/UX: cabecera grande con volver, cuadro y tinta del módulo; «+ Nueva» (principal compacto) a la derecha;
        // y el encabezado compacto: cifras en una línea, una fila de filtros con la lupa y la primera cotización arriba del pliegue.
        val tinta = ModulosRules.tintaDe(CoreExtraModule.COTIZACIONES.key, NxTheme.colors.isDark)
        NxModuloProvider(tinta) {
            NxLargeTopBar(
                titulo = "Cotizaciones",
                estado = rememberNxCabeceraEstado(),
                onBack = {},
                moduloIcono = mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo.Cotizaciones,
                moduloColor = tinta.relleno,
                acciones = { BotonNueva(onClick = {}) },
            )
            val hoy = DatosDeCaptura.HOY
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
                val conteos = CotizacionesRules.conteos(cotizaciones)
                NxEncabezadoDeModulo(
                    cifras = cifrasMetricas(CotizacionesRules.cifras(cotizaciones)),
                    pastillas = CotizacionesRules.Filtro.entries.mapIndexed { i, f -> NxPastilla(etiqueta = f.etiqueta, conteo = conteos[f], seleccionada = i == 0, onClick = {}) },
                    consulta = "",
                    placeholderBusqueda = "Cliente, folio o persona",
                )
                CotizacionesRules.porSemana(cotizaciones, hoy).forEach { (seccion, filas) ->
                    NxGrupo(titulo = seccion.titulo) {
                        filas.forEachIndexed { i, c -> FilaDeCotizacion(c, hoy, separador = i < filas.lastIndex, onAbrir = {}) }
                    }
                }
            }
        }
        // Pantalla hija de «Módulos»: la barra sigue y esa pestaña queda marcada.
        BarraInferior("mas")
    }

    @Test fun cotizacionesClaro() = capturar("5-cotizaciones", false, completa = true) { Cotizaciones() }
    @Test fun cotizacionesOscuro() = capturar("5-cotizaciones", true) { Cotizaciones() }

    // ── 5a · La ficha de una cotización (etapas, datos y total) ──────────────

    /** Una ficha de ejemplo: las cuentas cuadran como en la API (margen de 20 % sobre el subtotal, IVA de 16 % sobre subtotal + margen: subtotal + IVA + margen = total) y cada una trae sus propias partidas. */
    private fun ficha(json: String) = moshi.adapter(mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto::class.java).fromJson(json)!!

    private val hoyFicha = DatosDeCaptura.HOY
    private val fichaEnviada = ficha(
        """{"id":13,"folio":"NEX-0013","estado":"ENVIADA","estadoEtiqueta":"Enviada","segmentoEtiqueta":"Comercial","clientCompany":"Corporativo Atlixco",
        "clientName":"Ing. Laura Pérez","projectName":"Control de acceso, 12 puertas","issueDate":"${hoyFicha.minusDays(1)}","validUntil":"${hoyFicha.plusDays(2)}","sentAt":"${hoyFicha}T15:20:00Z",
        "sentToEmail":"laura@atlixco.test","subtotal":"111000.00","taxTotal":"21312.00","total":"154512.00","conIva":true,"marginPercent":20,"currency":"MXN",
        "elaboro":{"id":4,"nombre":"Mariana López"},"hilo":{"proyecto":null,"factura":{"estado":"SIN_FACTURA","id":null,"folio":null},"cobro":{"estado":"PENDIENTE"}},
        "totalesPorGrupo":{"EQUIPOS":"78400.00","MATERIALES":"12600.00","MANO_DE_OBRA":"20000.00"},
        "grupos":[{"grupo":"EQUIPOS","etiqueta":"Equipos","subtotal":"78400.00","partidas":[
          {"id":1,"name":"Lector facial con control de acceso","unit":"Pieza","qty":"12","unitPrice":"5200.00","lineTotal":"62400.00"},
          {"id":2,"name":"Controladora de 4 puertas","unit":"Pieza","qty":"4","unitPrice":"4000.00","lineTotal":"16000.00"}]},
         {"grupo":"MATERIALES","etiqueta":"Materiales","subtotal":"12600.00","partidas":[
          {"id":3,"name":"Cable UTP cat 6, 3 bobinas","unit":"Lote","qty":"1","unitPrice":"12600.00","lineTotal":"12600.00"}]},
         {"grupo":"MANO_DE_OBRA","etiqueta":"Mano de obra","subtotal":"20000.00","partidas":[
          {"id":4,"name":"Instalación y configuración","unit":"Servicio","qty":"1","unitPrice":"20000.00","lineTotal":"20000.00"}]}]}""",
    )
    private val fichaGanada = ficha(
        """{"id":5,"folio":"NEX-0008","estado":"APROBADA","estadoEtiqueta":"Aprobada","segmentoEtiqueta":"Comercial","clientCompany":"Residencial Los Cedros",
        "clientName":"Arq. Mónica Reyes","projectName":"Cercas eléctricas y alarma","issueDate":"${hoyFicha.minusDays(14)}","validUntil":"${hoyFicha.minusDays(1)}","sentAt":"${hoyFicha.minusDays(12)}T16:20:00Z",
        "sentToEmail":"monica@loscedros.test","subtotal":"130000.00","taxTotal":"24960.00","total":"180960.00","conIva":true,"marginPercent":20,"currency":"MXN",
        "elaboro":{"id":4,"nombre":"Mariana López"},
        "hilo":{"proyecto":{"id":3,"title":"Cercas eléctricas · Los Cedros","status":"IN_PROGRESS"},"factura":{"estado":"SIN_FACTURA","id":null,"folio":null},"cobro":{"estado":"PENDIENTE"}},
        "totalesPorGrupo":{"EQUIPOS":"96000.00","MATERIALES":"12000.00","MANO_DE_OBRA":"22000.00"},
        "grupos":[{"grupo":"EQUIPOS","etiqueta":"Equipos","subtotal":"96000.00","partidas":[
          {"id":1,"name":"Energizador de cerca eléctrica","unit":"Pieza","qty":"6","unitPrice":"16000.00","lineTotal":"96000.00"}]},
         {"grupo":"MATERIALES","etiqueta":"Materiales","subtotal":"12000.00","partidas":[
          {"id":2,"name":"Postes, aisladores y cable de acero","unit":"Lote","qty":"1","unitPrice":"12000.00","lineTotal":"12000.00"}]},
         {"grupo":"MANO_DE_OBRA","etiqueta":"Mano de obra","subtotal":"22000.00","partidas":[
          {"id":3,"name":"Instalación y pruebas","unit":"Servicio","qty":"1","unitPrice":"22000.00","lineTotal":"22000.00"}]}]}""",
    )
    private val fichaPerdida = ficha(
        """{"id":6,"folio":"NEX-0005","estado":"RECHAZADA","estadoEtiqueta":"Rechazada","segmentoEtiqueta":"Comercial","clientCompany":"Bodega del Valle",
        "clientName":"Sr. Héctor Salazar","projectName":"Cableado estructurado, 2 naves","issueDate":"${hoyFicha.minusDays(24)}","validUntil":"${hoyFicha.minusDays(9)}","sentAt":"${hoyFicha.minusDays(20)}T17:05:00Z",
        "sentToEmail":"hector@bodegadelvalle.test","subtotal":"60000.00","taxTotal":"11520.00","total":"83520.00","conIva":true,"marginPercent":20,"currency":"MXN",
        "elaboro":{"id":4,"nombre":"Mariana López"},"rejectedReason":"Por precio","rejectedByName":"Valeria Montes Rivera",
        "hilo":{"proyecto":null,"factura":{"estado":"SIN_FACTURA","id":null,"folio":null},"cobro":{"estado":"PENDIENTE"}},
        "totalesPorGrupo":{"EQUIPOS":"40000.00","MATERIALES":"0","MANO_DE_OBRA":"20000.00"},
        "grupos":[{"grupo":"EQUIPOS","etiqueta":"Equipos","subtotal":"40000.00","partidas":[
          {"id":1,"name":"Switch administrable de 24 puertas","unit":"Pieza","qty":"2","unitPrice":"20000.00","lineTotal":"40000.00"}]},
         {"grupo":"MANO_DE_OBRA","etiqueta":"Mano de obra","subtotal":"20000.00","partidas":[
          {"id":2,"name":"Cableado y certificación de puntos","unit":"Servicio","qty":"1","unitPrice":"20000.00","lineTotal":"20000.00"}]}]}""",
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Ficha(d: mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto) {
        NxTopBar(title = "Cotización", onBack = {})
        val accion = CotizacionesRules.accion(d)
        // Ola 2: el mismo orden que la pantalla: de quién es y en qué etapa va, importes y partidas; el total y la acción (o el PDF) en el
        // dock fijo de abajo. La ficha no tiene barra inferior (es una pantalla hija: `ConsoleRoutes.conBarraInferior`).
        androidx.compose.foundation.layout.Box(Modifier.weight(1f)) {
            androidx.compose.foundation.lazy.LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 150.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item { mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CabezaDeCotizacion(d, onAbrirProyecto = {}) }
                item { mx.nexara.mobile.nativeapp.ui.console.cotizaciones.ImportesDeCotizacion(d, conTotal = false) }
                partidasDeCotizacion(d)
            }
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DockDeCotizacion(
                cotizacion = d, accion = accion, falta = null, descargando = false,
                onAccion = {}, onPdf = {}, onPdfInterno = {},
                modifier = Modifier.align(androidx.compose.ui.Alignment.BottomCenter),
            )
        }
    }

    @Test fun fichaEnviadaClaro() = capturar("5-cotizacion-ficha", false, completa = true) { Ficha(fichaEnviada) }
    @Test fun fichaEnviadaOscuro() = capturar("5-cotizacion-ficha", true) { Ficha(fichaEnviada) }
    @Test fun fichaGanadaClaro() = capturar("5-cotizacion-ficha-ganada", false) { Ficha(fichaGanada) }
    @Test fun fichaPerdidaClaro() = capturar("5-cotizacion-ficha-perdida", false) { Ficha(fichaPerdida) }
    @Test fun fichaLetraGrande() = capturar("12-letra-grande-cotizacion-ficha", false, letra = 1.3f) { Ficha(fichaGanada) }

    // ── 5b · Nueva cotización ────────────────────────────────────────────────

    private val padronDeEjemplo = listOf(
        mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto(1, "Clínica Santa Elena", "Servicios Médicos Santa Elena SA de CV", status = "Activo"),
        mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto(2, "Hotel Casa Azul", "Operadora Casa Azul SA de CV", status = "Activo"),
        mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto(3, "Corporativo Atlixco", status = "Activo"),
        mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto(4, "Parque Industrial San José", "Parque Industrial San José SAPI", status = "Activo"),
        mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto(5, "Residencial Los Cedros", status = "Activo"),
        mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto(6, "Bodega del Valle", status = "Activo"),
    )
    private val revisoresDeEjemplo = listOf(
        mx.nexara.mobile.nativeapp.data.api.RevisorDto(7, "Mariana López", "Ventas"),
        mx.nexara.mobile.nativeapp.data.api.RevisorDto(9, "Rodrigo Palacios", "Ingeniería"),
        mx.nexara.mobile.nativeapp.data.api.RevisorDto(12, "Andrea Salgado", "Dirección comercial"),
    )
    private val nuevaLlena = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState(
        borrador = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador(
            // Otra obra, no la de NEX-0010 (esa ya existe en Cotizaciones con otro monto).
            cliente = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente(4, "Parque Industrial San José", "Parque Industrial San José SAPI"),
            proyecto = "Ampliación de cámaras, bodega 2",
            partidas = listOf(
                mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida(1, "Cámara IP bala 4 MP", marca = "Hikvision", modelo = "DS-2CD2043", cantidad = 6, precioCentavos = 149_900),
                mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida(2, "NVR 16 canales 4K con disco de 4 TB", marca = "Hikvision", modelo = "DS-7616", cantidad = 1, precioCentavos = 1_249_000),
                mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida(3, "Instalación y configuración", unidad = "Servicio", cantidad = 1, precioCentavos = 450_000),
            ),
            revisorId = 12,
        ),
        revisores = revisoresDeEjemplo,
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.NuevaCotizacion(estado: mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState) {
        NxTopBar(title = "Nueva cotización", onBack = {})
        Box(Modifier.weight(1f)) {
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionContenido(
                s = estado, onElegirCliente = {}, onProyecto = {}, onAgregar = {}, onCantidad = { _, _ -> }, onQuitar = {},
                onElegirRevisor = {}, onAbrirSinRevision = {}, onGuardar = {}, onDarDeAltaIa = {},
            )
        }
        BarraInferior("mas")
    }

    @Test fun nuevaCotizacionVaciaClaro() = capturar("5-nueva-cotizacion-vacia", false) {
        NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState())
    }
    // Con el total ya calculado, como se ve un segundo después de abrirla (antes quedaba «Calculando el total…» en la captura).
    private val nuevaLlenaConTotal get() = nuevaConTotales(nuevaLlena.borrador.modoMargen ?: mx.nexara.mobile.nativeapp.ui.console.cotizaciones.MargenModo.NUEVA)
    @Test fun nuevaCotizacionLlenaClaro() = capturar("5-nueva-cotizacion", false, completa = true) { NuevaCotizacion(nuevaLlenaConTotal) }
    @Test fun nuevaCotizacionLlenaOscuro() = capturar("5-nueva-cotizacion", true) { NuevaCotizacion(nuevaLlenaConTotal) }
    @Composable private fun CondicionesEnDolares() {
        val r = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules
        val s = nuevaLlenaConTotal.copy(borrador = r.conTipoCambio(r.conDolares(nuevaLlenaConTotal.borrador, true), "Tipo de cambio DOF del día de pago"))
        Column(Modifier.fillMaxSize().padding(16.dp)) {
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.SeccionCondiciones(s, onEditar = {}, onIva = {}, onDolares = {}, onModo = {}, onRestablecer = {})
        }
    }
    @Test fun nuevaCotizacionDolaresClaro() = capturar("5-nueva-cotizacion-dolares", false) { CondicionesEnDolares() }
    @Test fun nuevaCotizacionDolaresOscuro() = capturar("5-nueva-cotizacion-dolares", true) { CondicionesEnDolares() }
    @Test fun nuevaCotizacionLetraGrande() = capturar("12-letra-grande-nueva-cotizacion", false, letra = 1.3f) { NuevaCotizacion(nuevaLlenaConTotal) }

    /** Lo que deja «Cotizar con IA»: partidas con lo dudoso marcado, cliente fuera del padrón, complementos, aviso y condiciones cambiadas. */
    private val nuevaConIa = nuevaLlena.copy(
        borrador = nuevaLlena.borrador.copy(
            cliente = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente(null, "Taller Reyes"),
            partidas = nuevaLlena.borrador.partidas.take(2) + mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida(
                4, "Cable UTP Cat6 305 m", unidad = "Bobina", cantidad = 1, precioCentavos = 0, revisar = true, pedido = "300 metros de cable",
            ),
            margenPct = 25.0,
            vigenciaDias = 30,
        ),
        ia = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizarIaState(
            agregadas = 3,
            clienteNuevo = "Taller Reyes",
            complementos = listOf(mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto(name = "Fuente 12 V 10 A", brand = "Epcom", unitPrice = "650")),
            avisos = listOf("No encontré precio para «cable»: ponlo tú."),
            parecida = "Ya cotizaste casi lo mismo: NEX-0412 para Parque Industrial · 5 de 6 partidas iguales",
        ),
        puedeCrearCliente = true,
    )
    @Test fun nuevaCotizacionIaClaro() = capturar("5-nueva-cotizacion-ia", false, completa = true) { NuevaCotizacion(nuevaConIa) }
    @Test fun nuevaCotizacionIaOscuro() = capturar("5-nueva-cotizacion-ia", true, completa = true) { NuevaCotizacion(nuevaConIa) }
    @Test fun nuevaCotizacionDictando() = capturar("5-nueva-cotizacion-dictando", false) {
        NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState(
            ia = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizarIaState(fase = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.FaseIa.GRABANDO, msGrabados = 7_400),
        ))
    }
    @Test fun nuevaCotizacionPensando() = capturar("5-nueva-cotizacion-pensando", false) {
        NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState(
            ia = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizarIaState(texto = "6 cámaras bala 4 MP y un NVR de 8 canales para Taller Reyes", fase = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.FaseIa.PENSANDO),
        ))
    }

    /**
     * Las mismas partidas con lo que contestaría la API en cada modo del margen (20 %): el total es el mismo ($36,169.73) y cambia el desglose.
     * Antes del IVA el subtotal y el IVA ya traen el margen y no hay renglón «Margen»; después del IVA va como siempre.
     */
    private fun nuevaConTotales(modo: mx.nexara.mobile.nativeapp.ui.console.cotizaciones.MargenModo): mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState {
        val json = if (modo == mx.nexara.mobile.nativeapp.ui.console.cotizaciones.MargenModo.ANTES_IVA) {
            """{"conIva":true,"marginMode":"ANTES_IVA","subtotal":31180.8,"discountTotal":0,"taxTotal":4988.93,"iepsTotal":0,"retentionTotal":0,"baseConImpuestos":30141.44,
                "marginPercent":20,"marginAmount":6028.29,"marginSubtotalAmount":5196.8,"total":36169.73,"depositPercent":50,"depositAmount":18084.87,"balanceAmount":18084.86}"""
        } else {
            """{"conIva":true,"marginMode":"DESPUES_IVA","subtotal":25984,"discountTotal":0,"taxTotal":4157.44,"iepsTotal":0,"retentionTotal":0,"baseConImpuestos":30141.44,
                "marginPercent":20,"marginAmount":6028.29,"marginSubtotalAmount":0,"total":36169.73,"depositPercent":50,"depositAmount":18084.87,"balanceAmount":18084.86}"""
        }
        return nuevaLlena.copy(
            borrador = nuevaLlena.borrador.copy(modoMargen = modo),
            totales = moshi.adapter(mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto::class.java).fromJson(json),
        )
    }

    /** Con las partidas se ve el desglose (la captura «completa» deja ver lo que queda bajo el botón de guardar); sin ellas, el selector «Margen general» entero. */
    @Test fun nuevaCotizacionMargenAntesClaro() = capturar("5-nueva-cotizacion-margen-antes", false, completa = true) {
        NuevaCotizacion(nuevaConTotales(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.MargenModo.ANTES_IVA))
    }
    @Test fun nuevaCotizacionMargenDespuesClaro() = capturar("5-nueva-cotizacion-margen-despues", false, completa = true) {
        NuevaCotizacion(nuevaConTotales(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.MargenModo.DESPUES_IVA))
    }
    @Test fun nuevaCotizacionSelectorMargenClaro() = capturar("5-nueva-cotizacion-selector-margen", false) {
        NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState())
    }
    @Test fun nuevaCotizacionSelectorMargenOscuro() = capturar("5-nueva-cotizacion-selector-margen", true) {
        // «Después del IVA» elegido, para ver el otro radio marcado.
        NuevaCotizacion(
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState(
                borrador = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador(modoMargen = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.MargenModo.DESPUES_IVA),
            ),
        )
    }
    @Test fun nuevaCotizacionSelectorMargenLetraGrande() = capturar("12-letra-grande-nueva-cotizacion-selector-margen", false, letra = 1.3f) {
        NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState())
    }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Test fun nuevaCotizacionHojaClientesClaro() = capturar("5-nueva-cotizacion-hoja-clientes", false) {
        // Con «Nuevo cliente» arriba (quien puede dar de alta) y «Cancelar» a la vista, como la hoja real.
        HojaDeCaptura(titulo = "Elegir cliente", subtitulo = null, etiquetaCancelar = "Cancelar", fondo = { Column(Modifier.fillMaxSize()) { NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState()) } }) {
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.ClienteHojaContenido(
                s = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState(clientes = padronDeEjemplo, puedeCrearCliente = true),
                consulta = "", onConsulta = {}, onReintentar = {}, onElegir = {}, onNuevo = {},
            )
        }
    }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Test fun nuevaCotizacionHojaClientesOscuro() = capturar("5-nueva-cotizacion-hoja-clientes", true) {
        HojaDeCaptura(titulo = "Elegir cliente", subtitulo = null, etiquetaCancelar = "Cancelar", fondo = { Column(Modifier.fillMaxSize()) { NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState()) } }) {
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.ClienteHojaContenido(
                s = mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState(clientes = padronDeEjemplo, puedeCrearCliente = true),
                consulta = "", onConsulta = {}, onReintentar = {}, onElegir = {}, onNuevo = {},
            )
        }
    }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Test fun nuevaCotizacionHojaNuevoClienteClaro() = capturar("5-nueva-cotizacion-hoja-nuevo-cliente", false) {
        HojaDeCaptura(
            titulo = "Nuevo cliente", subtitulo = "Se da de alta en tu padrón y queda elegido",
            etiquetaAccion = "Dar de alta y elegir", etiquetaCancelar = "Volver",
            fondo = { Column(Modifier.fillMaxSize()) { NuevaCotizacion(mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionUiState()) } },
        ) {
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.ClienteNuevoContenido(
                nombre = "Taller Mecánico Reyes", onNombre = {}, razonSocial = "", onRazonSocial = {},
                correo = "compras@tallerreyes.test", onCorreo = {}, telefono = "222 555 0142", onTelefono = {}, intentado = false, error = null,
            )
        }
    }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Test fun nuevaCotizacionHojaPartidasClaro() = capturar("5-nueva-cotizacion-hoja-partidas", false) {
        val sugerencias = moshi.adapter(Array<mx.nexara.mobile.nativeapp.data.api.PartidaFrecuenteDto>::class.java).fromJson(
            """[{"name":"Cámara IP domo 4 MP","brand":"Hikvision","model":"DS-2CD2743","unit":"Pieza","unitPrice":1899,"veces":9},
            {"name":"Cámara IP bala 4 MP","brand":"Hikvision","model":"DS-2CD2043","unit":"Pieza","unitPrice":1499,"veces":7},
            {"name":"Cámara IP bala 8 MP","brand":"Dahua","model":"IPC-HFW","unit":"Pieza","unitPrice":2350,"veces":2}]""",
        )!!.toList()
        HojaDeCaptura(titulo = "Agregar partida", subtitulo = "Lo que ya cotizó tu empresa", etiquetaAccion = "Listo", fondo = { Column(Modifier.fillMaxSize()) { NuevaCotizacion(nuevaLlena) } }) {
            mx.nexara.mobile.nativeapp.ui.console.cotizaciones.PartidaBuscarContenido(
                consulta = "cámara", sugerencias = sugerencias, buscando = false, error = null,
                agregadas = listOf("Cámara IP bala 4 MP"), onBuscar = {}, onAgregarFrecuente = {}, onEscribirAMano = {},
            )
        }
    }

    // ── 6 · Inicio del director ─────────────────────────────────────────────

    private fun kpis(pct: Double): KpisEquipoDto =
        moshi.adapter(KpisEquipoDto::class.java).fromJson("""{"equipo":{"totales":{"cumplimientoPct":$pct,"entregas":{"medidas":14,"aTiempo":12}}}}""")!!

    /** [minutos] = cuánto lleva esperando contando desde las 09:41. */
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

    // Todos entraron hoy entre las 07:50 y las 08:52 (Diego a las 08:52, como en Asistencia).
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
            // Ayer por la tarde, la mañana de hoy y un par de minutos antes de abrir el chat: lo que cada quien ya vio en el Chat.
            aprobacion(1, "PURCHASE_ORDER", 1187, "48720.50", DatosDeCaptura.IVAN, "Almacén", 17 * 60),
            aprobacion(2, "EXPENSE", 482, "1840.00", DatosDeCaptura.RODRIGO, "Técnico", 90),
            aprobacion(3, "VIATIC", 311, "950.00", DatosDeCaptura.BRENDA, "Técnica", 65),
            aprobacion(4, "EXPENSE", 490, "3200.00", DatosDeCaptura.JOEL, "Técnico", 26 * 60),
            aprobacion(5, "QUOTE", 10, "51063.20", DatosDeCaptura.MARIANA, "Ventas", 60),
        ),
        pagos = emptyList(),
        kpis = kpis(86.0),
        kpisAnterior = kpis(82.0),
        // Lo que contestaría `GET accounting/dinero` a quien tiene permiso de contabilidad (pasa por el mismo lector que la app).
        dinero = mx.nexara.mobile.nativeapp.data.console.DineroInicioRules.resumen(
            moshi.adapter(mx.nexara.mobile.nativeapp.data.api.DineroDto::class.java).fromJson(
                """{"hoy":"2026-12-04","caja":{"total":1250000.5,"cuentas":[{"id":1,"nombre":"BBVA","saldo":1000000.25,"moneda":"MXN"},{"id":2,"nombre":"Santander","saldo":250000.25,"moneda":"MXN"}]},
                "porCobrar":412500,"porPagar":{"proveedores":12000,"nomina":0,"gastos":2480,"viaticos":1120,"total":15600},"alerta":null}""",
            ),
        ),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.InicioDirector() {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 4, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
            InicioCeoContenido(ceo = ceo, onPizarra = {}, onPendiente = {}, onDesempeno = {}, onPersona = {}, onAsignarConIa = {})
        }
        BarraInferior("inicio")
    }

    @Test fun directorClaro() = capturar("6-inicio-director", false, completa = true) { InicioDirector() }
    @Test fun directorOscuro() = capturar("6-inicio-director", true) { InicioDirector() }

    // ── 6a · Hoja de aprobación (lo de dinero grande va siempre por aquí) ─────

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    private fun hojaAprobacion(oscuro: Boolean) = capturar("16-hoja-aprobacion", oscuro) {
        // La orden de compra llegó ayer a las 16:41: hace 17 h contando desde las 09:41 de la captura (no desde el reloj de la máquina).
        val espera = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.esperas(
            listOf(aprobacion(1, "PURCHASE_ORDER", 1187, "48720.50", DatosDeCaptura.IVAN, "Almacén", 17 * 60, base = ahoraCaptura)), emptyList(), emptyList(), ahora = ahoraCaptura,
        ).first()
        HojaDeCaptura(titulo = espera.titulo, subtitulo = espera.pendiente?.flujo, etiquetaAccion = "Aprobar", etiquetaDestructiva = "Rechazar", fondo = { Column(Modifier.fillMaxSize()) { InicioDirectorSinBarra() } }) {
            AprobacionHojaContenido(espera, error = null)
        }
    }
    @Test fun hojaAprobacionClaro() = hojaAprobacion(false)
    @Test fun hojaAprobacionOscuro() = hojaAprobacion(true)

    // ── 6a1 · Aprobar deslizando, con «Deshacer» de 5 s ───────────────────────

    /** El Inicio del director dentro del anfitrión del aviso «Deshacer» (el mismo que envuelve la app), con la barra inferior debajo. */
    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.InicioDirectorConAviso() {
        Box(Modifier.weight(1f)) {
            AvisoDeshacerHost {
                Column(Modifier.fillMaxSize()) {
                    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 4, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
                        InicioCeoContenido(ceo = ceo, onPizarra = {}, onPendiente = {}, onDesempeno = {}, onPersona = {}, onAsignarConIa = {})
                    }
                    BarraInferior("inicio")
                }
            }
        }
    }

    /** Lleva «Esperan tu aprobación» al tope de la pantalla para que la fila que se desliza se vea completa. */
    private fun verAprobaciones() {
        compose.onNodeWithText("Esperan tu aprobación").performScrollTo()
        repeat(4) { compose.mainClock.advanceTimeByFrame() }
    }

    /** A medio deslizar: «Gasto 482» ($1,840.00) enseña «Aprobar» debajo y todavía no se manda nada. */
    @Test fun directorDeslizandoClaro() = capturar("6-director-deslizar-aprobar", false, completa = true, antesDeGuardar = {
        verAprobaciones()
        compose.onAllNodesWithText("Gasto 482").onFirst().performTouchInput {
            down(Offset(10f, centerY))
            moveBy(Offset(width * 0.30f, 0f))
        }
        repeat(6) { compose.mainClock.advanceTimeByFrame() }
    }) { InicioDirectorConAviso() }

    /** Ya aprobada con el gesto: la fila se va y abajo queda «Aprobaste Gasto 482 · $1,840.00» con «Deshacer» y su cuenta de 5 s (a los 2 s quedan 3). */
    @Test fun directorDeshacerClaro() = capturar("6-director-deshacer-5s", false, completa = true, antesDeGuardar = {
        verAprobaciones()
        compose.onAllNodesWithText("Gasto 482").onFirst().performTouchInput {
            down(Offset(10f, centerY))
            moveBy(Offset(width * 0.85f, 0f))
            up()
        }
        repeat(10) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(2_000)
    }) { InicioDirectorConAviso() }

    // ── 6a2 · Actividades del técnico y Vehículos ────────────────────────────

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.ActividadesTecnico() {
        CabeceraGrande("Actividades", persona = DatosDeCaptura.DIEGO)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val todas = listOf(enCurso) + siguientes
            NxGrupo(vidrio = true) {
                todas.forEachIndexed { i, a ->
                    if (i > 0) mx.nexara.mobile.nativeapp.ui.console.activities.DivisorDeLista()
                    mx.nexara.mobile.nativeapp.ui.console.activities.OpenActivityCard(
                        a = a, index = i, total = todas.size, highlighted = false, canReorder = true,
                        onOpen = {}, onRepartir = {}, onMove = { _, _ -> },
                    )
                }
            }
        }
        BarraInferior("act", tecnico = true)
    }
    @Test fun actividadesTecnicoClaro() = capturar("14-actividades-tecnico", false, completa = true) { ActividadesTecnico() }
    @Test fun actividadesTecnicoOscuro() = capturar("14-actividades-tecnico", true) { ActividadesTecnico() }

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.VehiculosTecnico() {
        NxTopBar(title = "Vehículos", onBack = {})
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            mx.nexara.mobile.nativeapp.ui.console.vehiculos.AsignacionActivaCard(
                activa = mx.nexara.mobile.nativeapp.data.api.AsignacionActivaDto(
                    id = 9, origen = "inventario",
                    vehiculo = mx.nexara.mobile.nativeapp.data.api.VehiculoRefDto(3, "Nissan Frontier", "TXA-12-34"),
                    actividad = mx.nexara.mobile.nativeapp.data.api.ActividadDeViajeDto(156, "AN-0156", DatosDeCaptura.ACTIVIDAD_EN_CURSO, DatosDeCaptura.CLIENTE_SANTA_ELENA),
                    odometroInicio = 48_215, combustibleInicioPct = 75, requiereDevolucion = true,
                ),
                onAccion = {}, onGasolina = { _, _, _ -> },
            )
            NxSectionHeader(title = "Disponibles · 2", subtitle = "Toca una para sacarla o pedirla")
            listOf(
                mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto(id = 4, nombre = "RAM 700", placas = "TYB-55-10", estatus = "Disponible", odometroUltimo = 31_870, combustibleUltimoPct = 60),
                mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto(id = 5, nombre = "Nissan NP300", placas = "TXC-90-22", estatus = "Disponible", odometroUltimo = 77_420, combustibleUltimoPct = 40),
            ).let { unidades ->
                // Ola 2: una fila por unidad en un solo grupo; los botones viven en la hoja que abre el toque.
                NxGrupo {
                    unidades.forEachIndexed { i, v ->
                        mx.nexara.mobile.nativeapp.ui.console.vehiculos.DisponibleRow(v, onSolicitar = {}, onSalida = {}, separador = i < unidades.lastIndex)
                    }
                }
            }
        }
        BarraInferior("mas", tecnico = true)
    }
    @Test fun vehiculosTecnicoClaro() = capturar("15-vehiculos", false, completa = true) { VehiculosTecnico() }
    @Test fun vehiculosTecnicoOscuro() = capturar("15-vehiculos", true) { VehiculosTecnico() }

    // ── 6b · Inicio del técnico ─────────────────────────────────────────────

    // Programada a las 09:00, empezó a las 09:05 (36 min de reloj) después de entrar a las 08:52: la jornada lleva 49 min.
    private val enCurso = MyActivityItemDto(
        id = 156, anNumber = "AN-0156", titulo = DatosDeCaptura.ACTIVIDAD_EN_CURSO, estatus = "En Proceso", coreKind = "tarea",
        cliente = DatosDeCaptura.CLIENTE_SANTA_ELENA, fechaInicio = hoyMexicoA(9, 0),
        evidenceStatus = "EVIDENCE_PHOTOS", aceptacion = "ACEPTADA", inicioRealAt = DatosDeCaptura.hace(36).toString(),
        minutosPlan = 120.0, minutosReales = 36.0, semaforo = "verde", enCurso = true,
        sesionAbiertaDesde = DatosDeCaptura.hace(36).toString(),
    )
    /** Hoy a las [h]:[m] de México como instante: la lista «Lo que sigue» no depende de la hora en que corre la prueba. */
    private fun hoyMexicoA(h: Int, m: Int): String = DatosDeCaptura.hoyA(h, m)

    private val siguientes = listOf(
        MyActivityItemDto(id = 157, titulo = "Revisión de cámaras perimetrales", estatus = "Pendiente", coreKind = "tarea", cliente = "Parque Industrial San José", fechaInicio = hoyMexicoA(11, 30), minutosPlan = 60.0),
        MyActivityItemDto(id = 158, titulo = "Instalación de lector facial", estatus = "Pendiente", coreKind = "servicio", cliente = "Hotel Casa Azul", fechaInicio = hoyMexicoA(13, 30), minutosPlan = 90.0),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.InicioTecnico(conUnidad: Boolean = false) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Diego", unreadCount = 2, onOpenNotifications = {}, nombre = DatosDeCaptura.DIEGO, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO), onAvatar = {})
            JornadaLinea("En jornada desde 08:52", "GPS activo", "49 min")
            AhoraTarjeta(
                a = enCurso, accionEnCurso = false, accionError = null, onPrimary = {}, onDetalle = {}, onPausar = {},
                // «Terminar actividad» a la vista (ya pasó la foto de inicio y faltan pasos) y, si la unidad sigue fuera, «Registrar regreso».
                onTerminar = {},
                vehiculo = if (conUnidad) "Nissan Frontier · TXA-12-34" else null,
                onRegresoVehiculo = if (conUnidad) ({}) else null,
            )
            AccesosRapidos(extras = listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS), onAbrir = {})
            androidx.compose.material3.Text("Lo que sigue hoy", style = androidx.compose.material3.MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            SiguientesCard(items = siguientes, onOpen = {})
        }
        BarraInferior("inicio", tecnico = true)
    }

    @Test fun tecnicoClaro() = capturar("7-inicio-tecnico", false, completa = true) { InicioTecnico() }
    @Test fun tecnicoOscuro() = capturar("7-inicio-tecnico", true) { InicioTecnico() }
    @Test fun tecnicoConUnidadClaro() = capturar("7-inicio-tecnico-con-unidad", false, completa = true) { InicioTecnico(conUnidad = true) }
    @Test fun tecnicoConUnidadOscuro() = capturar("7-inicio-tecnico-con-unidad", true) { InicioTecnico(conUnidad = true) }
    @Test fun miniReproductorClaro() = capturar("7-mini-reproductor", false) { ChatLista(conMiniReproductor = true) }
    @Test fun miniReproductorOscuro() = capturar("7-mini-reproductor", true) { ChatLista(conMiniReproductor = true) }


    // ── 12 · Letra grande (1.3×) y horizontal ────────────────────────────────

    @Test fun directorLetraGrande() = capturar("12-letra-grande-director", false, letra = 1.3f) { InicioDirector() }
    @Test fun tecnicoLetraGrande() = capturar("12-letra-grande-tecnico", false, letra = 1.3f) { InicioTecnico() }
    @Test fun chatLetraGrande() = capturar("12-letra-grande-chat", false, letra = 1.3f) { ChatLista() }
    @Test fun conversacionLetraGrande() { sesionDeDireccion(); capturar("12-letra-grande-conversacion", false, letra = 1.3f) { ChatConversacion() } }
    @Test fun cotizacionesLetraGrande() = capturar("12-letra-grande-cotizaciones", false, letra = 1.3f) { Cotizaciones() }
    @Test fun perfilLetraGrande() = capturar("12-letra-grande-perfil", false, letra = 1.3f) { Perfil(direccion = true) }
    @Test fun modulosLetraGrande() = capturar("12-letra-grande-modulos", false, letra = 1.3f) { Modulos() }

    @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    @Test fun tecnicoHorizontal() = capturar("12-horizontal-tecnico", false, alto = 390, pestana = "inicio", tecnico = true) { InicioTecnico() }

    @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    @Test fun directorHorizontal() = capturar("12-horizontal-director", false, alto = 390, pestana = "inicio") { InicioDirector() }

    @Config(sdk = [35], qualifiers = "w844dp-h390dp-xxhdpi", application = android.app.Application::class)
    @Test fun conversacionHorizontal() { sesionDeDireccion(); capturar("12-horizontal-conversacion", false, alto = 390, pestana = "chat") { ChatConversacion() } }


    // Pantallas Android anchas de la oficina (Adam, 16-12-2026): 1920×1080 a 1.5× = 1280×720 dp.
    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun tecnicoPantallaAncha() = capturar("12-ancha-tecnico", false, alto = 720, pestana = "inicio", tecnico = true) { InicioTecnico() }

    // Como la web (Adam, 16-12-2026, captura de /erp/inicio): saludo, tres cuadros grandes y cuadrícula de módulos.
    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun escritorioInicioDirector() = capturar("12-escritorio-inicio", false, alto = 720) { InicioDeEscritorioDeCaptura(tecnico = false) }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun escritorioInicioDirectorOscuro() = capturar("12-escritorio-inicio", true, alto = 720) { InicioDeEscritorioDeCaptura(tecnico = false) }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun escritorioInicioTecnico() = capturar("12-escritorio-inicio-tecnico", false, alto = 720, tecnico = true) { InicioDeEscritorioDeCaptura(tecnico = true) }

    // Tableta grande acostada (1024 × 768) y televisión 1920 × 1080 a 1×.
    @Config(sdk = [35], qualifiers = "w1024dp-h768dp-mdpi", application = android.app.Application::class)
    @Test fun escritorioInicioTableta() = capturar("12-escritorio-tableta", false, alto = 768) { InicioDeEscritorioDeCaptura(tecnico = false) }

    @Config(sdk = [35], qualifiers = "w1920dp-h1080dp-mdpi", application = android.app.Application::class)
    @Test fun escritorioInicioTele() = capturar("12-escritorio-tele", false, alto = 1080) { InicioDeEscritorioDeCaptura(tecnico = false) }

    // Operativo › Traslados del jefe (maqueta «Traslados en vivo»): teléfono claro y oscuro, y tableta.
    @Test fun trasladosEquipoClaro() = capturar("12-traslados-equipo", false, completa = true, pestana = "actividades") { TrasladosDeCaptura() }
    @Test fun trasladosEquipoOscuro() = capturar("12-traslados-equipo", true, pestana = "actividades") { TrasladosDeCaptura() }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun trasladosEquipoAncha() = capturar("12-ancha-traslados", false, alto = 720, pestana = "actividades") { TrasladosDeCaptura() }

    @Composable
    private fun TrasladosDeCaptura() {
        fun persona(id: Long, nombre: String) = mx.nexara.mobile.nativeapp.data.api.TrasladoPersonaDto(id = id, nombre = nombre)
        val lista = listOf(
            mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto(
                activityId = 1, persona = persona(1, DatosDeCaptura.DIEGO), destino = "IPADE Santa Fe", proyecto = "IPADE · Renovación CCTV",
                modo = "TRANSPORTE", estado = "fuera_de_ruta", salioAt = "2026-12-16T16:10:00Z", llegadaEstimadaAt = "2026-12-16T16:42:00Z", desvioMaxM = 1200,
            ),
            mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto(
                activityId = 2, persona = persona(2, DatosDeCaptura.RODRIGO), destino = "Bodegas VDM", proyecto = "Bodegas VDM · Cámaras patio",
                modo = "TRANSPORTE", estado = "en_ruta", salioAt = "2026-12-16T16:20:00Z", llegadaEstimadaAt = "2026-12-16T16:55:00Z", pasaje = 8.5,
                pasos = listOf(
                    mx.nexara.mobile.nativeapp.data.api.TrasladoPasoDto(tipo = "CAMINAR", minutos = 4, metros = 300, texto = "Camina a la parada Reforma"),
                    mx.nexara.mobile.nativeapp.data.api.TrasladoPasoDto(tipo = "CAMION", minutos = 22, metros = 7800, texto = "Toma la ruta 32 hacia Centro", paradas = 9),
                ),
            ),
            mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto(
                activityId = 3, persona = persona(3, DatosDeCaptura.VALERIA), destino = "IBERO Puebla", proyecto = "IBERO · Control de acceso",
                modo = "AUTO", estado = "llego", salioAt = "2026-12-16T15:30:00Z", llegoAt = "2026-12-16T15:58:00Z", llegadaEstimadaAt = "2026-12-16T16:02:00Z",
            ),
            mx.nexara.mobile.nativeapp.data.api.TrasladoEquipoDto(
                activityId = 4, persona = persona(4, DatosDeCaptura.MARIANA), destino = "Oficina Puebla", estado = "por_salir",
            ),
        )
        mx.nexara.mobile.nativeapp.ui.console.activities.TrasladosEquipoVista(
            datos = mx.nexara.mobile.nativeapp.data.api.TrasladosDeHoyDto(
                fecha = "2026-12-16",
                resumen = mx.nexara.mobile.nativeapp.data.api.TrasladosResumenDto(todos = 4, enRuta = 1, fueraDeRuta = 1, porSalir = 1, llegaron = 1, pasajesHoy = 25.5, llegadasATiempoMes = 86),
                traslados = lista,
                reglas = mx.nexara.mobile.nativeapp.data.api.TrasladosReglasDto(desvioMetros = 300, tarifa = 8.5),
            ),
            cargando = false,
            error = null,
            onRefresh = {},
            onOpenActivity = { _, _ -> },
            onLigar = {},
        )
    }

    // «¿De qué es esta actividad?» (Adam, 17-12-2026): proyecto elegido, de campo; y un cliente comercial (solo administrativa).
    @Test fun ligarProyectoClaro() = capturar("12-ligar-proyecto", false, pestana = "actividades") { LigarDeCaptura(mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino.PROYECTO) }
    @Test fun ligarProyectoOscuro() = capturar("12-ligar-proyecto", true, pestana = "actividades") { LigarDeCaptura(mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino.PROYECTO) }
    @Test fun ligarComercialClaro() = capturar("12-ligar-comercial", false, pestana = "actividades") { LigarDeCaptura(mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino.COMERCIAL) }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Composable
    private fun LigarDeCaptura(destino: mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino) {
        val o = mx.nexara.mobile.nativeapp.data.api.LigarOpcionesDto(
            actual = mx.nexara.mobile.nativeapp.data.api.LigarActualDto(destino = "PROYECTO", projectId = 7, clase = "campo"),
            soloAdministrativa = false,
            proyectos = listOf(
                mx.nexara.mobile.nativeapp.data.api.LigarProyectoDto(7, "Renovación CCTV", "IPADE"),
                mx.nexara.mobile.nativeapp.data.api.LigarProyectoDto(8, "Migración Centro de monitoreo", "IPADE"),
                mx.nexara.mobile.nativeapp.data.api.LigarProyectoDto(9, "Cámaras patio", "Bodegas VDM"),
                mx.nexara.mobile.nativeapp.data.api.LigarProyectoDto(10, "Control de acceso", "IBERO"),
            ),
            clientesServicio = emptyList(),
            clientesComerciales = listOf(
                mx.nexara.mobile.nativeapp.data.api.LigarClienteDto(21, "Hotel Centro"),
                mx.nexara.mobile.nativeapp.data.api.LigarClienteDto(22, "Parque Industrial San José"),
            ),
        )
        val base = mx.nexara.mobile.nativeapp.ui.console.activities.LigarEstado.de(o)
        val estado = if (destino == mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino.COMERCIAL) {
            base.copy(destino = destino, elegido = base.elegido + (destino to 21L))
        } else base
        HojaDeCaptura(
            titulo = "¿De qué es esta actividad?",
            subtitulo = "Traslado a IPADE Santa Fe",
            etiquetaAccion = "Guardar",
            etiquetaCancelar = "Cancelar",
            fondo = { Column(Modifier.fillMaxSize()) { TrasladosDeCaptura() } },
        ) {
            LigarContenido(o, estado, onEstado = {}, error = null)
        }
    }

    @Composable
    private fun InicioDeEscritorioDeCaptura(tecnico: Boolean) {
        val extras = if (tecnico) {
            listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS)
        } else {
            CoreExtraModule.entries.toList()
        }
        InicioDeEscritorio(
            nombre = if (tecnico) DatosDeCaptura.DIEGO else DatosDeCaptura.VALERIA,
            extras = extras,
            tieneActividades = true,
            tabs = setOf(ConsoleRoutes.Inicio, ConsoleRoutes.Activities, ConsoleRoutes.Chat, ConsoleRoutes.Attendance, ConsoleRoutes.More),
            onResumen = {},
            onPestana = {},
            onModulo = {},
            datosFijos = DatosDeInicio(
                proyectos = InicioCifrasRules.Proyectos(enObra = 4, porCerrar = 1, enRiesgo = 1, programados = 1),
                servicios = InicioCifrasRules.Servicios(clientes = 0, ticketsAbiertos = 0, anteriores = 2),
                operativo = InicioCifrasRules.Operativo(actividades = 18, vanTarde = 2, porTipo = mapOf("PROYECTO" to 9, "SERVICIO" to 0, "TRASLADO" to 3, "TAREA" to 6)),
                asistencia = InicioCifrasRules.Asistencia(presentes = 11, total = 14),
                decidir = 3,
                porRevisar = 5,
            ).takeUnless { tecnico } ?: DatosDeInicio(),
        )
    }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun directorPantallaAncha() = capturar("12-ancha-director", false, alto = 720, pestana = "inicio") { InicioDirector() }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun directorPantallaAnchaOscuro() = capturar("12-ancha-director", true, alto = 720, pestana = "inicio") { InicioDirector() }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun chatPantallaAncha() = capturar("12-ancha-chat", false, alto = 720, pestana = "chat") { ChatLista() }

    @Config(sdk = [35], qualifiers = "w1280dp-h720dp-mdpi", application = android.app.Application::class)
    @Test fun modulosPantallaAncha() = capturar("12-ancha-modulos", false, alto = 720, pestana = "mas") { Modulos() }

    // Tableta en vertical (800×1280 dp): como acostada, con la barra de arriba.
    @Config(sdk = [35], qualifiers = "w800dp-h1280dp-mdpi", application = android.app.Application::class)
    @Test fun directorTableta() = capturar("12-tableta-director", false, alto = 1280, pestana = "inicio") { InicioDirector() }


    // ── 13 · Estados: cargando, error, sin conexión, vacío ───────────────────

    @Test fun estadoCargandoClaro() = capturar("13-estado-cargando-director", false) {
        Column(Modifier.weight(1f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 0, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
            NxEsqueletoInicio(filas = 4, bloqueAlto = 120.dp, dosBloques = true)
        }
        BarraInferior("inicio")
    }
    @Test fun estadoCargandoOscuro() = capturar("13-estado-cargando-director", true) {
        Column(Modifier.weight(1f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 0, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
            NxEsqueletoInicio(filas = 4, bloqueAlto = 120.dp, dosBloques = true)
        }
        BarraInferior("inicio")
    }
    @Test fun estadoErrorClaro() = capturar("13-estado-error-chat", false) {
        CabeceraGrande("Chat")
        Box(Modifier.weight(1f).fillMaxWidth()) { NxErrorState(message = null, onRetry = {}, modifier = Modifier.nxCentradoAl35()) }
        BarraInferior("chat", chat = null)
    }
    @Test fun estadoErrorOscuro() = capturar("13-estado-error-chat", true) {
        CabeceraGrande("Chat")
        Box(Modifier.weight(1f).fillMaxWidth()) { NxErrorState(message = null, onRetry = {}, modifier = Modifier.nxCentradoAl35()) }
        BarraInferior("chat", chat = null)
    }
    @Test fun estadoSinConexionClaro() = capturar("13-estado-sin-conexion", false) {
        mx.nexara.mobile.nativeapp.ui.shared.OfflineBanner(isOffline = true, pendingMutations = 3, onSyncNow = {})
        InicioDirectorSinBarra()
    }
    @Test fun estadoVacioChatClaro() = capturar("13-estado-vacio-chat", false) {
        CabeceraGrande("Chat") { NxAccionCabecera(Icons.Outlined.Edit, "Nueva conversación", onClick = {}) }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            NxEmptyState(title = "Aún no hay conversaciones", subtitle = "Empieza una con tu equipo desde el lápiz de arriba.", icon = Icons.AutoMirrored.Outlined.Chat)
        }
        BarraInferior("chat", chat = null)
    }
    @Test fun estadoVacioChatOscuro() = capturar("13-estado-vacio-chat", true) {
        CabeceraGrande("Chat") { NxAccionCabecera(Icons.Outlined.Edit, "Nueva conversación", onClick = {}) }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            NxEmptyState(title = "Aún no hay conversaciones", subtitle = "Empieza una con tu equipo desde el lápiz de arriba.", icon = Icons.AutoMirrored.Outlined.Chat)
        }
        BarraInferior("chat", chat = null)
    }

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.InicioDirectorSinBarra() {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 4, onOpenNotifications = {}, nombre = DatosDeCaptura.VALERIA, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.VALERIA), onAvatar = {})
            InicioCeoContenido(ceo = ceo, onPizarra = {}, onPendiente = {}, onDesempeno = {}, onPersona = {}, onAsignarConIa = {})
        }
        BarraInferior("inicio")
    }

    @Suppress("unused")
    private val sinUsar = PaddingValues(0.dp)
}
