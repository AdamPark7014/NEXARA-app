package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.data.api.CajaClienteDto
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoDto
import mx.nexara.mobile.nativeapp.data.api.CajaSucursalDto
import mx.nexara.mobile.nativeapp.data.api.CajaVistaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CajaTicketRulesTest {
    private val vista = CajaVistaDto(
        puedeAbrir = true,
        cliente = CajaClienteDto(id = 7, nombre = "Farmacias Aurora", secretos = listOf(CajaSecretoDto(id = 1, etiqueta = "Portal"))),
        sucursales = listOf(
            CajaSucursalDto(id = 101, clave = "101", nombre = "Centro", secretos = listOf(CajaSecretoDto(id = 2, etiqueta = "DVR"))),
            CajaSucursalDto(id = 102, clave = "102", nombre = "Angelópolis", secretos = listOf(CajaSecretoDto(id = 3, etiqueta = "NVR"))),
        ),
    )

    @Test
    fun `primero la sucursal del ticket y luego las generales`() {
        val g = CajaTicketRules.grupos(vista, 102)
        assertEquals(listOf("102 · Angelópolis", "Generales de Farmacias Aurora"), g.map { it.titulo })
        assertEquals(3L, g[0].secretos.single().id)
    }

    @Test
    fun `sin sucursal o sin secretos no se pinta de mas`() {
        assertEquals(listOf("Generales de Farmacias Aurora"), CajaTicketRules.grupos(vista, null).map { it.titulo })
        assertTrue(CajaTicketRules.grupos(CajaVistaDto(), 1).isEmpty())
        assertTrue(CajaTicketRules.grupos(null, 1).isEmpty())
    }

    @Test
    fun `la caja abierta vence y el reloj se lee bien`() {
        assertTrue(CajaTicketRules.abierta(10_000, 9_999))
        assertFalse(CajaTicketRules.abierta(10_000, 10_000))
        assertFalse(CajaTicketRules.abierta(null, 0))
        assertEquals("4:05", CajaTicketRules.restante(245_000, 0))
        assertEquals("0:00", CajaTicketRules.restante(0, 5_000))
    }

    @Test
    fun `codigo solo digitos`() {
        assertTrue(CajaTicketRules.codigoValido(" 482913 "))
        assertFalse(CajaTicketRules.codigoValido("48a913"))
        assertFalse(CajaTicketRules.codigoValido("12"))
    }
}
