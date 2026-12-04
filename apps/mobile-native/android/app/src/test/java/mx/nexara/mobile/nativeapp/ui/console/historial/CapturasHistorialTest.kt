package mx.nexara.mobile.nativeapp.ui.console.historial

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import java.io.File
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.ui.theme.NexaraTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * El Historial pintado en la JVM a 390 dp con los datos de la muestra aprobada y con sus
 * estados (vacío, cargando, error, sin permiso, texto larguísimo), en claro y en oscuro.
 * No corre en las pruebas normales:
 * `./gradlew :app:testDebugUnitTest -Pcapturas=true --tests "*CapturasHistorialTest*"`.
 * Deja los PNG en `app/build/capturas/historial-*.png`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi", application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CapturasHistorialTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private val hoy = LocalDate.of(2026, 11, 28)

    private fun e(
        id: Long,
        at: String,
        titulo: String,
        autor: String? = "Luis García",
        clase: ClaseEntrada = ClaseEntrada.CAMBIO,
        origen: OrigenEntrada = OrigenEntrada.WEB,
        campos: List<CampoHistorial> = emptyList(),
        nota: String? = null,
        motor: String? = null,
    ) = EntradaHistorial(
        id = id,
        instante = Instant.parse(at),
        clase = clase,
        origen = origen,
        autorId = autor?.let { 8L },
        autorNombre = autor,
        hayAutor = autor != null,
        titulo = titulo,
        campos = campos,
        nota = nota,
        motor = motor,
    )

    /** Las seis entradas de la muestra aprobada. */
    private val muestra = listOf(
        e(106, "2026-11-28T22:12:00Z", "cambió la entrega", campos = listOf(CampoHistorial("Entrega", "sáb 28 nov, 6:00 p.m.", "lun 30 nov, 6:00 p.m."))),
        e(105, "2026-11-28T16:07:00Z", "la empezó", autor = "Marco Antonio Rosales", origen = OrigenEntrada.APP, campos = listOf(CampoHistorial("Estado", "Asignada", "En proceso"))),
        e(104, "2026-11-28T15:40:00Z", "comentó", autor = "Marco Antonio Rosales", clase = ClaseEntrada.COMENTARIO, origen = OrigenEntrada.APP, nota = "Faltan 6 de las 14 cámaras, llegan el lunes con el pedido de CT. Hoy dejo tendido todo el cable."),
        e(103, "2026-11-27T14:31:00Z", "la reasignó sola", autor = null, origen = OrigenEntrada.REGLA, motor = "R7", nota = "El responsable anterior se dio de baja.", campos = listOf(CampoHistorial("La lleva", "Rubén Ortega", "Marco Antonio Rosales"))),
        e(102, "2026-11-27T14:02:00Z", "cambió dos datos", campos = listOf(CampoHistorial("Tiempo", "5 h", "7 h"), CampoHistorial("Complejidad", "Media", "Alta"))),
        e(101, "2026-11-26T23:48:00Z", "la creó", clase = ClaseEntrada.ALTA, nota = "Salió de «Programar actividades del proyecto», día 3 de 5."),
    )

    private val cargada = HistorialUi(cargando = false, cargado = true, entradas = muestra, puedeComentar = true)

    @Test
    fun claro() = capturar("historial-claro.png") { cargada }

    @Test
    fun oscuro() = capturar("historial-oscuro.png", oscuro = true) { cargada }

    @Test
    fun soloCambios() = capturar("historial-cambios.png") { cargada.copy(filtro = FiltroHistorial.CAMBIOS) }

    @Test
    fun soloNotas() = capturar("historial-notas.png") { cargada.copy(filtro = FiltroHistorial.NOTAS) }

    @Test
    fun conNotaEscrita() = capturar("historial-nota-escrita.png") { cargada.copy(nota = "Llegan el lunes con el pedido.") }

    @Test
    fun enviandoNota() = capturar("historial-enviando.png") { cargada.copy(nota = "Llegan el lunes.", enviando = true) }

    @Test
    fun notaFallida() = capturar("historial-nota-fallida.png") {
        cargada.copy(nota = "Llegan el lunes.", falloNota = FalloHistorial(TipoFallo.SIN_CONEXION))
    }

    @Test
    fun notaDemasiadoLarga() = capturar("historial-nota-larga.png") {
        cargada.copy(nota = "a".repeat(512))
    }

    @Test
    fun sinMovimientos() = capturar("historial-vacio.png") {
        cargada.copy(entradas = emptyList())
    }

    @Test
    fun cargando() = capturar("historial-cargando.png") { HistorialUi() }

    @Test
    fun errorDeRed() = capturar("historial-error.png") {
        HistorialUi(cargando = false, fallo = FalloHistorial(TipoFallo.SIN_CONEXION))
    }

    @Test
    fun avisoDeRecarga() = capturar("historial-aviso.png") {
        cargada.copy(fallo = FalloHistorial(TipoFallo.SIN_CONEXION))
    }

    @Test
    fun sinPermiso() = capturar("historial-sin-permiso.png") {
        HistorialUi(cargando = false, fallo = FalloHistorial(TipoFallo.SIN_PERMISO))
    }

    @Test
    fun sinPoderComentar() = capturar("historial-solo-lectura.png") { cargada.copy(puedeComentar = false) }

    // ── Sin señal: la nota queda en el teléfono ─────────────────────────────

    private val guardada = NotaPendiente(
        id = "m1",
        texto = "Faltan 6 de las 14 cámaras, llegan el lunes.",
        creadaMs = Instant.parse("2026-11-28T16:07:00Z").toEpochMilli(),
    )

    private val conCola = cargada.copy(yoId = 8L, yoNombre = "Marco Antonio Rosales")

    @Test
    fun sinSenalConNotaPorEnviar() = capturar("historial-por-enviar.png") {
        conCola.copy(enLinea = false, pendientes = listOf(guardada))
    }

    @Test
    fun sinSenalConNotaPorEnviarOscuro() = capturar("historial-por-enviar-oscuro.png", oscuro = true) {
        conCola.copy(enLinea = false, pendientes = listOf(guardada))
    }

    @Test
    fun conSenalPeroSinEnviar() = capturar("historial-por-enviar-con-senal.png") {
        conCola.copy(
            pendientes = listOf(guardada.copy(intentos = 2, ultimoError = "HTTP 503")),
        )
    }

    @Test
    fun conSenalYSinIntentosLaSenalSeCortoAMediaPeticion() = capturar("historial-por-enviar-cortada.png") {
        // Con señal y recién guardada (la señal se cortó a media petición): nada la manda sola, el botón sí.
        conCola.copy(pendientes = listOf(guardada))
    }

    @Test
    fun sinSenalConUnIntentoFallido() = capturar("historial-por-enviar-sin-senal-reintento.png") {
        conCola.copy(enLinea = false, pendientes = listOf(guardada.copy(intentos = 1, ultimoError = "HTTP 503")))
    }

    @Test
    fun confirmandoQueLlego() = capturar("historial-confirmando.png") {
        conCola.copy(porConfirmar = listOf(guardada))
    }

    @Test
    fun notaQueNoLlego() = capturar("historial-nota-perdida.png") {
        conCola.copy(perdidas = listOf(guardada))
    }

    @Test
    fun notaQueNoLlegoOscuro() = capturar("historial-nota-perdida-oscuro.png", oscuro = true) {
        conCola.copy(perdidas = listOf(guardada))
    }

    @Test
    fun alAbrirSinSenalSoloSeVenLasNotasGuardadas() = capturar("historial-sin-senal-con-notas.png") {
        HistorialUi(
            cargando = false,
            fallo = FalloHistorial(TipoFallo.SIN_CONEXION),
            yoId = 8L,
            yoNombre = "Marco Antonio Rosales",
            enLinea = false,
            pendientes = listOf(guardada),
        )
    }

    @Test
    fun escribiendoSinSenal() = capturar("historial-escribiendo-sin-senal.png") {
        conCola.copy(enLinea = false, nota = "Llegan el lunes con el pedido.")
    }

    @Test
    fun textosLargos() = capturar("historial-largos.png") {
        val largo = "Instalación de las catorce cámaras del perímetro de la nave dos y tendido de trescientos ochenta metros de cable"
        cargada.copy(
            entradas = listOf(
                e(
                    1, "2026-11-28T22:12:00Z", "cambió el nombre de la actividad",
                    autor = "María Guadalupe Hernández de la Cruz Villalobos",
                    campos = listOf(CampoHistorial("Nombre de la actividad", largo, "$largo, con la bodega 3")),
                ),
                e(
                    2, "2026-11-28T21:00:00Z", "comentó", clase = ClaseEntrada.COMENTARIO,
                    nota = "x".repeat(60) + "https://ejemplo.com/" + "y".repeat(80) + "\n" + "Texto largo ".repeat(40),
                ),
                e(
                    3, "2026-11-28T20:00:00Z", "cambió un dato",
                    campos = listOf(CampoHistorial("Dirección", null, "Av. Siempre Viva 742, Col. Centro, Cuautlancingo, Puebla")),
                ),
            ),
        )
    }

    @Test
    fun conDeshacer() = capturar("historial-deshacer.png", deshacer = DeshacerUi()) { cargada }

    @Test
    fun conDeshacerYAvisoOscuro() = capturar(
        "historial-deshacer-aviso-oscuro.png",
        oscuro = true,
        deshacer = DeshacerUi(
            avisos = mapOf(
                cargada.entradas.first { DeshacerReglas.puedeOfrecer("Activity", it) }.id to
                    AvisoDeshacer(TonoDeshacer.AVISO, "Ya cambió después: no se puede deshacer este cambio sin pisar el de Luis García."),
            ),
        ),
    ) { cargada }

    private fun capturar(nombre: String, oscuro: Boolean = false, deshacer: DeshacerUi? = null, estado: () -> HistorialUi) {
        compose.mainClock.autoAdvance = false
        compose.setContent {
            NexaraTheme(darkTheme = oscuro) {
                Pantalla(estado(), deshacer)
            }
        }
        compose.mainClock.advanceTimeBy(500)
        val raiz = compose.activity.window.decorView.rootView
        val bitmap = Bitmap.createBitmap(raiz.width, raiz.height, Bitmap.Config.ARGB_8888)
        raiz.draw(Canvas(bitmap))
        val dir = File("build/capturas").apply { mkdirs() }
        File(dir, nombre).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Composable
    private fun Pantalla(ui: HistorialUi, deshacer: DeshacerUi? = null) {
        HistorialContenido(
            ui = ui,
            referencia = "AN-0407 · Instalar 14 cámaras y tender 380 m de cable en nave 2",
            sujeto = "esta actividad",
            onFiltro = {},
            onReintentar = {},
            onTexto = {},
            onEnviar = {},
            hoy = hoy,
            deshacer = deshacer ?: DeshacerUi(),
            ofreceDeshacer = { deshacer != null && DeshacerReglas.puedeOfrecer("Activity", it) },
        )
    }
}
