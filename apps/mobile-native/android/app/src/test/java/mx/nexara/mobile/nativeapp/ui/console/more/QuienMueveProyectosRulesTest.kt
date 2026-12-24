package mx.nexara.mobile.nativeapp.ui.console.more

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QuienMueveProyectosRulesTest {
    private val r = QuienMueveProyectosRules

    @Test
    fun `quien ve al cliente le abre su proyecto`() {
        assertTrue(r.abreNuevos(false, listOf("clients.view"), "administrativo"))
        assertTrue(r.abreNuevos(false, listOf("sales.view"), "coord_ventas"))
        assertTrue(r.abreNuevos(false, listOf("activities.manage"), "enc_soporte"))
        assertFalse(r.abreNuevos(false, listOf("clients.view"), "enc_soporte"))
        assertFalse(r.abreNuevos(false, emptyList(), "ing_campo"))
    }

    @Test
    fun `quien lo lleva lo cambia aunque no administre actividades`() {
        assertTrue(r.loCambia(false, emptyList(), true))
        assertFalse(r.loCambia(false, listOf("activities.manage"), false))
        assertTrue(r.loCambia(false, listOf("activities.manage"), null))
        assertFalse(r.loCambia(false, emptyList(), null))
    }
}
