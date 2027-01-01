package mx.nexara.mobile.nativeapp.ui.console.activities

import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Actividades en lenguaje de lista (maqueta v4, 24-12-2026). El mismo contrato que `ActividadesListaReglasTests.swift`. */
class ActividadesListaRulesTest {
    /** Viernes 18-dic-2026, 15:00 en México. */
    private val ahora = Instant.parse("2026-12-18T21:00:00Z")
    private val entrada = "2026-12-18T16:00:00.000Z"

    private fun persona(
        id: Long,
        status: String,
        entrada: String? = null,
        salida: String? = null,
        libreDesde: String? = null,
        tarde: Double? = null,
        abierta: TeamBoardOpenActivityDto? = null,
    ) = TeamBoardUserDto(
        id = id, nombre = "Persona $id", status = status, entradaHoyAtJson = entrada, salidaHoyAt = salida, idleSinceAt = libreDesde,
        currentLateMinutes = tarde, openActivities = listOfNotNull(abierta),
    )

    @Test
    fun losChipsSoloEnsenanLoQueHay() {
        assertEquals(listOf("Hoy"), ActividadesListaRules.chips(4, 0, 0, 0).map { it.etiqueta })
        assertEquals(listOf("Hoy", "Próximas", "Hechas", "En seguimiento"), ActividadesListaRules.chips(4, 2, 1, 1).map { it.etiqueta })
        assertNull(ActividadesListaRules.chips(0, 2, 0, 0).first().conteo)
    }

    @Test
    fun proximaEsLaQueEmpiezaOtroDiaYNadieHaTocado() {
        val manana = MyActivityItemDto(id = 1, fechaInicio = "2026-12-19T16:30:00.000Z")
        assertTrue(ActividadesListaRules.esProxima(manana, ahora))
        assertFalse(ActividadesListaRules.esProxima(manana.copy(enCurso = true), ahora))
        assertFalse(ActividadesListaRules.esProxima(manana.copy(fechaInicio = "2026-12-18T23:30:00.000Z"), ahora))
        // Atrasada de ayer o sin fecha: es de hoy, hay que atenderla.
        assertFalse(ActividadesListaRules.esProxima(manana.copy(fechaInicio = "2026-12-17T16:30:00.000Z"), ahora))
        assertFalse(ActividadesListaRules.esProxima(manana.copy(fechaInicio = null), ahora))
    }

    @Test
    fun elRenglonDiceCuandoYDonde() {
        val hoy = MyActivityItemDto(id = 1, fechaInicio = "2026-12-18T16:30:00.000Z", cliente = "IPADE Santa Fe")
        assertEquals("10:30 · IPADE Santa Fe", ActividadesListaRules.detalle(hoy, ahora))
        assertEquals("Mañana 10:30", ActividadesListaRules.detalle(MyActivityItemDto(id = 2, fechaInicio = "2026-12-19T16:30:00.000Z"), ahora))
        // Sin hora de inicio se dice cuándo se entrega, no el puro título.
        assertEquals("Entrega hoy 15:09", ActividadesListaRules.detalle(MyActivityItemDto(id = 3, fechaMaxima = "2026-12-18T21:09:00.000Z"), ahora))
    }

    @Test
    fun soloLoQuePideAtencionLlevaPalabraDeColor() {
        assertNull(ActividadesListaRules.alerta(MyActivityItemDto(id = 1, estatus = "Pendiente", semaforo = "verde")))
        assertEquals(ActividadesListaRules.Linea("Atrasada", NxTone.Danger), ActividadesListaRules.alerta(MyActivityItemDto(id = 1, semaforo = "rojo")))
        assertEquals("Por repartir", ActividadesListaRules.alerta(MyActivityItemDto(id = 1, porRepartir = true, semaforo = "rojo"))?.texto)
        assertEquals("Urgente", ActividadesListaRules.alerta(MyActivityItemDto(id = 1, prioridad = "Alta"))?.texto)
    }

