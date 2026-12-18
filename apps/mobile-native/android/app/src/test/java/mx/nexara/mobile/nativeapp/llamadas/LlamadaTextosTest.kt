package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitadoDto
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los textos de la pantalla de llamada dicen lo mismo que la web (`apps/web/lib/llamadas-api.ts`). */
class LlamadaTextosTest {
    @Test
    fun tipoDeLlamada() {
        assertEquals("Cliente · Soporte", LlamadaTextos.tipo("CLIENTE", "SOPORTE", false))
        assertEquals("Cliente", LlamadaTextos.tipo("CLIENTE", null, false))
        assertEquals("Videollamada de reunión", LlamadaTextos.tipo("REUNION", null, true))
        assertEquals("Videollamada", LlamadaTextos.tipo("INTERNA", null, true))
        assertEquals("Llamada", LlamadaTextos.tipo(null, null, false))
    }

    @Test
    fun tituloNombraALosDemas() {
        val l = LlamadaDto(
            origen = "INTERNA",
            participantes = listOf(
                ParticipanteDto(userId = 1, nombre = "Lorenzo Acosta", estado = "DENTRO"),
                ParticipanteDto(userId = 8, nombre = "Jorge Andrade", estado = "DENTRO"),
                ParticipanteDto(userId = 6, nombre = "Diana Guerrero", estado = "SONANDO"),
                ParticipanteDto(userId = 5, nombre = "Marisol Gil", estado = "SALIO"),
            ),
        )
        assertEquals("Jorge, Diana", LlamadaTextos.titulo(l, 1))
        assertEquals("ACME", LlamadaTextos.titulo(LlamadaDto(origen = "CLIENTE", cliente = "ACME"), 1))
        assertEquals("Llamada", LlamadaTextos.titulo(LlamadaDto(origen = "INTERNA"), 1))
    }

    @Test
    fun cronometroEInicales() {
        assertEquals("00:00", LlamadaTextos.cronometro(-5))
        assertEquals("02:14", LlamadaTextos.cronometro(134))
        assertEquals("1:00:05", LlamadaTextos.cronometro(3605))
        assertEquals("CJ", LlamadaTextos.iniciales("Carla Jiménez Álvarez"))
        assertEquals("·", LlamadaTextos.iniciales("  "))
    }

    @Test
    fun fechaIso() {
        assertEquals(1_797_408_000_000L, LlamadaTextos.isoAMs("2026-12-16T08:00:00.000Z"))
        assertEquals(1_797_408_000_000L, LlamadaTextos.isoAMs("2026-12-16T08:00:00Z"))
        assertEquals(1_797_408_000_123L, LlamadaTextos.isoAMs("2026-12-16T08:00:00.123456Z"))
        assertNull(LlamadaTextos.isoAMs("ayer"))
        assertNull(LlamadaTextos.isoAMs(null))
    }

    @Test
    fun aQuienLeSuena() {
        assertEquals(listOf(8L), LlamadaTextos.destinatarios("DIRECT", 8, null, 1, false))
        assertEquals(emptyList<Long>(), LlamadaTextos.destinatarios("DIRECT", 8, null, 1, true))
        assertEquals(listOf(5L, 6L), LlamadaTextos.destinatarios("PRIVATE", null, listOf(1, 5, 6, 5), 1, false))
        assertEquals(emptyList<Long>(), LlamadaTextos.destinatarios("PUBLIC", null, (1L..20L).toList(), 1, false))
    }

    /** Adam, 18-12-2026: llamada grupal solo entre trabajadores; con un cliente en la conversación no se llama. */
    @Test
    fun conUnClienteNoSeLlama() {
        assertEquals(emptyList<Long>(), LlamadaTextos.destinatarios("PRIVATE", null, listOf(1, 5, 6), 1, false, conCliente = true))
        assertEquals(emptyList<Long>(), LlamadaTextos.destinatarios("DIRECT", 8, null, 1, false, conCliente = true))
        assertTrue(LlamadaTextos.conversacionConCliente(null, "servicio-12"))
        assertTrue(LlamadaTextos.conversacionConCliente(null, "mesa-clientes"))
        assertFalse(LlamadaTextos.conversacionConCliente(null, "soporte"))
        assertFalse(LlamadaTextos.conversacionConCliente(null, null))
        assertFalse("manda lo que dice el servidor", LlamadaTextos.conversacionConCliente(false, "servicio-12"))
        assertTrue(LlamadaTextos.conversacionConCliente(true, null))
    }

    @Test
    fun invitarClienteEnPalabras() {
        val c = ClienteInvitableDto(clienteId = 31, nombre = "Clínica Norte", contacto = "Laura Méndez", conPortal = true, conCorreo = true)
        assertEquals("Le llega a su portal y a su correo", LlamadaTextos.comoLlegaInvitacion(c))
        assertEquals("Le llega a su correo", LlamadaTextos.comoLlegaInvitacion(c.copy(conPortal = false)))
        assertEquals("Sin portal ni correo: comparte el enlace", LlamadaTextos.comoLlegaInvitacion(c.copy(conPortal = null, conCorreo = false)))
        assertEquals(1, LlamadaTextos.filtrarClientes(listOf(c), "clinica").size)
        assertEquals(1, LlamadaTextos.filtrarClientes(listOf(c), "LAURA").size)
        assertEquals(0, LlamadaTextos.filtrarClientes(listOf(c), "otro").size)
        val r = ClienteInvitadoDto(cliente = "Clínica Norte", link = "https://nexara.com.mx/sala/K7P-42Q", enSala = true, porCorreo = false)
        assertEquals("Listo. Clínica Norte ya tiene el enlace en su portal.", LlamadaTextos.avisoDeInvitacion(r))
        assertTrue(LlamadaTextos.avisoDeInvitacion(r.copy(enSala = false)).endsWith("https://nexara.com.mx/sala/K7P-42Q"))
    }

