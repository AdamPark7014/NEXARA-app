package mx.nexara.mobile.nativeapp.reuniones

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ColaPartesTest {
    @Test
    fun `el nombre de una parte lleva todo y se lee de vuelta`() {
        val p = ColaPartes.Parte(numero = 7, inicioMs = 123_456, duracionMs = 20_032)
        assertEquals("parte-0007-i123456-d20032.aac", p.nombreArchivo)
        assertEquals("parte-7.aac", p.nombreSubida)
        assertEquals(p, ColaPartes.leer(p.nombreArchivo))
    }

    @Test
    fun `lo que no es una parte nuestra se ignora`() {
        assertNull(ColaPartes.leer("crudo-1.aac"))
        assertNull(ColaPartes.leer("parte-0001-i0-d10.aac.rechazada"))
        assertNull(ColaPartes.leer(".parte-0001-i0-d10.aac.tmp"))
        assertNull(ColaPartes.leer("parte-0000-i0-d10.aac"))
        assertNull(ColaPartes.leer("parte-1-i0-d10.aac"))
    }

    @Test
    fun `las partes salen en orden numerico y no en el del nombre`() {
        val nombres = listOf("parte-0010-i0-d1.aac", "parte-0002-i0-d1.aac", "otra.txt", "parte-0003-i0-d1.aac")
        assertEquals(listOf(2, 3, 10), ColaPartes.ordenar(nombres).map { it.numero })
    }

    @Test(expected = IllegalArgumentException::class)
    fun `no existe la parte cero`() {
        ColaPartes.Parte(0, 0, 0)
    }

    @Test
    fun `sin respuesta o con error del servidor se reintenta`() {
        listOf(null, 500, 502, 503, 408, 429, 401).forEach {
            assertEquals("status $it", ColaPartes.Veredicto.REINTENTAR, ColaPartes.veredicto(it))
        }
    }

    @Test
    fun `lo que el servidor rechaza de plano no se reintenta`() {
        listOf(400, 403, 404, 409, 413, 422).forEach {
            assertEquals("status $it", ColaPartes.Veredicto.DESCARTAR, ColaPartes.veredicto(it))
        }
    }

    @Test
    fun `la espera crece al doble y se detiene en 30 segundos`() {
        assertEquals(3_000L, ColaPartes.esperaTrasFallo(0))
        assertEquals(3_000L, ColaPartes.esperaTrasFallo(1))
        assertEquals(6_000L, ColaPartes.esperaTrasFallo(2))
        assertEquals(12_000L, ColaPartes.esperaTrasFallo(3))
        assertEquals(24_000L, ColaPartes.esperaTrasFallo(4))
        assertEquals(30_000L, ColaPartes.esperaTrasFallo(5))
        assertEquals(30_000L, ColaPartes.esperaTrasFallo(40))
    }

    @Test
    fun `al retomar se sigue despues de lo mas lejano entre servidor y telefono`() {
        val disco = listOf(ColaPartes.Parte(8, 140_000, 20_000), ColaPartes.Parte(9, 160_000, 5_000))
        assertEquals(ColaPartes.Base(9, 165_000), ColaPartes.base(servidorUltima = 7, servidorMs = 140_000, enDisco = disco))
        assertEquals(ColaPartes.Base(12, 240_000), ColaPartes.base(servidorUltima = 12, servidorMs = 240_000, enDisco = disco))
        assertEquals(ColaPartes.Base(0, 0), ColaPartes.base(servidorUltima = 0, servidorMs = 0, enDisco = emptyList()))
    }

    @Test
    fun `el texto de partes pendientes concuerda en numero`() {
        assertEquals("1 parte por subir", ColaPartes.textoPendientes(1))
        assertEquals("3 partes por subir", ColaPartes.textoPendientes(3))
    }
}
