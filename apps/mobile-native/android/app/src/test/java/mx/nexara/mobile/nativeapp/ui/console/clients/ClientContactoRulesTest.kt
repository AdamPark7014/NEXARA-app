package mx.nexara.mobile.nativeapp.ui.console.clients

import mx.nexara.mobile.nativeapp.data.api.ClientDto
import mx.nexara.mobile.nativeapp.data.api.ClientOwnerDto
import mx.nexara.mobile.nativeapp.data.api.ClientPermissionsDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 2 de «funciones que faltan» (20-12-2026): corregir teléfono, correo y dirección del cliente desde la ficha. */
class ClientContactoRulesTest {
    private fun cliente(encargado: Long? = 7, tel: String? = "222 123 4567", correo: String? = "compras@atlixco.test", dir: String? = "Av. Juárez 12") =
        ClientDto(
            id = 3, name = "Clínica Atlixco", billingPhone = tel, billingEmail = correo, fiscalAddress = dir,
            owner = encargado?.let { ClientOwnerDto(id = it, nombre = "Laura") },
        )

    private val vendedor = ClientPermissionsDto(puedeEditarContacto = true)
    private val coordinacion = ClientPermissionsDto(puedeEditar = true, puedeAgregar = true, puedeEditarContacto = true)

    @Test
    fun elVendedorSoloCorrigeElContactoDeSuCartera() {
        assertTrue(ClientContactoRules.puedeEditar(vendedor, cliente(encargado = 7), miId = 7))
        assertTrue("un cliente sin encargado es de nadie: se puede", ClientContactoRules.puedeEditar(vendedor, cliente(encargado = null), miId = 7))
        assertFalse("otro encargado: el servidor diría 403", ClientContactoRules.puedeEditar(vendedor, cliente(encargado = 9), miId = 7))
        assertFalse(ClientContactoRules.puedeEditar(vendedor, cliente(encargado = 9), miId = null))
    }

    @Test
    fun quienEditaElPadronCorrigeCualquierCliente() {
        assertTrue(ClientContactoRules.puedeEditar(coordinacion, cliente(encargado = 9), miId = 7))
    }

    @Test
    fun sinElPermisoDelServidorNoSeOfrece() {
        assertFalse(ClientContactoRules.puedeEditar(ClientPermissionsDto(), cliente(), miId = 7))
        assertFalse(ClientContactoRules.puedeEditar(ClientPermissionsDto(puedeEditar = true), cliente(), miId = 7))
        assertFalse(ClientContactoRules.puedeEditar(vendedor, null, miId = 7))
    }

    @Test
    fun sinCambiosNoSeGuarda() {
        val c = cliente()
        assertNull(ClientContactoRules.cambios(c, "222 123 4567", "compras@atlixco.test", "Av. Juárez 12"))
        assertNull("espacios de más no son un cambio", ClientContactoRules.cambios(c, " 222 123 4567 ", " compras@atlixco.test", "Av. Juárez 12 "))
    }

    @Test
    fun soloViajaElCampoQueCambio() {
        val c = cliente()
        val tel = ClientContactoRules.cambios(c, "222 999 8888", "compras@atlixco.test", "Av. Juárez 12")!!
        assertEquals("222 999 8888", tel.billingPhone)
        assertNull(tel.billingEmail)
        assertNull(tel.fiscalAddress)

        val dos = ClientContactoRules.cambios(c, "222 123 4567", "pagos@atlixco.test", "Calle 5 de Mayo 40")!!
        assertNull(dos.billingPhone)
        assertEquals("pagos@atlixco.test", dos.billingEmail)
        assertEquals("Calle 5 de Mayo 40", dos.fiscalAddress)
    }

    @Test
    fun vaciarUnCampoMandaCadenaVaciaNoNulo() {
        val c = cliente()
        val sinTel = ClientContactoRules.cambios(c, "", "compras@atlixco.test", "Av. Juárez 12")!!
        assertEquals("", sinTel.billingPhone)
        assertNull(sinTel.billingEmail)
        // Un campo que ya estaba vacío y sigue vacío no es un cambio.
        assertNull(ClientContactoRules.cambios(cliente(tel = null), "", "compras@atlixco.test", "Av. Juárez 12"))
    }

    @Test
    fun correoYTelefonoMalEscritosApaganGuardar() {
        val c = cliente()
        assertNull(ClientContactoRules.cambios(c, "222 123 4567", "sin-arroba", "Av. Juárez 12"))
        assertNull(ClientContactoRules.cambios(c, "222 123 4567", "a@b", "Av. Juárez 12"))
        assertNull(ClientContactoRules.cambios(c, "123", "compras@atlixco.test", "Av. Juárez 12"))
        assertNull(ClientContactoRules.cambios(c, "llámame", "compras@atlixco.test", "Av. Juárez 12"))
        assertEquals("Correo inválido", ClientContactoRules.errorDeCorreo("a b@c.com"))
        assertNull(ClientContactoRules.errorDeCorreo(""))
        assertNull(ClientContactoRules.errorDeTelefono(""))
        assertNull(ClientContactoRules.errorDeTelefono("+52 (222) 123-4567"))
        assertEquals("Faltan dígitos (mínimo 7)", ClientContactoRules.errorDeTelefono("12 34"))
        assertNotNull(ClientContactoRules.errorDeDireccion("x".repeat(ClientContactoRules.DIRECCION_MAX + 1)))
    }

    @Test
    fun alGuardarSeTomaLoCorregidoYLoDemasSeConserva() {
        val antes = cliente().copy(serviceClientId = 55, notes = "VIP")
        val respuesta = ClientDto(id = 3, name = "Clínica Atlixco Sur", billingPhone = "222 999 8888", billingEmail = null, fiscalAddress = "Calle 5 de Mayo 40")
        val despues = ClientContactoRules.aplicar(antes, respuesta)
        assertEquals("222 999 8888", despues.billingPhone)
        assertNull(despues.billingEmail)
        assertEquals("Calle 5 de Mayo 40", despues.fiscalAddress)
        assertEquals("Clínica Atlixco Sur", despues.name)
        assertEquals("el resto de la ficha no cambia", "VIP", despues.notes)
        assertEquals(55L, despues.serviceClientId)
        assertEquals(7L, despues.owner?.id)
    }
}
