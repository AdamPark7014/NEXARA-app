package mx.nexara.mobile.nativeapp.ui.console.historial

import com.squareup.moshi.JsonDataException
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response
import java.io.IOException
import java.net.SocketTimeoutException

/** Cada forma de fallar se convierte en lo que la persona necesita leer: sin «HTTP 404» ni nombres de clase. */
class HistorialFallosTest {

    private fun http(codigo: Int, cuerpo: String = ""): HttpException =
        HttpException(Response.error<Any>(codigo, cuerpo.toResponseBody("application/json".toMediaType())))

    @Test
    fun el401EsSesionVencida() {
        val f = HistorialFallos.clasificar(http(401))
        assertEquals(TipoFallo.SESION_VENCIDA, f.tipo)
        assertTrue(f.bloquea)
        assertEquals("Inicia sesión de nuevo para ver el historial.", HistorialFallos.mensaje(f))
    }

    @Test
    fun el404YEl403SonSinPermisoSinDistinguirLaCausa() {
        listOf(404, 403).forEach { codigo ->
            val f = HistorialFallos.clasificar(http(codigo))
            assertEquals(TipoFallo.SIN_PERMISO, f.tipo)
            assertTrue(f.bloquea)
        }
        val f = HistorialFallos.clasificar(http(404))
        assertEquals("No puedes ver este historial", HistorialFallos.titulo(f))
        assertEquals("El registro ya no existe o no tienes permiso para verlo.", HistorialFallos.mensaje(f))
    }

    @Test
    fun el429EsDemasiadasNotas() {
        val f = HistorialFallos.clasificar(http(429))
        assertEquals(TipoFallo.DEMASIADAS_NOTAS, f.tipo)
        assertFalse(f.bloquea)
        assertEquals("Mandaste muchas notas seguidas. Espera un minuto. Tu nota sigue aquí.", HistorialFallos.mensajeDeNota(f))
    }

    @Test
    fun losErroresDelServidorSePuedenReintentar() {
        listOf(500, 502, 503).forEach { codigo ->
            val f = HistorialFallos.clasificar(http(codigo))
            assertEquals(TipoFallo.SERVIDOR, f.tipo)
            assertFalse(f.bloquea)
        }
    }

    @Test
    fun el400LeeElMotivoQueEscribeLaApi() {
        val f = HistorialFallos.clasificar(http(400, """{"statusCode":400,"message":"Este registro no tiene historial"}"""))
        assertEquals(TipoFallo.OTRO, f.tipo)
        assertEquals("Este registro no tiene historial", HistorialFallos.mensaje(f))
    }

    @Test
    fun sinRedOSenalMalaEsSinConexion() {
        assertEquals(TipoFallo.SIN_CONEXION, HistorialFallos.clasificar(IOException("Unable to resolve host")).tipo)
        assertEquals(TipoFallo.SIN_CONEXION, HistorialFallos.clasificar(SocketTimeoutException("timeout")).tipo)
        val f = HistorialFallos.clasificar(IOException())
        assertEquals("Sin conexión", HistorialFallos.titulo(f))
        assertFalse(f.bloquea)
    }

    @Test
    fun unaRespuestaIlegibleEsDeFormatoYNoDeRed() {
        val f = HistorialFallos.clasificar(JsonDataException("Expected a long"))
        assertEquals(TipoFallo.FORMATO, f.tipo)
        assertEquals("No se pudo leer el historial. Actualiza la app e intenta de nuevo.", HistorialFallos.mensaje(f))
    }

    @Test
    fun cualquierOtraCosaTieneUnMensajeSencillo() {
        val f = HistorialFallos.clasificar(IllegalStateException("raro"))
        assertEquals(TipoFallo.OTRO, f.tipo)
        assertTrue(HistorialFallos.mensaje(f).isNotBlank())
    }

    @Test
    fun elAvisoConDatosDiceQueLoViejoSigueAhi() {
        assertEquals(
            "Sin conexión. Lo que ya habías visto sigue aquí.",
            HistorialFallos.avisoConDatos(FalloHistorial(TipoFallo.SIN_CONEXION)),
        )
        assertEquals(
            "Lo que ya habías visto sigue aquí.",
            HistorialFallos.avisoConDatos(FalloHistorial(TipoFallo.OTRO)),
        )
    }

    @Test
    fun cadaMensajeDeNotaDiceQueElTextoSigueAqui() {
        listOf(
            FalloHistorial(TipoFallo.SIN_CONEXION),
            FalloHistorial(TipoFallo.SESION_VENCIDA),
            FalloHistorial(TipoFallo.DEMASIADAS_NOTAS),
            FalloHistorial(TipoFallo.SERVIDOR),
            FalloHistorial(TipoFallo.FORMATO),
            FalloHistorial(TipoFallo.OTRO),
            FalloHistorial(TipoFallo.OTRO, "El texto tiene palabras no permitidas."),
        ).forEach { f ->
            assertTrue("${f.tipo}: ${HistorialFallos.mensajeDeNota(f)}", HistorialFallos.mensajeDeNota(f).endsWith("Tu nota sigue aquí."))
        }
        // Sin permiso no hay nota que guardar para después: se dice y ya.
        assertEquals(
            "No puedes agregar notas en este registro.",
            HistorialFallos.mensajeDeNota(FalloHistorial(TipoFallo.SIN_PERMISO)),
        )
    }

    @Test
    fun ningunMensajeEnseniaCodigosTecnicos() {
        val todos = TipoFallo.entries.map { FalloHistorial(it) }
        todos.forEach { f ->
            val textos = listOf(HistorialFallos.titulo(f), HistorialFallos.mensaje(f), HistorialFallos.avisoConDatos(f), HistorialFallos.mensajeDeNota(f))
            textos.forEach { t ->
                assertFalse(t, t.contains("HTTP", ignoreCase = true))
                assertFalse(t, t.contains("Exception", ignoreCase = true))
                assertFalse(t, t.contains("null"))
            }
        }
    }
}
