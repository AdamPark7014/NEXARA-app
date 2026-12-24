package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.data.api.PagoEmpleadoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CorregirPagoRulesTest {
    private fun pago(status: String = "Borrador", id: Long? = 7L) = PagoEmpleadoDto(
        id = id,
        userId = 3L,
        status = status,
        amount = "1000",
        concepto = "Semana 51",
        note = null,
        periodFrom = "2026-12-14T00:00:00.000Z",
        periodTo = "2026-12-20T00:00:00.000Z",
    )

    @Test
    fun `solo se abre lo que el servidor deja corregir`() {
        assertTrue(CorregirPagoRules.puedeAbrir(pago()))
        assertTrue(CorregirPagoRules.puedeAbrir(pago("Pagado")))
        assertFalse(CorregirPagoRules.puedeAbrir(pago("Anulado")))
        assertFalse(CorregirPagoRules.puedeAbrir(pago("raro")))
        assertFalse(CorregirPagoRules.puedeAbrir(pago(id = null)))
    }

    @Test
    fun `manda solo lo que cambio`() {
        val p = pago()
        val b = CorregirPagoRules.borrador(p)
        assertEquals(emptyMap<String, String>(), CorregirPagoRules.cambios(p, b))
        assertEquals("Cambia algo para poder guardar.", CorregirPagoRules.falta(p, b, false))
        assertNull(CorregirPagoRules.falta(p, b, true))
        assertEquals(
            mapOf("note" to "con bono", "amount" to "1200.50", "periodTo" to "2026-12-21"),
            CorregirPagoRules.cambios(p, b.copy(importe = "1200.5", nota = " con bono ", hasta = "2026-12-21")),
        )
    }

    @Test
    fun `borrar la nota viaja vacia`() {
        val p = pago().copy(note = "vieja")
        assertEquals(mapOf("note" to ""), CorregirPagoRules.cambios(p, CorregirPagoRules.borrador(p).copy(nota = "")))
    }

    @Test
    fun `un pago ya pagado no mueve importe ni periodo`() {
        val p = pago("Pagado")
        val b = CorregirPagoRules.borrador(p).copy(importe = "9", hasta = "2026-12-25", concepto = "Semana 51 y bono")
        assertEquals(mapOf("concepto" to "Semana 51 y bono"), CorregirPagoRules.cambios(p, b))
    }

    @Test
    fun `dice lo que falta`() {
        val p = pago()
        val b = CorregirPagoRules.borrador(p)
        assertEquals("Escribe el importe.", CorregirPagoRules.falta(p, b.copy(importe = ""), false))
        assertEquals("Escribe el concepto.", CorregirPagoRules.falta(p, b.copy(concepto = " "), false))
        assertEquals("El periodo no puede terminar antes de empezar.", CorregirPagoRules.falta(p, b.copy(hasta = "2026-12-01"), false))
    }

    @Test
    fun `anular uno pagado avisa de contabilidad`() {
        assertTrue(CorregirPagoRules.mensajeAnular(pago("Pagado")).contains("contabilidad"))
        assertFalse(CorregirPagoRules.mensajeAnular(pago()).contains("contabilidad"))
    }
}
