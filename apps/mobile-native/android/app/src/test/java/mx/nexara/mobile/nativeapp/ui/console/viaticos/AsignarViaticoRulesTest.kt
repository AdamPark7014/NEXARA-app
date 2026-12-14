package mx.nexara.mobile.nativeapp.ui.console.viaticos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AsignarViaticoRulesTest {
    @Test
    fun `pide persona, destino, importe y concepto`() {
        val op = DestinoElegido(DestinoGasto.OPERATIVO)
        assertTrue(AsignarViaticoRules.completo(1, op, 100, "Gasolina"))
        assertFalse(AsignarViaticoRules.completo(null, op, 100, "Gasolina"))
        assertFalse(AsignarViaticoRules.completo(1, null, 100, "Gasolina"))
        assertFalse(AsignarViaticoRules.completo(1, op, 0, "Gasolina"))
        assertFalse(AsignarViaticoRules.completo(1, op, 100, "   "))
    }

    @Test
    fun `busca sin importar mayusculas`() {
        val p = listOf(1L to "Carolina Juárez", 2L to "Iván Camargo")
        assertEquals(listOf(2L to "Iván Camargo"), AsignarViaticoRules.filtrarPersonas(p, " iván "))
        assertEquals(p, AsignarViaticoRules.filtrarPersonas(p, ""))
    }
}
