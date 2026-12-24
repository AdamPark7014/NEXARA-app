package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.ConvenioDto
import mx.nexara.mobile.nativeapp.data.api.CreditoProveedorDto
import mx.nexara.mobile.nativeapp.data.api.PartidaCalculadaDto
import mx.nexara.mobile.nativeapp.data.api.PrecioVolumenDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemela de `ConvenioReglasTests.swift`. */
class ConvenioRulesTest {
    private val hoy = LocalDate.parse("2026-12-24")

    @Test
    fun `lo guardado vuelve al campo sin miles ni ceros de mas`() {
        val c = ConvenioRules.de(ConvenioDto(esMayorista = true, creditoDias = 30, limiteCredito = 50000.0, descuentoBase = 12.5))
        assertEquals(ConvenioRules.Condiciones(convenio = true, credito = "30", limite = "50000", descuento = "12.5"), c)
        assertNull(ConvenioRules.falta(c))
    }

    @Test
    fun `vacio se manda como sin pactar y no como cero`() {
        val c = ConvenioRules.Condiciones(convenio = true, limite = "$50,000", descuento = "0")
        assertEquals(
            """{"esMayorista":true,"creditoDias":null,"limiteCredito":50000,"descuentoBase":0,"leadTimeDias":null,"pedidoMinimo":null}""",
            ConvenioRules.cuerpo(c),
        )
    }

    @Test
    fun `una condicion mal escrita se senala`() {
        assertEquals("Los días de crédito van en número entero", ConvenioRules.falta(ConvenioRules.Condiciones(credito = "15.5")))
        assertEquals("El descuento va de 0 a 99.99 %", ConvenioRules.falta(ConvenioRules.Condiciones(descuento = "100")))
        assertEquals("Revisa el pedido mínimo", ConvenioRules.falta(ConvenioRules.Condiciones(minimo = "tres")))
    }

    @Test
    fun `el credito dice lo que se debe y lo que queda`() {
        assertNull(ConvenioRules.saldo(CreditoProveedorDto(saldo = 0.0)))
        assertTrue(ConvenioRules.saldo(CreditoProveedorDto(limite = 100.0, saldo = 40.0, disponible = 60.0))!!.contains("Quedan"))
        assertTrue(ConvenioRules.saldo(CreditoProveedorDto(limite = 100.0, saldo = 140.0, disponible = -40.0))!!.contains("Ya no queda"))
    }

    @Test
    fun `el precio vale su ultimo dia y los que ya no cuentan van al final`() {
        val vence = PrecioVolumenDto(id = 1, cantidadMinima = "5", unitPrice = "10", vigenteHasta = "2026-12-24T00:00:00.000Z")
        val vencido = vence.copy(id = 2, vigenteHasta = "2026-12-23T00:00:00.000Z")
        val retirado = vence.copy(id = 3, activo = false)
        assertNull(ConvenioRules.estado(vence, hoy))
        assertTrue(ConvenioRules.estado(vencido, hoy)!!.startsWith("Venció"))
        assertEquals("Retirado", ConvenioRules.estado(retirado, hoy))
        assertEquals(listOf(1L, 2L, 3L), ConvenioRules.ordenados(listOf(vencido, retirado, vence), hoy).map { it.id })
    }

    @Test
    fun `cambiar la cantidad retira el precio anterior`() {
        val antes = ConvenioRules.Precio(id = 7, producto = 1, nombre = "UTP", desde = "10", precio = "20")
        assertNull(ConvenioRules.porRetirar(antes, antes.copy(precio = "18", desde = "10.0")))
        assertEquals(7L, ConvenioRules.porRetirar(antes, antes.copy(desde = "12")))
        assertNull(ConvenioRules.porRetirar(antes.copy(retirado = true), antes.copy(desde = "12")))
        assertEquals("Elige el producto", ConvenioRules.falta(ConvenioRules.Precio()))
        assertEquals("Escribe el precio por pieza", ConvenioRules.falta(antes.copy(precio = "0")))
    }

    @Test
    fun `calcular pide cantidades y dice de donde sale el precio`() {
        assertEquals("Agrega al menos un producto", ConvenioRules.faltaCalcular(emptyList()))
        assertEquals("Revisa la cantidad de «UTP»", ConvenioRules.faltaCalcular(listOf(ConvenioRules.Partida(1, "UTP", "0"))))
        assertNull(ConvenioRules.cuerpo(listOf(ConvenioRules.Partida(1, "UTP", "3"))).items.single().listPrice)
        val linea = PartidaCalculadaDto(cantidad = 3.0, unitPrice = 10.0, origen = "ESCALON")
        assertTrue(ConvenioRules.detalle(linea).endsWith("precio por volumen"))
        assertTrue(ConvenioRules.detalle(linea.copy(unitPrice = 0.0)).startsWith("Sin precio registrado"))
    }
}
