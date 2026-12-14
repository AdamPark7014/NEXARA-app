package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GasolinaPrestamoRulesTest {
    @Test
    fun `el prestamo pide la foto del ticket o de la bomba`() {
        assertEquals("Sube la foto del ticket o, si no hay, la de la bomba", GasolinaRules.faltaFotoDelPrestamo(pideFoto = true, hayFoto = false))
        assertNull(GasolinaRules.faltaFotoDelPrestamo(pideFoto = true, hayFoto = true))
        assertNull(GasolinaRules.faltaFotoDelPrestamo(pideFoto = false, hayFoto = false))
        assertEquals("BOMBA", GasolinaRules.evidencia(true))
        assertEquals("TICKET", GasolinaRules.evidencia(false))
    }
}
