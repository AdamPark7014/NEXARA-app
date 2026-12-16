package mx.nexara.mobile.nativeapp.ui.chat

import mx.nexara.mobile.nativeapp.data.api.MesaAutorDto
import mx.nexara.mobile.nativeapp.data.api.MesaHiloDto
import mx.nexara.mobile.nativeapp.data.api.MesaMensajeDto
import mx.nexara.mobile.nativeapp.data.api.MesaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.MesaPersonalDto
import mx.nexara.mobile.nativeapp.data.api.MesaUltimoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mesa de clientes en el teléfono: mismas reglas que `apps/web/lib/mesa-clientes.ts`. */
class ChatMesaTest {

    private val christian = MesaPersonaDto(1, "Christian Ruiz", "Director General", gerencia = true)
    private val daniela = MesaPersonaDto(9, "Daniela Soto Marín", "Ventas")
    private val luis = MesaPersonaDto(10, "Luis Aguilar", "Operaciones")
    private val monica = MesaPersonaDto(11, "Mónica Reyes", "Administración")

    private fun hilo(
        personas: List<MesaPersonaDto> = emptyList(),
        telefono: String? = "222 123 4567",
        correo: String? = null,
        whatsapp: String? = "https://wa.me/522221234567",
        ultimo: MesaUltimoDto? = null,
    ) = MesaHiloDto(leadId = 41, audienciaId = 500, nombre = "Ana López", telefono = telefono, correo = correo, whatsapp = whatsapp, personas = personas, ultimo = ultimo)

    @Test
    fun `el canal de prospectos se reconoce por su slug`() {
        assertTrue(ChatMesa.esMesa("mesa-clientes"))
        assertFalse(ChatMesa.esMesa("servicio-12"))
        assertFalse(ChatMesa.esMesa("general"))
        assertFalse(ChatMesa.esMesa(null))
    }

    @Test
    fun `quien atiende - nadie mientras solo esta gerencia, despues por nombre de pila`() {
        assertEquals(ChatMesa.Atiende("Sin asignar", false), ChatMesa.quienAtiende(listOf(christian)))
        assertEquals(ChatMesa.Atiende("Atiende Daniela", true), ChatMesa.quienAtiende(listOf(christian, daniela)))
        assertEquals(ChatMesa.Atiende("Atienden Daniela y Luis", true), ChatMesa.quienAtiende(listOf(christian, daniela, luis)))
        assertEquals(ChatMesa.Atiende("Atienden Daniela y 2 más", true), ChatMesa.quienAtiende(listOf(christian, daniela, luis, monica)))
        assertEquals(ChatMesa.Atiende("Atiende Alguien", true), ChatMesa.quienAtiende(listOf(MesaPersonaDto(5, null, null))))
    }

    @Test
    fun `el dato de contacto que se ensena - WhatsApp, si no correo, si no se dice que falta`() {
        assertEquals("222 123 4567", ChatMesa.contacto(hilo()))
        assertEquals("ana@empresa.mx", ChatMesa.contacto(hilo(telefono = null, correo = "ana@empresa.mx")))
        assertEquals("Sin datos de contacto", ChatMesa.contacto(hilo(telefono = null, correo = null)))
        assertEquals("Sin datos de contacto", ChatMesa.contacto(hilo(telefono = "  ", correo = "")))
    }

    @Test
    fun `lo ultimo del hilo en una linea`() {
        fun de(u: MesaUltimoDto?) = ChatMesa.resumenDeUltimo(hilo(ultimo = u))
        assertEquals("Mariana: Ya le escribí.", de(MesaUltimoDto("Ya le escribí.\nMañana le marco.", "2026-12-16T15:00:00.000Z", "Mariana Estrada Robles")))
        // La ficha repite el nombre que la fila ya trae: se queda en de dónde llegó.
        assertEquals("Nuevo, llegó del sitio", de(MesaUltimoDto("Prospecto nuevo desde el sitio: Luis Pérez\nCorreo: luis@empresa.mx", "t", "Asistente NEXARA")))
        assertEquals("Volvió a escribir desde el sitio", de(MesaUltimoDto("Luis Pérez volvió a escribir desde el sitio.\n\nLo que preguntó", "t", "Asistente NEXARA")))
        assertEquals(
            "Mariana Estrada entra a este hilo para atender a Luis Pérez. Solo lo ven quienes están en él.",
            de(MesaUltimoDto("Mariana Estrada entra a este hilo para atender a Luis Pérez. Solo lo ven quienes están en él.", "t", "Asistente NEXARA")),
        )
        assertEquals("Sin notas todavía", de(null))
    }

    @Test
    fun `iniciales del prospecto`() {
        assertEquals("AL", ChatMesa.iniciales("Ana López Herrera"))
        assertEquals("L", ChatMesa.iniciales("  luis "))
        assertEquals("?", ChatMesa.iniciales(null))
        assertEquals("?", ChatMesa.iniciales("   "))
    }

    @Test
    fun `a quien se puede agregar - el personal que todavia no esta en el hilo`() {
        val personal = listOf(MesaPersonalDto(1, "Christian Ruiz", null), MesaPersonalDto(9, "Daniela Soto", "Ventas"), MesaPersonalDto(10, "Luis Aguilar", null))
        assertEquals(listOf(10L), ChatMesa.porAgregar(personal, hilo(listOf(christian, daniela))).map { it.id })
        assertEquals(emptyList<Long>(), ChatMesa.porAgregar(emptyList(), hilo(listOf(christian))).map { it.id })
    }

