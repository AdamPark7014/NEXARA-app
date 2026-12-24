package mx.nexara.mobile.nativeapp.ui.console.supervision

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.PersonaCierreDto
import mx.nexara.mobile.nativeapp.data.api.PersonaSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanVsRealDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoProgramarDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SupervisionRulesTest {
    private val equipo = listOf(
        PersonaSupervisionDto(1, "Ana López Ruiz"), PersonaSupervisionDto(2, "Iván Pérez"), PersonaSupervisionDto(3, "Ana Torres"),
    )
    private var n = 0
    private fun separar(t: String) = SupervisionRules.separar(t, equipo) { "r${++n}" }
    private fun renglon(persona: Long? = 1, que: String? = "Instalar cámaras", creada: Long? = null) =
        PlanRenglonDto(id = "x", personaId = persona, personaNombre = "Ana", actividad = que, actividadCreadaId = creada)

    @Test
    fun `el plan de manana salta el fin de semana`() {
        assertEquals(LocalDate.of(2026, 12, 25), SupervisionRules.siguienteHabil(LocalDate.of(2026, 12, 24)))
        assertEquals(LocalDate.of(2026, 12, 28), SupervisionRules.siguienteHabil(LocalDate.of(2026, 12, 25)))
    }

    @Test
    fun `el dia se dice en palabras`() {
        val hoy = LocalDate.of(2026, 12, 24)
        assertEquals("Hoy, jueves 24", SupervisionRules.tituloDia(hoy, hoy))
        assertEquals("Mañana, viernes 25", SupervisionRules.tituloDia(hoy.plusDays(1), hoy))
        assertEquals("Lunes 28 de diciembre", SupervisionRules.tituloDia(hoy.plusDays(4), hoy))
    }

    @Test
    fun `cada quien ve lo suyo`() {
        val direccion = PlanesSupervisionDto(rol = "autor", puedeEnviar = false, puedeCerrar = true)
        assertFalse(SupervisionRules.vePlan(direccion))
        assertTrue(SupervisionRules.veCierre(direccion))
        val encargado = PlanesSupervisionDto(rol = "autor", puedeEnviar = true, puedeCerrar = false, planes = listOf(PlanDiarioDto(id = 9)))
        assertTrue(SupervisionRules.vePlan(encargado))
        assertFalse(SupervisionRules.veCierre(encargado))
        assertEquals(9L, SupervisionRules.planPropio(encargado)?.id)
        // El supervisor recibe planes ajenos en `planes`: el suyo va aparte.
        val supervisor = PlanesSupervisionDto(rol = "supervisor", planes = listOf(PlanDiarioDto(id = 9)), propios = listOf(PlanDiarioDto(id = 4)))
        assertEquals(4L, SupervisionRules.planPropio(supervisor)?.id)
    }

    @Test
    fun `el texto se separa solo cuando el nombre es de alguien del equipo`() {
        val r = separar("ivan: Revisar NVR\n\nAna Lopez - Instalar 4 cámaras\nRevisar aire-acondicionado\nAna: Cotizar")
        assertEquals(listOf(2L, 1L, null, null), r.map { it.personaId })
        assertEquals("Iván Pérez", r[0].personaNombre)
        assertEquals("Instalar 4 cámaras", r[1].actividad)
        assertEquals("Revisar aire-acondicionado", r[2].actividad)
        // Hay dos Anas: no se adivina y no se pierde lo escrito.
        assertEquals("Ana: Cotizar", r[3].actividad)
        assertEquals(4, r.map { it.id }.toSet().size)
    }

    @Test
    fun `no se manda un plan con huecos`() {
        assertEquals("Agrega al menos una actividad", SupervisionRules.faltaParaEnviar(emptyList()))
        assertTrue(SupervisionRules.faltaParaEnviar(listOf(renglon(), renglon(persona = null)))!!.startsWith("A una actividad"))
        assertTrue(SupervisionRules.faltaParaEnviar(listOf(renglon(que = "ab"), renglon(persona = null)))!!.startsWith("A 2"))
        assertNull(SupervisionRules.faltaParaEnviar(listOf(renglon())))
        assertTrue(SupervisionRules.faltaParaEnviar(List(201) { renglon() })!!.contains("200"))
    }

    @Test
    fun `el estado dice si falta programar algo`() {
        val parte = PlanDiarioDto(estado = "PROGRAMADO", renglones = listOf(renglon(creada = 5), renglon()))
        assertEquals("Programado en parte", SupervisionRules.estado(parte))
        assertEquals(1, SupervisionRules.porProgramar(parte))
        assertTrue(SupervisionRules.yaTieneActividades(parte))
        val devuelto = PlanDiarioDto(estado = "DEVUELTO", renglones = listOf(renglon()))
        assertEquals(0, SupervisionRules.porProgramar(devuelto))
        assertFalse(SupervisionRules.yaTieneActividades(devuelto))
    }

    @Test
    fun `programar todo cuenta lo que salio y lo que no`() {
        val rs = listOf(PlanRenglonDto(id = "a", actividad = "Instalar"), PlanRenglonDto(id = "b", actividad = "Revisar"))
        val (bien, ok) = SupervisionRules.resultado(listOf(ResultadoProgramarDto("a", 1), ResultadoProgramarDto("b", 2)), rs)
        assertTrue(ok)
        assertEquals("2 actividades programadas. Ya les avisamos.", bien)
        val (mal, no) = SupervisionRules.resultado(listOf(ResultadoProgramarDto("a", 1), ResultadoProgramarDto("b", error = "Sin horario.")), rs)
        assertFalse(no)
        assertEquals("Quedó 1 actividad. No se pudo una. Revisar: Sin horario.", mal)
    }

    @Test
    fun `el cierre se lee sin ceros`() {
        assertEquals("1 programada · 1 cumplida", SupervisionRules.resumenDe(PersonaCierreDto(programadas = 1, terminadas = 1)))
        assertEquals("3 programadas · 2 no cumplidas", SupervisionRules.resumenDe(PersonaCierreDto(programadas = 3, noCumplidas = 2)))
        assertEquals("Sin actividades", SupervisionRules.resumenDe(PersonaCierreDto()))
        assertEquals("Faltó", SupervisionRules.asistencia(PersonaCierreDto(falta = true)))
        assertEquals("12 min tarde", SupervisionRules.asistencia(PersonaCierreDto(checo = true, retardo = true, minutosTarde = 12)))
        assertNull(SupervisionRules.asistencia(PersonaCierreDto(checo = true)))
        assertEquals("Del plan se cumplieron 2 de 5 · 1 sin programar", SupervisionRules.planVsReal(PlanVsRealDto(5, 2, 1)))
        assertNull(SupervisionRules.planVsReal(PlanVsRealDto(0, 0, 0)))
    }
}
