package mx.nexara.mobile.nativeapp.ui.console.historial

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/**
 * Qué se hace antes de mandar una nota cuando un envío anterior se cortó sin saber si llegó.
 * Es la defensa contra la nota duplicada: no depende de que el servidor atienda la
 * `Idempotency-Key`, que hoy no lo hace.
 */
class HistorialRevisionEnvioTest {

    private val inicio = Instant.parse("2026-11-28T16:00:00Z")

    private fun comentario(nota: String, autorId: Long = 5L, at: String = "2026-11-28T16:00:20Z") = EntradaHistorial(
        id = 1L,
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

    private fun historial(vararg entradas: EntradaHistorial) =
        Historial(tipo = "Activity", registroId = 12L, puedeComentar = true, entradas = entradas.toList())

    @Test
    fun sinDudaSeManda() {
        assertEquals(
            RevisionEnvio.Mandar,
            HistorialRules.revisarAntesDeEnviar(null, null, "Llegan el lunes.", autorId = 5L),
        )
        // Sin duda no importa ni el historial: ni siquiera se lee.
        assertEquals(
            RevisionEnvio.Mandar,
            HistorialRules.revisarAntesDeEnviar(null, historial(comentario("Llegan el lunes.")), "Llegan el lunes.", autorId = 5L),
        )
    }

    @Test
    fun siLaNotaYaEstaNoSeMandaOtra() {
        val h = historial(comentario("Llegan el lunes."))
        val r = HistorialRules.revisarAntesDeEnviar(inicio, h, "Llegan el lunes.", autorId = 5L)
        assertTrue(r is RevisionEnvio.YaEsta)
        assertSame(h, (r as RevisionEnvio.YaEsta).historial)
    }

    @Test
    fun siNoEstaSeMandaConLaMismaClave() {
        val h = historial(comentario("Otra cosa."))
        assertEquals(RevisionEnvio.Mandar, HistorialRules.revisarAntesDeEnviar(inicio, h, "Llegan el lunes.", autorId = 5L))
        // Es del mismo texto pero de otra persona: no cuenta como la mía.
        val deOtro = historial(comentario("Llegan el lunes.", autorId = 9L))
        assertEquals(RevisionEnvio.Mandar, HistorialRules.revisarAntesDeEnviar(inicio, deOtro, "Llegan el lunes.", autorId = 5L))
        // Y una vieja, de mucho antes del envío, tampoco.
        val vieja = historial(comentario("Llegan el lunes.", at = "2026-11-28T10:00:00Z"))
        assertEquals(RevisionEnvio.Mandar, HistorialRules.revisarAntesDeEnviar(inicio, vieja, "Llegan el lunes.", autorId = 5L))
    }

    @Test
    fun siNoSePuedeLeerElHistorialNoSeMandaNiSeGuardaParaDespues() {
        // Un envío anterior pudo llegar y no hay forma de comprobarlo (otra vez sin señal): repetir
        // a ciegas, o dejarlo en la cola del teléfono, crearía una segunda nota igual.
        assertEquals(
            RevisionEnvio.NoSePudoVerificar,
            HistorialRules.revisarAntesDeEnviar(inicio, null, "Llegan el lunes.", autorId = 5L),
        )
    }

    @Test
    fun sinSaberQuienSoyTampocoSePuedeAsegurarNada() {
        val h = historial(comentario("Llegan el lunes."))
        assertEquals(
            RevisionEnvio.NoSePudoVerificar,
            HistorialRules.revisarAntesDeEnviar(inicio, h, "Llegan el lunes.", autorId = null),
        )
    }

    @Test
    fun elMensajeDeLaNotaQueSeQuedaEsElDeSinConexion() {
        // Lo que la pantalla enseña cuando no se pudo verificar: el texto sigue en el campo.
        val texto = HistorialFallos.mensajeDeNota(FalloHistorial(TipoFallo.SIN_CONEXION))
        assertEquals("No se pudo confirmar el envío: no hay conexión o la señal es débil. Tu nota sigue aquí.", texto)
    }
}
