package mx.nexara.mobile.nativeapp.ui.console.supervision

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AccesoAlPlanDto
import mx.nexara.mobile.nativeapp.data.api.ChoqueDePlanDto
import mx.nexara.mobile.nativeapp.data.api.CoordinadorDto
import mx.nexara.mobile.nativeapp.data.api.EquipoSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PersonaCierreDto
import mx.nexara.mobile.nativeapp.data.api.PersonaSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PlanDiarioDto
import mx.nexara.mobile.nativeapp.data.api.PlanRenglonDto
import mx.nexara.mobile.nativeapp.data.api.PlanVsRealDto
import mx.nexara.mobile.nativeapp.data.api.PlanesSupervisionDto
import mx.nexara.mobile.nativeapp.data.api.PorDecidirDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoProgramarDto
import mx.nexara.mobile.nativeapp.data.api.YaTieneDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SupervisionRulesTest {
    private val jueves = LocalDate.of(2026, 12, 24)
    private fun renglon(persona: Long? = 1, que: String? = "Instalar cámaras", creada: Long? = null, interna: Boolean? = true) =
        PlanRenglonDto(id = "x", personaId = persona, personaNombre = "Ana", actividad = que, actividadCreadaId = creada, interna = interna)

    private fun choque(resuelto: Boolean = false, negado: Boolean = false, decidio: String? = null) = ChoqueDePlanDto(
        proyecto = "IPADE", deciden = listOf(PersonaSupervisionDto(1, "David"), PersonaSupervisionDto(2, "Josué")),
        resuelto = resuelto, negado = negado, decidio = decidio, puedoDecidir = true,
    )

    @Test
    fun `el dia y la hora se dicen en palabras`() {
        assertEquals(LocalDate.of(2026, 12, 28), SupervisionRules.siguienteHabil(LocalDate.of(2026, 12, 25)))
        assertEquals("Hoy, jueves 24", SupervisionRules.tituloDia(jueves, jueves))
        assertEquals("Mañana, viernes 25", SupervisionRules.tituloDia(jueves.plusDays(1), jueves))
        assertEquals("Lunes 28 de diciembre", SupervisionRules.tituloDia(jueves.plusDays(4), jueves))
        assertEquals("8:30 a 15:00", SupervisionRules.horario(PlanRenglonDto(horarioEstimado = "08:30", horarioFin = "15:00")))
        assertEquals("8:30", SupervisionRules.horario(PlanRenglonDto(horarioEstimado = "08:30")))
        assertEquals("en la mañana", SupervisionRules.horario(PlanRenglonDto(horarioEstimado = "en la mañana")))
        assertNull(SupervisionRules.horario(PlanRenglonDto(horarioEstimado = "")))
        assertEquals("17:00", SupervisionRules.enHoras("17:00"))
        assertEquals("00:15", SupervisionRules.enHoras("00:15"))
        assertEquals("16:52", SupervisionRules.horaDelDia("2026-12-16T22:52:00Z"))
        assertEquals("", SupervisionRules.horaDelDia("nada"))
    }

    @Test
    fun `cada quien ve lo suyo`() {
        val direccion = PlanesSupervisionDto(rol = "supervisor", puedeEnviar = false, puedeCerrar = true, planes = listOf(PlanDiarioDto(id = 9)))
        assertTrue(SupervisionRules.vePlan(direccion))
        assertTrue(SupervisionRules.veCierre(direccion))
        assertFalse(SupervisionRules.mandaElSuyo(direccion))
        assertEquals(listOf(9L), SupervisionRules.recibidos(direccion).map { it.id })
        // Quien solo manda el suyo lo recibe también en `planes`: no se programa a sí mismo.
        val encargado = PlanesSupervisionDto(rol = "autor", puedeEnviar = true, puedeCerrar = false, planes = listOf(PlanDiarioDto(id = 9)), propios = listOf(PlanDiarioDto(id = 9)))
        assertTrue(SupervisionRules.mandaElSuyo(encargado))
        assertFalse(SupervisionRules.veCierre(encargado))
        assertTrue(SupervisionRules.recibidos(encargado).isEmpty())
        assertEquals(9L, SupervisionRules.planPropio(encargado)?.id)
        // El responsable de un proyecto entra a decidir aunque no tenga gente.
        assertFalse(SupervisionRules.vePlan(PlanesSupervisionDto(rol = "autor")))
        assertTrue(SupervisionRules.vePlan(PlanesSupervisionDto(rol = "autor", porDecidir = listOf(PorDecidirDto(planId = 1)))))
    }

    @Test
    fun `el supervisor general anota planes y se ve abierto el que falta`() {
        val p = PlanesSupervisionDto(
            rol = "supervisor", puedeEnviar = true, puedeCerrar = true,
            coordinadores = listOf(CoordinadorDto(7, "Luis", estado = "FALTA"), CoordinadorDto(8, "David", estado = "FALTA", recordadoAt = "2026-12-16T22:52:00Z")),
        )
        assertEquals(listOf(7L to "Mi gente directa", 8L to "David"), SupervisionRules.autores(p, 7))
        val falta = SupervisionRules.faltanPorMandar(p, 7).single()
        assertEquals("Aún no manda su plan. Se le avisó a las 16:52", SupervisionRules.detalleDeQuienFalta(falta))
        assertEquals("Debía mandarlo antes de las 17:00. Se le avisó a las 16:52", SupervisionRules.detalleDeQuienFalta(falta, "17:00"))
        assertEquals("Debía mandarlo antes de las 17:00", SupervisionRules.detalleDeQuienFalta(falta.copy(recordadoAt = null), "17:00"))
        val planes = listOf(PlanDiarioDto(id = 1, estado = "PROGRAMADO"), PlanDiarioDto(id = 2, estado = "ENVIADO"))
        assertEquals(2L, SupervisionRules.abierto(planes, null)?.id)
        assertEquals(1L, SupervisionRules.abierto(planes, 1)?.id)
        assertNull(SupervisionRules.abierto(emptyList(), 1))
    }

    @Test
    fun `no se manda un plan con huecos`() {
        assertEquals("Falta la persona, qué va a hacer y de qué es", SupervisionRules.faltaEnRenglon(PlanRenglonDto()))
        assertEquals("Falta de qué es", SupervisionRules.faltaEnRenglon(renglon(interna = null)))
        assertNull(SupervisionRules.faltaEnRenglon(renglon()))
        assertEquals("Agrega al menos una actividad", SupervisionRules.faltaParaEnviar(emptyList()))
        assertTrue(SupervisionRules.faltaParaEnviar(listOf(renglon(), renglon(persona = null)))!!.startsWith("A una actividad"))
        assertTrue(SupervisionRules.faltaParaEnviar(listOf(renglon(que = "ab"), renglon(persona = null)))!!.startsWith("A 2"))
        assertNull(SupervisionRules.faltaParaEnviar(listOf(renglon())))
        assertTrue(SupervisionRules.faltaParaEnviar(List(201) { renglon() })!!.contains("200"))
        assertNull(SupervisionRules.horaMal(PlanRenglonDto(horarioEstimado = "9:00", horarioFin = "10:00")))
        assertEquals("Pon también la hora de inicio.", SupervisionRules.horaMal(PlanRenglonDto(horarioFin = "10:00")))
        assertEquals("La hora de fin va después de la de inicio.", SupervisionRules.horaMal(PlanRenglonDto(horarioEstimado = "10:00", horarioFin = "09:00")))
    }

    @Test
    fun `lo guardado sin proyecto es interno y lo que propone la IA se pregunta`() {
        val r = renglon(interna = null).copy(horarioEstimado = "8:30", choque = choque(), actividadCreadaId = 4)
        assertEquals(QueEs.INTERNO, SupervisionRules.deQueEs(SupervisionRules.borradorDe(r, revisado = true)))
        assertNull(SupervisionRules.deQueEs(SupervisionRules.borradorDe(r, revisado = false)))
        // Un nombre escrito a mano en un plan de antes no es un proyecto elegido.
        assertNull(SupervisionRules.deQueEs(SupervisionRules.borradorDe(r.copy(proyectoNombre = "IPADE"), revisado = true)))
        val b = SupervisionRules.borradorDe(r, revisado = true)
        assertEquals("08:30", b.horarioEstimado)
        assertNull(b.choque)
        assertNull(b.actividadCreadaId)
        assertNull(SupervisionRules.paraMandar(b).interna)
    }

    @Test
    fun `los avisos dicen por que no se puede programar`() {
        assertEquals("Sin persona", SupervisionRules.marca(renglon(persona = null))?.texto)
        assertEquals("Programada", SupervisionRules.marca(renglon(creada = 5))?.texto)
        assertNull(SupervisionRules.marca(renglon()))
        val pendiente = renglon().copy(choque = choque())
        assertEquals("Por decidir", SupervisionRules.marca(pendiente)?.texto)
        assertEquals(listOf("Ya está planeado el jueves 24 en «IPADE». Solo lo pueden mover David y Josué."), SupervisionRules.avisos(pendiente, jueves))
        assertTrue(SupervisionRules.puedeDecirSi(pendiente) && SupervisionRules.puedeDecirNo(pendiente))
        val negado = renglon().copy(choque = choque(negado = true, decidio = "David"))
        assertEquals(listOf("David dijo que se queda en «IPADE». Elige a otra persona."), SupervisionRules.avisos(negado, jueves))
        assertTrue(SupervisionRules.puedeDecirSi(negado) && !SupervisionRules.puedeDecirNo(negado))
        val aceptado = renglon().copy(choque = choque(resuelto = true, decidio = "David"))
        assertTrue(!SupervisionRules.puedeDecirSi(aceptado) && SupervisionRules.puedeDecirNo(aceptado))
        // Nadie a quién preguntarle: no hay nada que decidir.
        val libre = renglon().copy(choque = choque(resuelto = true))
        assertTrue(!SupervisionRules.puedeDecirSi(libre) && !SupervisionRules.puedeDecirNo(libre))
        assertEquals(listOf("Ana tiene permiso, vacaciones o falta justificada ese día."), SupervisionRules.avisos(renglon().copy(ausente = true), jueves))
    }

    @Test
    fun `tu gente empieza por quien no tiene nada`() {
        val equipo = EquipoSupervisionDto(
            equipo = listOf(PersonaSupervisionDto(1, "Ana"), PersonaSupervisionDto(2, "Beto"), PersonaSupervisionDto(3, "Caro")),
            yaTienen = listOf(YaTieneDto(2, 50, "Revisar NVR"), YaTieneDto(1, 5, "Instalar cámaras")),
        )
        // Lo que ya salió de este mismo plan no se cuenta dos veces.
        val gente = SupervisionRules.gente(equipo, listOf(renglon(creada = 5)))
        assertEquals(listOf("Caro", "Ana", "Beto"), gente.map { it.persona.nombre })
        assertEquals(listOf("Instalar cámaras"), gente[1].tiene)
        assertEquals(listOf("Ya tiene: Revisar NVR"), gente[2].tiene)
        assertEquals("1 de 3 sin nada para ese día", SupervisionRules.resumenDeGente(gente))
        assertEquals("Tu gente", SupervisionRules.tituloDeGente(gente, 1))
        assertEquals("1 de 3 sin nada para ese día", SupervisionRules.pieDeGente(gente, 1))
        val sola = SupervisionRules.gente(EquipoSupervisionDto(equipo = listOf(PersonaSupervisionDto(1, "Ana"))), emptyList())
        assertTrue(SupervisionRules.sobraLaLista(sola, 1))
        assertFalse(SupervisionRules.sobraLaLista(gente, 1))
        assertEquals("Lo que ya tienes ese día", SupervisionRules.tituloDeGente(sola, 1))
        assertEquals("", SupervisionRules.pieDeGente(sola, 1))
        assertEquals("Ese día ya tiene: Revisar NVR.", SupervisionRules.yaTiene(2, equipo))
        assertNull(SupervisionRules.yaTiene(null, equipo))
    }

    @Test
    fun `el plan recibido dice cuanto le falta`() {
        val parte = PlanDiarioDto(estado = "ENVIADO", renglones = listOf(renglon(creada = 5), renglon()), acceso = AccesoAlPlanDto(programar = true))
        assertEquals("Por programar", SupervisionRules.estado(parte).texto)
        assertEquals(1, SupervisionRules.porProgramar(parte).size)
        assertEquals("2 actividades · 1 ya programada", SupervisionRules.detalleDelPlan(parte, mio = false))
        val nuevo = PlanDiarioDto(estado = "ENVIADO", renglones = listOf(renglon()), createdAt = "2026-12-16T22:52:00Z")
        assertEquals("1 actividad · llegó a las 16:52", SupervisionRules.detalleDelPlan(nuevo, mio = false))
        assertEquals("1 actividad · anotado a las 16:52", SupervisionRules.detalleDelPlan(nuevo, mio = true))
    }

    @Test
    fun `programar todo cuenta lo que salio y lo que no`() {
        val rs = listOf(PlanRenglonDto(id = "a", actividad = "Instalar"), PlanRenglonDto(id = "b", actividad = "Revisar"))
        val (bien, ok) = SupervisionRules.resultado(listOf(ResultadoProgramarDto("a", 1), ResultadoProgramarDto("b", 2)), rs)
        assertTrue(ok)
        assertEquals("2 actividades programadas. Ya les avisamos.", bien)
        val (mal, no) = SupervisionRules.resultado(listOf(ResultadoProgramarDto("a", 1), ResultadoProgramarDto("b", error = "Sin horario.")), rs)
        assertFalse(no)
        assertEquals("Quedó 1 actividad. No se pudo una.\n«Revisar»: Sin horario.", mal)
    }

    @Test
    fun `el cierre separa lo planeado de lo que salio ese dia`() {
        val totales = mapOf("programadas" to 31, "terminadas" to 20, "en_revision" to 7, "fuera_de_plan" to 3, "checadas" to 5, "retardos" to 1)
        assertEquals(listOf("Planeado" to 28, "Hecho" to 27, "Fuera de plan" to 3), SupervisionRules.cifras(totales))
        assertEquals("7 por revisar · 5 checaron · 1 retardo · 1 actividad del plan sin programar", SupervisionRules.lineaDelDia(totales, PlanVsRealDto(sinProgramar = 1)))
        // No se inventa una falta a quien tiene permiso.
        assertEquals("Permiso o falta justificada · 1 no cumplida · 2 sin empezar", SupervisionRules.nota(PersonaCierreDto(falta = true, justificado = true, noCumplidas = 1, sinEmpezar = 2)))
        assertEquals("Llegó 12 min tarde", SupervisionRules.nota(PersonaCierreDto(retardo = true, minutosTarde = 12)))
    }

    @Test
    fun `en el cierre va arriba lo que no salio`() {
        fun p(nombre: String, programadas: Int = 0, terminadas: Int = 0, no: Int = 0, falta: Boolean = false) =
            PersonaCierreDto(nombre = nombre, programadas = programadas, terminadas = terminadas, noCumplidas = no, falta = falta)
        val (con, sin) = SupervisionRules.enOrden(
            listOf(p("Ana", 2, 2), p("Beto", 2, 1), p("Caro", 1, no = 1), p("Dora", 1, falta = true), p("Eva"), p("Fer", falta = true)),
        )
        assertEquals(listOf("Caro", "Dora", "Beto", "Ana"), con.map { it.nombre })
        assertEquals(listOf("Fer", "Eva"), sin.map { it.nombre })
    }

    @Test
    fun `pasada la hora el plan ya no dice antes de`() {
        val martes = java.time.LocalDate.of(2026, 12, 29)
        fun a(h: Int) = SupervisionRules.entregaDelPlan(martes, "17:00", java.time.LocalDateTime.of(2026, 12, 28, h, 0))
        org.junit.Assert.assertTrue(a(16).contains("mándalo hoy antes de las 17:00"))
        org.junit.Assert.assertTrue(a(22).startsWith("Era para antes de las 17:00"))
        val nadieLoEspera = SupervisionRules.entregaDelPlan(martes, "17:00", java.time.LocalDateTime.of(2026, 12, 28, 22, 0), seEspera = false)
        org.junit.Assert.assertTrue(nadieLoEspera.endsWith("No es obligatorio."))
    }
}