    @Test
    fun erroresEnPalabras() {
        assertEquals("El servidor de video aún no está listo.", LlamadaTextos.error("HTTP 503 "))
        assertEquals("Sin señal. Intenta de nuevo.", LlamadaTextos.error("Unable to resolve host \"app.nexara.com.mx\""))
        assertEquals("No se pudo. Intenta de nuevo.", LlamadaTextos.error(null))
    }

    @Test
    fun cadaLlamadaTieneSuNotificacion() {
        assertNotEquals(LlamadaTextos.idNotificacion(1), LlamadaTextos.idNotificacion(2))
        assertEquals(LlamadaTextos.idNotificacion(7), LlamadaTextos.idNotificacion(7))
    }

    private val equipo = listOf(
        ColegaDto(id = 1, nombre = "Daniela Cruz", puesto = "RH"),
        ColegaDto(id = 2, nombre = "Miguel Ángel Torres", puesto = "Director", area = "DIRECCION", areaNombre = "Dirección"),
        ColegaDto(id = 3, nombre = "Liz Paredes", puesto = "Ventas", area = "COMERCIAL", areaNombre = "Clientes y cotizaciones"),
        ColegaDto(id = 4, nombre = "Teresa Ruiz", puesto = "Soporte técnico", area = "SOPORTE", areaNombre = "Soporte"),
        ColegaDto(id = 5, nombre = "Antonio Gómez", area = "SOPORTE", areaNombre = "Soporte", enLlamada = true),
        ColegaDto(id = null, nombre = "Sin id"),
    )

    @Test
    fun colegasPorAreaEnElOrdenDeLaWeb() {
        val g = LlamadaTextos.gruposColegas(equipo, emptySet(), "")
        assertEquals(listOf("Soporte", "Clientes y cotizaciones", "Dirección", "Todo el equipo"), g.map { it.nombre })
        assertEquals(listOf(4L, 5L), g[0].gente.map { it.id })
        assertEquals(listOf(1L), g[3].gente.map { it.id })
    }

    @Test
    fun colegasSinQuienYaEstaYBuscaSinAcentos() {
        val g = LlamadaTextos.gruposColegas(equipo, setOf(4L), "")
        assertEquals(listOf(5L), g[0].gente.map { it.id })
        assertEquals(listOf(2L), LlamadaTextos.gruposColegas(equipo, emptySet(), "angel").flatMap { it.gente }.map { it.id })
        assertEquals(listOf(3L), LlamadaTextos.gruposColegas(equipo, emptySet(), "COTIZACIÓN").flatMap { it.gente }.map { it.id })
        assertEquals(emptyList<Any>(), LlamadaTextos.gruposColegas(equipo, setOf(1L, 2L, 3L, 4L, 5L), ""))
    }

    @Test
    fun colegasDeUnApiViejoVanEnTodoElEquipo() {
        val viejo = listOf(ColegaDto(id = 9, nombre = "Rosa"), ColegaDto(id = 10, nombre = "Luis"))
        val g = LlamadaTextos.gruposColegas(viejo, emptySet(), "")
        assertEquals(listOf("Todo el equipo"), g.map { it.nombre })
        assertEquals("libre", LlamadaTextos.detalleColega(viejo[0]))
    }

    @Test
    fun detalleYNombreDePila() {
        assertEquals("Soporte técnico · libre", LlamadaTextos.detalleColega(equipo[3]))
        assertEquals("en otra llamada", LlamadaTextos.detalleColega(equipo[4]))
        assertEquals("Miguel", LlamadaTextos.pila("  Miguel Ángel Torres"))
        assertEquals("", LlamadaTextos.pila(null))
    }

    @Test
    fun dispositivosCercanosSoloConAudifonosYSinPermiso() {
        assertTrue(LlamadaTextos.pedirCercanos(sdk = 33, hayAudifonos = true, concedido = false, yaDijoQueNo = false))
        assertFalse(LlamadaTextos.pedirCercanos(sdk = 30, hayAudifonos = true, concedido = false, yaDijoQueNo = false))
        assertFalse(LlamadaTextos.pedirCercanos(sdk = 33, hayAudifonos = false, concedido = false, yaDijoQueNo = false))
        assertFalse(LlamadaTextos.pedirCercanos(sdk = 33, hayAudifonos = true, concedido = true, yaDijoQueNo = false))
        assertFalse(LlamadaTextos.pedirCercanos(sdk = 33, hayAudifonos = true, concedido = false, yaDijoQueNo = true))
        assertTrue(LlamadaTextos.CERCANOS_TEXTO.contains("Dispositivos cercanos"))
    }
}
