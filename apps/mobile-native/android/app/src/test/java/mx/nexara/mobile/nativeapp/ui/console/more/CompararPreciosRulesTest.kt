package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ComparacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ComparacionPreciosDto
import mx.nexara.mobile.nativeapp.data.api.CrearComparacionRequest
import mx.nexara.mobile.nativeapp.data.api.PartidaOrdenDto
import mx.nexara.mobile.nativeapp.data.api.PrecioRequest
import mx.nexara.mobile.nativeapp.data.api.PreciosDeProveedorDto
import mx.nexara.mobile.nativeapp.data.api.RenglonDePrecioDto
import mx.nexara.mobile.nativeapp.data.api.RequisicionDto
import mx.nexara.mobile.nativeapp.ui.console.more.CompararPreciosRules.Captura
import mx.nexara.mobile.nativeapp.ui.console.more.CompararPreciosRules.Formulario
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompararPreciosRulesTest {
    private val cable = RenglonDePrecioDto(id = 1, description = "Cable", quantity = "2", unitPrice = "1250.50", leadTimeDays = 3, notes = "con envío")
    private val camara = RenglonDePrecioDto(id = 2, description = "Cámara", quantity = "1")
    private val syscom = PreciosDeProveedorDto(10, "Syscom", listOf(cable, camara), 2501.0, 1, 2)
    private val detalle = ComparacionDetalleDto(ComparacionPreciosDto(id = 5, status = "QUOTED"), listOf(syscom))

    @Test
    fun `solo se manda lo que cambio y se conserva la nota`() {
        assertFalse(CompararPreciosRules.hayCambios(detalle, emptyMap()))
        assertEquals(Captura("1250.5", "3"), CompararPreciosRules.guardado(cable))
        assertFalse(CompararPreciosRules.hayCambios(detalle, mapOf(1L to Captura("1250.5", "3"))))
        val escrito = mapOf(1L to Captura("1,300", ""))
        assertNull(CompararPreciosRules.problema(detalle, escrito))
        assertEquals(
            listOf(CompararPreciosRules.Precio(1, PrecioRequest(1300.0, null, "con envío"))),
            CompararPreciosRules.porGuardar(detalle, escrito),
        )
    }

    @Test
    fun `dice que renglon y de que proveedor esta mal`() {
        fun con(linea: Long, c: Captura) = CompararPreciosRules.problema(detalle, mapOf(linea to c))
        assertEquals("El precio de «Cable» con Syscom se corrige, no se deja vacío", con(1, Captura("", "3")))
        assertEquals("Falta el precio de «Cámara» con Syscom", con(2, Captura("", "4")))
        assertEquals("Revisa el precio de «Cámara» con Syscom", con(2, Captura("abc")))
        assertEquals("Los días de entrega de «Cámara» con Syscom van en número entero", con(2, Captura("10", "1.5")))
    }

    @Test
    fun `solo compra quien aprueba, con todo guardado y completo`() {
        val completo = syscom.copy(quotedLines = 2)
        assertNull(CompararPreciosRules.motivoParaNoComprar(completo, conCambios = false, aprueba = true))
        assertEquals("Lo elige quien aprueba las compras", CompararPreciosRules.motivoParaNoComprar(completo, false, false))
        assertEquals("Guarda los precios antes de elegir", CompararPreciosRules.motivoParaNoComprar(completo, true, true))
        assertEquals("Faltan precios de este proveedor", CompararPreciosRules.motivoParaNoComprar(syscom, false, true))
    }

    @Test
    fun `las ventajas piden con quien comparar y dias escritos`() {
        val a = PreciosDeProveedorDto(10, "A", listOf(cable), 100.0, 1, 1)
        val b = PreciosDeProveedorDto(11, "B", listOf(cable.copy(id = 9, leadTimeDays = null)), 120.0, 1, 1)
        val solo = ComparacionDetalleDto(suppliers = listOf(a), bestPriceSupplierId = 10, bestLeadTimeSupplierId = 10)
        assertEquals(emptyList<String>(), CompararPreciosRules.ventajas(solo, a))
        val dos = ComparacionDetalleDto(suppliers = listOf(a, b), bestPriceSupplierId = 10, bestLeadTimeSupplierId = 11)
        assertEquals(listOf("Mejor precio"), CompararPreciosRules.ventajas(dos, a))
        assertEquals(emptyList<String>(), CompararPreciosRules.ventajas(dos, b))
    }

    @Test
    fun `para empezar hace falta que y a quien`() {
        assertEquals("Elige qué se va a comprar", CompararPreciosRules.falta(Formulario()))
        assertEquals("Elige al menos un proveedor", CompararPreciosRules.falta(Formulario(requisicion = 4)))
        val f = Formulario(requisicion = 4, nota = "  ").alternar(10).alternar(11).alternar(10)
        assertNull(CompararPreciosRules.falta(f))
        assertEquals(CrearComparacionRequest(4, listOf(11), null, null), CompararPreciosRules.cuerpo(f))
    }

    @Test
    fun `no ofrece lo rechazado ni lo vacio, y las abiertas van primero`() {
        val con = listOf(PartidaOrdenDto("Cable", "2"))
        val lista = listOf(
            RequisicionDto(1, "REQ-1", "Cable", "APPROVED", con),
            RequisicionDto(2, "REQ-2", "Otro", "REJECTED", con),
            RequisicionDto(3, "REQ-3", "Vacía", "APPROVED", emptyList()),
        )
        assertEquals(listOf(1L), CompararPreciosRules.cotizables(lista).map { it.id })
        val todas = listOf(ComparacionPreciosDto(1, status = "AWARDED"), ComparacionPreciosDto(2, status = "SENT"))
        assertEquals(listOf(2L, 1L), CompararPreciosRules.ordenadas(todas).map { it.id })
        assertEquals("1 abierta", CompararPreciosRules.resumen(todas))
        assertTrue(CompararPreciosRules.resumen(emptyList()).startsWith("Pide precio"))
    }
}
