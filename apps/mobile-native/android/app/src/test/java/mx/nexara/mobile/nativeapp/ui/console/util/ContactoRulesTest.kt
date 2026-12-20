package mx.nexara.mobile.nativeapp.ui.console.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 1 de «funciones que faltan» (20-12-2026): los datos de contacto se tocan, y solo se ofrece lo que se puede hacer. */
class ContactoRulesTest {
    @Test
    fun conTodosLosDatosSeOfrecenLasCuatroEnElOrdenDeUso() {
        val a = ContactoRules.acciones("(222) 123 4567", "laura@atlixco.test", "Av. Juárez 12, Puebla")
        assertEquals(
            listOf(ContactoRules.Tipo.LLAMAR, ContactoRules.Tipo.WHATSAPP, ContactoRules.Tipo.CORREO, ContactoRules.Tipo.MAPA),
            a.map { it.tipo },
        )
        assertEquals("tel:2221234567", a[0].uri)
        assertEquals("https://wa.me/522221234567", a[1].uri)
        assertEquals("mailto:laura@atlixco.test", a[2].uri)
        assertEquals("geo:0,0?q=Av.%20Ju%C3%A1rez%2012%2C%20Puebla", a[3].uri)
    }

    @Test
    fun sinDatosNoHayBotones() {
        assertTrue(ContactoRules.acciones(null, null, null).isEmpty())
        assertTrue(ContactoRules.acciones("", "  ", "—").isEmpty())
        assertTrue(ContactoRules.acciones("123", "sin correo", "N/A").isEmpty())
    }

    @Test
    fun cadaAccionDependeDeSuDato() {
        assertEquals(listOf(ContactoRules.Tipo.CORREO), ContactoRules.acciones(null, "a@b.mx", null).map { it.tipo })
        assertEquals(listOf(ContactoRules.Tipo.MAPA), ContactoRules.acciones(null, null, "Calle 5 de Mayo 100").map { it.tipo })
        // Un teléfono de 7 a 9 dígitos se puede marcar pero no tiene WhatsApp de México.
        assertEquals(listOf(ContactoRules.Tipo.LLAMAR), ContactoRules.acciones("2441234", null, null).map { it.tipo })
    }

    @Test
    fun elCorreoDebeParecerCorreo() {
        assertEquals("mailto:ana@nexara.com.mx", ContactoRules.correo(" ana@nexara.com.mx "))
        assertNull(ContactoRules.correo("ana@"))
        assertNull(ContactoRules.correo("llamar a ana"))
        assertNull(ContactoRules.correo(null))
    }

    @Test
    fun laDireccionNecesitaAlgoQueBuscar() {
        assertNull(ContactoRules.mapa("—"))
        assertNull(ContactoRules.mapa("s/n"))
        assertEquals("geo:0,0?q=Reforma%20222", ContactoRules.mapa("  Reforma 222 "))
    }

    @Test
    fun comoLlegarPrefiereCoordenadasLuegoDireccionLuegoElNombre() {
        assertEquals("geo:0,0?q=19.04,-98.2", ContactoRules.comoLlegar(19.04, -98.2, "Calle 1 Puebla", "Cliente"))
        assertEquals("geo:0,0?q=Calle%201%20Puebla", ContactoRules.comoLlegar(null, null, "Calle 1 Puebla", "Cliente"))
        assertEquals("geo:0,0?q=Cl%C3%ADnica%20Santa%20Elena", ContactoRules.comoLlegar(null, 12.0, "—", "Clínica Santa Elena"))
        assertNull(ContactoRules.comoLlegar(null, null, null, null))
        assertNull(ContactoRules.comoLlegar(Double.NaN, 1.0, null, "  "))
        assertNull(ContactoRules.comoLlegar(null, null, "", "ab"))
    }

    @Test
    fun llegarYLlamarSoloDejaEsasDos() {
        val a = ContactoRules.llegarYLlamar("2221234567", "Reforma 222")
        assertEquals(listOf(ContactoRules.Tipo.LLAMAR, ContactoRules.Tipo.MAPA), a.map { it.tipo })
        assertEquals("Cómo llegar", ContactoRules.etiqueta(a[1], comoLlegar = true))
        assertEquals("Mapa", ContactoRules.etiqueta(a[1]))
        assertEquals("Llamar", ContactoRules.etiqueta(a[0], comoLlegar = true))
    }

    @Test
    fun escribirSoloConChatYNuncaAUnoMismo() {
        assertTrue(ContactoRules.persona(7L, 3L, null, hayChat = true).escribir)
        assertFalse("sin el módulo Chat no hay botón", ContactoRules.persona(7L, 3L, null, hayChat = false).escribir)
        assertFalse("nadie se escribe a sí mismo", ContactoRules.persona(3L, 3L, null, hayChat = true).escribir)
        assertFalse(ContactoRules.persona(null, 3L, null, hayChat = true).escribir)
        assertFalse(ContactoRules.persona(0L, 3L, null, hayChat = true).escribir)
        assertFalse(ContactoRules.persona(7L, 3L, null, hayChat = false).hay)
    }

    @Test
    fun llamarALaPersonaSoloSiHayTelefono() {
        val p = ContactoRules.persona(7L, 3L, "+52 222 123 4567", hayChat = false)
        assertEquals("tel:+522221234567", p.llamar)
        assertTrue(p.hay)
        assertNull(ContactoRules.persona(7L, 3L, "n/a", hayChat = true).llamar)
    }

    @Test
    fun nadieSeLlamaASiMismoYSinTelefonoNoHayLlamada() {
        // Tanda 2: el teléfono llega en Asistencia, Mi equipo, Desempeño y Usuarios; a uno mismo no se le ofrece llamarse.
        assertEquals("tel:2221234567", ContactoRules.llamarA(7L, 3L, "(222) 123 4567"))
        assertNull("uno mismo", ContactoRules.llamarA(3L, 3L, "(222) 123 4567"))
        assertNull("sin teléfono", ContactoRules.llamarA(7L, 3L, null))
        assertNull("teléfono que no sirve", ContactoRules.llamarA(7L, 3L, "n/a"))
        assertEquals("sin saber quién es, el teléfono basta", "tel:2221234567", ContactoRules.llamarA(null, 3L, "2221234567"))
        val propia = ContactoRules.persona(3L, 3L, "2221234567", hayChat = true)
        assertFalse(propia.hay)
        assertTrue(ContactoRules.persona(7L, 3L, "2221234567", hayChat = false).hay)
    }

    @Test
    fun copiarElRfcSinEspaciosNiGuiones() {
        assertEquals("XAXX010101000", ContactoRules.copiable("  XAXX010101000 "))
        assertNull(ContactoRules.copiable("—"))
        assertNull(ContactoRules.copiable("  "))
        assertNull(ContactoRules.copiable(null))
    }

    @Test
    fun saludosParaElBorradorDelChat() {
        assertEquals("Ana", ContactoRules.primerNombre("Ana María Pérez"))
        assertNull(ContactoRules.primerNombre("  "))
        assertEquals("Hola Ana, hoy no veo tu entrada registrada. ¿Todo bien?", ContactoRules.borradorSinEntrada("Ana Pérez"))
        assertEquals("Hola, hoy no veo tu entrada registrada. ¿Todo bien?", ContactoRules.borradorSinEntrada(null))
    }
}
