package mx.nexara.mobile.nativeapp.reuniones

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

class AdtsPartidorTest {
    @Test
    fun `un frame dura 64 milisegundos`() {
        assertEquals(64, AdtsPartidor.MS_POR_FRAME)
        assertEquals(640L, AdtsPartidor.duracionDe(10))
        assertEquals(0L, AdtsPartidor.duracionDe(0))
    }

    @Test
    fun `una cadena completa se aprovecha entera`() {
        val datos = AudioDePrueba.cadena(5)
        val e = AdtsPartidor.extraer(datos)
        assertEquals(5, e.frames)
        assertEquals(datos.size, e.usados)
        assertArrayEquals(datos, e.audio)
        assertEquals(320L, e.duracionMs)
    }

    @Test
    fun `un frame a medio escribir se queda esperando`() {
        val completos = AudioDePrueba.cadena(3)
        val medio = AudioDePrueba.frame(400).copyOf(150)
        val e = AdtsPartidor.extraer(completos + medio)
        assertEquals(3, e.frames)
        assertEquals(completos.size, e.usados)
        assertArrayEquals(completos, e.audio)
    }

    @Test
    fun `un encabezado cortado tampoco se pierde`() {
        val completos = AudioDePrueba.cadena(2)
        val e = AdtsPartidor.extraer(completos + byteArrayOf(0xFF.toByte(), 0xF1.toByte(), 0x60))
        assertEquals(2, e.frames)
        assertEquals(completos.size, e.usados)
    }

    @Test
    fun `la basura antes de un frame se salta y no entra al audio`() {
        val basura = byteArrayOf(0x00, 0x12, 0x34)
        val frame = AudioDePrueba.frame(300)
        val e = AdtsPartidor.extraer(basura + frame)
        assertEquals(1, e.frames)
        assertEquals(basura.size + frame.size, e.usados)
        assertArrayEquals(frame, e.audio)
    }

    @Test
    fun `leer desde la mitad del arreglo cuenta los usados desde ahi`() {
        val a = AudioDePrueba.frame(300)
        val b = AudioDePrueba.frame(350, relleno = 0x21)
        val e = AdtsPartidor.extraer(a + b, desde = a.size)
        assertEquals(1, e.frames)
        assertEquals(b.size, e.usados)
        assertArrayEquals(b, e.audio)
    }

    @Test
    fun `sin datos no hay frames`() {
        val e = AdtsPartidor.extraer(ByteArray(0))
        assertEquals(0, e.frames)
        assertEquals(0, e.usados)
        assertEquals(0, e.audio.size)
    }
}
