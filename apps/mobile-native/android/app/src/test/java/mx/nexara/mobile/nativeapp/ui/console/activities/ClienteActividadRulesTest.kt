package mx.nexara.mobile.nativeapp.ui.console.activities

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClienteActividadRulesTest {
    private val r = ClienteActividadRules
    private val activo = ClienteActividadRules.Opcion("Colegio Montebello", servicioId = 8, padronId = 4)
    private val nuevo = ClienteActividadRules.Opcion("Bodega Norte", padronId = 9)
    private val final = ClienteActividadRules.Opcion("Aurora", finalId = 9)

    @Test
    fun `sale tambien el que falta activar, por nombre y sin repetir`() {
        assertEquals(listOf(final, nuevo, activo), r.ordenar(listOf(activo, nuevo, activo, final, ClienteActividadRules.Opcion(" ", padronId = 1))))
    }

    @Test
    fun `solo se activa el que no esta en operacion`() {
        assertTrue(nuevo.hayQueActivar)
        assertFalse(activo.hayQueActivar)
        assertFalse(final.hayQueActivar)
    }

    @Test
    fun `el mismo numero no confunde a un cliente final con uno del padron`() {
        assertEquals(final, r.elegida(listOf(nuevo, final), "f9", null))
        assertEquals(activo, r.elegida(listOf(nuevo, activo), null, 8))
        assertNull(r.elegida(listOf(nuevo, activo), null, null))
    }

    @Test
    fun `pide cliente salvo con proyecto, en un traslado o sin lista`() {
        assertEquals("Elige el cliente", r.falta(true, false, false, null, true))
        assertNull(r.falta(true, false, false, nuevo, true))
        assertNull(r.falta(true, true, false, null, true))
        assertNull(r.falta(true, false, true, null, true))
        assertNull(r.falta(true, false, false, null, false))
        assertNull(r.falta(false, false, false, null, true))
    }
}
