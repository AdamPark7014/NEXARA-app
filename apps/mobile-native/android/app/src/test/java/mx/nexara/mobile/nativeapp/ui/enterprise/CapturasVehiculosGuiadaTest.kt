package mx.nexara.mobile.nativeapp.ui.enterprise

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color as AColor
import android.graphics.Paint
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Home
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import java.io.ByteArrayOutputStream
import java.io.File
import mx.nexara.mobile.nativeapp.data.api.ActividadCortaDto
import mx.nexara.mobile.nativeapp.data.api.AlertaKmDto
import mx.nexara.mobile.nativeapp.data.api.ControlDeHallazgoDto
import mx.nexara.mobile.nativeapp.data.api.DanosResumenDto
import mx.nexara.mobile.nativeapp.data.api.HallazgoDanoDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaResumenDto
import mx.nexara.mobile.nativeapp.data.api.IncidenciaVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.MomentoRegistradoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.PersonaRefDto
import mx.nexara.mobile.nativeapp.data.api.UnidadRefDto
import mx.nexara.mobile.nativeapp.data.api.UsoDeActividadDto
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.CapturaGuiadaPantalla
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.CapturaGuiadaRules
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.DecisionFormulario
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.LecturaTablero
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.RevisionUiState
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.RevisionVehiculosAcceso
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.RevisionVehiculosContenido
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.VehiculoDeActividadContenido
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
 * Lo nuevo de vehículos pintado en la JVM (claro y oscuro): la bandeja «Revisión», el bloque «Vehículo» de la
 * actividad y las pantallas de la captura guiada de 5 pasos. Solo con `-Pcapturas=true`; deja los PNG en
 * `app/build/capturas/v2/` junto a los de `CapturasV2Test`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h900dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasVehiculosGuiadaTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    /** «Ahora» de las capturas: las 09:41 de hoy en México (como el resto de la dirección v2); nada queda en el futuro. */
    private val AHORA: java.time.Instant = DatosDeCaptura.AHORA

    @Before fun fijarElReloj() = DatosDeCaptura.fijarReloj()

    @After fun soltarElReloj() = DatosDeCaptura.restaurarReloj()

    private fun capturar(nombre: String, oscuro: Boolean, contenido: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
                    Column(Modifier.fillMaxWidth().height(CapturaMarco.PANTALLA_DP.dp)) {
                        BarraDeEstadoDeCaptura()
                        contenido()
                    }
                }
            }
        }
        repeat(8) { compose.mainClock.advanceTimeByFrame() }
        compose.mainClock.advanceTimeBy(500)
        // Las fotos de ejemplo se decodifican en otro hilo: se les da tiempo real para que no salgan como cuadros vacíos.
        repeat(12) { Thread.sleep(250); compose.mainClock.advanceTimeBy(120) }
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val recorte = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, minOf(bitmap.height, (CapturaMarco.PANTALLA_DP * raiz.resources.displayMetrics.density).toInt()))
        val dir = File("build/capturas/v2").apply { mkdirs() }
        File(dir, "$nombre${if (oscuro) "-oscuro" else "-claro"}.png").outputStream().use { recorte.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    // ── Imágenes de ejemplo (una salida y un regreso con un golpe) ──────────

    private fun imagen(golpe: Boolean, etiqueta: String): Bitmap {
        val b = Bitmap.createBitmap(480, 360, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = AColor.rgb(206, 214, 222); c.drawRect(0f, 0f, 480f, 360f, p)
        p.color = AColor.rgb(120, 132, 146); c.drawRect(0f, 250f, 480f, 360f, p)
        p.color = AColor.rgb(236, 240, 244); c.drawRoundRect(60f, 110f, 420f, 270f, 40f, 40f, p)
        p.color = AColor.rgb(38, 44, 52); c.drawCircle(150f, 270f, 38f, p); c.drawCircle(350f, 270f, 38f, p)
        if (golpe) { p.color = AColor.rgb(190, 60, 52); c.drawRoundRect(290f, 150f, 400f, 205f, 18f, 18f, p) }
        p.color = AColor.rgb(60, 70, 82); p.textSize = 24f; c.drawText(etiqueta, 18f, 38f, p)
        return b
    }

    private fun dataUrl(b: Bitmap): String {
        val s = ByteArrayOutputStream()
        b.compress(Bitmap.CompressFormat.JPEG, 80, s)
        return "data:image/jpeg;base64," + Base64.encodeToString(s.toByteArray(), Base64.NO_WRAP)
    }

    // ── Revisión ────────────────────────────────────────────────────────────

    private val hallazgos = listOf(
        HallazgoDanoDto(
            id = 1, controlId = 10, zona = "puerta-trasera-derecha", etiquetaZona = "Puerta trasera derecha",
            descripcion = "Abolladura de unos 12 cm en la puerta, no estaba en la foto de salida", severidad = "media",
            confianza = 0.87, fotoSalidaUrl = dataUrl(imagen(false, "")), fotoDevolucionUrl = dataUrl(imagen(true, "")),
            estatus = "PROPUESTO", createdAt = AHORA.minusSeconds(16 * 3600).toString(),
            // El viaje de AYER (Joel, a las 16:41): hoy Diego ya salió con la unidad a otra actividad.
            control = ControlDeHallazgoDto(
                id = 10, vehiculo = UnidadRefDto(1, "Nissan Frontier", "TXA-12-34"), encargado = PersonaRefDto(1, DatosDeCaptura.JOEL),
                fechaFin = AHORA.minusSeconds(17 * 3600).toString(), actividad = ActividadCortaDto(150, "AN-0150", "Mantenimiento de cámaras, bodega"),
            ),
        ),
        HallazgoDanoDto(
            id = 2, controlId = 11, zona = "facia-frontal", etiquetaZona = "Fascia frontal", descripcion = "Raspón superficial en la esquina izquierda",
            severidad = "leve", confianza = 0.64, estatus = "PROPUESTO", createdAt = AHORA.minusSeconds(18 * 3600).toString(),
            control = ControlDeHallazgoDto(id = 11, vehiculo = UnidadRefDto(4, "RAM 700", "TYB-55-10"), solicitante = PersonaRefDto(8, DatosDeCaptura.BRENDA), fechaFin = AHORA.minusSeconds(19 * 3600).toString()),
        ),
    )

    private val incidencias = listOf(
        IncidenciaVehiculoDto(
            id = 1, tipo = "DANO", descripcion = "Abolladura en puerta trasera derecha", estatus = "ABIERTA", quienPaga = "RESPONSABLE", cobroEstatus = "PENDIENTE",
            costoEstimado = 4800.0, vehiculo = UnidadRefDto(1, "Nissan Frontier", "TXA-12-34"), responsable = PersonaRefDto(1, DatosDeCaptura.JOEL),
        ),
        IncidenciaVehiculoDto(
            id = 2, tipo = "MULTA", descripcion = "Exceso de velocidad en la autopista", estatus = "EN_REPARACION", quienPaga = "EMPRESA",
            costoEstimado = 1500.0, costoReal = 1650.0, vehiculo = UnidadRefDto(4, "RAM 700", "TYB-55-10"), responsable = PersonaRefDto(8, DatosDeCaptura.BRENDA),
        ),
        IncidenciaVehiculoDto(
            id = 3, tipo = "RETRASO", descripcion = "Regresó 3 h tarde", estatus = "ABIERTA", quienPaga = "EMPRESA",
            vehiculo = UnidadRefDto(5, "Nissan NP300", "TXC-90-22"), responsable = PersonaRefDto(9, DatosDeCaptura.RODRIGO, DatosDeCaptura.foto(DatosDeCaptura.RODRIGO)),
        ),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Revision(pestana: Int, vacio: Boolean = false) {
        NxTopBar(title = "Revisión de vehículos", onBack = {})
        Box(Modifier.weight(1f)) {
            RevisionVehiculosContenido(
                state = RevisionUiState(cargando = false, danos = if (vacio) emptyList() else hallazgos, incidencias = incidencias),
                puedeCobrar = true,
                onReintentar = {}, onAlternarCerradas = {}, onConfirmar = {}, onDescartar = {}, onAvanzar = {}, onDecidirCobro = { _, _ -> },
                pestanaInicial = pestana,
            )
        }
    }

    @Test fun revisionDanosClaro() = capturar("8-revision-danos", false) { Revision(0) }
    @Test fun revisionDanosOscuro() = capturar("8-revision-danos", true) { Revision(0) }
    @Test fun revisionIncidenciasClaro() = capturar("8-revision-incidencias", false) { Revision(1) }
    @Test fun revisionIncidenciasOscuro() = capturar("8-revision-incidencias", true) { Revision(1) }
    @Test fun revisionVacioClaro() = capturar("8-revision-vacio", false) { Revision(0, vacio = true) }

    @OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Decision(confirmar: Boolean) {
        HojaDeCaptura(
            titulo = if (confirmar) "Confirmar daño" else "Descartar lo que vio la IA",
            subtitulo = "${hallazgos[0].etiquetaZona.orEmpty()}: ${hallazgos[0].descripcion.orEmpty()}",
            etiquetaAccion = if (confirmar) "Confirmar y abrir incidencia" else "Descartar",
            etiquetaCancelar = "Cancelar",
        ) {
            DecisionFormulario(
                confirmar = confirmar, hallazgo = hallazgos[0], costo = if (confirmar) "4,800" else "", onCosto = {},
                quienPaga = "RESPONSABLE", onQuienPaga = {}, motivo = if (confirmar) "" else "REFLEJO_O_SUCIEDAD", onMotivo = {},
                nota = "", onNota = {}, error = null,
            )
        }
    }

    @Test fun decisionConfirmarClaro() = capturar("8-revision-confirmar", false) { Decision(true) }
    @Test fun decisionDescartarOscuro() = capturar("8-revision-descartar", true) { Decision(false) }

    @Test fun accesoRevisionClaro() = capturar("8-vehiculos-acceso-revision", false) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            RevisionVehiculosAcceso(porRevisar = 2, onClick = {})
            RevisionVehiculosAcceso(porRevisar = 0, onClick = {})
        }
    }

    // ── Bloque «Vehículo» de la actividad ───────────────────────────────────

    private val uso = UsoDeActividadDto(
        id = 1, estatus = "En uso", unidad = UnidadRefDto(1, "Nissan Frontier", "TXA-12-34"), solicitante = PersonaRefDto(5, DatosDeCaptura.ANDREA),
        encargado = PersonaRefDto(7, DatosDeCaptura.DIEGO), regresoPrevisto = AHORA.plusSeconds(10800).toString(),
        salida = MomentoRegistradoDto(en = AHORA.minusSeconds(2400).toString(), km = 48215),
    )

    @Test fun bloqueVehiculoFueraClaro() = capturar("9-actividad-vehiculo-fuera", false) {
        // Diego (7) es el encargado de la unidad que sigue fuera: ve «Registrar regreso» en vez de «ve a Módulos › Vehículos».
        Column(Modifier.padding(16.dp)) { VehiculoDeActividadContenido(listOf(uso), esGestor = false, miId = 7L, onRegistrarRegreso = {}) }
    }

    @Test fun bloqueVehiculoDevueltoOscuro() = capturar("9-actividad-vehiculo-devuelto", true) {
        val devuelto = uso.copy(
            estatus = "Devuelto", devolucion = MomentoRegistradoDto(en = AHORA.minusSeconds(600).toString(), km = 48227), kmRecorridos = 12, kmEsperados = 10,
            alertasKm = listOf(AlertaKmDto(tipo = "KM_DE_MAS", mensaje = "Recorrió 30 km más de lo esperado para esta actividad")),
            danos = DanosResumenDto(estatus = "REVISAR", propuestos = 1, confirmados = 0),
            incidencias = listOf(IncidenciaResumenDto(id = 1)), costoIncidencias = 4800.0, costoViaje = 1250.0,
        )
        Column(Modifier.padding(16.dp).verticalScroll(rememberScrollState())) { VehiculoDeActividadContenido(listOf(devuelto), esGestor = true) }
    }

    // ── Captura guiada de 5 pasos ───────────────────────────────────────────

    private val actividades = listOf(
        MyActivityItemDto(id = 156, anNumber = "AN-0156", titulo = "Cableado de nodos, planta baja"),
        MyActivityItemDto(id = 157, anNumber = "AN-0157", titulo = "Revisión de cámaras perimetrales"),
    )

    @Composable
    private fun androidx.compose.foundation.layout.ColumnScope.Guiada(
        paso: Int,
        conVuelta: Boolean = false,
        fotos: List<String> = emptyList(),
        km: String = "",
        nivel: String? = null,
        lectura: LecturaTablero = LecturaTablero.SIN_FOTO,
        completo: Boolean = false,
        aviso: String? = null,
        conActividad: Boolean = false,
        actividad: Long? = null,
    ) {
        val miniatura = if (conVuelta) imagen(false, "Vuelta · frente").asImageBitmap() else null
        CapturaGuiadaPantalla(
            titulo = "Salida", vehiculo = "Nissan Frontier", pasos = CapturaGuiadaRules.PASOS, paso = paso,
            vueltaMiniatura = miniatura, vueltaDuracionSeg = if (conVuelta) 14.3 else null, procesandoVuelta = false,
            fotos = fotos.associateWith { imagen(false, CapturaGuiadaRules.etiqueta(it)).asImageBitmap() },
            km = km, onKm = {}, nivel = nivel, onNivel = {}, lectura = lectura, kmAnterior = 48215,
            actividades = if (conActividad) actividades else null, actividadId = actividad, onActividad = {},
            completo = completo, aviso = aviso, error = null, enviando = false,
            onGrabar = {}, onTomarFoto = {}, onAtras = {}, onSiguiente = {},
        )
    }

    @Test fun guiadaPaso1VacioClaro() = capturar("10-captura-paso1-vacio", false) { Guiada(1) }
    @Test fun guiadaPaso1VueltaOscuro() = capturar("10-captura-paso1-vuelta", true) { Guiada(1, conVuelta = true, completo = true) }
    @Test fun guiadaPaso3FotoClaro() = capturar("10-captura-paso3-foto", false) { Guiada(3, conVuelta = true, fotos = listOf("asientos-delanteros"), completo = true) }
    // El paso 4 como llega la persona: sin foto, «Tomar foto» como acción y «Siguiente» apagado. Antes se pintaba con el aviso «Toma la foto para
    // seguir» ya puesto, un estado que la app no enseña antes de intentar (con «Siguiente» apagado no hay cómo provocarlo).
    @Test fun guiadaPaso4SinFotoClaro() = capturar("10-captura-paso4-sin-foto", false) { Guiada(4, conVuelta = true) }
    @Test fun guiadaPaso5LeidoClaro() = capturar("10-captura-paso5-lectura", false) {
        Guiada(5, conVuelta = true, fotos = listOf("km-gasolina"), km = "48227", nivel = "3/4", lectura = LecturaTablero.LEIDA, completo = true, conActividad = true, actividad = 156)
    }
    @Test fun guiadaPaso5OscuroSinLectura() = capturar("10-captura-paso5-sin-lectura", true) {
        Guiada(5, conVuelta = true, fotos = listOf("km-gasolina"), km = "", nivel = null, lectura = LecturaTablero.NO_SE_PUDO, completo = false)
    }

    // ── Chat: nota de voz en la burbuja ─────────────────────────────────────

    @Test fun notaDeVozClaro() = capturar("11-chat-nota-de-voz", false) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.background(NxColors.Card, androidx.compose.foundation.shape.RoundedCornerShape(18.dp)).padding(12.dp)) {
                mx.nexara.mobile.nativeapp.ui.chat.NotaDeVozReproductor(url = "/uploads/chat/nota-de-voz-1.m4a", nombre = "nota-de-voz-1.m4a", propia = false)
            }
            Box(Modifier.background(NxColors.Brand, androidx.compose.foundation.shape.RoundedCornerShape(18.dp)).padding(12.dp)) {
                mx.nexara.mobile.nativeapp.ui.chat.NotaDeVozReproductor(url = "/uploads/chat/nota-de-voz-2.m4a", nombre = "nota-de-voz-2.m4a", propia = true)
            }
        }
    }

    @Suppress("unused")
    private val sinUsar = listOf(Icons.Outlined.Home, Icons.Filled.Home, Icons.Outlined.GridView, Icons.Filled.GridView)
}
