package mx.nexara.mobile.nativeapp.reuniones

import java.io.File
import java.nio.file.Files
import kotlin.random.Random
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class CortadorPartesTest {
    private lateinit var carpeta: File

    @Before
    fun preparar() {
        carpeta = Files.createTempDirectory("cortador-test").toFile()
    }

    @After
    fun limpiar() {
        carpeta.deleteRecursively()
    }

    /** Los bytes de todas las partes que hay en disco, en orden de número. */
    private fun audioEnDisco(): ByteArray {
        val partes = ColaPartes.ordenar(carpeta.list()!!.toList())
        return partes.fold(ByteArray(0)) { acc, p -> acc + File(carpeta, p.nombreArchivo).readBytes() }
    }

    private fun alimentarEnTrozos(c: CortadorPartes, datos: ByteArray, semilla: Int = 7) {
        val azar = Random(semilla)
        var pos = 0
        while (pos < datos.size) {
            val n = minOf(azar.nextInt(1, 2_500), datos.size - pos)
            c.alimentar(datos.copyOfRange(pos, pos + n))
            pos += n
        }
    }

    @Test
    fun `cada veinte segundos se cierra una parte sin perder ni un byte`() {
        val frames = AudioDePrueba.frames(700) // 44.8 s
        val cerradas = mutableListOf<ColaPartes.Parte>()
        val c = CortadorPartes(carpeta, baseParte = 0, baseMs = 0, alCerrarParte = { cerradas += it })
        frames.forEach { c.alimentar(it) }
        // Dos partes de 313 frames (20.03 s) ya cerradas; el resto sigue abierto.
        assertEquals(2, cerradas.size)
        c.cerrar()
        assertEquals(3, cerradas.size)
        assertEquals(listOf(1, 2, 3), cerradas.map { it.numero })
        assertEquals(listOf(0L, 20_032L, 40_064L), cerradas.map { it.inicioMs })
        assertEquals(listOf(20_032L, 20_032L, 4_736L), cerradas.map { it.duracionMs })
        // Unidas, las partes son exactamente lo que habló el micrófono.
        assertArrayEquals(frames.fold(ByteArray(0)) { a, f -> a + f }, audioEnDisco())
        assertEquals(44_800L, c.audioMs)
        assertEquals(3, c.ultimaParte)
    }

    @Test
    fun `con trozos de cualquier tamano no se pierde audio y las partes son seguidas`() {
        val datos = AudioDePrueba.cadena(900)
        val cerradas = mutableListOf<ColaPartes.Parte>()
        val c = CortadorPartes(carpeta, baseParte = 0, baseMs = 0, alCerrarParte = { cerradas += it })
        alimentarEnTrozos(c, datos)
        c.cerrar()
        assertTrue(cerradas.size >= 3)
        assertEquals((1..cerradas.size).toList(), cerradas.map { it.numero })
        // Cada parte empieza donde acabó la anterior (sin huecos ni empalmes) y, salvo la última, dura al menos 20 s.
        cerradas.zipWithNext().forEach { (a, b) -> assertEquals(a.inicioMs + a.duracionMs, b.inicioMs) }
        cerradas.dropLast(1).forEach { assertTrue(it.duracionMs >= 20_000L) }
        assertEquals(900 * 64L, cerradas.sumOf { it.duracionMs })
        assertArrayEquals(datos, audioEnDisco())
    }

    @Test
    fun `una parte nunca queda cortada a media frame aunque llegue byte por byte`() {
        val datos = AudioDePrueba.cadena(25)
        val cerradas = mutableListOf<ColaPartes.Parte>()
        val c = CortadorPartes(carpeta, 0, 0, { cerradas += it }, parteMs = 640)
        datos.forEach { c.alimentar(byteArrayOf(it)) }
        c.cerrar()
        assertEquals(listOf(10L, 10L, 5L).map { it * 64 }, cerradas.map { it.duracionMs })
        cerradas.forEach { p ->
            val e = AdtsPartidor.extraer(File(carpeta, p.nombreArchivo).readBytes())
            assertEquals(p.duracionMs, e.duracionMs) // cada archivo se lee completo, sin sobrantes
        }
        assertArrayEquals(datos, audioEnDisco())
    }

    @Test
    fun `al retomar los numeros y el tiempo siguen despues de lo que ya habia`() {
        val cerradas = mutableListOf<ColaPartes.Parte>()
        val c = CortadorPartes(carpeta, baseParte = 5, baseMs = 100_000, alCerrarParte = { cerradas += it }, parteMs = 640)
        AudioDePrueba.frames(15).forEach { c.alimentar(it) }
        c.cerrar()
        assertEquals(listOf(6, 7), cerradas.map { it.numero })
        assertEquals(listOf(100_000L, 100_640L), cerradas.map { it.inicioMs })
        assertEquals(7, c.ultimaParte)
    }

    @Test
    fun `cerrar sin audio no inventa partes`() {
        val cerradas = mutableListOf<ColaPartes.Parte>()
        val c = CortadorPartes(carpeta, 0, 0, { cerradas += it })
        c.cerrar()
        c.alimentar(ByteArray(0))
        assertTrue(cerradas.isEmpty())
        assertTrue(carpeta.list()!!.isEmpty())
    }

    @Test
    fun `no quedan archivos temporales y una frase a medias se descarta al cerrar`() {
        val c = CortadorPartes(carpeta, 0, 0, { }, parteMs = 640)
        c.alimentar(AudioDePrueba.cadena(4) + AudioDePrueba.frame(400).copyOf(100))
        c.cerrar()
        assertEquals(1, carpeta.list()!!.size)
        assertFalse(carpeta.list()!!.any { it.endsWith(".tmp") })
        val e = AdtsPartidor.extraer(audioEnDisco())
        assertEquals(4, e.frames)
    }

    @Test
    fun `se rescata el audio de los archivos crudos de una grabacion que se corto`() {
        val uno = AudioDePrueba.cadena(50)
        val dos = AudioDePrueba.cadena(30)
        File(carpeta, "crudo-1000.aac").writeBytes(uno)
        File(carpeta, "crudo-2000.aac").writeBytes(dos + AudioDePrueba.frame(400).copyOf(90)) // el último, a medias
        assertEquals(2, CortadorPartes.crudosEn(carpeta).size)

        val partes = CortadorPartes.recuperar(carpeta, baseParte = 3, baseMs = 60_000)

        assertEquals(listOf(4, 5), partes.map { it.numero })
        assertEquals(listOf(60_000L, 60_000L + 50 * 64), partes.map { it.inicioMs })
        assertEquals(listOf(50 * 64L, 30 * 64L), partes.map { it.duracionMs })
        assertTrue(CortadorPartes.crudosEn(carpeta).isEmpty())
        assertArrayEquals(uno + dos, audioEnDisco())
    }

    @Test
    fun `sin crudos no hay nada que rescatar`() {
        assertTrue(CortadorPartes.recuperar(carpeta, 0, 0).isEmpty())
    }
}
