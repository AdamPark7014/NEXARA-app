package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.GasolinaContraOficialDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GasolinaContraOficialTest {
    @Test
    fun `dice cuanto gasto de mas contra el oficial, como la web`() {
        val g = GasolinaContraOficialDto(tanques = 3, km = 1290.0, gastoReal = 3675.0, gastoEsperado = 2654.0, diferencia = 1021.0)
        assertEquals(
            "En los últimos 3 tanques (1,290 km) gastó $3,675 de gasolina; al rendimiento oficial habrían sido $2,654: $1,021 de más.",
            FlotillaRules.gastoContraOficial(g),
        )
    }

    @Test
    fun `un tanque que rinde mejor no dice de mas`() {
        val g = GasolinaContraOficialDto(tanques = 1, km = 400.0, gastoReal = 900.0, gastoEsperado = 950.0, diferencia = -50.0)
        assertEquals(
            "En el último tanque (400 km) gastó $900 de gasolina; al rendimiento oficial habrían sido $950: rinde igual o mejor que el oficial.",
            FlotillaRules.gastoContraOficial(g),
        )
    }

    @Test
    fun `sin comparacion no hay linea`() {
        assertNull(FlotillaRules.gastoContraOficial(null))
        assertNull(FlotillaRules.gastoContraOficial(GasolinaContraOficialDto(tanques = 2)))
    }
}
