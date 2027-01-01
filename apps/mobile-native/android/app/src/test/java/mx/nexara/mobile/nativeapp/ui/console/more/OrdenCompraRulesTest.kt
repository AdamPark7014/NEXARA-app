package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.OrdenCompraDto
import mx.nexara.mobile.nativeapp.data.api.PartidaOrdenDto
import mx.nexara.mobile.nativeapp.data.api.PartidaOrdenRequest
import mx.nexara.mobile.nativeapp.data.api.ProveedorDto
import mx.nexara.mobile.nativeapp.ui.console.more.OrdenCompraRules.Formulario
import mx.nexara.mobile.nativeapp.ui.console.more.OrdenCompraRules.Renglon
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OrdenCompraRulesTest {
    @Test
    fun `los miles con coma no se leen como decimales`() {
        assertEquals(1250.0, OrdenCompraRules.numeroDe("1,250")!!, 0.0)
        assertEquals(1250.5, OrdenCompraRules.numeroDe("$ 1,250.50")!!, 0.0)
        assertEquals(12.5, OrdenCompraRules.numeroDe("12,5")!!, 0.0)
        listOf("", "0", "-3", "abc", "1,25,0").forEach { assertNull(it, OrdenCompraRules.numeroDe(it)) }
    }

    @Test
    fun `dice que falta y no pierde un renglon a medias`() {
        val f = Formulario(proveedor = "Syscom")
        assertEquals("Escribe el proveedor", OrdenCompraRules.falta(Formulario()))
        assertEquals("Agrega al menos un artículo con su precio", OrdenCompraRules.falta(f))
        assertEquals("Escribe el precio de «Cable»", OrdenCompraRules.falta(f.cambiar(Renglon(1, "Cable"))))
        assertEquals("Falta decir qué artículo es", OrdenCompraRules.falta(f.cambiar(Renglon(1, "", "1", "10"))))
        assertEquals("Revisa la cantidad de «Cable»", OrdenCompraRules.falta(f.cambiar(Renglon(1, "Cable", "0", "10"))))
    }

    @Test
    fun `manda lo escrito sin los renglones en blanco`() {
        val f = Formulario(proveedor = " Syscom ").cambiar(Renglon(1, " Cable ", "2.5", "1,000")).conOtroRenglon()
        assertNull(OrdenCompraRules.falta(f))
        assertEquals(2500.0, OrdenCompraRules.subtotal(f), 0.0)
        assertEquals(2900.0, OrdenCompraRules.total(f), 0.0)
        val sinIva = f.copy(conIva = false, paraQue = " Bodega Norte ")
        assertEquals(2500.0, OrdenCompraRules.total(sinIva), 0.0)
        assertEquals("Para: Bodega Norte", OrdenCompraRules.cuerpo(sinIva, "2026-12-24").notes)
        assertEquals(0.0, OrdenCompraRules.cuerpo(sinIva, "2026-12-24").items.single().taxRate, 0.0)
        val c = OrdenCompraRules.cuerpo(f, "2026-12-24")
        assertEquals("Syscom", c.supplierName)
        assertNull(c.expectedDate)
        assertEquals(listOf(PartidaOrdenRequest("Cable", 2.5, 1000.0, 16.0)), c.items)
    }

    @Test
    fun `sugiere proveedores y avisa cuando es nuevo`() {
        val lista = listOf(ProveedorDto(1, "Syscom"), ProveedorDto(2, "Tecnosinergia"))
        assertEquals(listOf("Syscom"), OrdenCompraRules.sugerencias(lista, "sys"))
        assertTrue(OrdenCompraRules.sugerencias(lista, "syscom").isEmpty())
        assertTrue(OrdenCompraRules.esNuevo(lista, "Sys"))
        assertFalse(OrdenCompraRules.esNuevo(lista, "Syscom "))
        assertFalse(OrdenCompraRules.esNuevo(lista, " "))
    }

    @Test
    fun `el RFC es opcional pero con su forma`() {
        assertNull(OrdenCompraRules.faltaProveedor("Syscom", ""))
        assertNull(OrdenCompraRules.faltaProveedor("Syscom", "abc010203xy9"))
        assertEquals("El RFC lleva 12 caracteres (empresa) o 13 (persona)", OrdenCompraRules.faltaProveedor("Syscom", "ABC"))
        assertEquals("Ponle el nombre o razón social", OrdenCompraRules.faltaProveedor(" ", ""))
        assertEquals("El RFC ya guardado se corrige, no se deja vacío", OrdenCompraRules.faltaProveedor("Syscom", "", "ABC010203XY9"))
        assertEquals("ABC010203XY9", OrdenCompraRules.cuerpoProveedor("Syscom", "abc010203xy9", "").rfc)
    }

    @Test
    fun `lee las ordenes del servidor`() {
        val o = OrdenCompraDto(status = "DRAFT", items = listOf(PartidaOrdenDto("Cable", "2", "10")))
        assertEquals("Por aprobar", OrdenCompraRules.estado(o.status))
        assertEquals("2 × Cable", OrdenCompraRules.partidas(o))
        assertEquals("1 por aprobar", OrdenCompraRules.resumen(listOf(o, OrdenCompraDto(status = "RECEIVED"))))
    }
}
