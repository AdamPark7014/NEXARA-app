package mx.nexara.mobile.nativeapp.llamadas

import org.junit.Assert.assertEquals
import org.junit.Test

/** Columnas del mosaico de la llamada de pie y acostada (teléfono horizontal, tableta, pantalla de sala). */
class MosaicoTest {
    @Test
    fun dePieUnaColumnaHastaDosYLuegoDos() {
        assertEquals(1, columnasMosaico(1, acostada = false, baja = false))
        assertEquals(1, columnasMosaico(2, acostada = false, baja = false))
        assertEquals(2, columnasMosaico(3, acostada = false, baja = false))
        assertEquals(2, columnasMosaico(6, acostada = false, baja = false))
    }

    @Test
    fun acostadaTodosEnUnaFilaHastaTres() {
        assertEquals(1, columnasMosaico(0, acostada = true, baja = true))
        assertEquals(2, columnasMosaico(2, acostada = true, baja = true))
        assertEquals(3, columnasMosaico(3, acostada = true, baja = false))
    }

    @Test
    fun acostadaConMasSeHacenDosFilas() {
        // Teléfono horizontal: 4 en una fila caben sin desplazar; en tableta van 2 × 2.
        assertEquals(4, columnasMosaico(4, acostada = true, baja = true))
        assertEquals(2, columnasMosaico(4, acostada = true, baja = false))
        assertEquals(3, columnasMosaico(6, acostada = true, baja = false))
        assertEquals(4, columnasMosaico(9, acostada = true, baja = false))
    }

    @Test
    fun tresDePieSonDosArribaYUnoAbajo() {
        // Como la web: la tercera persona va sola abajo, centrada y con el mismo ancho; las filas llenan el alto.
        assertEquals(listOf(2, 1), filasMosaico(3, columnasMosaico(3, acostada = false, baja = false)))
        assertEquals(listOf(1, 1), filasMosaico(2, columnasMosaico(2, acostada = false, baja = false)))
        assertEquals(listOf(2, 2, 1), filasMosaico(5, 2))
        assertEquals(listOf(3), filasMosaico(3, columnasMosaico(3, acostada = true, baja = true)))
        assertEquals(emptyList<Int>(), filasMosaico(0, 1))
    }

    @Test
    fun cuantosEnLaLlamadaComoLaWeb() {
        assertEquals("Solo tú por ahora", enLaLlamada(1))
        assertEquals("3 en la llamada", enLaLlamada(3))
    }
}
