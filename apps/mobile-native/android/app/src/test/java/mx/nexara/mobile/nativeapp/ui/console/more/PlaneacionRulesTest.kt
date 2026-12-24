package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.GuardarPlaneacionRequest
import mx.nexara.mobile.nativeapp.data.api.PartidaDeLaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.PartidaDelPlanDto
import mx.nexara.mobile.nativeapp.data.api.PartidaDelRepartoDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPlanRequest
import mx.nexara.mobile.nativeapp.data.api.PersonaDelRepartoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPlaneacionDto
import mx.nexara.mobile.nativeapp.data.api.RepartoDelPlanDto
import mx.nexara.mobile.nativeapp.data.api.RepartoPersonaRequest
import mx.nexara.mobile.nativeapp.ui.console.more.PlaneacionRules.Celda
import mx.nexara.mobile.nativeapp.ui.console.more.PlaneacionRules.Fila
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaneacionRulesTest {
    private val nuevo = PlaneacionRules.formulario(
        ProyectoPlaneacionDto(
            tienePlan = false,
            sugeridas = listOf(PartidaDelPlanDto("Cámaras", 0.0, 1.5), PartidaDelPlanDto("Cable (metros)", 0.0, 0.05)),
            personas = 1, jornada = 8.0, jornadaMaxima = 12.0, diasPorSemana = 6, turno = "DIA",
        ),
    )

    @Test
    fun `empieza con lo sugerido y solo manda lo que lleva cantidad`() {
        assertEquals(listOf("Cámaras", "Cable (metros)"), nuevo.filas.map { it.concepto })
        assertEquals("", nuevo.filas[0].cantidad)
        assertEquals("Escribe al menos una cantidad", PlaneacionRules.problema(nuevo))
        val f = nuevo.cambiar(nuevo.filas[0].copy(cantidad = "20")).copy(personas = "2", deNoche = true)
        assertNull(PlaneacionRules.problema(f))
        assertEquals("30 horas de trabajo: 15 por persona, 2 días de jornada.", PlaneacionRules.resumen(f))
        assertEquals(
            GuardarPlaneacionRequest(false, "NOCHE", 8, 2, 6, listOf(PartidaPlanRequest("Cámaras", 20.0, 1.5))),
            PlaneacionRules.cuerpo(f),
        )
    }

    @Test
    fun `dice que no cuadra`() {
        fun con(x: Fila) = PlaneacionRules.problema(nuevo.copy(filas = listOf(x)))
        assertEquals("Escribe cuántas personas van, de 1 a 200", PlaneacionRules.problema(nuevo.copy(personas = "0")))
        assertEquals("Las horas por día van de 1 a 12", PlaneacionRules.problema(nuevo.copy(jornada = "13")))
        assertEquals("Revisa la cantidad de «Cámaras»", con(Fila(1, "Cámaras", "x")))
        assertEquals("Falta decir qué es lo que lleva 4", con(Fila(1, " ", "4")))
        assertEquals("Escribe cuántas horas lleva cada unidad de «Cámaras»", con(Fila(1, "Cámaras", "4", "")))
        val dos = nuevo.copy(filas = listOf(Fila(1, "Cámaras", "4"), Fila(2, "cámaras ", "2")))
        assertEquals("«cámaras» está dos veces: júntalos en uno", PlaneacionRules.problema(dos))
    }

    @Test
    fun `vaciar un plan guardado se permite y se avisa`() {
        val vacio = nuevo.copy(conPlan = true)
        assertNull(PlaneacionRules.problema(vacio))
        assertEquals("Sin cantidades, el proyecto se queda sin plan.", PlaneacionRules.resumen(vacio))
        assertTrue(PlaneacionRules.cuerpo(vacio).partidas.isEmpty())
    }

    private val plan = ProyectoPlaneacionDto(
        tienePlan = true,
        partidas = listOf(PartidaDelPlanDto("Cámaras", 20.0, 2.0)),
        jornada = 8.0, horasPersona = 40.0, horasReales = 12.5,
        reparto = RepartoDelPlanDto(
            origen = "AJUSTADO", dias = 2,
            personas = listOf(
                PersonaDelRepartoDto(5, "Ana", listOf(PartidaDeLaPersonaDto("Cámaras", 10.0))),
                PersonaDelRepartoDto(6, "Beto", listOf(PartidaDeLaPersonaDto("Cámaras", 0.0))),
            ),
            partidas = listOf(PartidaDelRepartoDto("Cámaras", 20.0)),
        ),
    )

    @Test
    fun `el reparto dice lo que falta y no deja pasarse`() {
        assertTrue(PlaneacionRules.sePuedeRepartir(plan))
        val celdas = PlaneacionRules.celdas(plan)
        assertEquals("10", celdas[Celda(5, "Cámaras")])
        assertEquals(listOf("Faltan 10 de «Cámaras» por repartir."), PlaneacionRules.porRepartir(plan, celdas))
        assertNull(PlaneacionRules.problemaDelReparto(plan, celdas))
        assertEquals("Repartiste 21 de «Cámaras» y el plan tiene 20", PlaneacionRules.problemaDelReparto(plan, celdas + (Celda(6, "Cámaras") to "11")))
        assertEquals("Revisa «Cámaras» de Beto", PlaneacionRules.problemaDelReparto(plan, celdas + (Celda(6, "Cámaras") to "x")))
        assertEquals(listOf(RepartoPersonaRequest(5, "Cámaras", 10.0)), PlaneacionRules.cuerpoDelReparto(plan, celdas).reparto)
    }

    @Test
    fun `avisa a quien no le cabe en su jornada`() {
        val celdas = PlaneacionRules.celdas(plan)
        val ana = PlaneacionRules.carga(plan, 5, celdas)
        assertEquals("20 h en total · 10 h por día", ana.texto)
        assertTrue(ana.pasaLaJornada)
        assertFalse(PlaneacionRules.carga(plan, 6, celdas).pasaLaJornada)
        assertEquals("Van 12,5 h trabajadas de 40 h planeadas", PlaneacionRules.detalleDeFila(plan))
    }
}
