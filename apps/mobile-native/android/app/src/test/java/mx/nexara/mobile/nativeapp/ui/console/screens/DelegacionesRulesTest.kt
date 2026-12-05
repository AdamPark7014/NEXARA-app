package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.api.ChatColleagueDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La lista de «Quién aprueba por ti»: pocas personas sin buscar y el correo solo cuando dos comparten nombre. */
class DelegacionesRulesTest {
    private fun p(id: Long, nombre: String) = ChatColleagueDto(id = id, nombre = nombre, email = "p$id@pruebas.test")

    @Test
    fun elCorreoSoloDesempataNombresRepetidos() {
        val todas = listOf(p(1, "Andrea Salgado"), p(2, "Brenda López"), p(3, "brenda lópez "))
        assertFalse(DelegacionesRules.nombreRepetido(todas[0], todas))
        assertTrue("mismo nombre, otra persona", DelegacionesRules.nombreRepetido(todas[1], todas))
        assertTrue("sin importar mayúsculas ni espacios", DelegacionesRules.nombreRepetido(todas[2], todas))
    }

    @Test
    fun laHojaEsUnFormularioCortoNoUnDirectorio() {
        assertEquals(3, DelegacionesRules.PERSONAS_VISIBLES)
    }
}
