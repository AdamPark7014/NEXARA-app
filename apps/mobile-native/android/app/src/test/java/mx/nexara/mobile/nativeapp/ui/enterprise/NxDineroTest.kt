package mx.nexara.mobile.nativeapp.ui.enterprise

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** El helper de dinero de la Ola 2: qué tramos son centavos (y cuáles no). Sin Compose: solo la regla. */
class NxDineroTest {
    private fun centavos(texto: String) = NxDinero.rangosDeCentavos(texto).map { texto.substring(it) }

    @Test fun elPuntoYLosDosDigitosDeUnImporteSonCentavos() {
        assertEquals(listOf(".00"), centavos("$154,512.00"))
        assertEquals(listOf(".50"), centavos("$420.50"))
    }

    @Test fun unImporteConMonedaAlFinalTambienSeAchica() {
        assertEquals(listOf(".00"), centavos("$154,512.00 USD"))
    }

    @Test fun unImporteNegativoOUnaFraseConVariosImportesSeAchicanTodos() {
        assertEquals(listOf(".00"), centavos("-$1,500.00"))
        assertEquals(listOf(".00", ".00", ".00"), centavos("equipos $78,400.00 · materiales $12,600.00 · mano de obra $20,000.00"))
    }

    @Test fun sinCentavosNoSeToca() {
        assertTrue(centavos("$154,512").isEmpty())
        assertTrue(centavos("6").isEmpty())
        assertTrue(centavos("").isEmpty())
        assertEquals("sin cambios", NxDinero.anotar("sin cambios").text)
    }

    @Test fun unaVersionOUnaDistanciaConUnSoloDecimalNoSonCentavos() {
        assertTrue(centavos("v1.2").isEmpty())
        assertTrue(centavos("12.5 km").isEmpty())
    }

    @Test fun tresDecimalesNoSonCentavos() {
        assertTrue(centavos("1.250").isEmpty())
    }

    @Test fun anotarConservaElTextoYMarcaSoloLosCentavos() {
        val anotado = NxDinero.anotar("$1,234.56 de $99.00")
        assertEquals("$1,234.56 de $99.00", anotado.text)
        assertEquals(listOf(6 to 9, 16 to 19), anotado.spanStyles.map { it.start to it.end })
        assertTrue(anotado.spanStyles.all { it.item.fontSize.value == NxDinero.ESCALA_CENTAVOS })
    }
}
