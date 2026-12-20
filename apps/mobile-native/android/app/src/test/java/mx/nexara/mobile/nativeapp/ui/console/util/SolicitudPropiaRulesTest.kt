package mx.nexara.mobile.nativeapp.ui.console.util

import java.io.IOException
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules.Accion
import mx.nexara.mobile.nativeapp.ui.console.util.SolicitudPropiaRules.Tipo
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

/** Tanda 2 de «funciones que faltan» (20-12-2026): cancelar y corregir lo propio, con las mismas palabras en viático, gasto y vehículo. */
class SolicitudPropiaRulesTest {
    private fun http(codigo: Int, cuerpo: String) =
        HttpException(Response.error<Any>(codigo, cuerpo.toResponseBody("application/json".toMediaType())))

    @Test
    fun elMotivoEsOpcionalYNuncaViajaEnBlanco() {
        assertNull(SolicitudPropiaRules.motivoLimpio(null))
        assertNull(SolicitudPropiaRules.motivoLimpio(""))
        assertNull(SolicitudPropiaRules.motivoLimpio("   \n  "))
        assertEquals("Ya no lo necesito", SolicitudPropiaRules.motivoLimpio("  Ya no lo necesito  "))
    }

    @Test
    fun elMotivoLlevaTopeYNoQuedaConEspaciosAlFinal() {
        val largo = "a".repeat(SolicitudPropiaRules.MOTIVO_MAX - 1) + " " + "b".repeat(50)
        val limpio = SolicitudPropiaRules.motivoLimpio(largo)!!
        assertTrue(limpio.length <= SolicitudPropiaRules.MOTIVO_MAX)
        assertEquals(limpio.trim(), limpio)
    }

    @Test
    fun laConfirmacionConcuerdaEnGeneroConCadaTipo() {
        assertEquals("¿Cancelar este viático?", SolicitudPropiaRules.tituloConfirmar(Tipo.VIATICO))
        assertEquals("¿Cancelar este gasto?", SolicitudPropiaRules.tituloConfirmar(Tipo.GASTO))
        assertEquals("¿Cancelar esta solicitud de vehículo?", SolicitudPropiaRules.tituloConfirmar(Tipo.VEHICULO))
        assertTrue(SolicitudPropiaRules.textoConfirmar(Tipo.GASTO).contains("no se puede deshacer"))
    }

    @Test
    fun losAvisosDeExitoDicenQueQuedoYConcuerdan() {
        assertEquals("Viático cancelado", SolicitudPropiaRules.avisoCancelado(Tipo.VIATICO))
        assertEquals("Gasto cancelado", SolicitudPropiaRules.avisoCancelado(Tipo.GASTO))
        assertEquals("Solicitud de vehículo cancelada", SolicitudPropiaRules.avisoCancelado(Tipo.VEHICULO))
        assertEquals("Viático corregido", SolicitudPropiaRules.avisoCorregido(Tipo.VIATICO))
        assertEquals("Solicitud de vehículo corregida", SolicitudPropiaRules.avisoCorregido(Tipo.VEHICULO))
    }

    @Test
    fun siElServidorDiceElMotivoEsEseElQueSeEnseña() {
        val texto = "Este gasto ya no está pendiente: solo contabilidad puede cambiarlo."
        assertEquals(texto, SolicitudPropiaRules.mensajeDeEstado(400, texto, false, Accion.CORREGIR, Tipo.GASTO))
        val forbidden = "Solo quien pidió el gasto lo puede corregir o cancelar"
        assertEquals(forbidden, SolicitudPropiaRules.mensajeDeEstado(403, forbidden, false, Accion.CANCELAR, Tipo.GASTO))
    }

    @Test
    fun unNoGenericoSeCambiaPorAlgoQueDigaQueHacer() {
        val m400 = SolicitudPropiaRules.mensajeDeEstado(400, "Datos inválidos, revisa el formulario.", false, Accion.CANCELAR, Tipo.VIATICO)
        assertTrue(m400, m400.contains("alguien revisó este viático"))
        assertTrue(m400.contains("Actualiza"))
        val m403 = SolicitudPropiaRules.mensajeDeEstado(403, null, false, Accion.CORREGIR, Tipo.VEHICULO)
        assertEquals("Solo quien lo pidió puede corregir esta solicitud de vehículo.", m403)
        assertEquals("Este gasto ya no existe. Actualiza la pantalla.", SolicitudPropiaRules.mensajeDeEstado(404, null, false, Accion.CANCELAR, Tipo.GASTO))
        assertEquals("Esta solicitud de vehículo ya no existe. Actualiza la pantalla.", SolicitudPropiaRules.mensajeDeEstado(404, "Not Found", false, Accion.CANCELAR, Tipo.VEHICULO))
        assertTrue(SolicitudPropiaRules.mensajeDeEstado(409, null, false, Accion.CORREGIR, Tipo.GASTO).contains("Cambió"))
        assertEquals("No se pudo cancelar el viático.", SolicitudPropiaRules.mensajeDeEstado(422, null, false, Accion.CANCELAR, Tipo.VIATICO))
    }

    @Test
    fun sinSenalSeDiceQueHaceFaltaConexionNoQueFalloAlgo() {
        val m = SolicitudPropiaRules.mensajeDeEstado(null, null, true, Accion.CANCELAR, Tipo.VIATICO)
        assertEquals("Sin señal: para cancelar hace falta conexión. Inténtalo cuando vuelva.", m)
        assertEquals(m, SolicitudPropiaRules.mensajeDeError(IOException("timeout"), Accion.CANCELAR, Tipo.VIATICO))
        assertTrue(SolicitudPropiaRules.mensajeDeError(IOException(), Accion.CORREGIR, Tipo.GASTO).contains("corregir"))
    }

    @Test
    fun laExcepcionHttpSeLeeUnaVezYSeTraduce() {
        val e = http(400, """{"message":"Esta solicitud ya avanzó: no se puede cancelar."}""")
        assertEquals("Esta solicitud ya avanzó: no se puede cancelar.", SolicitudPropiaRules.mensajeDeError(e, Accion.CANCELAR, Tipo.VEHICULO))
        val prohibido = http(403, """{"message":"Solo quien pidió el gasto lo puede corregir o cancelar"}""")
        assertEquals("Solo quien pidió el gasto lo puede corregir o cancelar", SolicitudPropiaRules.mensajeDeError(prohibido, Accion.CORREGIR, Tipo.GASTO))
        val sinCuerpo = http(403, "")
        assertEquals("Solo quien lo pidió puede cancelar este viático.", SolicitudPropiaRules.mensajeDeError(sinCuerpo, Accion.CANCELAR, Tipo.VIATICO))
    }

    @Test
    fun otrasExcepcionesNoSeConfundenConUnNoDelServidor() {
        val m = SolicitudPropiaRules.mensajeDeError(IllegalStateException("x"), Accion.CANCELAR, Tipo.GASTO)
        assertFalse(m.contains("alguien revisó"))
    }
}
