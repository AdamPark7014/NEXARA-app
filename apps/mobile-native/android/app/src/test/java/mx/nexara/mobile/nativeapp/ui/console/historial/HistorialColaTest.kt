package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.data.offline.OfflineHttpInterceptor
import mx.nexara.mobile.nativeapp.data.offline.QueuedMutation
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * Las notas del Historial que esperan en la cola sin conexión que ya tiene la app: cuáles son,
 * qué dicen, cuándo se dan por vistas y con qué palabras se avisa. Sin Android.
 */
class HistorialColaTest {

    private val base = "https://api.nexara.com.mx/api"

    private fun mutacion(
        id: String = "m1",
        url: String = "$base/expediente/Activity/12/notas",
        metodo: String = "POST",
        cuerpo: String? = """{"nota":"Llegan el lunes."}""",
        creada: Long = 1_000L,
        intentos: Int = 0,
        error: String? = null,
    ) = QueuedMutation(
        id = id,
        method = metodo,
        url = url,
        body = cuerpo,
        createdAt = creada,
        attempts = intentos,
        lastError = error,
    )

    private fun comentario(id: Long, at: String, nota: String, autorId: Long = 5L) = EntradaHistorial(
        id = id,
        instante = Instant.parse(at),
        clase = ClaseEntrada.COMENTARIO,
        origen = OrigenEntrada.APP,
        autorId = autorId,
        autorNombre = "Marco",
        hayAutor = true,
        titulo = "comentó",
        campos = emptyList(),
        nota = nota,
        motor = null,
    )

    // ── Cuáles mutaciones de la cola son notas de este registro ────────────

    @Test
    fun reconoceLaNotaDeEsteRegistro() {
        assertTrue(HistorialCola.esNotaDe(mutacion(), "Activity", 12L))
    }

