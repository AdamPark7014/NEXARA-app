package mx.nexara.mobile.nativeapp.ui.console

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Inicio de tableta y pantalla grande: mismas reglas que `apps/web/lib/inicio-cuadros.ts`. */
class InicioEscritorioRulesTest {
    private val r = InicioEscritorioRules

    @Test
    fun saludoPorHoraComoLaWeb() {
        assertEquals("Buenas noches", r.saludo(4))
        assertEquals("Buenos días", r.saludo(5))
        assertEquals("Buenos días", r.saludo(11))
        assertEquals("Buenas tardes", r.saludo(12))
        assertEquals("Buenas tardes", r.saludo(18))
        assertEquals("Buenas noches", r.saludo(19))
    }

    @Test
    fun tituloConElPrimerNombre() {
        assertEquals("Buenos días, Christian", r.titulo(9, "Christian  Pérez López"))
        assertEquals("Buenos días", r.titulo(9, null))
        assertEquals("Buenos días", r.titulo(9, "   "))
    }

    @Test
    fun columnasSinMosaicoHuerfano() {
        // 1000 dp: caben 6.
        assertEquals(6, r.columnas(12, 1000))
        // 13 mosaicos en 6 dejarían uno solo abajo: 5.
        assertEquals(5, r.columnas(13, 1000))
        // Angosto: mínimo 3.
        assertEquals(3, r.columnas(10, 300))
        // Pocos mosaicos: no más columnas que mosaicos.
        assertEquals(2, r.columnas(2, 1000))
    }

    @Test
    fun burbujaSoloSiSobraMargen() {
        assertTrue(r.burbujaFlotante(1280, 1000))
        assertFalse(r.burbujaFlotante(1100, 1000))
    }

    @Test
    fun fechaEnEspanol() {
        assertEquals("Miércoles, 16 de diciembre", r.fecha(LocalDate.of(2026, 12, 16)))
    }
}
