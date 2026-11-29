package mx.nexara.mobile.nativeapp.ui.console.historial

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.runBlocking
import mx.nexara.mobile.nativeapp.data.api.ExpedienteApi
import mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest
import mx.nexara.mobile.nativeapp.data.api.apiBaseUrl
import mx.nexara.mobile.nativeapp.data.console.ExpedienteRepository
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline
import mx.nexara.mobile.nativeapp.data.offline.OfflineApiCache
import mx.nexara.mobile.nativeapp.data.offline.OfflineHttpInterceptor
import mx.nexara.mobile.nativeapp.data.offline.OfflineMediaStore
import mx.nexara.mobile.nativeapp.data.offline.OfflineMutationQueue
import mx.nexara.mobile.nativeapp.data.offline.OfflineSyncCoordinator
import mx.nexara.mobile.nativeapp.data.offline.QueuedMutation
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.converter.scalars.ScalarsConverterFactory
import java.net.SocketTimeoutException

/**
 * El reenvío de una nota guardada en el teléfono: la **misma** `Idempotency-Key` del primer envío en
 * el reenvío automático (`replay`), en «Enviar ahora» (`replaySingle`) y en cada reintento.
 *
 * Se prueba el reenvío real de la app (`OfflineSyncCoordinator`) contra un servidor de mentira que
 * cumple el contrato: misma persona + mismo registro + misma clave = no guarda otra nota, contesta la
 * ya guardada con el mismo cuerpo y el mismo código. Lo que se demuestra es la parte de la app (que
 * la clave llegue igual cada vez); que el servidor cumpla el contrato lo prueba la API.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class HistorialReenvioClaveTest {

    private val json = "application/json".toMediaType()
    private lateinit var cola: OfflineMutationQueue
    private lateinit var interceptorDeCola: OfflineHttpInterceptor
    private lateinit var clienteOriginal: OkHttpClient

    /** Lo que la app cree de su conexión al armar el primer envío. */
    private var enLinea = true

    /** El servidor de mentira que cumple el contrato de la nota repetida. */
    private class ServidorDeNotas {
        /** Cada nota distinta que guardó, con su id. */
        val guardadas = mutableListOf<Pair<Long, String>>()

        /** La clave de cada petición que le llegó, en orden. */
        val clavesVistas = mutableListOf<String?>()

        /** Cuántas peticiones respondió con un error (503) antes de aceptar, para probar los reintentos. */
        var erroresPendientes = 0

        private val porClave = mutableMapOf<String, Pair<Long, String>>()

        /** Guarda la nota (o devuelve la ya guardada si la clave se repite) y dice cuál es. */
        fun guardar(peticion: Request): Pair<Long, String> {
            val clave = peticion.header("Idempotency-Key")
            clavesVistas += clave
            clave?.let { c -> porClave[c]?.let { return it } }
            val cuerpo = okio.Buffer().also { peticion.body?.writeTo(it) }.readUtf8()
            val nueva = (guardadas.size + 1L) to cuerpo
            guardadas += nueva
            clave?.let { porClave[it] = nueva }
            return nueva
        }

        fun contesta(peticion: Request): Response {
            if (erroresPendientes > 0) {
                erroresPendientes--
                clavesVistas += peticion.header("Idempotency-Key")
                return respuesta(peticion, 503, "")
            }
            val (id, _) = guardar(peticion)
            return respuesta(
                peticion,
                201,
                """{"id":$id,"at":"2026-11-29T16:00:00Z","clase":"comentario","origen":"app","titulo":"comentó","nota":"Llegan el lunes."}""",
            )
        }

        private fun respuesta(peticion: Request, codigo: Int, cuerpo: String) = Response.Builder()
            .request(peticion)
            .protocol(Protocol.HTTP_1_1)
            .code(codigo)
            .message(if (codigo == 201) "Created" else "prueba")
            .body(cuerpo.toResponseBody("application/json".toMediaType()))
            .build()
    }

    private val servidor = ServidorDeNotas()

    @Before
    fun preparar() {
        val contexto = RuntimeEnvironment.getApplication()
        enLinea = true
        cola = OfflineMutationQueue(contexto).also { it.clear() }
        interceptorDeCola = OfflineHttpInterceptor(
            cola,
            OfflineApiCache(contexto),
            OfflineMediaStore(contexto),
            enLinea = { enLinea },
        )
        // El reenvío lee el almacén de medios de la app: se le pone el de la prueba, sin instalar nada más.
        NexaraOffline::class.java.getDeclaredField("media").apply {
            isAccessible = true
            set(NexaraOffline, OfflineMediaStore(contexto))
        }
        clienteOriginal = OfflineSyncCoordinator.client
        // El reenvío real, sin red: lo que sale de la cola le llega al servidor de mentira.
        OfflineSyncCoordinator.client = OkHttpClient.Builder()
            .addInterceptor { chain -> servidor.contesta(chain.request()) }
            .build()
    }

    @After
    fun restaurar() {
        OfflineSyncCoordinator.client = clienteOriginal
    }

    /** El primer envío, tal como lo arma la app: Retrofit → cola → «red» de la prueba. */
    private fun api(red: Interceptor): ExpedienteApi {
        val cliente = OkHttpClient.Builder().addInterceptor(interceptorDeCola).addInterceptor(red).build()
        return Retrofit.Builder()
            .baseUrl(apiBaseUrl() + "/")
            .client(cliente)
            .addConverterFactory(ScalarsConverterFactory.create())
            .addConverterFactory(MoshiConverterFactory.create(Moshi.Builder().add(KotlinJsonAdapterFactory()).build()))
            .build()
            .create(ExpedienteApi::class.java)
    }

    private fun enviar(api: ExpedienteApi, texto: String, clave: String) =
        ExpedienteRepository.interpretar(runBlocking { api.agregarNota("Activity", 12L, clave, NotaExpedienteRequest(texto)) })

    /** El servidor guarda la nota y la señal se corta antes de que llegue la respuesta. */
    private fun guardaYSeCorta() = Interceptor { chain ->
        servidor.guardar(chain.request())
        throw SocketTimeoutException("se agotó la espera de la respuesta")
    }

    private fun alReenviar() = runBlocking {
        OfflineSyncCoordinator.replay(cola, bearerToken = "token")
    }

    private fun enviarAhora(id: String) = runBlocking {
        OfflineSyncCoordinator.replaySingle(cola, bearerToken = "token", itemId = id)
    }

    // ── La misma clave en el reenvío automático ────────────────────────────

    @Test
    fun elReenvioAutomaticoDeUnaNotaSinSenalLlevaLaClaveDelPrimerEnvio() {
        enLinea = false
        enviar(api(Interceptor { throw AssertionError("sin conexión no se llama a la red") }), "Llegan el lunes.", "clave-1")
        assertEquals("clave-1", cola.load().single().idempotencyKey)

        enLinea = true
        alReenviar()

        assertEquals(listOf<String?>("clave-1"), servidor.clavesVistas)
        assertEquals(1, servidor.guardadas.size)
        assertTrue("Ya salió: la cola la quitó", cola.load().isEmpty())
    }

    // ── La misma clave en «Enviar ahora» ───────────────────────────────────

    @Test
    fun enviarAhoraLlevaLaClaveDelPrimerEnvio() {
        enLinea = false
        enviar(api(Interceptor { throw AssertionError("sin red") }), "Llegan el lunes.", "clave-1")
        enLinea = true

        assertTrue(enviarAhora(cola.load().single().id))

        assertEquals(listOf<String?>("clave-1"), servidor.clavesVistas)
        assertEquals(1, servidor.guardadas.size)
        assertTrue(cola.load().isEmpty())
    }

    // ── El caso del revisor: el servidor guardó y la respuesta se perdió ───

    @Test
    fun siElPrimerEnvioLlegoPeroSePerdioLaRespuestaElReenvioNoCreaOtraNota() {
        // Con señal: el servidor guarda a las 12:00, la respuesta no llega y la nota queda «por enviar».
        val r = enviar(api(guardaYSeCorta()), "Llegan el lunes.", "clave-1")
        assertTrue("Debe quedar en el teléfono, no perderse ni darse por enviada", r.encolada)
        assertEquals(1, servidor.guardadas.size)

        // Minutos después: «Enviar ahora» (fuera de cualquier ventana de tiempo del servidor).
        assertTrue(enviarAhora(cola.load().single().id))

        assertEquals("Una sola nota en el servidor", 1, servidor.guardadas.size)
        assertEquals(listOf<String?>("clave-1", "clave-1"), servidor.clavesVistas)
        assertTrue(cola.load().isEmpty())
    }

    @Test
    fun siElReenvioDeLaColaSeCortaDespuesDeGuardarElSiguienteTampocoDuplica() {
        // El hueco que dejó la pieza anterior: el que se corta es el REENVÍO. Con la misma clave en
        // cada intento, ni el reintento automático ni «Enviar ahora» crean una segunda nota.
        enLinea = false
        enviar(api(Interceptor { throw AssertionError("sin red") }), "Llegan el lunes.", "clave-1")
        enLinea = true
        val id = cola.load().single().id

        OfflineSyncCoordinator.client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                servidor.guardar(chain.request())
                throw SocketTimeoutException("se agotó la espera de la respuesta")
            }
            .build()
        assertFalse("El intento se cortó", enviarAhora(id))
        val tras = cola.load().single()
        assertEquals(1, tras.attempts)
        assertEquals("clave-1", tras.idempotencyKey)
        assertEquals(1, servidor.guardadas.size)

        // La señal vuelve y sale otro intento: misma clave, sigue habiendo una sola nota.
        OfflineSyncCoordinator.client = OkHttpClient.Builder()
            .addInterceptor { chain -> servidor.contesta(chain.request()) }
            .build()
        assertTrue(enviarAhora(id))

        assertEquals(1, servidor.guardadas.size)
        assertEquals(listOf<String?>("clave-1", "clave-1"), servidor.clavesVistas)
        assertTrue(cola.load().isEmpty())
    }

    // ── La misma clave en cada reintento ───────────────────────────────────

    @Test
    fun siElServidorFallaLosReintentosSiguenLlevandoLaMismaClave() {
        enLinea = false
        enviar(api(Interceptor { throw AssertionError("sin red") }), "Llegan el lunes.", "clave-1")
        enLinea = true
        val id = cola.load().single().id

        servidor.erroresPendientes = 2
        assertFalse(enviarAhora(id))
        assertFalse(enviarAhora(id))
        val enEspera = cola.load().single()
        assertEquals(2, enEspera.attempts)
        assertEquals("HTTP 503", enEspera.lastError)
        assertEquals("clave-1", enEspera.idempotencyKey)

        assertTrue(enviarAhora(id))
        assertEquals(listOf<String?>("clave-1", "clave-1", "clave-1"), servidor.clavesVistas)
        assertEquals(1, servidor.guardadas.size)
        assertTrue(cola.load().isEmpty())
    }

    @Test
    fun dosNotasDistintasNoComparteLaClave() {
        enLinea = false
        val sinRed = api(Interceptor { throw AssertionError("sin red") })
        enviar(sinRed, "Primera", "clave-1")
        enviar(sinRed, "Segunda", "clave-2")
        enLinea = true

        alReenviar()

        assertEquals(setOf<String?>("clave-1", "clave-2"), servidor.clavesVistas.toSet())
        assertEquals("Cada nota es una nota", 2, servidor.guardadas.size)
        assertTrue(cola.load().isEmpty())
    }

    // ── La petición con la que sale lo encolado ────────────────────────────

    private fun mutacion(clave: String?) = QueuedMutation(
        id = "m1",
        method = "POST",
        url = "${apiBaseUrl()}/expediente/Activity/12/notas",
        body = """{"nota":"Llegan el lunes."}""",
        idempotencyKey = clave,
    )

    @Test
    fun laPeticionDeReenvioLlevaLaClaveGuardadaYLaSesionActual() {
        val cuerpo = """{"nota":"Llegan el lunes."}""".toRequestBody(json)
        val p = OfflineSyncCoordinator.peticionDeReenvio(mutacion("clave-1"), "token-de-hoy", cuerpo)
        assertEquals("clave-1", p.header("Idempotency-Key"))
        assertEquals("Bearer token-de-hoy", p.header("Authorization"))
        assertEquals("POST", p.method)
        assertTrue(p.url.toString(), p.url.toString().endsWith("/expediente/Activity/12/notas"))
        assertEquals("application/json", p.header("Content-Type"))
    }

    @Test
    fun unaMutacionAntiguaSinClaveSeReenviaComoSiempre() {
        val p = OfflineSyncCoordinator.peticionDeReenvio(mutacion(null), "t", "{}".toRequestBody(json))
        assertNull(p.header("Idempotency-Key"))
        val vacia = OfflineSyncCoordinator.peticionDeReenvio(mutacion("  "), "t", "{}".toRequestBody(json))
        assertNull(vacia.header("Idempotency-Key"))
    }
}
