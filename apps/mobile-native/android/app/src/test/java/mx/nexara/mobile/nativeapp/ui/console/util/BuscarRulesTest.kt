package mx.nexara.mobile.nativeapp.ui.console.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** El buscador de las listas (Actividades, Viáticos, Vehículos, Aprobaciones): sin acentos ni mayúsculas y con todas las palabras. */
class BuscarRulesTest {
    @Test
    fun ignoraAcentosYMayusculas() {
        assertEquals("camion perez", BuscarRules.normalizar("CAMIÓN Pérez"))
        assertTrue(BuscarRules.coincide("camion", listOf("Camión de carga")))
        assertTrue(BuscarRules.coincide("PEREZ", listOf("Juan Pérez")))
    }

    @Test
    fun conVariasPalabrasTodasDebenEstarAunqueSeanDeCamposDistintos() {
        val campos = listOf("Ana Pérez", "Bomba de agua", null)
        assertTrue(BuscarRules.coincide("ana bomba", campos))
        assertTrue(BuscarRules.coincide("  bomba   ana ", campos))
        assertFalse(BuscarRules.coincide("ana tubería", campos))
    }

    @Test
    fun sinConsultaTodoCoincideYLaListaNoSeCopia() {
        val lista = listOf("a", "b")
        assertTrue(BuscarRules.coincide("   ", listOf("x")))
        assertSame(lista, BuscarRules.filtrar(lista, "", { listOf(it) }))
        assertSame(lista, BuscarRules.filtrar(lista, "  ", { listOf(it) }))
    }

    @Test
    fun filtraPorLosCamposQueSeLeDan() {
        val lista = listOf("Hilux PUE-123", "Nissan NP300 PUE-456", "Ranger TLX-9")
        assertEquals(listOf("Hilux PUE-123", "Nissan NP300 PUE-456"), BuscarRules.filtrar(lista, "pue", { listOf(it) }))
        assertEquals(listOf("Ranger TLX-9"), BuscarRules.filtrar(lista, "tlx 9", { listOf(it) }))
        assertTrue(BuscarRules.filtrar(lista, "zzz", { listOf(it) }).isEmpty())
    }

    @Test
    fun elVacioDiceQueSeBusco() {
        assertEquals("Nada coincide con «ana»", BuscarRules.sinResultados("  ana "))
    }
}
