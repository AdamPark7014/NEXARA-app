package mx.nexara.mobile.nativeapp.ui.console.historial

import mx.nexara.mobile.nativeapp.data.api.ExpedienteEntradaDto
import mx.nexara.mobile.nativeapp.data.console.ExpedienteRepository
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

/**
 * Qué se hace con lo que contesta la red al mandar una nota: la entrada creada, la nota guardada
 * en la cola del teléfono (202) o un error de la API que se convierte en palabras.
 */
class HistorialEnvioTest {

    private val json = "application/json".toMediaType()

    private fun creada(id: Long? = 1001L) = ExpedienteEntradaDto(id = id, clase = "comentario", titulo = "comentó", nota = "Hola")

    private fun error(codigo: Int, cuerpo: String = ""): Response<ExpedienteEntradaDto> =
        Response.error(codigo, cuerpo.toResponseBody(json))

    /** Una respuesta con su código y una cabecera, como la arma la cola sin conexión. */
    private fun conCabecera(codigo: Int, cuerpo: ExpedienteEntradaDto?, cabecera: String, valor: String): Response<ExpedienteEntradaDto> {
        val cruda = okhttp3.Response.Builder()
            .request(okhttp3.Request.Builder().url("https://api.nexara.test/api/expediente/Activity/12/notas").build())
            .protocol(okhttp3.Protocol.HTTP_1_1)
            .code(codigo)
            .message("prueba")
            .header(cabecera, valor)
            .build()
        return Response.success(cuerpo, cruda)
    }

    private fun fallo(respuesta: Response<ExpedienteEntradaDto>): FalloHistorial {
        try {
            ExpedienteRepository.interpretar(respuesta)
        } catch (e: HttpException) {
            return HistorialFallos.clasificar(e)
        }
        fail("Debió fallar con ${respuesta.code()}")
        throw AssertionError()
    }

    @Test
    fun conSenalLaNotaQuedaCreadaConSuEntrada() {
        val r = ExpedienteRepository.interpretar(Response.success(201, creada()))
        assertFalse(r.encolada)
        assertEquals(1001L, r.entrada?.id)
    }

    @Test
    fun sinSenalLaColaContestaUn202YLaNotaQuedaGuardada() {
        // Lo que contesta `OfflineHttpInterceptor`: 202, `{"queued":true}` y su cabecera.
        val cola = conCabecera(202, ExpedienteEntradaDto(), "X-Nexara-Offline", "queued")
        val r = ExpedienteRepository.interpretar(cola)
        assertTrue(r.encolada)
        assertNull(r.entrada)
    }

    @Test
    fun laCabeceraDeLaColaSeLeeSinImportarMayusculas() {
        val cola = conCabecera(202, ExpedienteEntradaDto(), "x-nexara-offline", "QUEUED")
        assertTrue(ExpedienteRepository.interpretar(cola).encolada)
    }

    @Test
    fun unaRespuestaDeLaCacheNoEsUnaNotaEncolada() {
        // «cache» solo sale en lecturas; aun así, si llegara en un POST no se daría por guardada.
        val deCache = conCabecera(200, creada(), "X-Nexara-Offline", "cache")
        assertFalse(ExpedienteRepository.interpretar(deCache).encolada)
    }

    @Test
    fun siLaApiNoDevuelveCuerpoNoSeRompeYSePideLaLista() {
        val r = ExpedienteRepository.interpretar(Response.success(201, null as ExpedienteEntradaDto?))
        assertFalse(r.encolada)
        assertNull(r.entrada)
    }

    // ── Los errores siguen siendo los de siempre ───────────────────────────

    @Test
    fun conSesionVencidaSeDiceQueSeInicieSesion() {
        val f = fallo(error(401))
        assertEquals(TipoFallo.SESION_VENCIDA, f.tipo)
        assertTrue(HistorialFallos.mensajeDeNota(f).startsWith("Tu sesión venció."))
    }

    @Test
    fun conPermisoNegadoNoSeGuardaParaDespues() {
        listOf(403, 404).forEach { codigo ->
            val f = fallo(error(codigo))
            assertEquals(TipoFallo.SIN_PERMISO, f.tipo)
            assertEquals("No puedes agregar notas en este registro.", HistorialFallos.mensajeDeNota(f))
        }
    }

    @Test
    fun conDemasiadasNotasSeDiceQueSeEspere() {
        assertEquals(TipoFallo.DEMASIADAS_NOTAS, fallo(error(429)).tipo)
    }

    @Test
    fun conUnaNotaInvalidaSeLeeElMotivoQueEscribeLaApi() {
        val f = fallo(error(400, """{"statusCode":400,"message":"La nota debe tener de 1 a 500 caracteres."}"""))
        assertEquals(TipoFallo.OTRO, f.tipo)
        assertNotNull(f.detalle)
        assertEquals("La nota debe tener de 1 a 500 caracteres. Tu nota sigue aquí.", HistorialFallos.mensajeDeNota(f))
    }

    @Test
    fun unErrorDelServidorNoSeTomaPorNotaGuardada() {
        val f = fallo(error(503))
        assertEquals(TipoFallo.SERVIDOR, f.tipo)
    }
}
