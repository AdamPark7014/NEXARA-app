package mx.nexara.mobile.nativeapp.ui.console.clients

import mx.nexara.mobile.nativeapp.data.api.ClientDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Datos fiscales del cliente desde el teléfono. Espejo iOS: `DatosFiscalesReglasTests`. */
class DatosFiscalesRulesTest {
    private val cliente = ClientDto(id = 3, name = "Clínica Prueba", billingPhone = "222 123 4567", taxId = "XX1", fiscalRegime = "R601")

    private fun cambios(d: DatosFiscales, tel: String = "222 123 4567") = ClientContactoRules.cambios(cliente, tel, "", "", d)

    @Test
    fun soloViajaLoFiscalQueCambio() {
        val antes = DatosFiscalesRules.de(cliente)
        assertNull(cambios(antes))
        val c = cambios(antes.copy(rfc = "aaa-010101 aaa", codigoPostal = "72000"))!!
        assertEquals("AAA010101AAA", c.taxId)
        assertEquals("72000", c.fiscalZipCode)
        assertNull(c.fiscalRegime)
        assertNull(c.name)
        assertNull(c.billingPhone)
    }

    @Test
    fun unDatoViejoMalEscritoNoImpideCorregirOtro() {
        assertNotNull(cambios(DatosFiscalesRules.de(cliente), tel = "222 999 8888"))
        assertNull(cambios(DatosFiscalesRules.de(cliente).copy(rfc = "XX2")))
        assertNull(cambios(DatosFiscalesRules.de(cliente).copy(codigoPostal = "720")))
        assertNull(cambios(DatosFiscalesRules.de(cliente).copy(nombre = "")))
    }

    @Test
    fun elRegimenDependeDelRfc() {
        val empresa = DatosFiscalesRules.regimenesPara("AAA010101AAA")
        assertTrue("601" in empresa)
        assertFalse("612" in empresa)
        val persona = DatosFiscalesRules.regimenesPara("AAAA010101AAA")
        assertTrue("612" in persona)
        assertFalse("601" in persona)
        assertEquals(19, DatosFiscalesRules.regimenesPara("").size)
        assertEquals("601 · General de Ley Personas Morales", DatosFiscalesRules.etiqueta("R601"))
        assertEquals("999", DatosFiscalesRules.etiqueta("999"))
        assertNull(DatosFiscalesRules.etiqueta(" "))
    }

    @Test
    fun diceLoQueFaltaParaFacturar() {
        assertEquals("Para facturarle falta: razón social, código postal y régimen.", DatosFiscalesRules.faltaParaFacturar(DatosFiscales(rfc = "AAA010101AAA")))
        assertNull(DatosFiscalesRules.faltaParaFacturar(DatosFiscales("a", "b", "AAA010101AAA", "72000", "601")))
    }
}
