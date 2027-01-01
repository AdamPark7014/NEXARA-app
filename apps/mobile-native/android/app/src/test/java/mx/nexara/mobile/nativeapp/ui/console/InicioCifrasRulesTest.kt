package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.data.api.ProyectoAvanceDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenSaludDto
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteDePanelDto
import mx.nexara.mobile.nativeapp.data.api.ServiciosPanelDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardResponseDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Mismos casos que `apps/web/lib/inicio-cifras.spec.ts`. */
class InicioCifrasRulesTest {

    private fun proyecto(status: String, pct: Int? = null, enRiesgo: Boolean? = null, salud: String? = null) =
        ProyectoResumenDto(status = status, resumen = ProyectoResumenSaludDto(salud = salud, enRiesgo = enRiesgo, avance = ProyectoAvanceDto(porcentaje = pct)))

    @Test
    fun proyectosCuentaEnObraPorCerrarEnRiesgoYProgramados() {
        val c = InicioCifrasRules.deProyectos(
            listOf(
                proyecto("ACTIVE", pct = 95),
                proyecto("ACTIVE", pct = 40, enRiesgo = true),
                proyecto("ACTIVE", salud = "RETRASADO"),
                proyecto("ACTIVE", salud = "EN_TIEMPO"),
                proyecto("PLANNED"),
                proyecto("COMPLETED", pct = 100),
            ),
        )!!
        assertEquals(InicioCifrasRules.Proyectos(enObra = 4, porCerrar = 1, enRiesgo = 2, programados = 1), c)
        // A quien ve la ficha completa le llega INCOMPLETO: sin fecha de entrega es la misma obra sin fecha.
        val fichas = listOf(proyecto("ACTIVE", salud = "INCOMPLETO"), proyecto("ACTIVE", salud = "INCOMPLETO").copy(endDate = "2027-01-15"))
        assertEquals(1, InicioCifrasRules.deProyectos(fichas)!!.sinFecha)
        val sinPlan = InicioCifrasRules.deProyectos(listOf(proyecto("ACTIVE", salud = "SIN_PLAN")))
        assertEquals(
            InicioCifrasRules.Cifra(1, "sin fecha", InicioCifrasRules.Tono.ALERTA),
            InicioCifrasRules.cifrasDe(mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules.Vertiente.PROYECTOS, sinPlan, null, null)!!.last(),
        )
    }

    @Test
    fun sinDatosNoHayNumero() {
        assertNull(InicioCifrasRules.deProyectos(null))
        assertNull(InicioCifrasRules.deServicios(null))
        assertNull(InicioCifrasRules.deOperativo(null))
        assertNull(InicioCifrasRules.deAsistencia(emptyList()))
        assertNull(InicioCifrasRules.cifrasDe(ModulosRules.Vertiente.PROYECTOS, null, null, null))
        assertEquals("", InicioCifrasRules.fraseDelDia(null))
    }

    @Test
    fun operativoCuentaCadaActividadUnaVezAunqueSeaDeVariosYLaAgrupaPorTipo() {
        val compartida = TeamBoardOpenActivityDto(id = 1, deQueEs = "PROYECTO", atrasada = true)
        val pizarra = TeamBoardResponseDto(
            users = listOf(
                TeamBoardUserDto(id = 10, enEsperaAprobacion = 2, openActivities = listOf(compartida, TeamBoardOpenActivityDto(id = 2, vertiente = "OPERATIVO"))),
                TeamBoardUserDto(id = 11, enEsperaAprobacion = 1, openActivities = listOf(compartida, TeamBoardOpenActivityDto(id = 3, deQueEs = "TRASLADO", atrasada = true))),
            ),
        )
        val o = InicioCifrasRules.deOperativo(pizarra)!!
        assertEquals(3, o.actividades)
        // La de proyecto también va tarde, pero vive en Proyectos: contarla aquí mandaba a una lista donde no estaba.
        assertEquals(1, o.vanTarde)
        assertEquals(mapOf("PROYECTO" to 1, "SERVICIO" to 0, "TRASLADO" to 1, "TAREA" to 1), o.porTipo)
        // Operativo cuenta lo interno, como la web: tareas, traslados y lo que va tarde.
        val cifras = InicioCifrasRules.cifrasDe(ModulosRules.Vertiente.OPERATIVO, null, null, o, InicioCifrasRules.Resumen(1, 0, 0, 0))!!
        assertNull(InicioCifrasRules.cifrasDe(ModulosRules.Vertiente.OPERATIVO, null, null, o))
        // En singular cuando hay una sola: «1 tarea», «1 traslado».
        assertEquals(listOf("tarea", "traslado", "va tarde"), cifras.map { it.etiqueta })
        assertEquals(listOf(1, 1, 1), cifras.map { it.valor })
        // Un traslado de un proyecto va en Proyectos: Operativo cuenta solo los internos (como la web).
        val deProyecto = InicioCifrasRules.deOperativo(
            TeamBoardResponseDto(users = listOf(TeamBoardUserDto(id = 1, openActivities = listOf(
                TeamBoardOpenActivityDto(id = 7, deQueEs = "TRASLADO", vertiente = "PROYECTO"),
                TeamBoardOpenActivityDto(id = 8, deQueEs = "TRASLADO"),
            )))),
        )!!
        assertEquals(2, deProyecto.porTipo["TRASLADO"])
        assertEquals(1, deProyecto.trasladosInternos)
        assertEquals(InicioCifrasRules.Tono.PELIGRO, cifras[2].tono)
        // Con el resumen del módulo, las tareas son las abiertas de Operativo.
        val r = InicioCifrasRules.deResumen(mx.nexara.mobile.nativeapp.data.api.OperativoResumenDto(tareasAbiertas = 7))
        assertEquals(7, InicioCifrasRules.cifrasDe(ModulosRules.Vertiente.OPERATIVO, null, null, o, r)!![0].valor)
    }