    @Test
    fun laLineaDeCadaPersona() {
        val tarde = persona(1, "atrasado", entrada, tarde = 25.0, abierta = TeamBoardOpenActivityDto(id = 9, titulo = "Cableado IPADE"))
        assertEquals(ActividadesListaRules.Linea("Atrasada 25 min · Cableado IPADE", NxTone.Danger), ActividadesListaRules.persona(tarde, ahora))
        val trabaja = persona(2, "activo", entrada, abierta = TeamBoardOpenActivityDto(id = 9, titulo = "Instalación de cámaras", cliente = "IPADE", progressPct = 50.0))
        assertEquals(ActividadesListaRules.Linea("IPADE · Instalación de cámaras"), ActividadesListaRules.persona(trabaja, ahora))
        assertEquals("50 %", ActividadesListaRules.avance(trabaja))
        assertEquals("Sin entrada hoy", ActividadesListaRules.persona(persona(3, "sin_actividad"), ahora).texto)
        val parado = persona(4, "sin_actividad", entrada, libreDesde = "2026-12-18T19:50:00.000Z")
        assertEquals(ActividadesListaRules.Linea("Sin actividad hace 1 h 10 min", NxTone.Warning), ActividadesListaRules.persona(parado, ahora))
    }

    @Test
    fun enLosGruposNoFaltaNiSeRepiteNadie() {
        val g = ActividadesListaRules.grupos(
            listOf(
                persona(1, "activo", entrada),
                persona(2, "atrasado", entrada),
                persona(3, "sin_actividad"),
                persona(4, "sin_actividad", entrada, salida = "2026-12-18T20:00:00.000Z"),
                persona(5, "libre", entrada),
                persona(6, "activo", entrada, abierta = TeamBoardOpenActivityDto(id = 9, titulo = "Plan de mañana")),
                persona(7, "activo", entrada, abierta = TeamBoardOpenActivityDto(id = 8, titulo = "Rack", estatus = "Por Validar", progressPct = 100.0)),
            ),
            ahora,
        )
        assertEquals(listOf(6L), g.porEmpezar.map { it.id })
        assertEquals(listOf(2L, 3L), g.necesitan.map { it.id })
        assertEquals(listOf(1L), g.trabajando.map { it.id })
        assertEquals(listOf(7L, 4L, 5L), g.demas.map { it.id })
        assertEquals("En revisión · Rack", ActividadesListaRules.persona(g.demas.first(), ahora).texto)
        assertNull(ActividadesListaRules.avance(g.demas.first()))
        // Su ficha dice lo mismo que su renglón.
        assertEquals("En revisión", ActividadesListaRules.estadoDeFicha(g.demas.first(), ahora).texto)
        assertEquals("Por empezar", ActividadesListaRules.estadoDeFicha(g.porEmpezar.first(), ahora).texto)
        assertEquals("Activo", ActividadesListaRules.estadoDeFicha(g.trabajando.first(), ahora).texto)
        // Entregó una y le falta empezar la otra: no está trabajando en la entregada.
        val mixta = persona(8, "activo", entrada).copy(
            openActivities = listOf(
                TeamBoardOpenActivityDto(id = 8, titulo = "Rack", estatus = "Por Validar", progressPct = 100.0),
                TeamBoardOpenActivityDto(id = 9, titulo = "Grabador", estatus = "Pendiente"),
            ),
        )
        assertTrue(ActividadesListaRules.porEmpezar(mixta))
        assertEquals("Por empezar · Grabador", ActividadesListaRules.persona(mixta, ahora).texto)
    }

    @Test
    fun porUnaSolaNoSeEscondeNada() {
        assertEquals(6, ActividadesListaRules.recorte((1..6).toList(), 5, false).size)
        assertEquals(5, ActividadesListaRules.recorte((1..7).toList(), 5, false).size)
        assertEquals(7, ActividadesListaRules.recorte((1..7).toList(), 5, true).size)
    }
}