    @Test
    fun noConfundeOtroRegistroNiOtroTipo() {
        assertFalse(HistorialCola.esNotaDe(mutacion(), "Activity", 13L))
        assertFalse(HistorialCola.esNotaDe(mutacion(), "OperationalProject", 12L))
        // El id 12 no es el 112 ni el 120.
        assertFalse(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/Activity/112/notas"), "Activity", 12L))
        assertFalse(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/Activity/120/notas"), "Activity", 12L))
    }

    @Test
    fun soloCuentaElPostDeNotas() {
        assertFalse(HistorialCola.esNotaDe(mutacion(metodo = "GET"), "Activity", 12L))
        assertFalse(HistorialCola.esNotaDe(mutacion(metodo = "DELETE"), "Activity", 12L))
        assertFalse(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/Activity/12"), "Activity", 12L))
        assertFalse(HistorialCola.esNotaDe(mutacion(url = "$base/cotizaciones/12/notas"), "Activity", 12L))
        assertFalse(HistorialCola.esNotaDe(mutacion(url = "$base/activities/12/notas"), "Activity", 12L))
    }

    @Test
    fun aguantaUnaDiagonalAlFinalYUnaConsulta() {
        assertTrue(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/VehicleAsset/7/notas/"), "VehicleAsset", 7L))
        assertTrue(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/VehicleAsset/7/notas?x=1"), "VehicleAsset", 7L))
        assertTrue(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/OperationalProject/3/notas"), "OperationalProject", 3L))
    }

    // ── El texto de la nota ────────────────────────────────────────────────

    @Test
    fun leeElTextoDelCuerpo() {
        assertEquals("Llegan el lunes.", HistorialCola.textoDe("""{"nota":"Llegan el lunes."}"""))
        assertEquals("Con acentos: ñ, é y comillas \"dobles\".", HistorialCola.textoDe("""{"nota":"  Con acentos: ñ, é y comillas \"dobles\".  "}"""))
    }

    @Test
    fun uncuerpoQueNoSeEntiendeNoEsUnaNota() {
        assertNull(HistorialCola.textoDe(null))
        assertNull(HistorialCola.textoDe(""))
        assertNull(HistorialCola.textoDe("   "))
        assertNull(HistorialCola.textoDe("""{"nota":"   "}"""))
        assertNull(HistorialCola.textoDe("""{"otra":"cosa"}"""))
        assertNull(HistorialCola.textoDe("esto no es json"))
        assertNull(HistorialCola.textoDe("nexara-media-bin://00000000-0000-0000-0000-000000000000"))
    }

    @Test
    fun elTextoVuelveIgualQueComoViajaEnLaRed() {
        // El mismo cuerpo que arma Retrofit con `NotaExpedienteRequest`: lo que se encola es lo que se lee.
        val cuerpo = com.squareup.moshi.Moshi.Builder()
            .add(com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory())
            .build()
            .adapter(mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest::class.java)
            .toJson(mx.nexara.mobile.nativeapp.data.api.NotaExpedienteRequest("Faltan 6 de las 14 cámaras."))
        assertEquals("Faltan 6 de las 14 cámaras.", HistorialCola.textoDe(cuerpo))
    }

    // ── Las pendientes de un registro ──────────────────────────────────────

    @Test
    fun pendientesSoloDeEsteRegistroYDeLaMasVieja() {
        val cola = listOf(
            mutacion(id = "b", cuerpo = """{"nota":"Segunda"}""", creada = 2_000L),
            mutacion(id = "otra", url = "$base/expediente/Activity/99/notas", cuerpo = """{"nota":"De otra"}""", creada = 500L),
            mutacion(id = "a", cuerpo = """{"nota":"Primera"}""", creada = 1_000L, intentos = 2, error = "HTTP 503"),
            mutacion(id = "ruido", url = "$base/chat/channels/3/messages", cuerpo = """{"texto":"hola"}"""),
            mutacion(id = "rota", cuerpo = "no es json", creada = 3_000L),
        )
        val pendientes = HistorialCola.pendientes(cola, "Activity", 12L)
        assertEquals(listOf("a", "b"), pendientes.map { it.id })
        assertEquals(listOf("Primera", "Segunda"), pendientes.map { it.texto })
        assertEquals(2, pendientes.first().intentos)
        assertEquals("HTTP 503", pendientes.first().ultimoError)
    }

    @Test
    fun laNotaDeOtraPersonaNoSeEnseniaComoPropia() {
        val cola = listOf(
            mutacion(id = "ana", cuerpo = """{"nota":"De Ana"}""", creada = 1_000L).copy(ownerKey = "u11"),
            mutacion(id = "beto", cuerpo = """{"nota":"De Beto"}""", creada = 2_000L).copy(ownerKey = "u22"),
            mutacion(id = "vieja", cuerpo = """{"nota":"Sin dueño"}""", creada = 3_000L),
        )
        assertEquals(listOf("De Ana", "Sin dueño"), HistorialCola.pendientes(cola, "Activity", 12L, "u11").map { it.texto })
        assertEquals(listOf("De Beto", "Sin dueño"), HistorialCola.pendientes(cola, "Activity", 12L, "u22").map { it.texto })
        assertEquals(listOf("Sin dueño"), HistorialCola.pendientes(cola, "Activity", 12L, "u33").map { it.texto })
        // Sin saber quién mira, como siempre: todas.
        assertEquals(3, HistorialCola.pendientes(cola, "Activity", 12L).size)
    }

    @Test
    fun conLaColaVaciaNoHayPendientes() {
        assertTrue(HistorialCola.pendientes(emptyList(), "Activity", 12L).isEmpty())
    }

    // ── Entre que el servidor la guarda y la cola la borra ─────────────────

    private val nota = NotaPendiente("m1", "Llegan el lunes.", Instant.parse("2026-11-28T16:00:00Z").toEpochMilli())

    @Test
    fun unaNotaQueYaEstaEnElHistorialNoSeVeDosVeces() {
        val entradas = listOf(comentario(1, "2026-11-28T16:00:30Z", "Llegan el lunes."))
        assertTrue(HistorialCola.sinLasYaVistas(listOf(nota), entradas, miId = 5L).isEmpty())
    }

    @Test
    fun siEsDeOtraPersonaOEsViejaSeQuedaPorEnviar() {
        val deOtro = listOf(comentario(1, "2026-11-28T16:00:30Z", "Llegan el lunes.", autorId = 9L))
        assertEquals(listOf(nota), HistorialCola.sinLasYaVistas(listOf(nota), deOtro, miId = 5L))
        val vieja = listOf(comentario(1, "2026-11-28T14:00:00Z", "Llegan el lunes."))
        assertEquals(listOf(nota), HistorialCola.sinLasYaVistas(listOf(nota), vieja, miId = 5L))
        val otroTexto = listOf(comentario(1, "2026-11-28T16:00:30Z", "Otra cosa."))
        assertEquals(listOf(nota), HistorialCola.sinLasYaVistas(listOf(nota), otroTexto, miId = 5L))
    }

    @Test
    fun sinSaberQuienSoyNoSeEscondeNada() {
        val entradas = listOf(comentario(1, "2026-11-28T16:00:30Z", "Llegan el lunes."))
        assertEquals(listOf(nota), HistorialCola.sinLasYaVistas(listOf(nota), entradas, miId = null))
    }

    // ── Palabras ───────────────────────────────────────────────────────────

    @Test
    fun sinSenalAlPrincipioDiceLoDeLaMuestraAprobadaSinPrometerDeMas() {
        // El texto de la muestra aprobada, con lo que la cola de verdad hace: manda al volver la señal
        // solo con la app abierta.
        assertEquals(
            "Guardado en el teléfono. Se enviará al volver la señal, con la app abierta.",
            HistorialCola.aviso(nota, enLinea = false),
        )
    }

    @Test
    fun conSenalYSinIntentosNoPrometeQueSeEnvieSolaDiceQueTocar() {
        // Pasa cuando la señal se corta a media petición, o con Wi-Fi sin internet: la app cree estar
        // en línea y no cambia la conexión, así que nada la reenvía. Lo que sí hace es el botón.
        val texto = HistorialCola.aviso(nota)
        assertEquals("Guardado en el teléfono. Toca «Enviar ahora» para mandarla.", texto)
        assertFalse(texto, texto.contains("volver la señal"))
        assertFalse(texto, texto.contains("sola", ignoreCase = true))
        assertFalse(texto, texto.contains("se enviará", ignoreCase = true))
    }

    @Test
    fun siElUltimoReintentoFalloSeDiceLaCausaSinCodigosYQueHacer() {
        assertEquals(
            "Tu sesión venció. Inicia sesión de nuevo y toca «Enviar ahora».",
            HistorialCola.aviso(nota.copy(intentos = 1, ultimoError = "HTTP 401")),
        )
        assertEquals(
            "Mandaste muchas notas seguidas. Espera un minuto y toca «Enviar ahora».",
            HistorialCola.aviso(nota.copy(ultimoError = "HTTP 429")),
        )
        assertEquals(
            "El servidor no respondió. Toca «Enviar ahora» para intentarlo de nuevo.",
            HistorialCola.aviso(nota.copy(ultimoError = "HTTP 502")),
        )
        // Un corte de red con su mensaje: ya se intentó y no salió.
        assertEquals(HistorialCola.REINTENTAR, HistorialCola.aviso(nota.copy(ultimoError = "timeout")))
        assertEquals(HistorialCola.REINTENTAR, HistorialCola.aviso(nota.copy(intentos = 2)))
        listOf("HTTP 401", "HTTP 429", "HTTP 503", "timeout").forEach { e ->
            val texto = HistorialCola.aviso(nota.copy(ultimoError = e))
            assertFalse(texto, texto.contains("HTTP"))
            assertFalse(texto, texto.contains("null"))
        }
    }

    @Test
    fun ningunAvisoPrometeUnReintentoAutomaticoQueLaColaNoHace() {
        // La cola solo reintenta al cambiar la conexión (con la app abierta), al abrir la app, con el
        // botón del aviso global o con «Enviar ahora». Nunca por tiempo. Con señal, ningún texto dice
        // «se enviará»: dice qué tocar. Aplica a una nota nueva y a una que ya falló.
        val todas = listOf(
            nota,
            nota.copy(intentos = 1, ultimoError = "HTTP 401"),
            nota.copy(intentos = 1, ultimoError = "HTTP 429"),
            nota.copy(intentos = 1, ultimoError = "HTTP 500"),
            nota.copy(intentos = 1, ultimoError = "HTTP 503"),
            nota.copy(intentos = 1, ultimoError = "timeout"),
            nota.copy(intentos = 1, ultimoError = "Unable to resolve host"),
        )
        todas.forEach { n ->
            val texto = HistorialCola.aviso(n, enLinea = true)
            assertFalse(texto, texto.contains("sola", ignoreCase = true))
            assertFalse(texto, texto.contains("se enviará", ignoreCase = true))
            assertFalse(texto, texto.contains("en un momento", ignoreCase = true))
            assertTrue(texto, texto.contains("Enviar ahora"))
        }
    }

    @Test
    fun sinSenalConUnIntentoFalladoDiceQueTocarElBoton() {
        // Entre intentos la cola espera (2^n segundos, hasta 5 min) y al volver la señal puede saltarse
        // la nota: «se enviará» sería falso. El botón no espera.
        fallidas().drop(1).forEach { n ->
            assertEquals(HistorialCola.GUARDADA_YA_INTENTADA, HistorialCola.aviso(n, enLinea = false))
            assertFalse(HistorialCola.aviso(n, enLinea = false).contains("se enviará", ignoreCase = true))
        }
        assertEquals("Guardado en el teléfono. Al volver la señal, toca «Enviar ahora».", HistorialCola.GUARDADA_YA_INTENTADA)
    }

    @Test
    fun sinSenalYSinIntentosSiEsCiertoQueLaColaLaMandaAlVolver() {
        // Con la conexión caída y la nota recién guardada, lo único que hay que esperar es la señal.
        assertEquals(HistorialCola.GUARDADA, HistorialCola.aviso(nota, enLinea = false))
        assertEquals(HistorialCola.GUARDADA, HistorialCola.vista(nota, "Marco", false, enLinea = false).origen)
        assertEquals(HistorialCola.REINTENTAR, HistorialCola.vista(nota.copy(intentos = 3, ultimoError = "timeout"), "Marco", false, enLinea = true).origen)
        assertEquals(HistorialCola.GUARDADA_YA_INTENTADA, HistorialCola.vista(nota.copy(intentos = 3, ultimoError = "HTTP 503"), "Marco", false, enLinea = false).origen)
    }

    @Test
    fun laLeyendaDebajoDelCampoTampocoPrometeUnEnvioSolo() {
        // La leyenda sin conexión dice lo mismo que la nota: al volver la señal, con la app abierta.
        assertEquals(
            "Sin conexión. Tu nota se guarda en el teléfono y se envía al volver la señal, con la app abierta.",
            HistorialCola.SIN_SENAL,
        )
        assertFalse(HistorialCola.SIN_SENAL.contains("sola", ignoreCase = true))
    }

    private fun fallidas() = listOf(
        nota,
        nota.copy(intentos = 1, ultimoError = "HTTP 401"),
        nota.copy(intentos = 2, ultimoError = "HTTP 429"),
        nota.copy(intentos = 4, ultimoError = "HTTP 503"),
        nota.copy(intentos = 1, ultimoError = "timeout"),
    )

    @Test
    fun laFilaPorEnviarSeLeeComoUnaNotaMas() {
        val v = HistorialCola.vista(nota, "Marco Antonio Rosales", confirmando = false)
        assertEquals("Marco Antonio Rosales", v.quien)
        assertEquals("comentó", v.frase)
        assertEquals("MR", v.iniciales)
        assertEquals("Llegan el lunes.", v.comentario)
        assertEquals(HistorialCola.GUARDADA_CON_SENAL, v.origen)
        assertTrue(v.porEnviar)
        assertFalse(v.automatico)
        // 16:00 UTC = 10:00 a.m. en México (UTC−6).
        assertEquals("10:00 a.m.", v.hora)
    }

    @Test
    fun sinNombreSeDiceTuYElTiempoVaEnSegundaPersona() {
        val v = HistorialCola.vista(nota, null, confirmando = false)
        assertEquals("Tú", v.quien)
        assertEquals("comentaste", v.frase)
        assertEquals("TÚ", v.iniciales)
        assertEquals("Tú", HistorialCola.vista(nota, "   ", confirmando = false).quien)
    }

    @Test
    fun mientrasSeConfirmaDiceQueSeEstaConfirmando() {
        val v = HistorialCola.vista(nota, "Marco", confirmando = true)
        assertEquals("Confirmando que llegó…", v.origen)
    }

    @Test
    fun lasNotasDeOtrasEntradasNoLlevanElAvisoDeEnvio() {
        // El resto del historial no cambia: una entrada normal no es «por enviar».
        val normal = HistorialRules.vista(comentario(1, "2026-11-28T16:00:30Z", "Hola"))
        assertFalse(normal.porEnviar)
    }

    // ── La cola de la app acepta las notas ─────────────────────────────────

    @Test
    fun laColaDeLaAppSiEncolaLasNotasDeLosTresTiposDeRegistro() {
        listOf("Activity", "OperationalProject", "VehicleAsset").forEach { tipo ->
            assertTrue(tipo, OfflineHttpInterceptor.isQueueable("$base/expediente/$tipo/12/notas", "POST"))
        }
    }

    @Test
    fun laLecturaDelHistorialNoEsUnaMutacionYNoSeEncola() {
        // Las lecturas van por el cliente sin cola (ni caché): sin señal se dice «sin conexión».
        assertFalse(HistorialCola.esNotaDe(mutacion(url = "$base/expediente/Activity/12?limite=100", metodo = "GET"), "Activity", 12L))
    }

    // ── La clave con la que se reenvía ─────────────────────────────────────

    @Test
    fun laColaConservaLaClaveDeQuienLlamo() {
        assertEquals("abc-123", OfflineHttpInterceptor.claveDeIdempotencia("abc-123"))
        assertEquals("abc-123", OfflineHttpInterceptor.claveDeIdempotencia("  abc-123 "))
    }

    @Test
    fun sinClaveOConUnaInvalidaLaColaCreaUnaNueva() {
        val nueva = OfflineHttpInterceptor.claveDeIdempotencia(null)
        assertTrue(nueva.isNotBlank())
        assertEquals(36, nueva.length)
        assertNotEquals(nueva, OfflineHttpInterceptor.claveDeIdempotencia(null))
        assertEquals(36, OfflineHttpInterceptor.claveDeIdempotencia("").length)
        assertEquals(36, OfflineHttpInterceptor.claveDeIdempotencia("   ").length)
        // El servidor rechaza claves de más de 120 caracteres: no se manda una así.
        assertEquals(36, OfflineHttpInterceptor.claveDeIdempotencia("x".repeat(121)).length)
        assertEquals("x".repeat(120), OfflineHttpInterceptor.claveDeIdempotencia("x".repeat(120)))
    }
}
