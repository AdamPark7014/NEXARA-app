package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.OtroProyectoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoEtapaDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoMiembroDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPersonaDto
import mx.nexara.mobile.nativeapp.ui.console.more.EdicionProyectoRules.Cambio
import mx.nexara.mobile.nativeapp.ui.console.more.EdicionProyectoRules.Metodo
import mx.nexara.mobile.nativeapp.ui.console.more.EdicionProyectoRules.Seccion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mismas expectativas que `EdicionProyectoTests.swift`. */
class EdicionProyectoRulesTest {
    private val r = EdicionProyectoRules
    private val etapa = ProyectoEtapaDto(
        id = 4, name = "Cableado", plannedDate = "2026-12-20T00:00:00.000Z", actualDate = "2026-12-21T00:00:00.000Z",
        status = "CUMPLIDO", responsable = ProyectoPersonaDto(id = 7, nombre = "Luis"),
    )

    @Test
    fun `dice que falta antes de mandar`() {
        assertEquals("Escribe al menos 3 letras.", r.falta(r.nueva(Seccion.ETAPAS).copy(titulo = " ab ")))
        assertNull(r.falta(r.nueva(Seccion.ALCANCE).copy(titulo = "Planos")))
        val equipo = r.nueva(Seccion.EQUIPO)
        assertEquals("Elige a la persona.", r.falta(equipo))
        assertTrue(r.falta(equipo.copy(persona = 3))!!.startsWith("Di qué hará"))
        assertNull(r.falta(equipo.copy(persona = 3, detalle = "Cableado")))
    }

    @Test
    fun `el alta manda solo lo escrito`() {
        assertEquals(
            Cambio(Metodo.AGREGAR, "hitos", mapOf("name" to "Entrega")),
            r.agregar(r.nueva(Seccion.ETAPAS).copy(titulo = " Entrega ")),
        )
        assertEquals(
            Cambio(Metodo.AGREGAR, "equipo", mapOf("userId" to 3L, "role" to "INGENIERO", "notas" to "Cableado", "moverDe" to listOf(9L))),
            r.agregar(r.nueva(Seccion.EQUIPO).copy(persona = 3, detalle = "Cableado"), listOf(9)),
        )
    }

    @Test
    fun `editar manda solo lo que cambio y sin cambios no manda nada`() {
        val antes = r.de(etapa)
        assertNull(r.cambiar(antes, antes))
        assertEquals(
            Cambio(Metodo.CAMBIAR, "hitos/4", mapOf("name" to "Cableado norte", "responsableId" to null)),
            r.cambiar(antes, antes.copy(titulo = "Cableado norte", persona = null)),
        )
    }

    @Test
    fun `quitar la fecha real regresa la etapa a pendiente`() {
        val antes = r.de(etapa)
        assertEquals(mapOf("actualDate" to null, "status" to "PENDIENTE"), r.cambiar(antes, antes.copy(diaReal = ""))?.cuerpo)
    }

    @Test
    fun `cumplir una etapa sin fecha pone la de hoy y no pisa la que ya tiene`() {
        assertEquals("2026-12-24", r.conEstado(r.nueva(Seccion.ETAPAS), "CUMPLIDO", "2026-12-24").diaReal)
        assertEquals("2026-12-21", r.conEstado(r.de(etapa), "CUMPLIDO", "2026-12-24").diaReal)
    }

    @Test
    fun `en el equipo se cambia por persona y al responsable no se le saca`() {
        val p = ProyectoDetalleDto(responsable = ProyectoPersonaDto(id = 7))
        val luis = r.de(ProyectoMiembroDto(id = 50, userId = 7, role = "RESPONSABLE"))
        val ana = r.de(ProyectoMiembroDto(id = 51, user = ProyectoPersonaDto(id = 8, nombre = "Ana"), role = "APOYO", notas = "Planos"))
        assertTrue(r.esResponsable(p, luis))
        assertFalse(r.esResponsable(p, ana))
        assertEquals("equipo/8", r.quitar(ana).ruta)
        assertEquals(Cambio(Metodo.CAMBIAR, "equipo/8", mapOf("notas" to "Pruebas", "role" to "INSTALADOR")), r.cambiar(ana, ana.copy(detalle = "Pruebas", opcion = "INSTALADOR")))
    }

