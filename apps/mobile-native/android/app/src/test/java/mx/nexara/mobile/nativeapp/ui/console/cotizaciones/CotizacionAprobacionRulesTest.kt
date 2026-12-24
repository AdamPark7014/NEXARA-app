package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionAutorizacionDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionAprobacionRules.Paso
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `CotizacionAprobacionRulesTests.swift`. */
class CotizacionAprobacionRulesTest {
    private fun a(motivo: String?, estado: String?) = CotizacionAutorizacionDto(motivo, estado)

    @Test
    fun `el boton sigue lo que dice el servidor`() {
        assertEquals(Paso.PEDIR, CotizacionAprobacionRules.paso(true, a("margen", "por_pedir")))
        assertEquals(Paso.ESPERAR, CotizacionAprobacionRules.paso(true, a("monto", "pendiente")))
        assertEquals(Paso.LIBRE, CotizacionAprobacionRules.paso(true, a("monto", "autorizada")))
        assertEquals(Paso.LIBRE, CotizacionAprobacionRules.paso(true, a(null, null)))
        assertEquals(Paso.LIBRE, CotizacionAprobacionRules.paso(true, null))
    }

    @Test
    fun `sin un borrador listo no se pide nada`() {
        assertEquals(Paso.LIBRE, CotizacionAprobacionRules.paso(false, a("margen", "por_pedir")))
        assertNull(CotizacionAprobacionRules.porQue(false, a("margen", "por_pedir"), 12.0))
    }

    @Test
    fun `dice por que con las palabras de la web`() {
        assertEquals(
            "Con margen debajo de 12 %, la autoriza dirección antes de enviarse.",
            CotizacionAprobacionRules.porQue(true, a("margen", "por_pedir"), 12.0),
        )
        assertEquals(
            "Con margen debajo de 10 %, la autoriza dirección antes de enviarse.",
            CotizacionAprobacionRules.porQue(true, a("margen", "por_pedir"), null),
        )
        assertEquals("Por su monto, la autoriza dirección antes de enviarse.", CotizacionAprobacionRules.porQue(true, a("monto", "por_pedir"), null))
        assertEquals("Ya la tiene dirección. Te avisamos cuando conteste.", CotizacionAprobacionRules.porQue(true, a("monto", "pendiente"), null))
        assertEquals("Dirección ya la autorizó: se puede enviar.", CotizacionAprobacionRules.porQue(true, a("monto", "autorizada"), null))
        assertNull(CotizacionAprobacionRules.porQue(true, null, null))
    }

    @Test
    fun `el aviso al pedirla dice como quedo`() {
        assertEquals("Se la pedimos a dirección. Te avisamos cuando conteste.", CotizacionAprobacionRules.aviso(a("monto", "pendiente")))
        assertEquals("Dirección ya la autorizó: se puede enviar.", CotizacionAprobacionRules.aviso(a("monto", "autorizada")))
    }
}
