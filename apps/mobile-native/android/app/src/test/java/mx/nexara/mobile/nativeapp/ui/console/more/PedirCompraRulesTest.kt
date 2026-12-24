package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.MaterialPedidoDto
import mx.nexara.mobile.nativeapp.data.api.PedidoCompraDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PedirCompraRulesTest {
    private val lleno = PedirCompraRules.Formulario(
        para = " Cámaras IPADE ",
        renglones = listOf(PedirCompraRules.Renglon(1, " Bobina UTP ", "2,5"), PedirCompraRules.Renglon(2)),
    )

    @Test
    fun `dice lo que falta y no cuenta renglones en blanco`() {
        assertEquals("Escribe para qué es la compra", PedirCompraRules.falta(PedirCompraRules.Formulario()))
        assertEquals("Agrega al menos un material", PedirCompraRules.falta(PedirCompraRules.Formulario(para = "Taller")))
        assertEquals("Revisa la cantidad de «Bobina UTP»", PedirCompraRules.falta(lleno.cambiar(PedirCompraRules.Renglon(1, "Bobina UTP", "0"))))
        assertNull(PedirCompraRules.falta(lleno))
    }

    @Test
    fun `el cuerpo va limpio y solo con lo escrito`() {
        val c = PedirCompraRules.cuerpo(lleno.copy(urgente = true))
        assertEquals("Cámaras IPADE", c.title)
        assertEquals("URGENTE", c.priority)
        assertNull(c.description)
        assertNull(c.requiredDate)
        assertEquals(1, c.items.size)
        assertEquals("Bobina UTP", c.items[0].description)
        assertEquals(2.5, c.items[0].quantity, 0.0)
    }

    @Test
    fun `agregar y quitar renglones no repite claves`() {
        val f = lleno.sinRenglon(1).conOtroRenglon()
        assertEquals(listOf(2, 3), f.renglones.map { it.clave })
        assertFalse(PedirCompraRules.Formulario().sucio)
        assertTrue(lleno.sucio)
    }

    @Test
    fun `lee estado, material y dia`() {
        val p = PedidoCompraDto(estado = "SUBMITTED", materiales = listOf(MaterialPedidoDto(1, "Bobina UTP", 2.0)))
        assertEquals("2 × Bobina UTP", PedirCompraRules.materiales(p))
        assertEquals("1 por aprobar", PedirCompraRules.resumen(listOf(p, p.copy(estado = "APPROVED"))))
        assertEquals("Ninguno por aprobar", PedirCompraRules.resumen(listOf(p.copy(estado = "REJECTED"))))
        assertEquals(LocalDate.of(2026, 12, 30), PedirCompraRules.dia("2026-12-30"))
        // 04:00 UTC todavía es el día anterior en México.
        assertEquals(LocalDate.of(2026, 12, 23), PedirCompraRules.dia("2026-12-24T04:00:00.000Z"))
    }
}
