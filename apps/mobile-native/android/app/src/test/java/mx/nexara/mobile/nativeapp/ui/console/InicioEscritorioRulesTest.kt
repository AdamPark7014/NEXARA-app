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
    fun sinCuadrosGrandesTuDiaVaALoAncho() {
        assertTrue(r.diaVaAncho(areas = 0, ejecuta = false)) // viáticos, RH
        assertTrue(r.diaVaAncho(areas = 2, ejecuta = true))
        assertFalse(r.diaVaAncho(areas = 4, ejecuta = false)) // dirección
    }

    @Test
    fun tituloConElPrimerNombre() {
        assertEquals("Buenos días, Christian", r.titulo(9, "Christian  Pérez López"))
        assertEquals("Buenos días", r.titulo(9, null))
        assertEquals("Buenos días", r.titulo(9, "   "))
    }

    @Test
    fun columnasSinMosaicoHuerfano() {
        // 1000 dp: caben 7; en una tableta de 1232, 8.
        assertEquals(7, r.columnas(12, 1000))
        assertEquals(8, r.columnas(19, 1232))
        // 15 mosaicos en 7 dejarían uno solo abajo: 6.
        assertEquals(6, r.columnas(15, 1000))
        // Angosto: mínimo 3.
        assertEquals(3, r.columnas(10, 300))
        // Pocos mosaicos: no más columnas que mosaicos.
        assertEquals(2, r.columnas(2, 1000))
    }

    @Test
    fun cuatroAreasEnFilaSoloSiHayAncho() {
        assertEquals(4, r.areasPorFila(4, 1232))
        // Adam: «los 4 grandes en una sola fila»; con la tableta parada (768 a 834) también.
        assertEquals(4, r.areasPorFila(4, 720))
        assertEquals(2, r.areasPorFila(4, 600))
        assertEquals(3, r.areasPorFila(3, 720))
        assertEquals(1, r.areasPorFila(3, 500))
    }

    @Test
    fun elOrbeAbreNexiSoloSinMensajesPendientes() {
        assertTrue(r.abreNexi(asistentePrivado = true, sinLeer = 0))
        assertFalse(r.abreNexi(asistentePrivado = true, sinLeer = 2))
        assertFalse(r.abreNexi(asistentePrivado = false, sinLeer = 0))
    }

    @Test
    fun fechaEnEspanol() {
        assertEquals("Miércoles, 16 de diciembre", r.fecha(LocalDate.of(2026, 12, 16)))
    }
}
