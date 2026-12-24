package mx.nexara.mobile.nativeapp.llamadas

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** La mezcla del audio de la llamada para su minuta: tu voz y la de los demás en una sola pista, en su momento. */
class MezcladorLlamadaTest {
    private val hz = 16_000

    private fun tono(valor: Int, ms: Int, a: Int = hz) = ShortArray(a * ms / 1000) { valor.toShort() }

    @Test
    fun sumaLasVocesQueHablanAlMismoTiempo() {
        val m = MezcladorLlamada(inicioMs = 0)
        m.agregar("yo", tono(1000, 10), hz, ahoraMs = 10)
        m.agregar("p7", tono(500, 10), hz, ahoraMs = 10)
        assertArrayEquals(tono(1500, 10), m.cortar(10))
    }

    @Test
    fun siLaSumaSePasaSeQuedaEnElTope() {
        val m = MezcladorLlamada(inicioMs = 0)
        m.agregar("yo", tono(30_000, 10), hz, 10)
        m.agregar("p7", tono(30_000, 10), hz, 10)
        assertEquals(Short.MAX_VALUE, m.cortar(10).first())
    }

    @Test
    fun quienSeCallaDejaSilencioYLoSiguienteCaeEnSuMomento() {
        val m = MezcladorLlamada(inicioMs = 0)
        m.agregar("yo", tono(1000, 10), hz, 10)
        m.agregar("yo", tono(1000, 10), hz, 1_000)
        val audio = m.cortar(1_000)
        assertEquals(hz, audio.size)
        assertEquals(1000, audio[0].toInt())
        assertEquals(0, audio[hz / 2].toInt())
        assertEquals(1000, audio[hz - 1].toInt())
    }

    @Test
    fun losTrozosQueLleganConPocoRetrasoQuedanPegadosSinHuecos() {
        val m = MezcladorLlamada(inicioMs = 0)
        // Trozos de 10 ms que el sistema entrega a destiempo (0 a 30 ms de más).
        listOf(10L, 25L, 60L, 45L, 50L).forEach { m.agregar("yo", tono(700, 10), hz, it) }
        val audio = m.cortar(100)
        assertTrue(audio.take(hz * 50 / 1000).all { it.toInt() == 700 })
    }

    @Test
    fun cadaCorteEmpiezaDondeTerminoElAnterior() {
        val m = MezcladorLlamada(inicioMs = 5_000)
        m.agregar("yo", tono(100, 20), hz, 5_020)
        assertEquals(hz * 20 / 1000, m.cortar(5_020).size)
        m.agregar("yo", tono(200, 20), hz, 5_040)
        assertArrayEquals(tono(200, 20), m.cortar(5_040))
        assertEquals(0, m.cortar(5_040).size)
    }

    @Test
    fun pasaElAudioDelTelefonoA16kSinCambiarSuDuracion() {
        val m = MezcladorLlamada(inicioMs = 0)
        m.agregar("yo", tono(900, 10, a = 48_000), 48_000, 10)
        m.agregar("p7", tono(100, 10, a = 44_100), 44_100, 10)
        assertArrayEquals(tono(1000, 10), m.cortar(10))
    }

    @Test
    fun deEstereoAUnaPista() {
        val bytes = java.nio.ByteBuffer.allocate(8).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        listOf(100, 300, -200, -400).forEach { bytes.putShort(it.toShort()) }
        bytes.flip()
        assertArrayEquals(shortArrayOf(200, -300), MezcladorLlamada.aUnaPista(bytes, canales = 2))
    }
}
