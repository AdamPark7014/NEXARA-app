package mx.nexara.mobile.nativeapp.ui.enterprise

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** El círculo de precisión del mapa de los módulos: cuándo se dibuja y de qué tamaño. */
class NxMapaModuloTest {
    @Test
    fun laPrecisionDelGpsEsElRadioDelCirculo() {
        assertEquals(12f, NxMapaPrecision.radio(12f)!!, 0f)
        assertEquals(340f, NxMapaPrecision.radio(340f)!!, 0f)
    }

    @Test
    fun unaPrecisionMuyFinaSeDibujaDeAlMenosSeisMetros() {
        assertEquals(NxMapaPrecision.RADIO_MINIMO_M, NxMapaPrecision.radio(2f)!!, 0f)
    }

    @Test
    fun sinLecturaOConLecturaInservibleNoHayCirculo() {
        assertNull(NxMapaPrecision.radio(null))
        assertNull(NxMapaPrecision.radio(0f))
        assertNull(NxMapaPrecision.radio(-4f))
        assertNull(NxMapaPrecision.radio(Float.NaN))
        assertNull("más de 2 km ya no dice dónde estás", NxMapaPrecision.radio(2_500f))
        assertEquals(2_000f, NxMapaPrecision.radio(2_000f)!!, 0f)
    }
}
