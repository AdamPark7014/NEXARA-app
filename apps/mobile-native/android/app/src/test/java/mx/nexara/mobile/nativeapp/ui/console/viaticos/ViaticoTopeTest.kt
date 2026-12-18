package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Como la web (`DetalleViatico.tsx`): el tope de la política junto al monto pedido. */
class ViaticoTopeTest {
    @Test
    fun hospedajePorNocheComidaPorDiaYSinTopeNada() {
        assertEquals("Tope · $600.00 por noche", textoTope(ViaticoDto(id = 1, categoria = "HOSPEDAJE", topePorUnidad = 600.0)))
        assertEquals("Tope · $80.00 por día", textoTope(ViaticoDto(id = 2, categoria = "ALIMENTOS", topePorUnidad = 80.0)))
        assertNull(textoTope(ViaticoDto(id = 3, categoria = "CASETAS", topePorUnidad = null)))
        assertNull(textoTope(ViaticoDto(id = 4, categoria = null, topePorUnidad = 80.0)))
    }
}
