package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.console.FirmaLocalReglas.Resumen
import org.junit.Assert.assertEquals
import org.junit.Test

/** «Tu firma»: las frases salen de la cuenta de lo decidido en el teléfono; sin dato no se afirma nada de más. */
class PerfilFirmaRulesTest {
    private fun r(aprobadas: Int = 5, rechazadas: Int = 1, personas: Int = 3, maxHoras: Int? = 2, promedio: Int? = 18) =
        Resumen(aprobadas, rechazadas, personas, maxHoras, promedio)

    @Test fun `el titular dice a cuantas personas se destrabo y la espera mayor`() {
        assertEquals("En los últimos 7 días destrabaste a 3 personas. Nadie esperó más de 2 h.", PerfilV2Rules.titularFirma(r()))
        assertEquals("En los últimos 7 días destrabaste a 1 persona.", PerfilV2Rules.titularFirma(r(personas = 1, maxHoras = null)))
    }

    @Test fun `sin personas conocidas se cuenta lo aprobado, y solo rechazos se dicen como rechazos`() {
        assertEquals("En los últimos 7 días aprobaste 4 solicitudes.", PerfilV2Rules.titularFirma(r(aprobadas = 4, personas = 0, maxHoras = null)))
        assertEquals("En los últimos 7 días aprobaste 1 solicitud.", PerfilV2Rules.titularFirma(r(aprobadas = 1, personas = 0, maxHoras = null)))
        assertEquals("En los últimos 7 días rechazaste 2 solicitudes.", PerfilV2Rules.titularFirma(r(aprobadas = 0, rechazadas = 2, personas = 0, maxHoras = null)))
    }

    @Test fun `el detalle junta lo aprobado, lo rechazado y el tiempo de respuesta`() {
        assertEquals("Aprobaste 5 · Rechazaste 1\n18 min de respuesta promedio", PerfilV2Rules.detalleFirma(r()))
        assertEquals("Aprobaste 5", PerfilV2Rules.detalleFirma(r(rechazadas = 0, promedio = null)))
        assertEquals("Rechazaste 1\n1 h 5 min de respuesta promedio", PerfilV2Rules.detalleFirma(r(aprobadas = 0, promedio = 65)))
    }
}
