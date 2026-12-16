package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.SaldoViaticosDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SaldoViaticosRulesTest {
    @Test
    fun `tres cifras en el orden en que se mueve el dinero`() {
        val c = SaldoViaticosRules.cifras(
            SaldoViaticosDto(
                paraGastar = 1234.5, porComprobar = 2,
                porRecibir = 300.0, porRecibirCuantos = 1,
                porAprobar = 0.1 + 0.2, porAprobarCuantos = 1,
            ),
        )
        assertEquals(listOf("paraGastar", "porRecibir", "porAprobar"), c.map { it.clave })
        assertEquals("$1,234.50", c[0].valor)
        assertEquals("2 viáticos por comprobar con ticket", c[0].pista)
        assertEquals(SaldoViaticosRules.MARCA, c[0].color)
        assertEquals("1 aprobado, falta que te lo entreguen", c[1].pista)
        // 0.1 + 0.2 no se arrastra como 0.30000000000000004.
        assertEquals("$0.30", c[2].valor)
        assertEquals("1 solicitud esperando respuesta", c[2].pista)
        assertEquals(SaldoViaticosRules.AMBAR, c[2].color)
    }

    @Test
    fun `sin dinero ni solicitudes invita a pedir y no pinta color`() {
        val c = SaldoViaticosRules.cifras(SaldoViaticosDto())
        assertEquals("$0.00", c[0].valor)
        assertEquals("Si necesitas, solicita un viático", c[0].pista)
        assertNull(c[0].color)
        assertEquals("Nada aprobado en espera", c[1].pista)
        assertEquals("Sin solicitudes en espera", c[2].pista)
        assertNull(c[2].color)
    }
}
