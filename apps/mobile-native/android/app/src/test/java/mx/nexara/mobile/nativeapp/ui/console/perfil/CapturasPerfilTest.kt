package mx.nexara.mobile.nativeapp.ui.console.perfil

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.HelpOutline
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.CloudSync
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.AvisosPerfilDto
import mx.nexara.mobile.nativeapp.data.api.DispositivoDto
import mx.nexara.mobile.nativeapp.data.api.DispositivosDto
import mx.nexara.mobile.nativeapp.data.api.MiResumenMesDto
import mx.nexara.mobile.nativeapp.security.AppLock
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.screens.PerfilAjustes
import mx.nexara.mobile.nativeapp.ui.enterprise.BarraDeEstadoDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.CapturaMarco
import mx.nexara.mobile.nativeapp.ui.enterprise.DatosDeCaptura
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnlaceAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTopBar
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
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
 * Capturas del Perfil premium (Android, 20-12-2026): la pantalla y cada página de «Preferencias», en claro y en oscuro, con letra normal y
 * muy grande (1.3), y los estados de red (cargando, error, bloqueada, éxito). Solo con `-Pcapturas=true`; deja los PNG en
 * `app/build/capturas/perfil/`.
 *
 * Las páginas son las mismas composables que usa [mx.nexara.mobile.nativeapp.ui.console.screens.MyProfileScreen] (sin estado: reciben lo que el
 * ViewModel les pasaría). La pantalla real no se levanta aquí porque pide red y sesión; se compone con los mismos bloques, en el mismo orden.
 * Las hojas modales no se dibujan en Robolectric (su ventana es aparte), así que se pintan como Material las abre: sobre la pantalla atenuada,
 * a 94 % del alto y con esquinas superiores de 16.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h1180dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasPerfilTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /** Se enciende tras la primera captura: las páginas desplazables corren hasta su final (LaunchedEffect, sin esperar a que la pantalla repose). */
    private val irAbajo = androidx.compose.runtime.mutableStateOf(false)

    @Composable
    private fun EstadoDeScroll(): androidx.compose.foundation.ScrollState {
        val estado = rememberScrollState()
        androidx.compose.runtime.LaunchedEffect(irAbajo.value) { if (irAbajo.value) estado.scrollTo(estado.maxValue) }
        return estado
    }

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()
    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    // ── Marco de captura ────────────────────────────────────────────────────

    private fun capturar(
        nombre: String,
        oscuro: Boolean,
        completa: Boolean = false,
        fontScale: Float = 1f,
        /** Con `true` se desplaza hasta el final y se guarda otra captura («-abajo»). */
        abajo: Boolean = false,
        contenido: @Composable () -> Unit,
    ) {
        val alto = mutableIntStateOf(CapturaMarco.PANTALLA_DP)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val d = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(d.density, fontScale)) {
                NexaraTheme(darkTheme = oscuro) {
                    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
                        Column(Modifier.fillMaxWidth().height(alto.intValue.dp)) {
                            BarraDeEstadoDeCaptura()
                            Box(Modifier.weight(1f).fillMaxWidth()) { contenido() }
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
        if (abajo) {
            alto.intValue = CapturaMarco.PANTALLA_DP
            irAbajo.value = true
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
            compose.waitForIdle()
            avanzar()
            guardar(nombre, oscuro, CapturaMarco.PANTALLA_DP, "-abajo")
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
        val dir = File("build/capturas/perfil").apply { mkdirs() }
        File(dir, "perfil-$nombre${if (oscuro) "-oscuro" else "-claro"}$sufijo.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    /** Una hoja del perfil como la abre Material: pantalla atenuada detrás y la página a 94 % del alto. */
    @Composable
    private fun HojaPagina(
        titulo: String,
        padre: String = "Perfil",
        subtitulo: String? = null,
        fondo: @Composable () -> Unit = { PerfilPantalla() },
        contenido: @Composable () -> Unit,
    ) {
        Box(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize()) { fondo() }
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.32f)))
            Column(
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .fillMaxHeight(0.94f)
                    .clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))
                    .background(NxTheme.colors.surface),
            ) {
                PerfilPaginaContenido(titulo = titulo, onAtras = {}, subtitulo = subtitulo, padre = padre, modifier = Modifier.fillMaxSize(), estadoScroll = EstadoDeScroll(), contenido = contenido)
            }
        }
    }

    // ── Datos de ejemplo (los JSON son las formas de api-perfil.md) ────────

    private fun resumen(json: String) = moshi.adapter(MiResumenMesDto::class.java).fromJson(json)!!

    private val resumenDelMes = resumen(
        """{"mes":"2026-12","desde":"2026-12-01","hasta":"2026-12-31","enCurso":true,"hastaEfectivo":"2026-12-04","seMide":true,
           "horas":{"trabajadas":30.5,"plan":184,"planAlDia":32,"pctDelMes":17,"pctAlDia":95},
           "puntualidad":{"pct":100,"puntuales":4,"esperados":4,"retardos":0},
           "actividades":{"medidas":9,"terminadas":8,"aTiempo":8,"tarde":0,"sinEntregar":1,"pctATiempo":89},
           "generadoAt":"2026-12-04T15:00:00.000Z"}""",
    )

    private val avisosJson = """
        {"version":1,"categorias":[
          {"clave":"actividad_asignada","grupo":"actividades","grupoTitulo":"Actividades","titulo":"Nueva actividad asignada","descripcion":"Cuando te asignan, reprograman o cancelan una actividad.","activo":true},
          {"clave":"actividad_atraso","grupo":"actividades","grupoTitulo":"Actividades","titulo":"Atrasos y tiempo excedido","descripcion":"Cuando una actividad se pasa de su plazo.","activo":true},
          {"clave":"actividad_revision","grupo":"actividades","grupoTitulo":"Actividades","titulo":"Aprobada o con correcciones","descripcion":"Lo que decide quien revisa tu evidencia.","activo":true},
          {"clave":"chat_directo","grupo":"chat","grupoTitulo":"Chat","titulo":"Mensajes directos","descripcion":"Cuando alguien te escribe a ti.","activo":true},
          {"clave":"chat_mencion","grupo":"chat","grupoTitulo":"Chat","titulo":"Menciones @","descripcion":"Cuando te nombran en un canal.","activo":true},
          {"clave":"chat_canal","grupo":"chat","grupoTitulo":"Chat","titulo":"Canales y grupos","descripcion":"Todo lo que se escribe en tus canales.","activo":false},
          {"clave":"aprobacion_pendiente","grupo":"aprobaciones","grupoTitulo":"Aprobaciones y pagos","titulo":"Algo espera mi aprobación","descripcion":"Solicitudes y evidencias que te toca decidir.","activo":true},
          {"clave":"pagos","grupo":"aprobaciones","grupoTitulo":"Aprobaciones y pagos","titulo":"Pago de viáticos y nómina","descripcion":"Cuando se paga lo tuyo.","activo":true}],
         "noMolestar":{"activo":NM_ACTIVO,"desde":"21:00","hasta":"07:00","ahoraActivo":false},
         "siempre":[{"clave":"llamadas","titulo":"Llamadas y videollamadas"},{"clave":"seguridad","titulo":"Alertas de seguridad"}],
         "zonaHoraria":"America/Mexico_City","actualizadoEl":null}
    """.trimIndent()

    private fun avisos(noMolestarActivo: Boolean) =
        moshi.adapter(AvisosPerfilDto::class.java).fromJson(avisosJson.replace("NM_ACTIVO", noMolestarActivo.toString()))!!

    private fun dispositivos(): List<DispositivoDto> = moshi.adapter(DispositivosDto::class.java).fromJson(
        """{"dispositivos":[
          {"id":812,"nombre":"NEXARA App · Android","tipo":"Móvil","plataforma":"Android","esApp":true,"actual":true,"inicio":"${DatosDeCaptura.hace(60 * 24 * 3)}","ultimoUso":"${DatosDeCaptura.hace(1)}","ip":"189.203.14.*"},
          {"id":790,"nombre":"Chrome en Windows","tipo":"Escritorio","plataforma":"Windows","esApp":false,"actual":false,"inicio":"${DatosDeCaptura.hace(60 * 24 * 9)}","ultimoUso":"${DatosDeCaptura.hace(60 * 5)}","ip":"201.141.77.*"},
          {"id":774,"nombre":"NEXARA App · iPad","tipo":"Tablet","plataforma":"iPadOS","esApp":true,"actual":false,"inicio":"${DatosDeCaptura.hace(60 * 24 * 30)}","ultimoUso":"${DatosDeCaptura.hace(60 * 24 * 12)}","ip":"189.203.9.*"}]}""",
    )!!.dispositivos!!

    private fun tinta(familia: NxFamiliaModulo, oscuro: Boolean, variacion: Double = 0.0): NxTinta = NxTintas.deModulo(familia, variacion, oscuro)

    // ── La pantalla del perfil, con los mismos bloques y orden que MyProfileScreen ─────────────

    @Composable
    private fun PerfilPantalla(
        numeros: CargaPerfil<MiResumenMesDto> = CargaPerfil.Listo(resumenDelMes),
        foto: FotoPerfilEstado = FotoPerfilEstado.Quieta,
        conTopBar: Boolean = true,
    ) {
        val oscuro = NxTheme.colors.isDark
        val tintaMod = { clave: String -> ModulosRules.tintaDe(clave, oscuro) }
        val scroll = EstadoDeScroll()
        Column(Modifier.fillMaxSize()) {
            if (conTopBar) NxTopBar(title = "Mi perfil", onBack = {})
            Column(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(scroll).padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
            ) {
                PerfilHeroPremium(
                    nombre = DatosDeCaptura.DIEGO,
                    fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO),
                    puesto = "Técnico de campo",
                    equipo = "Campo y soporte",
                    fraccionPerfil = PerfilPremiumRules.fraccionPerfil(86),
                    chips = listOfNotNull(
                        PerfilPremiumRules.chipJornada("08:52", null)?.let { PerfilChipUi(it, NxTone.Success, punto = true) },
                        PerfilPremiumRules.chipNumeroEmpleado("0142")?.let { PerfilChipUi(it) },
                    ),
                    subiendoFoto = foto is FotoPerfilEstado.Subiendo,
                    errorFoto = (foto as? FotoPerfilEstado.Error)?.mensaje,
                    onCambiarFoto = {},
                )
                PerfilNumerosPremium(
                    etiquetaMes = PerfilPremiumRules.etiquetaMes("2026-12", DatosDeCaptura.HOY),
                    carga = numeros,
                    puedeAtras = true,
                    puedeAdelante = false,
                    onAnterior = {}, onSiguiente = {}, onReintentar = {},
                )
                PerfilAccesosPremium(
                    listOf(
                        PerfilTileUi("Asistencia y horas", "Entradas, salidas y comidas", Icons.Outlined.Schedule, tintaMod(CoreExtraModule.KPIS_EQUIPO.key), onClick = {}),
                        PerfilTileUi("Mis viáticos", "Lo que pediste y su estado", IconosModulo.Viaticos, tintaMod(CoreExtraModule.VIATICOS.key), onClick = {}),
                        PerfilTileUi("Recibos de nómina", "1 por firmar", IconosModulo.Nomina, tintaMod(CoreExtraModule.PAGOS_EMPLEADOS.key), insignia = 1, onClick = {}),
                        PerfilTileUi("Mis datos", "Faltan 1", Icons.Outlined.Badge, tintaMod(CoreExtraModule.KPIS_EQUIPO.key), insignia = 1, onClick = {}),
                    ),
                )
                NxGrupo(vidrio = true) {
                    NxFila(
                        principal = "Mis datos personales",
                        secundario = "Faltan 1: Ciudad",
                        inicio = { NxMosaico(tintaMod(CoreExtraModule.KPIS_EQUIPO.key), Icons.Outlined.Badge, lado = 40.dp) },
                        fin = { Icon(Icons.Outlined.ExpandMore, contentDescription = null, tint = NxColors.Muted) },
                        flecha = false,
                        separador = false,
                        onClick = {},
                    )
                }
                PerfilPreferenciasPremium(
                    listOf(
                        PerfilPrefUi("Avisos", PerfilPremiumRules.resumenAvisos(avisos(false)), Icons.Outlined.Notifications, tinta(NxFamiliaModulo.RECURSOS, oscuro), {}),
                        PerfilPrefUi("Seguridad", PerfilPremiumRules.resumenSeguridad(true, true, PerfilPremiumRules.cuandoPide("5 min")), Icons.Outlined.Shield, tinta(NxFamiliaModulo.EQUIPO, oscuro), {}),
                        PerfilPrefUi("Apariencia", "Automático · letra normal", Icons.Outlined.Palette, tinta(NxFamiliaModulo.DINERO, oscuro), {}),
                        PerfilPrefUi("Cambios pendientes", "Ver y sincronizar lo que falta por enviar", Icons.Outlined.CloudSync, tinta(NxFamiliaModulo.PLATAFORMA, oscuro), {}),
                        PerfilPrefUi("Ayuda y soporte", "Escríbenos si algo no funciona", Icons.AutoMirrored.Outlined.HelpOutline, tinta(NxFamiliaModulo.CLIENTES_OBRA, oscuro), {}),
                        PerfilPrefUi("Privacidad y datos", "Aviso de privacidad y lectura de fotos con IA", Icons.Outlined.PrivacyTip, tinta(NxFamiliaModulo.PLATAFORMA, oscuro, 14.0), {}),
                    ),
                )
                NxSecondaryButton(text = "Cerrar sesión", onClick = {}, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
                NxEnlaceAcceso(texto = "Eliminar mi cuenta", onClick = {}, color = NxTheme.colors.fg2)
                NxAppMetaFooter(onOpenPrivacy = {})
            }
        }
    }

    // ── Pantalla principal ──────────────────────────────────────────────────

    @Test fun pantallaClaro() = capturar("pantalla", false, completa = true, abajo = true) { PerfilPantalla() }
    @Test fun pantallaOscuro() = capturar("pantalla", true, abajo = true) { PerfilPantalla() }
    @Test fun pantallaGrandeClaro() = capturar("pantalla-grande", false, completa = true, fontScale = 1.3f, abajo = true) { PerfilPantalla() }
    @Test fun pantallaGrandeOscuro() = capturar("pantalla-grande", true, fontScale = 1.3f, abajo = true) { PerfilPantalla() }

    // ── Foto y números: estados ─────────────────────────────────────────────

    @Composable
    private fun EstadosFotoYNumeros() {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            PerfilHeroPremium(
                nombre = DatosDeCaptura.DIEGO, fotoUrl = DatosDeCaptura.foto(DatosDeCaptura.DIEGO), puesto = "Técnico de campo", equipo = "Campo y soporte",
                fraccionPerfil = 0.86f, chips = emptyList(), subiendoFoto = true, errorFoto = null, onCambiarFoto = {},
            )
            PerfilHeroPremium(
                nombre = "Brenda López", fotoUrl = null, puesto = "Técnica", equipo = null,
                fraccionPerfil = 0.43f, chips = emptyList(), subiendoFoto = false,
                errorFoto = "Para tomar la foto, permite la cámara en los ajustes del teléfono. También puedes elegir una de tu galería.",
                onCambiarFoto = {},
            )
            PerfilNumerosPremium("diciembre", CargaPerfil.Cargando, puedeAtras = true, puedeAdelante = false, onAnterior = {}, onSiguiente = {}, onReintentar = {})
            PerfilNumerosPremium("noviembre", CargaPerfil.Error("No pudimos cargar tus números. Revisa tu conexión."), puedeAtras = true, puedeAdelante = true, onAnterior = {}, onSiguiente = {}, onReintentar = {})
        }
    }

    @Test fun estadosClaro() = capturar("estados-foto-numeros", false, completa = true) { EstadosFotoYNumeros() }
    @Test fun estadosOscuro() = capturar("estados-foto-numeros", true) { EstadosFotoYNumeros() }

    // ── Avisos ──────────────────────────────────────────────────────────────

    @Composable
    private fun PaginaAvisos(carga: CargaPerfil<AvisosPerfilDto>, enVuelo: Set<String> = emptySet(), error: String? = null) {
        HojaPagina("Avisos") {
            PerfilAvisosContenido(
                avisos = carga, enVuelo = enVuelo, error = error,
                onCategoria = { _, _ -> }, onSilencioActivo = {}, onDesde = {}, onHasta = {}, onReintentar = {}, onDescartarError = {},
            )
        }
    }

    @Test fun avisosClaro() = capturar("avisos", false, completa = true, abajo = true) { PaginaAvisos(CargaPerfil.Listo(avisos(false))) }
    @Test fun avisosOscuro() = capturar("avisos", true, abajo = true) { PaginaAvisos(CargaPerfil.Listo(avisos(false))) }
    @Test fun avisosGrandeClaro() = capturar("avisos-grande", false, fontScale = 1.3f, abajo = true) { PaginaAvisos(CargaPerfil.Listo(avisos(false))) }
    @Test fun avisosSilencioClaro() = capturar("avisos-silencio", false, completa = true, abajo = true) {
        PaginaAvisos(CargaPerfil.Listo(avisos(true)), enVuelo = setOf("chat_canal"), error = "No se guardó «Canales y grupos». Revisa tu conexión e inténtalo otra vez.")
    }
    @Test fun avisosSilencioOscuro() = capturar("avisos-silencio", true) {
        PaginaAvisos(CargaPerfil.Listo(avisos(true)), enVuelo = setOf("chat_canal"), error = "No se guardó «Canales y grupos». Revisa tu conexión e inténtalo otra vez.")
    }
    @Test fun avisosCargandoClaro() = capturar("avisos-cargando", false) { PaginaAvisos(CargaPerfil.Cargando) }
    @Test fun avisosCargandoOscuro() = capturar("avisos-cargando", true) { PaginaAvisos(CargaPerfil.Cargando) }
    @Test fun avisosErrorClaro() = capturar("avisos-error", false) { PaginaAvisos(CargaPerfil.Error("No pudimos cargar tus avisos. Revisa tu conexión.")) }
    @Test fun avisosErrorOscuro() = capturar("avisos-error", true) { PaginaAvisos(CargaPerfil.Error("No pudimos cargar tus avisos. Revisa tu conexión.")) }

    // ── Seguridad ───────────────────────────────────────────────────────────

    @Composable
    private fun PaginaSeguridad(activo: Boolean, disponible: Boolean, timeout: AppLock.Timeout, conCuenta: Boolean = true) {
        val oscuro = NxTheme.colors.isDark
        HojaPagina("Seguridad") {
            PerfilSeguridadContenido(
                bloqueoActivo = activo, disponible = disponible, timeout = timeout, modelo = "Samsung SM-S911B", conCuenta = conCuenta,
                resumenContrasena = "Al cambiarla se cierran tus otras sesiones",
                resumenDispositivos = PerfilPremiumRules.resumenDispositivos(dispositivos()),
                onBloqueo = {}, onTimeout = {}, onContrasena = {}, onDispositivos = {},
                tintaContrasena = tinta(NxFamiliaModulo.RECURSOS, oscuro, 14.0),
                tintaDispositivos = tinta(NxFamiliaModulo.CLIENTES_OBRA, oscuro, -8.0),
            )
        }
    }

    @Test fun seguridadClaro() = capturar("seguridad", false, completa = true) { PaginaSeguridad(true, true, AppLock.Timeout.FIVE_MIN) }
    @Test fun seguridadOscuro() = capturar("seguridad", true) { PaginaSeguridad(true, true, AppLock.Timeout.FIVE_MIN) }
    @Test fun seguridadGrandeClaro() = capturar("seguridad-grande", false, fontScale = 1.3f, abajo = true) { PaginaSeguridad(true, true, AppLock.Timeout.FIFTEEN_MIN) }
    @Test fun seguridadGrandeOscuro() = capturar("seguridad-grande", true, fontScale = 1.3f) { PaginaSeguridad(true, true, AppLock.Timeout.IMMEDIATE) }
    @Test fun seguridadApagadaClaro() = capturar("seguridad-apagada", false) { PaginaSeguridad(false, true, AppLock.Timeout.FIVE_MIN) }
    @Test fun seguridadApagadaOscuro() = capturar("seguridad-apagada", true) { PaginaSeguridad(false, true, AppLock.Timeout.FIVE_MIN) }
    @Test fun seguridadSinBiometriaClaro() = capturar("seguridad-sin-biometria", false) { PaginaSeguridad(false, false, AppLock.Timeout.FIVE_MIN, conCuenta = false) }

    // ── Dispositivos con sesión ─────────────────────────────────────────────

    @Composable
    private fun PaginaDispositivos(
        carga: CargaPerfil<List<DispositivoDto>>,
        cerrando: Set<Long> = emptySet(),
        pendientes: Set<Long> = emptySet(),
        mensaje: PerfilPremiumRules.MensajeCierre? = null,
    ) {
        HojaPagina("Dispositivos con sesión", padre = "Seguridad", fondo = { PaginaSeguridadDeFondo() }) {
            PerfilDispositivosContenido(
                dispositivos = carga, cerrando = cerrando, avisosPendientes = pendientes, mensaje = mensaje, ahora = DatosDeCaptura.AHORA,
                onCerrar = {}, onReintentar = {}, onDescartarMensaje = {},
            )
        }
    }

    @Composable
    private fun PaginaSeguridadDeFondo() {
        val oscuro = NxTheme.colors.isDark
        Box(Modifier.fillMaxSize().nxFondoProfundo().padding(top = 60.dp, start = 16.dp, end = 16.dp)) {
            PerfilSeguridadContenido(
                bloqueoActivo = true, disponible = true, timeout = AppLock.Timeout.FIVE_MIN, modelo = "Samsung SM-S911B", conCuenta = true,
                resumenContrasena = "Al cambiarla se cierran tus otras sesiones", resumenDispositivos = "3 sesiones",
                onBloqueo = {}, onTimeout = {}, onContrasena = {}, onDispositivos = {},
                tintaContrasena = tinta(NxFamiliaModulo.RECURSOS, oscuro, 14.0), tintaDispositivos = tinta(NxFamiliaModulo.CLIENTES_OBRA, oscuro, -8.0),
            )
        }
    }

    @Test fun dispositivosClaro() = capturar("dispositivos", false) { PaginaDispositivos(CargaPerfil.Listo(dispositivos())) }
    @Test fun dispositivosOscuro() = capturar("dispositivos", true) { PaginaDispositivos(CargaPerfil.Listo(dispositivos())) }
    @Test fun dispositivosGrandeClaro() = capturar("dispositivos-grande", false, fontScale = 1.3f) { PaginaDispositivos(CargaPerfil.Listo(dispositivos())) }
    @Test fun dispositivosCerrandoClaro() = capturar("dispositivos-cerrando", false) {
        PaginaDispositivos(
            CargaPerfil.Listo(dispositivos()), cerrando = setOf(790L), pendientes = setOf(774L),
            mensaje = PerfilPremiumRules.MensajeCierre("Cerramos la sesión, pero no pudimos quitarle los avisos a «NEXARA App · iPad». Toca «Reintentar».", advertencia = true),
        )
    }
    @Test fun dispositivosCerrandoOscuro() = capturar("dispositivos-cerrando", true) {
        PaginaDispositivos(
            CargaPerfil.Listo(dispositivos()), cerrando = setOf(790L), pendientes = setOf(774L),
            mensaje = PerfilPremiumRules.MensajeCierre("Cerramos la sesión, pero no pudimos quitarle los avisos a «NEXARA App · iPad». Toca «Reintentar».", advertencia = true),
        )
    }
    @Test fun dispositivosErrorClaro() = capturar("dispositivos-error", false) { PaginaDispositivos(CargaPerfil.Error("No pudimos cargar tus sesiones. Revisa tu conexión.")) }
    @Test fun dispositivosCargandoOscuro() = capturar("dispositivos-cargando", true) { PaginaDispositivos(CargaPerfil.Cargando) }

    // ── Cambiar contraseña ──────────────────────────────────────────────────

    @Composable
    private fun PaginaContrasena(ui: ContrasenaUi, valores: Triple<String, String, String> = Triple("viejaClave1", "nuevaClave2026", "nuevaClave2026"), ahoraMs: Long = 0L) {
        HojaPagina("Cambiar contraseña", padre = "Seguridad", fondo = { PaginaSeguridadDeFondo() }) {
            PerfilContrasenaContenido(ui = ui, ahoraMs = ahoraMs, onEnviar = { _, _, _ -> }, onListo = {}, valoresIniciales = valores)
        }
    }

    @Test fun contrasenaClaro() = capturar("contrasena", false) { PaginaContrasena(ContrasenaUi()) }
    @Test fun contrasenaOscuro() = capturar("contrasena", true) { PaginaContrasena(ContrasenaUi()) }
    @Test fun contrasenaGrandeClaro() = capturar("contrasena-grande", false, fontScale = 1.3f, abajo = true) { PaginaContrasena(ContrasenaUi()) }
    @Test fun contrasenaErrorClaro() = capturar("contrasena-error", false) {
        PaginaContrasena(
            ContrasenaUi(errores = mapOf(PerfilPremiumRules.CampoContrasena.Actual to "La contraseña actual no es correcta.")),
            valores = Triple("clavePuesta", "nuevaClave2026", "nuevaClave2026"),
        )
    }
    @Test fun contrasenaErrorOscuro() = capturar("contrasena-error", true) {
        PaginaContrasena(
            ContrasenaUi(errores = mapOf(PerfilPremiumRules.CampoContrasena.Actual to "La contraseña actual no es correcta.")),
            valores = Triple("clavePuesta", "nuevaClave2026", "nuevaClave2026"),
        )
    }
    @Test fun contrasenaBloqueadaClaro() = capturar("contrasena-bloqueada", false) {
        PaginaContrasena(
            ContrasenaUi(
                errores = mapOf(PerfilPremiumRules.CampoContrasena.General to "Demasiados intentos. Vuelve a intentarlo en 14 minutos."),
                bloqueadaHastaMs = 60_000L,
            ),
            ahoraMs = 0L,
        )
    }
    @Test fun contrasenaCoincideOscuro() = capturar("contrasena-no-coincide", true) {
        PaginaContrasena(
            ContrasenaUi(errores = mapOf(PerfilPremiumRules.CampoContrasena.Confirmar to "No coincide con la contraseña nueva.")),
            valores = Triple("viejaClave1", "nuevaClave2026", "nuevaClave20"),
        )
    }
    @Test fun contrasenaExitoClaro() = capturar("contrasena-exito", false) {
        PaginaContrasena(ContrasenaUi(exito = PerfilPremiumRules.ResultadoContrasena("Contraseña cambiada", "Cerramos 2 sesiones en otros equipos.", advertencia = false)))
    }
    @Test fun contrasenaExitoAvisoOscuro() = capturar("contrasena-exito-aviso", true) {
        PaginaContrasena(
            ContrasenaUi(
                exito = PerfilPremiumRules.ResultadoContrasena(
                    "Contraseña cambiada",
                    "Tu contraseña cambió, pero no pudimos cerrar tus otras sesiones. Ciérralas en «Dispositivos con sesión».",
                    advertencia = true,
                ),
            ),
        )
    }

    // ── Apariencia, Ayuda y Privacidad ──────────────────────────────────────

    @Test fun aparienciaClaro() = capturar("apariencia", false) { HojaPagina("Apariencia", subtitulo = "Se aplica a toda la aplicación.") { PerfilAjustes() } }
    @Test fun aparienciaOscuro() = capturar("apariencia", true) { HojaPagina("Apariencia", subtitulo = "Se aplica a toda la aplicación.") { PerfilAjustes() } }

    @Composable
    private fun PaginaAyuda(mensaje: String? = null) {
        val oscuro = NxTheme.colors.isDark
        HojaPagina("Ayuda y soporte") {
            PerfilAyudaContenido(
                correo = PerfilSoporte.CORREO, web = "nexara.com.mx/contacto", version = "1.4 (43)", mensaje = mensaje,
                onCorreo = {}, onWeb = {}, onCopiarDatos = {},
                tintaCorreo = tinta(NxFamiliaModulo.CLIENTES_OBRA, oscuro), tintaWeb = tinta(NxFamiliaModulo.EQUIPO, oscuro), tintaCopiar = tinta(NxFamiliaModulo.PLATAFORMA, oscuro),
            )
        }
    }

    @Test fun ayudaClaro() = capturar("ayuda", false) { PaginaAyuda() }
    @Test fun ayudaOscuro() = capturar("ayuda", true) { PaginaAyuda("Copiado. Pégalo en tu mensaje a soporte.") }

    @Composable
    private fun PaginaPrivacidad(lectura: Boolean) {
        val oscuro = NxTheme.colors.isDark
        HojaPagina("Privacidad y datos") {
            PerfilPrivacidadContenido(
                lecturaIaPermitida = lectura, onQuitarLecturaIa = {}, onAvisoPrivacidad = {},
                tintaAviso = tinta(NxFamiliaModulo.PLATAFORMA, oscuro), tintaIa = tinta(NxFamiliaModulo.DINERO, oscuro),
            )
        }
    }

    @Test fun privacidadClaro() = capturar("privacidad", false) { PaginaPrivacidad(true) }
    @Test fun privacidadOscuro() = capturar("privacidad", true) { PaginaPrivacidad(false) }
}
