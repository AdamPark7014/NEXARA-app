package mx.nexara.mobile.nativeapp.ui.console.historial

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.runBlocking
import mx.nexara.mobile.nativeapp.data.api.ExpedienteApi
import mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest
import mx.nexara.mobile.nativeapp.data.console.ExpedienteRepository
import mx.nexara.mobile.nativeapp.data.offline.OfflineApiCache
import mx.nexara.mobile.nativeapp.data.offline.OfflineHttpInterceptor
import mx.nexara.mobile.nativeapp.data.offline.OfflineMediaStore
import mx.nexara.mobile.nativeapp.data.offline.OfflineMutationQueue
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.converter.scalars.ScalarsConverterFactory
import java.io.EOFException
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.time.Instant

/**
 * La nota del Historial por la **cola sin conexión real de la app** (`OfflineHttpInterceptor` y
 * `OfflineMutationQueue`, con su archivo en disco), con Retrofit y OkHttp de verdad y una red que
 * se corta o contesta lo que cada prueba necesita. No toca ninguna red.
 *
 * La regla que se prueba: la cola guarda la nota solo cuando **se sabe que no salió** (sin
 * conexión, o sin poder abrirla). Un corte a media petición no se guarda: el servidor pudo
 * recibirla, y reenviarla después la duplicaría.
 *
 * Lo que NO se prueba aquí: el reenvío real al volver la señal (`OfflineSyncCoordinator` habla con
 * el servidor de la compilación). Aquí se comprueba lo que lo hace posible: que la nota entre a la
 * cola con su texto, su registro y su clave.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class HistorialColaOfflineTest {

    private lateinit var cola: OfflineMutationQueue
    private lateinit var colaInterceptor: OfflineHttpInterceptor

    /** Lo que la app cree de su conexión; cada prueba lo cambia. */
    private var enLinea = true

    private val json = "application/json".toMediaType()

    @Before
    fun preparar() {
        val contexto = RuntimeEnvironment.getApplication()
        enLinea = true
        cola = OfflineMutationQueue(contexto).also { it.clear() }
        colaInterceptor = OfflineHttpInterceptor(
            cola,
            OfflineApiCache(contexto),
            OfflineMediaStore(contexto),
            enLinea = { enLinea },
        )
    }

    /** El cliente de la app: lo primero que ve la petición es la cola; después, «la red» de la prueba. */
    private fun api(red: Interceptor): ExpedienteApi {
        val cliente = OkHttpClient.Builder()
            .addInterceptor(colaInterceptor)
            .addInterceptor(red)
            .build()
        return Retrofit.Builder()
            .baseUrl("https://api.nexara.test/api/")
            .client(cliente)
            .addConverterFactory(ScalarsConverterFactory.create())
            .addConverterFactory(MoshiConverterFactory.create(Moshi.Builder().add(KotlinJsonAdapterFactory()).build()))
            .build()
            .create(ExpedienteApi::class.java)
    }

    /** La petición ni siquiera salió del teléfono (no se encontró el servidor). */
    private val noSalio = Interceptor { throw UnknownHostException("Unable to resolve host \"api.nexara.test\"") }

    /** La señal se corta a media petición: el servidor pudo haberla recibido. */
    private val seCortaALaMitad = Interceptor { throw SocketTimeoutException("la señal se cortó a media petición") }

    private fun contesta(codigo: Int, cuerpo: String) = Interceptor { chain ->
        Response.Builder()
            .request(chain.request())
            .protocol(Protocol.HTTP_1_1)
            .code(codigo)
            .message("prueba")
            .body(cuerpo.toResponseBody(json))
            .build()
    }

    private fun enviar(api: ExpedienteApi, texto: String, clave: String, tipo: String = "Activity", id: Long = 12L) =
        ExpedienteRepository.interpretar(runBlocking { api.agregarNota(tipo, id, clave, NotaExpedienteRequest(texto)) })

    /** Manda y devuelve el error que subió (o falla si no hubo). */
    private fun enviarYAtrapar(api: ExpedienteApi, texto: String, clave: String): Throwable {
        try {
            enviar(api, texto, clave)
        } catch (e: Throwable) {
            return e
        }
        fail("Debió subir un error")
        throw AssertionError()
    }

    // ── Sin señal: la nota se guarda ───────────────────────────────────────

    @Test
    fun sinConexionLaNotaQuedaEnLaColaDelTelefonoSinTocarLaRed() {
        enLinea = false
        val laRedNoDebeLlamarse = Interceptor { fail("Sin conexión no se intenta ninguna llamada"); throw AssertionError() }

        val r = enviar(api(laRedNoDebeLlamarse), "Llegan el lunes.", "clave-1")

        assertTrue("Debe contarse como guardada, no como perdida", r.encolada)
        assertNull(r.entrada)
        val guardadas = cola.load()
        assertEquals(1, guardadas.size)
        val m = guardadas.single()
        assertEquals("POST", m.method)
        assertTrue(m.url, m.url.endsWith("/api/expediente/Activity/12/notas"))
        assertEquals("Llegan el lunes.", HistorialCola.textoDe(m.body))
    }

    @Test
    fun siLaPeticionNoPudoSalirLaNotaQuedaGuardada() {
        // Sin resolver el nombre del servidor, sin poder abrir la conexión o sin ruta: no se mandó ni un byte.
        listOf(
            UnknownHostException("sin DNS"),
            ConnectException("Failed to connect to api.nexara.test"),
            NoRouteToHostException("No route to host"),
        ).forEach { causa ->
            cola.clear()
            val r = enviar(api(Interceptor { throw causa }), "Llegan el lunes.", "clave-1")
            assertTrue(causa.javaClass.simpleName, r.encolada)
            assertEquals(causa.javaClass.simpleName, 1, cola.load().size)
        }
    }

    @Test
    fun laNotaEncoladaLlevaLaClaveDelPrimerIntento() {
        enviar(api(noSalio), "Llegan el lunes.", "clave-del-primer-intento")
        assertEquals("clave-del-primer-intento", cola.load().single().idempotencyKey)
    }

    // ── Sin señal a la mitad: NO se guarda; la pantalla decide ─────────────

    @Test
    fun unCorteAMediaPeticionNoSeGuardaYSubeComoError() {
        // El servidor pudo haber recibido la nota: guardarla a ciegas la duplicaría al reenviarla.
        listOf(
            SocketTimeoutException("timeout"),
            SocketException("Connection reset"),
            EOFException("\\n not found: limit=0 content=…"),
            IOException("unexpected end of stream"),
        ).forEach { causa ->
            cola.clear()
            val e = enviarYAtrapar(api(Interceptor { throw causa }), "Llegan el lunes.", "clave-1")
            assertTrue(causa.javaClass.simpleName, e is IOException)
            assertEquals("La pantalla lo clasifica como señal débil", TipoFallo.SIN_CONEXION, HistorialFallos.clasificar(e).tipo)
            assertTrue("${causa.javaClass.simpleName}: no debe quedar nada en la cola", cola.load().isEmpty())
        }
    }

    @Test
    fun siElServidorGuardoLaNotaYSePerdioLaRespuestaNoHayDosNotas() {
        // El caso del revisor: el servidor guarda, la respuesta no llega, la persona vuelve a tocar.
        // Un servidor de mentira que guarda cada POST antes de que se corte la señal.
        val guardadasEnElServidor = mutableListOf<String>()
        val guardaYSeCorta = Interceptor { chain ->
            guardadasEnElServidor += okio.Buffer().also { chain.request().body?.writeTo(it) }.readUtf8()
            throw SocketTimeoutException("se agotó la espera de la respuesta")
        }
        val inicio = Instant.now()

        val e = enviarYAtrapar(api(guardaYSeCorta), "Llegan el lunes.", "clave-1")

        assertEquals(1, guardadasEnElServidor.size)
        assertTrue("No se guarda en el teléfono: reenviarla crearía una segunda", cola.load().isEmpty())
        assertEquals(TipoFallo.SIN_CONEXION, HistorialFallos.clasificar(e).tipo)

        // Al volver a tocar, la pantalla lee el historial y ve que la nota ya llegó: no manda otra.
        val historialDelServidor = Historial(
            tipo = "Activity",
            registroId = 12L,
            puedeComentar = true,
            entradas = listOf(
                EntradaHistorial(
                    id = 1L,
                    instante = Instant.now(),
                    clase = ClaseEntrada.COMENTARIO,
                    origen = OrigenEntrada.APP,
                    autorId = 5L,
                    autorNombre = "Marco",
                    hayAutor = true,
                    titulo = "comentó",
                    campos = emptyList(),
                    nota = "Llegan el lunes.",
                    motor = null,
                ),
            ),
        )
        val revision = HistorialRules.revisarAntesDeEnviar(inicio, historialDelServidor, "Llegan el lunes.", autorId = 5L)
        assertTrue(revision is RevisionEnvio.YaEsta)
    }

    @Test
    fun laMarcaDeLaColaNoViajaAlServidorPeroLaClaveSi() {
        var cabeceraDeCola: String? = "sin ver"
        var claveEnLaRed: String? = null
        val ve = Interceptor { chain ->
            cabeceraDeCola = chain.request().header(OfflineHttpInterceptor.CABECERA_COLA)
            claveEnLaRed = chain.request().header("Idempotency-Key")
            Response.Builder()
                .request(chain.request())
                .protocol(Protocol.HTTP_1_1)
                .code(201)
                .message("Created")
                .body("""{"id":7}""".toResponseBody(json))
                .build()
        }
        val r = enviar(api(ve), "Hola", "clave-del-envio")
        assertFalse(r.encolada)
        assertNull("La marca es solo para la capa de la cola", cabeceraDeCola)
        assertEquals("clave-del-envio", claveEnLaRed)
    }

    // ── La pantalla ve lo guardado ─────────────────────────────────────────

    @Test
    fun laPantallaVeLaNotaGuardadaDeEsteRegistro() {
        enLinea = false
        val sinRed = Interceptor { throw AssertionError("no debe llamarse") }
        enviar(api(sinRed), "Primera", "k1")
        enviar(api(sinRed), "Segunda", "k2")
        enviar(api(sinRed), "De un proyecto", "k3", tipo = "OperationalProject", id = 3L)

        val deLaActividad = HistorialCola.pendientes(cola.load(), "Activity", 12L)
        assertEquals(listOf("Primera", "Segunda"), deLaActividad.map { it.texto })
        assertEquals(listOf("De un proyecto"), HistorialCola.pendientes(cola.load(), "OperationalProject", 3L).map { it.texto })
        assertTrue(HistorialCola.pendientes(cola.load(), "VehicleAsset", 12L).isEmpty())
        assertTrue(HistorialCola.pendientes(cola.load(), "Activity", 13L).isEmpty())
    }

    @Test
    fun alRegistrarLaColaElEstadoMuestraLaNotaPorEnviar() {
        enviar(api(noSalio), "Llegan el lunes.", "k1")
        val ui = HistorialEstado.colaCambio(
            HistorialUi(cargando = false, cargado = true, puedeComentar = true, yoId = 5L),
            HistorialCola.pendientes(cola.load(), "Activity", 12L),
        )
        assertEquals(listOf("Llegan el lunes."), HistorialEstado.notasPorEnviar(ui).map { it.first.texto })
    }

    @Test
    fun cuandoLaColaBorraLaNotaLaPantallaLoNota() {
        enviar(api(noSalio), "Llegan el lunes.", "k1")
        val con = HistorialEstado.colaCambio(
            HistorialUi(cargando = false, cargado = true, puedeComentar = true, yoId = 5L),
            HistorialCola.pendientes(cola.load(), "Activity", 12L),
        )
        // La cola la manda al volver la señal y la quita de sí misma.
        cola.removeIds(cola.load().map { it.id }.toSet())
        val enCola = HistorialCola.pendientes(cola.load(), "Activity", 12L)
        assertTrue(HistorialEstado.salieronDeLaCola(con, enCola))
        assertEquals(1, HistorialEstado.colaCambio(con, enCola).porConfirmar.size)
    }

    @Test
    fun laColaAvisaALaPantallaCuandoCambia() {
        var avisos = 0
        val oyente = { avisos++; Unit }
        cola.addListener(oyente)
        enviar(api(noSalio), "Llegan el lunes.", "k1")
        assertEquals(1, avisos)
        cola.removeListener(oyente)
        cola.removeIds(cola.load().map { it.id }.toSet())
        assertEquals(1, avisos)
    }

    // ── Doble toque ────────────────────────────────────────────────────────

    @Test
    fun dosEnviosDelMismoTextoSinSenalLlevanLaMismaClave() {
        // La pantalla ya no guarda la segunda (ver `yaEstaEnCola`); si pasara, la clave es la misma.
        val sinSenal = api(noSalio)
        enviar(sinSenal, "Llegan el lunes.", "k-unica")
        enviar(sinSenal, "Llegan el lunes.", "k-unica")
        assertEquals(setOf("k-unica"), cola.load().map { it.idempotencyKey }.toSet())
    }

    // ── Con señal ──────────────────────────────────────────────────────────

    @Test
    fun conSenalLaNotaVaDirectoAlServidorYNoSeGuardaEnElTelefono() {
        val creada = """{"id":1001,"at":"2026-11-28T16:00:00Z","clase":"comentario","origen":"app","titulo":"comentó","nota":"Hola"}"""
        val r = enviar(api(contesta(201, creada)), "Hola", "k1")
        assertFalse(r.encolada)
        assertEquals(1001L, r.entrada?.id)
        assertTrue(cola.load().isEmpty())
    }

    // ── Sesión vencida y permiso negado: el servidor contesta, no se corta la señal ──

    @Test
    fun unPermisoNegadoNoSeGuardaParaDespues() {
        try {
            enviar(api(contesta(403, """{"statusCode":403,"message":"No puedes escribir notas en este registro."}""")), "Hola", "k1")
            fail("Debió fallar")
        } catch (e: HttpException) {
            assertEquals(TipoFallo.SIN_PERMISO, HistorialFallos.clasificar(e).tipo)
        }
        assertTrue("Lo que el servidor rechaza no se reenvía solo", cola.load().isEmpty())
    }

    @Test
    fun unaSesionVencidaNoSeGuardaParaDespues() {
        try {
            enviar(api(contesta(401, """{"statusCode":401}""")), "Hola", "k1")
            fail("Debió fallar")
        } catch (e: HttpException) {
            assertEquals(TipoFallo.SESION_VENCIDA, HistorialFallos.clasificar(e).tipo)
        }
        assertTrue(cola.load().isEmpty())
    }

    @Test
    fun unErrorDelServidorNoSeConfundeConUnCorteDeSenal() {
        try {
            enviar(api(contesta(503, "")), "Hola", "k1")
            fail("Debió fallar")
        } catch (e: HttpException) {
            assertEquals(TipoFallo.SERVIDOR, HistorialFallos.clasificar(e).tipo)
        }
        assertTrue(cola.load().isEmpty())
    }

    // ── Lo que no es una nota sigue igual ──────────────────────────────────

    @Test
    fun otraLlamadaConsuClavePropiaTambienLaConservaYSinClaveSeCreaUna() {
        // La cola general de la app no cambia para el resto de mutaciones: sin la marca, un corte
        // de red de cualquier tipo se guarda y, sin clave, se le crea una nueva.
        val sinRed = Interceptor { throw IOException("sin red") }
        val cliente = OkHttpClient.Builder().addInterceptor(colaInterceptor).addInterceptor(sinRed).build()
        val peticion = okhttp3.Request.Builder()
            .url("https://api.nexara.test/api/chat/channels/3/messages")
            .post("""{"texto":"hola"}""".toRequestBody(json))
            .build()
        cliente.newCall(peticion).execute().use { respuesta -> assertEquals(202, respuesta.code) }
        val clave = cola.load().single().idempotencyKey
        assertEquals(36, clave?.length)
    }

    @Test
    fun otraLlamadaSinLaMarcaSiSeGuardaTrasUnCorteAMediaPeticion() {
        val seCorta = Interceptor { throw SocketTimeoutException("timeout") }
        val cliente = OkHttpClient.Builder().addInterceptor(colaInterceptor).addInterceptor(seCorta).build()
        val peticion = okhttp3.Request.Builder()
            .url("https://api.nexara.test/api/chat/channels/3/messages")
            .post("""{"texto":"hola"}""".toRequestBody(json))
            .build()
        cliente.newCall(peticion).execute().use { respuesta -> assertEquals(202, respuesta.code) }
        assertEquals(1, cola.load().size)
    }

    // ── Las reglas puras de la marca ───────────────────────────────────────

    @Test
    fun soloSeSabeQueNoSalioConLosFallosAntesDeMandar() {
        assertTrue(OfflineHttpInterceptor.noLlegoAlServidor(UnknownHostException()))
        assertTrue(OfflineHttpInterceptor.noLlegoAlServidor(ConnectException()))
        assertTrue(OfflineHttpInterceptor.noLlegoAlServidor(NoRouteToHostException()))
        assertFalse(OfflineHttpInterceptor.noLlegoAlServidor(SocketTimeoutException()))
        assertFalse(OfflineHttpInterceptor.noLlegoAlServidor(SocketException()))
        assertFalse(OfflineHttpInterceptor.noLlegoAlServidor(EOFException()))
        assertFalse(OfflineHttpInterceptor.noLlegoAlServidor(IOException()))
    }

    @Test
    fun sinLaMarcaCualquierCorteSeGuardaYConLaMarcaSoloLoQueNoSalio() {
        assertTrue(OfflineHttpInterceptor.puedeEncolarTrasCorte(soloSinSenal = false, io = SocketTimeoutException()))
        assertTrue(OfflineHttpInterceptor.puedeEncolarTrasCorte(soloSinSenal = true, io = UnknownHostException()))
        assertFalse(OfflineHttpInterceptor.puedeEncolarTrasCorte(soloSinSenal = true, io = SocketTimeoutException()))
    }

    @Test
    fun laMarcaDeLaApiCoincideConLaDelInterceptor() {
        // Si alguien cambia una constante y no la anotación de Retrofit, la nota volvería a guardarse a ciegas.
        val metodo = ExpedienteApi::class.java.declaredMethods.single { it.name == "agregarNota" }
        val cabeceras = metodo.getAnnotation(retrofit2.http.Headers::class.java)?.value?.toList().orEmpty()
        assertEquals(
            listOf("${OfflineHttpInterceptor.CABECERA_COLA}: ${OfflineHttpInterceptor.SOLO_SIN_SENAL}"),
            cabeceras,
        )
    }
}
