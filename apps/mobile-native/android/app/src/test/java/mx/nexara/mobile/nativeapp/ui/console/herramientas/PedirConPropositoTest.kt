package mx.nexara.mobile.nativeapp.ui.console.herramientas

import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGasto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Reestructura 10.5: no se pide una herramienta sin decir para qué es (mismos textos que la web). */
class PedirConPropositoTest {

    @Test
    fun `sin destino pide elegir para que es`() {
        assertEquals(
            "Elige para qué es: proyecto, servicio u operativo.",
            HerramientasRules.faltaProposito(null, null, null),
        )
    }

    @Test
    fun `proyecto y servicio piden su liga`() {
        assertEquals("Elige el proyecto.", HerramientasRules.faltaProposito(DestinoGasto.PROYECTO, null, 4L))
        assertEquals("Elige el cliente de servicio.", HerramientasRules.faltaProposito(DestinoGasto.SERVICIO, 9L, null))
        assertNull(HerramientasRules.faltaProposito(DestinoGasto.PROYECTO, 9L, null))
        assertNull(HerramientasRules.faltaProposito(DestinoGasto.SERVICIO, null, 4L))
    }

    @Test
    fun `operativo no lleva liga`() {
        assertNull(HerramientasRules.faltaProposito(DestinoGasto.OPERATIVO, null, null))
    }
}