    @Test
    fun `la ficha lleva la version y revisa las fechas`() {
        val antes = r.ficha(ProyectoDetalleDto(title = "IPADE", startDate = "2026-12-01T00:00:00.000Z", endDate = "2026-12-30T00:00:00.000Z", objective = "x"))
        assertNull(r.cambiarFicha(antes, antes, "v1"))
        assertEquals(mapOf("objective" to null, "endDate" to "2027-01-05", "versionEsperada" to "v1"), r.cambiarFicha(antes, antes.copy(objetivo = " ", fin = "2027-01-05"), "v1"))
        assertEquals("El fin no puede ser antes del inicio.", r.faltaEnFicha(antes.copy(fin = "2026-11-30")))
    }

    @Test
    fun `al cambiar de responsable el anterior queda de coordinador`() {
        val despues = ProyectoDetalleDto(
            responsable = ProyectoPersonaDto(id = 8),
            members = listOf(ProyectoMiembroDto(userId = 7, role = "RESPONSABLE"), ProyectoMiembroDto(userId = 8, role = "RESPONSABLE")),
        )
        assertEquals(Cambio(Metodo.CAMBIAR, "equipo/7", mapOf("role" to "COORDINADOR")), r.anteriorACoordinador(7, despues))
        assertNull(r.anteriorACoordinador(8, despues))
        assertNull(r.anteriorACoordinador(null, despues))
    }

    @Test
    fun `avisa en que otros proyectos esta y de cuales sale`() {
        val cruza = OtroProyectoDto(
            proyectoId = 9, titulo = "IPADE", cliente = "IPADE", inicioPlaneado = "2027-01-15T00:00:00.000Z", finPlaneado = "2027-02-10T00:00:00.000Z",
            seCruza = true, actividadesAbiertas = 3, enEquipo = true, diasDeAtrasoSiSale = 5,
        )
        assertEquals(
            "Ana está en «IPADE» (IPADE) del 15 ene al 10 feb: se cruza con las fechas de este, con 3 actividades abiertas allá. Si sale, ese proyecto se atrasa 5 días.",
            r.fraseDeOtroProyecto("Ana", cruza),
        )
        val aparte = cruza.copy(proyectoId = 10, seCruza = false)
        assertTrue(r.fraseDeOtroProyecto("Ana", aparte).endsWith("no se cruza con este, puede estar en los dos."))
        val suyo = cruza.copy(proyectoId = 11, esResponsable = true)
        assertEquals(listOf(cruza, aparte), r.movibles(true, listOf(cruza, aparte, suyo)))
        assertEquals(emptyList<OtroProyectoDto>(), r.movibles(false, listOf(cruza)))
        assertEquals(listOf(9L), r.saleDe(listOf(cruza, aparte)))
    }

    @Test
    fun `ligar manda cada actividad una vez y dice por que no se puede`() {
        val c = r.ligar(listOf(9L, 4L, 9L))
        assertEquals("ligar-actividades", c.ruta)
        assertEquals(mapOf("activityIds" to listOf(4L, 9L)), c.cuerpo)
        assertEquals(null, r.noSePuedeLigar("ACTIVE", "2027-01-01", "2027-02-01"))
        assertEquals("Reabre el proyecto antes de ligar actividades.", r.noSePuedeLigar("COMPLETED", "2027-01-01", "2027-02-01"))
        assertEquals("Completa las fechas del proyecto para buscar actividades.", r.noSePuedeLigar("PLANNING", "2027-01-01", null))
    }
}