    @Test
    fun comercialCuentaClientesFinalesVentasYProspectos() {
        assertNull(InicioCifrasRules.cifrasDe(ModulosRules.Vertiente.COMERCIAL, null, null, null, null))
        val r = InicioCifrasRules.deResumen(
            mx.nexara.mobile.nativeapp.data.api.OperativoResumenDto(comercialAbiertas = 4, clientesFinales = 12, prospectos = null),
        )
        val cifras = InicioCifrasRules.cifrasDe(ModulosRules.Vertiente.COMERCIAL, null, null, null, r)!!
        assertEquals(listOf("clientes finales", "ventas abiertas", "prospectos"), cifras.map { it.etiqueta })
        assertEquals(listOf(12, 4, 0), cifras.map { it.valor })
    }

    @Test
    fun serviciosSumaTicketsAbiertosYAnteriores() {
        val s = InicioCifrasRules.deServicios(
            ServiciosPanelDto(archivados = 2, clientes = listOf(ServicioClienteDePanelDto(abiertos = 3), ServicioClienteDePanelDto(abiertos = null), ServicioClienteDePanelDto(abiertos = 1))),
        )
        assertEquals(InicioCifrasRules.Servicios(clientes = 3, ticketsAbiertos = 4, anteriores = 2), s)
        // El técnico recibe el panel sin clientes: ceros reales de su vista, como la web.
        assertEquals(InicioCifrasRules.Servicios(0, 0, 0), InicioCifrasRules.deServicios(ServiciosPanelDto(nivel = "tecnico")))
    }

    @Test
    fun miJornadaDiceLoQueSigue() {
        assertEquals("Registrar" to "tu entrada", InicioCifrasRules.deMiJornada(null, null, abierta = false))
        assertEquals("05:25" to "tu entrada", InicioCifrasRules.deMiJornada("05:25", null, abierta = true))
        assertEquals("05:25 a 14:00" to "tu jornada", InicioCifrasRules.deMiJornada("05:25", "14:00", abierta = false))
        assertEquals("Cerrar" to "tu jornada de otro día", InicioCifrasRules.deMiJornada(null, null, abierta = true))
    }

    @Test
    fun asistenciaYFraseComoLaWeb() {
        val a = InicioCifrasRules.deAsistencia(listOf("2026-12-16T14:00:00Z", null))
        assertEquals(InicioCifrasRules.Asistencia(presentes = 1, total = 2), a)
        assertEquals("con entrada", a!!.etiqueta)
        assertEquals("con entrada · 8 tarde", InicioCifrasRules.deAsistencia(listOf("x"), tarde = 8)!!.etiqueta)
        assertEquals("Nada por aprobar.", InicioCifrasRules.fraseDelDia(0))
        assertEquals("Una decisión te espera.", InicioCifrasRules.fraseDelDia(1))
        assertEquals("3 decisiones te esperan.", InicioCifrasRules.fraseDelDia(3))
    }

    @Test
    fun cifraPrincipalEsLaPrimeraQueNoValeCero() {
        val cifras = listOf(
            InicioCifrasRules.Cifra(0, "en obra"),
            InicioCifrasRules.Cifra(2, "por cerrar"),
            InicioCifrasRules.Cifra(1, "en riesgo", InicioCifrasRules.Tono.PELIGRO),
        )
        assertEquals("por cerrar", InicioCifrasRules.principal(cifras)?.etiqueta)
        assertNull(InicioCifrasRules.principal(listOf(InicioCifrasRules.Cifra(0, "tareas"))))
        assertNull(InicioCifrasRules.principal(null))
    }
}
