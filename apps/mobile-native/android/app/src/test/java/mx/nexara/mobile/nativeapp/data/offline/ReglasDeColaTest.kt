package mx.nexara.mobile.nativeapp.data.offline

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lo hecho sin señal no se borra solo ni sale dos veces. Gemelo de `ReglasDeColaTests.swift`. */
class ReglasDeColaTest {
    private val definitivos = setOf(400, 403, 404, 409, 410, 422)

    private fun veredicto(estado: Int, r: Renovacion = Renovacion.NO_HIZO_FALTA) = ReglasDeCola.veredicto(estado, r, definitivos)

    @Test
    fun cadaRespuestaTieneSuDestino() {
        listOf(200, 201, 202, 204).forEach { assertEquals(Veredicto.ENVIADA, veredicto(it)) }
        definitivos.forEach { assertEquals(Veredicto.RECHAZADA, veredicto(it)) }
        listOf(408, 425, 429, 500, 502, 503, 504).forEach { assertEquals(Veredicto.REINTENTAR, veredicto(it)) }
        assertEquals(Veredicto.REINTENTAR, veredicto(401, Renovacion.FALLIDA))
        assertEquals(Veredicto.DETENER, veredicto(401, Renovacion.REVOCADA))
        assertEquals(Veredicto.RECHAZADA, veredicto(401, Renovacion.RENOVADA))
    }

    @Test
    fun laEsperaCreceHastaCincoMinutosYNuncaSeRinde() {
        assertEquals(0L, ReglasDeCola.esperaMs(0))
        assertEquals(2_000L, ReglasDeCola.esperaMs(1))
        assertEquals(300_000L, ReglasDeCola.esperaMs(9))
        assertEquals(300_000L, ReglasDeCola.esperaMs(500))
        val m = QueuedMutation(id = "a", method = "POST", url = "x", attempts = 1, lastAttemptAt = 10_000)
        assertFalse(ReglasDeCola.leToca(m, 11_000))
        assertTrue(ReglasDeCola.leToca(m, 12_000))
        assertTrue(ReglasDeCola.leToca(m.copy(lastAttemptAt = null), 0))
    }

    @Test
    fun loDeUnaMismaActividadVaEnOrden() {
        assertEquals("me/activities/12", ReglasDeCola.asunto("https://x.mx/api/me/activities/12/evidence/entry?a=1"))
        assertEquals("me/activities/12", ReglasDeCola.asunto("https://x.mx/api/me/activities/12/evidence/exit"))
        assertNotEquals(ReglasDeCola.asunto("https://x.mx/api/me/activities/12/a"), ReglasDeCola.asunto("https://x.mx/api/me/activities/13/a"))
        assertEquals("attendance", ReglasDeCola.asunto("https://x.mx/api/attendance/salida"))
    }

    @Test
    fun elMotivoUsaLasPalabrasDelServidor() {
        assertEquals("Ya se decidió.", ReglasDeCola.motivo(409, """{"statusCode":409,"message":"Ya se decidió."}"""))
        assertEquals("Falta el \"motivo\"", ReglasDeCola.motivo(400, """{"message":["Falta el \"motivo\"","otro"]}"""))
        assertEquals("Lo que cambiaste ya no existe.", ReglasDeCola.motivo(404, """{"message":"Cannot POST /api/x"}"""))
        assertEquals("Ya no tienes permiso para hacer este cambio.", ReglasDeCola.motivo(403, "<html>"))
        assertEquals("El servidor no aceptó este cambio.", ReglasDeCola.motivo(422, null))
    }

    @Test
    fun soloLasNotasAvisanPorSuCuenta() {
        assertTrue(ReglasDeCola.avisaPorSuCuenta("https://x.mx/api/expediente/Activity/12/notas"))
        assertFalse(ReglasDeCola.avisaPorSuCuenta("https://x.mx/api/me/activities/12/evidence"))
    }

    // ── La clave desde el primer envío ─────────────────────────────────────

    private var t = 0L
    private var n = 0
    private val claves = ClavesDeEnvio(ahora = { t }, nueva = { "envio-${++n}" })

    @Test
    fun elMismoEnvioRepetidoTrasUnCorteLlevaLaMismaClave() {
        val a = claves.para("viatico-120")
        assertEquals(a, claves.para("viatico-120"))
        assertNotEquals(a, claves.para("viatico-350"))
        // Un 502 deja la duda de si llegó: la clave se conserva.
        claves.contesto("viatico-120", 502)
        assertEquals(a, claves.para("viatico-120"))
    }

    @Test
    fun conRespuestaElSiguienteEnvioIgualEsOtro() {
        val a = claves.para("x")
        claves.contesto("x", 201)
        val b = claves.para("x")
        assertNotEquals(a, b)
        claves.contesto("x", 400)
        assertNotEquals(b, claves.para("x"))
    }

    @Test
    fun pasadoUnRatoRepetirEsOtraDecision() {
        val a = claves.para("x")
        t += ClavesDeEnvio.VIDA_MS
        assertNotEquals(a, claves.para("x"))
    }

    @Test
    fun unViaticoConFotoRepetidoLlevaLaMismaClave() {
        fun pase(numero: String) = "Bearer x." + okio.ByteString.Companion.run { """{"sub":7,"jti":"$numero"}""".encodeUtf8() }.base64Url() + ".y"
        fun viatico(monto: String, foto: String, pase: String) = okhttp3.Request.Builder().url("https://x.mx/api/viatics").header("Authorization", pase)
            .post(
                okhttp3.MultipartBody.Builder().setType(okhttp3.MultipartBody.FORM).addFormDataPart("montoSolicitado", monto)
                    .addFormDataPart("ticketEvidencia", "ticket.jpg", okhttp3.RequestBody.Companion.run { foto.toRequestBody() }).build(),
            ).build()
        val a = ClavesDeEnvio.huella(viatico("120", "foto", pase("1")))
        // El separador del formulario es otro en cada intento, y la sesión pudo renovarse en medio.
        assertEquals(a, ClavesDeEnvio.huella(viatico("120", "foto", pase("2"))))
        assertNotEquals(a, ClavesDeEnvio.huella(viatico("350", "foto", pase("1"))))
        assertNotEquals(a, ClavesDeEnvio.huella(viatico("120", "otra", pase("1"))))
    }

    @Test
    fun niLecturasNiSesionNiUbicacionLlevanClave() {
        assertTrue(ClavesDeEnvio.lleva("post", "/api/viatics", "application/json; charset=UTF-8"))
        assertTrue(ClavesDeEnvio.lleva("DELETE", "/api/viatics/3", null))
        assertFalse(ClavesDeEnvio.lleva("GET", "/api/viatics", null))
        assertTrue(ClavesDeEnvio.lleva("POST", "/api/expenses", "multipart/form-data; boundary=x"))
        assertFalse(ClavesDeEnvio.lleva("POST", "/api/ai/voz/transcribir", "multipart/form-data; boundary=x"))
        assertFalse(ClavesDeEnvio.lleva("POST", "/api/auth/login", "application/json"))
        assertFalse(ClavesDeEnvio.lleva("POST", "/api/gps/position", "application/json"))
        assertNotEquals(ClavesDeEnvio.huella("POST", "u", "a".toByteArray()), ClavesDeEnvio.huella("PUT", "u", "a".toByteArray()))
    }
}
