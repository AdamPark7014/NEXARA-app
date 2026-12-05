package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.api.CandidatoDelegacionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La lista de «Quién aprueba por ti»: pocas personas sin buscar y el correo solo cuando dos comparten nombre. */
class DelegacionesRulesTest {
    private fun p(id: Long, nombre: String?) = CandidatoDelegacionDto(id = id, nombre = nombre)

    @Test
    fun elFiltroBuscaPorNombreSinAcentosNiMayusculas() {
        val todas = listOf(p(1, "Andrea Salgado"), p(2, "Brenda López"), p(3, "Sofía Navarro"), p(4, null), p(5, "  "))
        assertEquals("sin consulta salen todos los que tienen nombre", listOf(1L, 2L, 3L), DelegacionesRules.filtrar(todas, "  ").map { it.id })
        assertEquals(listOf(3L), DelegacionesRules.filtrar(todas, "SOFIA").map { it.id })
        assertEquals(listOf(2L), DelegacionesRules.filtrar(todas, "lopez").map { it.id })
        assertTrue(DelegacionesRules.filtrar(todas, "zzz").isEmpty())
        assertFalse("nadie sin nombre", DelegacionesRules.filtrar(todas, null).any { it.id >= 4 })
    }

    @Test
    fun laHojaEsUnFormularioCortoNoUnDirectorio() {
        assertEquals(3, DelegacionesRules.PERSONAS_VISIBLES)
    }
}