    @Test
    fun `solo quien lleva la mesa quita gente, y a gerencia no se le quita`() {
        assertTrue(ChatMesa.sePuedeQuitar(lleva = true, persona = daniela))
        assertFalse(ChatMesa.sePuedeQuitar(lleva = true, persona = christian))
        assertFalse(ChatMesa.sePuedeQuitar(lleva = false, persona = daniela))
    }

    @Test
    fun `el aviso de que el prospecto no lee el hilo usa su nombre de pila`() {
        assertEquals(
            "Ana no lee este hilo. Contéstale por WhatsApp y anota aquí en qué quedaron.",
            ChatMesa.avisoInterno(hilo()),
        )
        assertEquals(
            "Ana no lee este hilo. Contéstale por correo y anota aquí en qué quedaron.",
            ChatMesa.avisoInterno(hilo(telefono = null, whatsapp = null, correo = "ana@empresa.mx")),
        )
        assertEquals(
            "Ana no lee este hilo. Anota aquí lo que se vaya sabiendo.",
            ChatMesa.avisoInterno(hilo(telefono = null, whatsapp = null, correo = null)),
        )
    }

    @Test
    fun `el hilo abierto se conserva cuando la lista se refresca y se suelta si ya no esta`() {
        val a = hilo().copy(leadId = 6)
        val b = hilo().copy(leadId = 7)
        assertEquals(7L, ChatMesa.hiloVigente(listOf(a, b), elegido = 7)?.leadId)
        assertNull(ChatMesa.hiloVigente(listOf(a), elegido = 7))
        assertNull(ChatMesa.hiloVigente(listOf(a, b), elegido = null))
    }

    private fun nota(id: Long, cuando: String, autorId: Long? = 9, asistente: Boolean = false) =
        MesaMensajeDto(id = id, texto = "nota $id", cuando = cuando, asistente = asistente, autor = MesaAutorDto(id = autorId, nombre = "Daniela Soto"))

    @Test
    fun `las notas del hilo llevan un separador al empezar cada dia`() {
        val notas = listOf(
            nota(1, "2026-12-15T18:00:00.000Z", autorId = null, asistente = true),
            nota(2, "2026-12-15T18:05:00.000Z"),
            nota(3, "2026-12-16T09:00:00.000Z"),
        )
        val filas = ChatMesa.conDias(notas) { it.take(10) }
        assertEquals(listOf("dia:2026-12-15", "1", "2", "dia:2026-12-16", "3"), filas.map { f -> f.dia?.let { "dia:$it" } ?: f.nota!!.id.toString() })
        assertEquals("2026-12-15T18:00:00.000Z", filas[0].fecha)
        assertEquals("2026-12-16T09:00:00.000Z", filas[3].fecha)
        assertTrue(ChatMesa.conDias(emptyList()) { it }.isEmpty())
    }

    @Test
    fun `una nota es mia si la escribi yo, nunca la ficha del asistente`() {
        assertTrue(ChatMesa.esMia(nota(2, "t", autorId = 9), yoId = 9))
        assertFalse(ChatMesa.esMia(nota(2, "t", autorId = 10), yoId = 9))
        assertFalse(ChatMesa.esMia(nota(1, "t", autorId = null, asistente = true), yoId = 9))
        // La ficha la publica el asistente a nombre de alguien: aunque traiga mi id, no es mía.
        assertFalse(ChatMesa.esMia(nota(1, "t", autorId = 9, asistente = true), yoId = 9))
    }

    @Test
    fun `la nota recien guardada entra al final y no se repite si el refresco ya la trajo`() {
        val antes = listOf(nota(1, "t"), nota(2, "t"))
        assertEquals(listOf(1L, 2L, 3L), ChatMesa.trasGuardar(antes, nota(3, "t")).map { it.id })
        assertEquals(listOf(1L, 2L), ChatMesa.trasGuardar(antes, nota(2, "t")).map { it.id })
        assertEquals(listOf(5L), ChatMesa.trasGuardar(null, nota(5, "t")).map { it.id })
    }

    @Test
    fun `quitar a alguien se confirma con su nombre y se avisa con su nombre de pila`() {
        assertEquals("¿Quitar a Daniela Soto Marín del hilo?", ChatMesa.tituloQuitar(daniela))
        assertEquals("¿Quitar a esta persona del hilo?", ChatMesa.tituloQuitar(MesaPersonaDto(12, null, null)))
        assertEquals("Daniela dejará de ver este hilo. Lo que ya escribió se queda.", ChatMesa.textoQuitar(daniela))
        assertEquals("Daniela ya no ve este hilo.", ChatMesa.yaNoVe(daniela.nombre))
        assertEquals("Luis ya ve este hilo.", ChatMesa.yaVe(luis.nombre))
        assertEquals("Mónica Reyes · Administración", ChatMesa.renglonDePersonal(MesaPersonalDto(11, "Mónica Reyes", "Administración")))
        assertEquals("Persona 12", ChatMesa.renglonDePersonal(MesaPersonalDto(12, null, null)))
    }
}
