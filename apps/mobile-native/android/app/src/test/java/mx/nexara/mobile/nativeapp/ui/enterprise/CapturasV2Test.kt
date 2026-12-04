package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.ui.test.junit4.createAndroidComposeRule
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
import mx.nexara.mobile.nativeapp.ui.chat.FilaCanal
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteControl
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteUiState
import mx.nexara.mobile.nativeapp.ui.console.asistente.FaseAsistente
import mx.nexara.mobile.nativeapp.ui.console.asistente.Entrada
import mx.nexara.mobile.nativeapp.ui.console.asistente.Grabando
import mx.nexara.mobile.nativeapp.ui.console.asistente.NoDisponible
import mx.nexara.mobile.nativeapp.ui.console.asistente.Propuestas
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CifrasDeCotizaciones
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.FilaDeCotizacion
import mx.nexara.mobile.nativeapp.ui.console.inicio.AccesosRapidos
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
import mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFilaDePastillas
import mx.nexara.mobile.nativeapp.ui.console.screens.FirmaSemana
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilAjustes
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilFirma
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilHero
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilSemana
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilV2Rules
import mx.nexara.mobile.nativeapp.data.api.AttendanceDayDto
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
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

    // ── Marco ───────────────────────────────────────────────────────────────

    private val pestanas get() = listOf(
        NxBottomTab("inicio", Icons.Outlined.Home, "Inicio", selectedIcon = Icons.Filled.Home),
        NxBottomTab("act", Icons.Outlined.CheckBox, "Actividades", selectedIcon = Icons.Filled.CheckBox, badge = 3),
        NxBottomTab("chat", Icons.AutoMirrored.Outlined.Chat, "Chat", selectedIcon = Icons.AutoMirrored.Filled.Chat, badge = canales.count { it.unreadCount > 0 }),
        NxBottomTab("asis", Icons.Outlined.Schedule, "Asistencia", selectedIcon = Icons.Filled.Schedule),
        NxBottomTab("mas", Icons.Outlined.GridView, "Módulos", selectedIcon = Icons.Filled.GridView),
    )

    private fun capturar(nombre: String, oscuro: Boolean, contenido: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) { contenido() }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(500)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas/v2").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    
    @Composable
    private fun CabeceraGrande(titulo: String, acciones: (@Composable androidx.compose.foundation.layout.RowScope.() -> Unit)? = null) {
        NxLargeTopBar(
            titulo = titulo,
            estado = rememberNxCabeceraEstado(),
            avatar = { NxAvatar("Valeria Montes", lado = 36.dp) },
            onAvatar = {},
            acciones = acciones,
        )
    }

    @Composable
    private fun BarraInferior(seleccionada: String) {
        NxBottomTabBar(tabs = pestanas, isSelected = { it == seleccionada }, onTabSelected = {})
    }

    // ── 1 · Módulos ─────────────────────────────────────────────────────────

    private val todosLosModulos = ModulosRules.visibles(CoreExtraModule.entries.toList(), tieneClientes = true)
    // La misma cifra que muestra la pantalla de Cotizaciones (una sola fuente), no un número escrito a mano.
    private val cifras get() = mapOf(
        CoreExtraModule.APROBACIONES.key to ModulosRules.cifraAprobaciones(6),
        CoreExtraModule.COTIZACIONES.key to ModulosRules.cifraCotizaciones(mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero.pesos(CotizacionesRules.cifras(cotizaciones).porCerrarCentavos)),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Modulos(lista: Boolean = false, editando: Boolean = false, consulta: String = "") {
        CabeceraGrande("Módulos")
        Box(Modifier.weight(1f)) {
            ModulosContenido(
                visibles = todosLosModulos,
                favoritos = ModulosRules.favoritos(null, todosLosModulos),
                state = ModulosUiState(cifras = cifras),
                rol = MoreHubRules.Rol(direccion = true),
                lista = lista,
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
            )
        }
        BarraInferior("mas")
    }

    @Test fun modulosClaro() = capturar("1-modulos", false) { Modulos() }
    @Test fun modulosOscuro() = capturar("1-modulos", true) { Modulos() }
    @Test fun modulosLista() = capturar("1-modulos-lista-letra-grande", false) { Modulos(lista = true) }
    @Test fun modulosEditando() = capturar("1-modulos-editando", false) { Modulos(editando = true) }
    @Test fun modulosBusqueda() = capturar("1-modulos-busqueda", false) { Modulos(consulta = "alm") }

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
        "textoResponsable":"Diego","responsable":{"id":7,"nombre":"Diego Ramírez"},"cliente":{"id":12,"nombre":"Clínica Santa Elena"},
        "agenda":{"dia":"2026-12-05","hora":"09:00","horaDicha":true},"duracionMin":120,"duracionOrigen":"estimada",
        "duracionDetalle":"Servicio típico: 2 h","prioridad":"Alta","complejidad":"ESTANDAR","indicaciones":"Llevar escalera",
        "herramientas":[{"descripcion":"Escalera","cantidad":1}],"avisos":["Revisa que Diego entre a las 09:00"],
        "payload":{"responsableId":7,"clientId":12,"titulo":"Revisión de cámaras","ticketType":"CORRECTIVO"}}],
        "opciones":{"clientes":[{"id":12,"nombre":"Clínica Santa Elena"}]}}
    """.trimIndent()

    @Composable
    private fun HojaIa(estado: AsistenteUiState, contenido: @Composable () -> Unit) {
        Column(Modifier.fillMaxSize().background(NxColors.Card).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            androidx.compose.material3.Text("Asignar con IA", style = androidx.compose.material3.MaterialTheme.typography.titleMedium, color = NxColors.Slate, modifier = Modifier.fillMaxWidth())
            androidx.compose.material3.Text(
                if (estado.fase == FaseAsistente.PROPUESTAS) "Revisa y corrige lo que haga falta" else "Dilo o escríbelo",
                style = androidx.compose.material3.MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            contenido()
        }
    }

    private fun propuestasDeEjemplo(): AsistenteUiState {
        val r = moshi.adapter(mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto::class.java).fromJson(propuestaJson)!!
        return AsistenteUiState(
            fase = FaseAsistente.PROPUESTAS,
            propuestas = r.propuestas!!.mapIndexed { i, d -> AsistenteIaRules.aPropuesta(d, i) },
            personas = listOf(PersonaAsignableDto(7, "Diego Ramírez")),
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
        val e = AsistenteUiState(fase = FaseAsistente.GRABANDO, msGrabados = 7_400, ondas = List(AsistenteIaRules.BARRAS_ONDA) { 0.1f + (it % 7) * 0.12f })
        HojaIa(e) { Grabando(e, onTerminar = {}, onCancelar = {}) }
    }
    @Test fun iaGrabandoBloqueadoOscuro() = capturar("2-asignar-ia-grabando-manos-libres", true) {
        val e = AsistenteUiState(fase = FaseAsistente.GRABANDO, bloqueado = true, msGrabados = 32_000, ondas = List(AsistenteIaRules.BARRAS_ONDA) { 0.1f + (it % 5) * 0.16f })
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

    private val canales = listOf(
        ChatChannelDto(1, "operaciones", "PUBLIC", unreadCount = 3, lastMessageAt = Instant.now().minus(20, ChronoUnit.MINUTES).toString(), lastMessagePreview = "Mariana: Listo, ya quedó el tablero de la planta"),
        ChatChannelDto(2, "Diego Ramírez Soto", "DIRECT", unreadCount = 1, lastMessageAt = Instant.now().minus(1, ChronoUnit.HOURS).toString(), lastMessagePreview = "Nota de voz · 0:23"),
        ChatChannelDto(3, "clinica-santa-elena", "PUBLIC", unreadCount = 2, lastMessageAt = Instant.now().minus(2, ChronoUnit.HOURS).toString(), lastMessagePreview = "Rodrigo: Rack listo, falta etiquetar"),
        ChatChannelDto(4, "Andrea Salgado", "DIRECT", lastMessageAt = Instant.now().minus(3, ChronoUnit.HOURS).toString(), lastMessagePreview = "Autorizado, que salga hoy"),
        ChatChannelDto(5, "almacén", "PUBLIC", lastMessageAt = Instant.now().minus(5, ChronoUnit.HOURS).toString(), lastMessagePreview = "Emilio: Llegó el pedido de cable UTP"),
        ChatChannelDto(6, "dirección", "PRIVATE", lastMessageAt = Instant.now().minus(30, ChronoUnit.HOURS).toString(), lastMessagePreview = "Rodrigo: La revisó y la aprobó"),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.ChatLista() {
        CabeceraGrande("Chat") { NxAccionCabecera(Icons.Outlined.Edit, "Nueva conversación", onClick = {}) }
        Column(Modifier.weight(1f).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSearchField(value = "", onValueChange = {}, placeholder = "Buscar conversación o mensaje")
            NxChipCarousel(modifier = Modifier.nxSangrado(NxMedidas.MargenLateral)) {
                listOf("Todos ${canales.size}", "No leídos ${canales.count { it.unreadCount > 0 }}", "Favoritos", "Directos").forEachIndexed { i, t -> NxFilterChip(selected = i == 0, onClick = {}, label = { androidx.compose.material3.Text(t) }) }
            }
            NxGrupo {
                canales.forEachIndexed { i, ch ->
                    FilaCanal(ch, esFavorito = ch.id == 1L, separador = i < canales.lastIndex, onToggleFavorite = {}, onMarcarLeido = {}, onSilenciar = {}, onClick = {})
                }
            }
        }
        BarraInferior("chat")
    }

    @Test fun chatClaro() = capturar("3-chat-lista", false) { ChatLista() }
    @Test fun chatOscuro() = capturar("3-chat-lista", true) { ChatLista() }

    // ── 4 · Perfil ──────────────────────────────────────────────────────────

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Perfil(direccion: Boolean) {
        NxTopBar(title = "Mi perfil", onBack = {})
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            PerfilHero("Valeria Montes Rivera", null, "Directora general", "NEXARA")
            if (direccion) {
                PerfilFirma(FirmaSemana(destrabo = 11, maxEsperaHoras = 2, aprobaciones = 24, importeTexto = "$412,000", minutosPromedio = 18))
            } else {
                PerfilSemana(PerfilV2Rules.semana(listOf(AttendanceDayDto("2026-11-30", 480), AttendanceDayDto("2026-12-01", 465), AttendanceDayDto("2026-12-02", 500), AttendanceDayDto("2026-12-03", 440), AttendanceDayDto("2026-12-04", 85)), java.time.LocalDate.of(2026, 12, 4)))
            }
            PerfilAjustes()
        }
    }

    @Test fun perfilClaro() = capturar("4-perfil", false) { Perfil(direccion = false) }
    @Test fun perfilOscuro() = capturar("4-perfil", true) { Perfil(direccion = false) }
    @Test fun perfilDireccionClaro() = capturar("4-perfil-direccion", false) { Perfil(direccion = true) }

    // ── 5 · Cotizaciones ────────────────────────────────────────────────────

    private val hoyIso = java.time.LocalDate.now().toString()
    private val cotizaciones = listOf(
        CotizacionResumenDto(id = 1, folio = "NEX-0013", clienteEmpresa = "Corporativo Atlixco", projectName = "Control de acceso, 12 puertas", estado = "ENVIADA", total = "154593.00", currency = "MXN", sentAt = hoyIso, validUntil = java.time.LocalDate.now().plusDays(2).toString()),
        CotizacionResumenDto(id = 2, folio = "NEX-0010", clienteEmpresa = "Clínica Santa Elena", projectName = "CCTV para recepción y estacionamiento", estado = "BORRADOR", total = "51063.20", currency = "MXN", createdAt = hoyIso),
        CotizacionResumenDto(id = 3, folio = "NEX-0009", clienteEmpresa = "Parque Industrial San José", projectName = "Alumbrado perimetral LED", estado = "BORRADOR", total = "247312.00", currency = "MXN", createdAt = hoyIso),
        CotizacionResumenDto(id = 4, folio = "NEX-0007", clienteEmpresa = "Hotel Casa Azul", projectName = "Videovigilancia IP, 24 cámaras", estado = "ENVIADA", total = "142540.00", currency = "MXN", sentAt = java.time.LocalDate.now().minusDays(10).toString(), validUntil = java.time.LocalDate.now().plusDays(6).toString()),
        CotizacionResumenDto(id = 5, folio = "NEX-0008", clienteEmpresa = "Residencial Los Cedros", projectName = "Cercas eléctricas y alarma", estado = "APROBADA", total = "184300.00", currency = "MXN", sentAt = java.time.LocalDate.now().minusDays(12).toString()),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Cotizaciones() {
        NxTopBar(title = "Cotizaciones", onBack = {})
        val hoy = java.time.LocalDate.now()
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
            CifrasDeCotizaciones(CotizacionesRules.cifras(cotizaciones), enPesos = true)
            val conteos = CotizacionesRules.conteos(cotizaciones)
            MoreFilaDePastillas(CotizacionesRules.Filtro.entries.mapIndexed { i, f -> MorePastilla(etiqueta = f.etiqueta, conteo = conteos[f], seleccionada = i == 0, onClick = {}) })
            CotizacionesRules.porSemana(cotizaciones, hoy).forEach { (seccion, filas) ->
                NxGrupo(titulo = seccion.titulo) {
                    filas.forEachIndexed { i, c -> FilaDeCotizacion(c, hoy, separador = i < filas.lastIndex, onAbrir = {}) }
                }
            }
        }
    }

    @Test fun cotizacionesClaro() = capturar("5-cotizaciones", false) { Cotizaciones() }
    @Test fun cotizacionesOscuro() = capturar("5-cotizaciones", true) { Cotizaciones() }

    // ── 6 · Inicio del director ─────────────────────────────────────────────

    private fun kpis(pct: Double): KpisEquipoDto =
        moshi.adapter(KpisEquipoDto::class.java).fromJson("""{"equipo":{"totales":{"cumplimientoPct":$pct,"entregas":{"medidas":14,"aTiempo":12}}}}""")!!

    private fun aprobacion(id: Long, tipo: String, entidad: Long, monto: String?, quien: String, rol: String, horas: Long) = AprobacionPendienteDto(
        id = id,
        createdAt = Instant.now().minus(horas, ChronoUnit.HOURS).toString(),
        step = WfPasoDto(id = 1, stepNumber = 1, name = "Autorización Dirección"),
        instance = WfInstanciaDto(
            id = id * 10, entityId = entidad, entityType = tipo, currentStep = 1, amount = monto,
            startedBy = WfPersonaDto(id = 5, nombre = quien, role = WfRolDto(rol)),
            workflow = WfDefinicionDto(name = "Autorización", steps = listOf(WfPasoDto(id = 1, stepNumber = 1, name = "Autorización Dirección"))),
        ),
    )

    private val equipo = listOf(
        TeamBoardUserDto(id = 1, nombre = "Joel Hernández Ruiz", status = "atrasado", currentLateMinutes = 45.0, currentLateReason = "inicio", clockInAt = Instant.now().minus(5, ChronoUnit.HOURS).toString()),
        TeamBoardUserDto(id = 2, nombre = "Brenda López", status = "sin_actividad", clockInAt = Instant.now().minus(4, ChronoUnit.HOURS).toString(), idleSinceAt = Instant.now().minus(80, ChronoUnit.MINUTES).toString()),
        TeamBoardUserDto(id = 3, nombre = "Diego Ramírez", status = "activo", clockInAt = Instant.now().minus(3, ChronoUnit.HOURS).toString()),
        TeamBoardUserDto(id = 4, nombre = "Mariana López", status = "activo", clockInAt = Instant.now().minus(3, ChronoUnit.HOURS).toString()),
        TeamBoardUserDto(id = 5, nombre = "Rodrigo Palacios", status = "activo", clockInAt = Instant.now().minus(3, ChronoUnit.HOURS).toString()),
        TeamBoardUserDto(id = 6, nombre = "Andrea Salgado", status = "activo", clockInAt = Instant.now().minus(2, ChronoUnit.HOURS).toString()),
    )

    private val ceo = CeoInicio(
        equipo = equipo,
        revisiones = listOf(RevisionPendienteDto(activityId = 91, titulo = "Cableado de nodos", enviadaAt = Instant.now().minus(3, ChronoUnit.HOURS).toString())),
        aprobaciones = listOf(
            aprobacion(1, "PURCHASE_ORDER", 1187, "48720.50", "Iván Torres", "Almacén", 5),
            aprobacion(2, "EXPENSE", 482, "1840.00", "Rodrigo Palacios", "Técnico", 2),
            aprobacion(3, "VIATIC", 311, "950.00", "Brenda López", "Técnica", 1),
            aprobacion(4, "EXPENSE", 490, null, "Joel Hernández", "Técnico", 30),
        ),
        pagos = emptyList(),
        kpis = kpis(86.0),
        kpisAnterior = kpis(82.0),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.InicioDirector() {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Valeria", unreadCount = 6, onOpenNotifications = {}, nombre = "Valeria Montes", fotoUrl = null, onAvatar = {})
            InicioCeoContenido(ceo = ceo, onPizarra = {}, onPendiente = {}, onDesempeno = {}, onPersona = {}, onAsignarConIa = {})
        }
        BarraInferior("inicio")
    }

    @Test fun directorClaro() = capturar("6-inicio-director", false) { InicioDirector() }
    @Test fun directorOscuro() = capturar("6-inicio-director", true) { InicioDirector() }

    // ── 6b · Inicio del técnico ─────────────────────────────────────────────

    private val enCurso = MyActivityItemDto(
        id = 156, anNumber = "AN-0156", titulo = "Cableado de nodos, planta baja", estatus = "En Proceso", coreKind = "tarea",
        cliente = "Clínica Santa Elena", fechaInicio = Instant.now().minus(1, ChronoUnit.HOURS).toString(),
        evidenceStatus = "ENTRY_PHOTO_UPLOADED", aceptacion = "ACEPTADA", inicioRealAt = Instant.now().minus(40, ChronoUnit.MINUTES).toString(),
        minutosPlan = 120.0, minutosReales = 36.0, semaforo = "verde", enCurso = true,
        sesionAbiertaDesde = Instant.now().minus(36, ChronoUnit.MINUTES).toString(),
    )
    private val siguientes = listOf(
        MyActivityItemDto(id = 157, titulo = "Revisión de cámaras perimetrales", estatus = "Pendiente", coreKind = "tarea", cliente = "Parque Industrial San José", fechaInicio = Instant.now().plus(2, ChronoUnit.HOURS).toString(), minutosPlan = 60.0),
        MyActivityItemDto(id = 158, titulo = "Instalación de lector facial", estatus = "Pendiente", coreKind = "servicio", cliente = "Hotel Casa Azul", fechaInicio = Instant.now().plus(5, ChronoUnit.HOURS).toString(), minutosPlan = 90.0),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.InicioTecnico(conMiniReproductor: Boolean = false) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            InicioHeader(fecha = "Viernes 4 de diciembre", titulo = "Hola, Diego", unreadCount = 2, onOpenNotifications = {}, nombre = "Diego Ramírez", fotoUrl = null, onAvatar = {})
            JornadaLinea("En jornada · entrada 08:52 · GPS activo", "0:49 h", enJornada = true)
            AhoraTarjeta(a = enCurso, accionEnCurso = false, accionError = null, onPrimary = {}, onDetalle = {}, onPausar = {})
            androidx.compose.material3.Text("Lo que sigue hoy", style = androidx.compose.material3.MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            SiguientesCard(items = siguientes, onOpen = {})
            AccesosRapidos(extras = listOf(CoreExtraModule.ALMACEN, CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VIATICOS, CoreExtraModule.VEHICULOS), onAbrir = {})
        }
        if (conMiniReproductor) MiniReproductor(a = enCurso, onAbrir = {}, onPausar = {})
        BarraInferior(if (conMiniReproductor) "chat" else "inicio")
    }

    @Test fun tecnicoClaro() = capturar("7-inicio-tecnico", false) { InicioTecnico() }
    @Test fun tecnicoOscuro() = capturar("7-inicio-tecnico", true) { InicioTecnico() }
    @Test fun miniReproductorClaro() = capturar("7-mini-reproductor", false) { InicioTecnico(conMiniReproductor = true) }
    @Test fun miniReproductorOscuro() = capturar("7-mini-reproductor", true) { InicioTecnico(conMiniReproductor = true) }

    @Suppress("unused")
    private val sinUsar = PaddingValues(0.dp)
}
