package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.console.FirmaLocalReglas.Resumen
import org.junit.Assert.assertEquals
import org.junit.Test

/** «Tus aprobaciones»: las frases salen de la cuenta de lo aprobado en el teléfono esta semana; sin dato no se afirma nada de más. */
class PerfilFirmaRulesTest {
    private fun r(aprobadas: Int = 5, rechazadas: Int = 1, personas: Int = 3, maxHoras: Int? = 2, promedio: Int? = 18) =
        Resumen(aprobadas, rechazadas, personas, maxHoras, promedio)

    @Test fun `el titular dice a cuantas personas se destrabo y la espera mayor`() {
        assertEquals("Esta semana destrabaste a 3 personas. La espera mayor fue de 2 h.", PerfilV2Rules.titularFirma(r()))
        assertEquals("Esta semana destrabaste a 1 persona.", PerfilV2Rules.titularFirma(r(personas = 1, maxHoras = null)))
    }

    @Test fun `sin personas conocidas se cuenta lo aprobado, y solo rechazos se dicen como rechazos`() {
        assertEquals("Esta semana aprobaste 4 solicitudes.", PerfilV2Rules.titularFirma(r(aprobadas = 4, personas = 0, maxHoras = null)))
        assertEquals("Esta semana aprobaste 1 solicitud.", PerfilV2Rules.titularFirma(r(aprobadas = 1, personas = 0, maxHoras = null)))
        assertEquals("Esta semana rechazaste 2 solicitudes.", PerfilV2Rules.titularFirma(r(aprobadas = 0, rechazadas = 2, personas = 0, maxHoras = null)))
    }

    @Test fun `el detalle junta lo aprobado, lo rechazado y el tiempo de respuesta`() {
        assertEquals("Aprobaste 5 · Rechazaste 1\n18 min de respuesta promedio", PerfilV2Rules.detalleFirma(r()))
        assertEquals("Aprobaste 5", PerfilV2Rules.detalleFirma(r(rechazadas = 0, promedio = null)))
        assertEquals("Rechazaste 1\n1 h 5 min de respuesta promedio", PerfilV2Rules.detalleFirma(r(aprobadas = 0, promedio = 65)))
    }
}
