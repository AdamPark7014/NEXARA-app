package mx.nexara.mobile.nativeapp.ui.console.historial

import kotlinx.coroutines.runBlocking
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.offline.DuenoDeCola
import mx.nexara.mobile.nativeapp.data.offline.OfflineApiCache
import mx.nexara.mobile.nativeapp.data.offline.OfflineHttpInterceptor
import mx.nexara.mobile.nativeapp.data.offline.OfflineMediaStore
import mx.nexara.mobile.nativeapp.data.offline.OfflineMutationQueue
import mx.nexara.mobile.nativeapp.data.offline.OfflineSyncCoordinator
import mx.nexara.mobile.nativeapp.data.offline.QueuedMutation
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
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
import java.io.File

/**
 * La cola sin conexión es **una por teléfono**: lo que una persona escribe sin señal no se enseña
 * ni se reenvía con la sesión de la siguiente. Se prueba con la cola real, su archivo en disco y
 * una sesión que cambia de dueño.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class HistorialColaDuenoTest {

    private val ana = "u11"
    private val beto = "u22"

    /** Quién tiene la sesión abierta; cada prueba lo cambia (un cierre de sesión y otro inicio). */
    private var sesion: String? = ana

    private lateinit var cola: OfflineMutationQueue

    @Before
    fun preparar() {
        val contexto = RuntimeEnvironment.getApplication()
        cola = OfflineMutationQueue(contexto, sesion = { sesion })
        // Un archivo limpio: sin saber quién mira se ve todo, y vaciar lo vacía todo. Después, entra Ana.
        sesion = null
        cola.clear()
        sesion = ana
    }

    private fun nota(id: String, texto: String, tipo: String = "Activity", registro: Long = 12L, dueno: String? = null) = QueuedMutation(
        id = id,
        method = "POST",
        url = "https://api.nexara.test/api/expediente/$tipo/$registro/notas",
        body = """{"nota":"$texto"}""",
        idempotencyKey = "k-$id",
        ownerKey = dueno,
    )

    private fun ids(l: List<QueuedMutation>) = l.map { it.id }

    // ── Quién es el dueño ──────────────────────────────────────────────────

    @Test
    fun alGuardarUnaMutacionSeAnotaQuienTieneLaSesion() {
        cola.enqueue(nota("a", "De Ana"))
        assertEquals(ana, cola.load().single().ownerKey)
        sesion = beto
        cola.enqueue(nota("b", "De Beto"))
        assertEquals(listOf("b"), ids(cola.load()))
        assertEquals(beto, cola.load().single().ownerKey)
    }

    @Test
    fun siYaTraeDuenoSeRespeta() {
        cola.enqueue(nota("a", "De Ana", dueno = ana))
        sesion = beto
        cola.enqueue(nota("x", "Ya traía dueña", dueno = ana))
        // Beto no la ve: sigue siendo de Ana.
        assertTrue(cola.load().isEmpty())
        sesion = ana
        assertEquals(listOf("a", "x"), ids(cola.load()))
    }

    // ── La nota de una persona no la ve ni la manda otra ───────────────────

    @Test
    fun laNotaDeAnaNoLaVeBetoYAnaLaRecuperaAlVolver() {
        cola.enqueue(nota("a", "Falta la fianza del contratista", tipo = "OperationalProject", registro = 7L))

        // Ana cierra sesión y entra Beto, que SÍ puede ver el proyecto 7.
        sesion = beto
        assertTrue("Beto no debe ver lo de Ana", cola.load().isEmpty())
        assertTrue(HistorialCola.pendientes(cola.load(), "OperationalProject", 7L, DuenoDeCola.clave(sesionDe(22L))).isEmpty())

        // Ana vuelve y su nota sigue ahí, intacta.
        sesion = ana
        val de = HistorialCola.pendientes(cola.load(), "OperationalProject", 7L, ana)
        assertEquals(listOf("Falta la fianza del contratista"), de.map { it.texto })
    }

    @Test
    fun lasNotasDeLosDosConvivenEnElArchivoPeroCadaQuienVeLasSuyas() {
        cola.enqueue(nota("a", "De Ana"))
        sesion = beto
        cola.enqueue(nota("b", "De Beto"))
        assertEquals(listOf("b"), ids(cola.load()))
        sesion = ana
        assertEquals(listOf("a"), ids(cola.load()))
    }

    @Test
    fun loadDevuelveSoloLasFilasDeQuienTieneLaSesionAunqueElArchivoTraigaTodas() {
        // La pregunta de iOS («¿load() calcula la clave del dueño pero devuelve todas las filas?»):
        // aquí NO. El archivo guarda las filas de todos; load() entrega solo las de la sesión actual.
        cola.enqueue(nota("a1", "De Ana 1"))
        cola.enqueue(nota("a2", "De Ana 2"))
        sesion = beto
        cola.enqueue(nota("b1", "De Beto"))

        val archivo = File(RuntimeEnvironment.getApplication().filesDir, "nexara_offline_queue.json").readText()
        listOf("a1", "a2", "b1").forEach { assertTrue("$it debe seguir en el archivo", archivo.contains("\"id\":\"$it\"")) }

        assertEquals(listOf("b1"), ids(cola.load()))
        sesion = ana
        assertEquals(listOf("a1", "a2"), ids(cola.load()))
        // Y lo que hay en la cola de Ana no trae filas de Beto ni siquiera por equivocación.
        assertTrue(cola.load().none { it.ownerKey == beto })
    }

    @Test
    fun quitarOActualizarLoPropioNoBorraLoAjeno() {
        cola.enqueue(nota("a", "De Ana"))
        sesion = beto
        cola.enqueue(nota("b", "De Beto"))

        // Beto reintenta la suya (sube sus intentos) y luego se manda: la de Ana no se toca.
        cola.upsert(cola.load().single().copy(attempts = 2, lastError = "HTTP 503"))
        cola.removeIds(setOf("b"))
        assertTrue(cola.load().isEmpty())

        sesion = ana
        val deAna = cola.load().single()
        assertEquals("a", deAna.id)
        assertEquals(0, deAna.attempts)
        assertNull(deAna.lastError)
    }

    @Test
    fun vaciarLaColaSoloVaciaLoPropio() {
        cola.enqueue(nota("a", "De Ana"))
        sesion = beto
        cola.enqueue(nota("b", "De Beto"))
        cola.clear()
        assertTrue(cola.load().isEmpty())
        sesion = ana
        assertEquals(listOf("a"), ids(cola.load()))
        cola.clear()
        assertTrue(cola.load().isEmpty())
    }

    @Test
    fun alReenviarConLaSesionDeOtraPersonaNoSeTocaLoAjeno() {
        cola.enqueue(nota("a", "De Ana"))
        sesion = beto

        // El reenvío trabaja sobre `load()`: para Beto no hay nada y no sale ninguna petición
        // (no hay red en la prueba: si saliera, la nota de Ana tendría un intento fallido anotado).
        runBlocking { OfflineSyncCoordinator.replay(cola, bearerToken = "token-de-beto") }

        sesion = ana
        val deAna = cola.load().single()
        assertEquals(0, deAna.attempts)
        assertNull(deAna.lastAttemptAt)
        assertNull(deAna.lastError)
    }

    @Test
    fun laPantallaTambienFiltraPorDueno() {
        // Por si alguien le pasa la cola entera: la pantalla no pinta la nota de otra como propia.
        val todo = listOf(nota("a", "De Ana", dueno = ana), nota("b", "De Beto", dueno = beto), nota("c", "Sin dueño"))
        assertEquals(listOf("De Ana", "Sin dueño"), HistorialCola.pendientes(todo, "Activity", 12L, ana).map { it.texto })
        assertEquals(listOf("De Beto", "Sin dueño"), HistorialCola.pendientes(todo, "Activity", 12L, beto).map { it.texto })
        // Sin saber quién mira, se porta como siempre.
        assertEquals(3, HistorialCola.pendientes(todo, "Activity", 12L, null).size)
    }

    // ── Lo de antes y lo desconocido se porta como siempre ─────────────────

    @Test
    fun loQueNoTieneDuenoLoVeCualquiera() {
        // Una mutación de una versión anterior de la app, o escrita sin poder leer la sesión.
        sesion = null
        cola.enqueue(nota("v", "Vieja"))
        assertNull(cola.load().single().ownerKey)
        sesion = ana
        assertEquals(listOf("v"), ids(cola.load()))
        sesion = beto
        assertEquals(listOf("v"), ids(cola.load()))
    }

    @Test
    fun sinSaberQuienMiraSeVeTodo() {
        cola.enqueue(nota("a", "De Ana"))
        sesion = null
        assertEquals(listOf("a"), ids(cola.load()))
    }

    @Test
    fun unArchivoDeUnaVersionAnteriorSinElCampoSeLeeBien() {
        val archivo = File(RuntimeEnvironment.getApplication().filesDir, "nexara_offline_queue.json")
        archivo.writeText(
            """[{"id":"viejo","method":"POST","url":"https://api.nexara.test/api/chat/channels/3/messages","body":"{}","contentType":"application/json","createdAt":1,"attempts":0}]""",
        )
        val leida = cola.load().single()
        assertEquals("viejo", leida.id)
        assertNull(leida.ownerKey)
        sesion = beto
        assertEquals(listOf("viejo"), ids(cola.load()))
    }

    @Test
    fun elDuenoSobreviveAUnReinicioDeLaApp() {
        cola.enqueue(nota("a", "De Ana"))
        // Un proceso nuevo: otra instancia sobre el mismo archivo.
        val tras = OfflineMutationQueue(RuntimeEnvironment.getApplication(), sesion = { sesion })
        assertEquals(ana, tras.load().single().ownerKey)
        sesion = beto
        assertTrue(tras.load().isEmpty())
    }

    // ── De punta a punta por el interceptor ────────────────────────────────

    @Test
    fun laNotaQueEntraPorLaColaDeLaAppSalePuestaAnombreDeQuienLaEscribio() {
        val contexto = RuntimeEnvironment.getApplication()
        val interceptor = OfflineHttpInterceptor(
            cola,
            OfflineApiCache(contexto),
            OfflineMediaStore(contexto),
            enLinea = { false },
        )
        val cliente = okhttp3.OkHttpClient.Builder().addInterceptor(interceptor).build()
        val peticion = okhttp3.Request.Builder()
            .url("https://api.nexara.test/api/expediente/Activity/12/notas")
            .post(
                """{"nota":"Llegan el lunes."}"""
                    .toRequestBody("application/json".toMediaType()),
            )
            .build()
        cliente.newCall(peticion).execute().use { assertEquals(202, it.code) }

        assertEquals(ana, cola.load().single().ownerKey)
        sesion = beto
        assertTrue(cola.load().isEmpty())
    }

    // ── La clave de cada persona ───────────────────────────────────────────

    private fun sesionDe(id: Long, cliente: Boolean = false, sucursal: Boolean = false) = SessionUser(
        id = id,
        nombre = "Persona $id",
        email = "p$id@nexara.test",
        role = "x",
        department = "x",
        token = "t",
        isClient = cliente,
        isBranchUser = sucursal,
    )

    @Test
    fun laClaveDistingueAlPersonalDeUnUsuarioDelPortal() {
        assertEquals("u22", DuenoDeCola.clave(sesionDe(22L)))
        assertEquals("p22", DuenoDeCola.clave(sesionDe(22L, cliente = true)))
        assertEquals("p22", DuenoDeCola.clave(sesionDe(22L, sucursal = true)))
        assertFalse(DuenoDeCola.clave(sesionDe(22L)) == DuenoDeCola.clave(sesionDe(22L, cliente = true)))
    }

    @Test
    fun sinSesionOSinIdNoHayClave() {
        assertNull(DuenoDeCola.clave(null))
        assertNull(DuenoDeCola.clave(sesionDe(0L)))
    }
}
