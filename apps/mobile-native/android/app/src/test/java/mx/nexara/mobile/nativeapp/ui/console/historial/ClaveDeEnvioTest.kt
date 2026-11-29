package mx.nexara.mobile.nativeapp.ui.console.historial

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * La clave de la nota en curso: la misma para el mismo texto mientras no salga, nueva para otra
 * nota. Es lo que hace que repetir un envío no guarde dos veces la misma nota en el servidor.
 */
class ClaveDeEnvioTest {

    private var contador = 0
    private fun claves() = ClaveDeEnvio { "clave-${++contador}" }

    @Test
    fun elMismoTextoRepetidoLlevaLaMismaClave() {
        val c = claves()
        val primera = c.para("Llegan el lunes.")
        // Un error del servidor, otro toque en «Agregar»: la clave no cambia.
        assertEquals(primera, c.para("Llegan el lunes."))
        assertEquals(primera, c.para("Llegan el lunes."))
        assertEquals("Solo se pidió una clave nueva", 1, contador)
    }

    @Test
    fun unTextoDistintoEsOtraNotaYTieneClaveNueva() {
        val c = claves()
        val primera = c.para("Llegan el lunes.")
        val segunda = c.para("Llegan el martes.")
        assertNotEquals(primera, segunda)
        // Y la de antes ya no se recuerda: volver al texto viejo es otro intento con clave nueva.
        assertNotEquals(primera, c.para("Llegan el lunes."))
    }

    @Test
    fun cuandoLaNotaSalioLaSiguienteIgualEsOtraNota() {
        // Dos notas iguales escritas a propósito no son la misma: la clave se suelta al salir la primera.
        val c = claves()
        val primera = c.para("Listo")
        c.soltar()
        assertNotEquals(primera, c.para("Listo"))
    }

    @Test
    fun laClaveCabeEnLoQueAceptaElServidor() {
        // El servidor rechaza una Idempotency-Key de más de 120 caracteres.
        val real = ClaveDeEnvio().para("Hola")
        assertTrue(real, real.isNotBlank() && real.length <= 120)
        assertNotEquals("Una por nota, no la misma para todas", real, ClaveDeEnvio().para("Hola"))
    }
}
