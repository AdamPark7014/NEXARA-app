package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.RegresarViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Regresar la decisión» de un viático: la app enseña el botón solo cuando la API dice `puedeRegresar.regresar`. */
class RegresarDecisionRulesTest {

    private fun estado(p: RegresarViaticoDto?) = ViaticoDetalleUiState(
        viatico = ViaticoDto(id = 1, usuarioId = 5, estatus = if (p?.reabrirPago == true) "Pagado" else "Aprobado", puedeRegresar = p),
        miUsuarioId = 9,
    )

    @Test
    fun sinElDatoDeLaApiNoSeEnsena() {
        assertFalse(estado(null).puedeRegresar)
        assertFalse(estado(RegresarViaticoDto(regresar = false, motivo = "Nadie regresa la decisión de un viático suyo")).puedeRegresar)
    }

    @Test
    fun conElSiDeLaApiSeEnsenaYDiceQueHace() {
        val regresar = estado(RegresarViaticoDto(regresar = true))
        assertTrue(regresar.puedeRegresar)
        assertFalse(regresar.regresarEsReabrirPago)
        assertEquals("Regresar la decisión", RegresarDecisionRules.boton(regresar.regresarEsReabrirPago))

        val reabrir = estado(RegresarViaticoDto(regresar = true, reabrirPago = true))
        assertTrue(reabrir.regresarEsReabrirPago)
        assertEquals("Reabrir el pago", RegresarDecisionRules.boton(reabrir.regresarEsReabrirPago))
    }

    @Test
    fun elMotivoPideDiezLetrasSinContarEspacios() {
        assertFalse(RegresarDecisionRules.motivoValido("   corto   "))
        assertEquals(5, RegresarDecisionRules.faltan("corto"))
        assertTrue(RegresarDecisionRules.motivoValido("Se autorizó con el monto equivocado"))
        assertEquals(0, RegresarDecisionRules.faltan("Se autorizó con el monto equivocado"))
    }

    @Test
    fun enGastosDiceElGastoYUsaElMismoDatoDeLaApi() {
        assertTrue(RegresarDecisionRules.puede(RegresarViaticoDto(regresar = true)))
        assertFalse(RegresarDecisionRules.puede(null as RegresarViaticoDto?))
        assertTrue(RegresarDecisionRules.descripcion(false, "El gasto").startsWith("El gasto vuelve a «Pendiente»"))
    }
}
