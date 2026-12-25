package mx.nexara.mobile.nativeapp.ui.enterprise

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Lista y detalle lado a lado: solo donde caben los dos. */
class NxPanelesTest {
    private val p = NxPaneles

    @Test
    fun tabletaAcostadaLlevaDosPaneles() {
        assertTrue(p.dos(1280, 800))
        assertTrue(p.dos(1024, 768))
    }

    @Test
    fun telefonoYTabletaParadaSiguenConUno() {
        assertFalse(p.dos(390, 844))
        assertFalse(p.dos(915, 412))
        assertFalse(p.dos(800, 1280))
    }

    @Test
    fun laListaTomaUnTercioConTopes() {
        assertEquals(426, p.anchoLista(1280))
        assertEquals(360, p.anchoLista(1024))
        assertEquals(440, p.anchoLista(1920))
    }
}
