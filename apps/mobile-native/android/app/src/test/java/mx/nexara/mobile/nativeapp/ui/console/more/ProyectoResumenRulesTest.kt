package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CostoDirectoDto
import mx.nexara.mobile.nativeapp.data.api.CostosProyectoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoAvanceDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDocumentoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoMiembroDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoRequerimientoDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenSaludDto
import mx.nexara.mobile.nativeapp.ui.console.more.ProyectoResumenRules.EstadoDia
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ProyectoResumenRulesTest {
    private val hoy = LocalDate.of(2026, 12, 17) // jueves
    private val david = ProyectoPersonaDto(id = 3, nombre = "David")

    @Test
    fun lasActividadesDelDiaVanUnaPorRenglonYPrimeroLoQueFalta() {
        fun p(id: Long, hecha: Boolean) = ProyectoResumenRules.PiezaDeDia(id, "A$id", hecha)
        val cinco = listOf(p(1, true), p(2, false), p(3, true), p(4, false), p(5, false))
        assertEquals(listOf(2L, 4L, 5L), ProyectoResumenRules.piezasVisibles(cinco, todas = false).map { it.id })
        assertEquals(5, ProyectoResumenRules.piezasVisibles(cinco, todas = true).size)
        // Con una de más no se esconde: el botón ocuparía lo mismo que el renglón.
        assertEquals(4, ProyectoResumenRules.piezasVisibles(cinco.take(4), todas = false).size)
    }

    @Test
    fun cronologiaAgrupaPorDiaEnHoraDeMexico() {
        val acts = listOf(
            // 02:00 UTC del 17 = 20:00 del 16 en México.
            ProyectoActividadDto(id = 1, titulo = "IPADE — Cableado", estatus = "finalizada", fechaInicio = "2026-12-17T02:00:00Z", responsable = david),
            ProyectoActividadDto(id = 2, titulo = "Instalación día 2", estatus = "en_proceso", periodoInicio = "2026-12-17T00:00:00.000Z", responsable = david),
            ProyectoActividadDto(id = 3, titulo = "Pruebas", estatus = "pendiente", fechaEntregaEsperada = "2026-12-18T18:00:00Z"),
            ProyectoActividadDto(id = 4, titulo = "Sin fecha", estatus = "pendiente"),
            ProyectoActividadDto(id = 5, titulo = "Cancelada", estatus = "cancelada", periodoInicio = "2026-12-17"),
            ProyectoActividadDto(id = 6, titulo = "Atrasada", estatus = "pendiente", periodoInicio = "2026-12-15"),
        )
        val c = ProyectoResumenRules.cronologia(acts, hoy, "IPADE")
        assertEquals(listOf("2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"), c.dias.map { it.fecha.toString() })
        assertEquals(EstadoDia.ATRASADO, c.dias[0].estado)
        assertEquals("Cableado", c.dias[1].titulos)
        assertEquals(listOf(ProyectoResumenRules.PiezaDeDia(1, "Cableado", true)), c.dias[1].piezas)
        assertEquals(EstadoDia.HECHO, c.dias[1].estado)
        assertEquals("Hoy · jue 17", c.dias[2].cuando)
        assertEquals(EstadoDia.EN_CURSO, c.dias[2].estado)
        assertEquals("Mañana · vie 18", c.dias[3].cuando)
        assertEquals(EstadoDia.PROGRAMADO, c.dias[3].estado)
        assertEquals(1, c.sinFecha)
        assertEquals(25, c.porcentaje)
        assertEquals(1, c.dias[2].personas.size)
    }

    @Test
    fun loEntregadoQueEsperaAprobacionNoVaAtrasado() {
        val acts = listOf(
            ProyectoActividadDto(id = 1, titulo = "Racks", estatus = "Por Validar", periodoInicio = "2026-12-15"),
            ProyectoActividadDto(id = 2, titulo = "Ductos", estatus = "No cumplida", periodoInicio = "2026-12-16"),
        )
        val c = ProyectoResumenRules.cronologia(acts, hoy)
        assertEquals(listOf(EstadoDia.POR_APROBAR, EstadoDia.ATRASADO), c.dias.map { it.estado })
        assertEquals("Por aprobar", c.dias[0].piezas[0].nota)
        assertEquals("No cumplida", c.dias[1].piezas[0].nota)
        assertEquals("0 de 2 actividades cerradas · 0 % · 1 por aprobar", ProyectoResumenRules.pieCronologia(c))
    }

    @Test
    fun ventanaEnsenaAtrasadosYLoQueSigue() {
        val acts = (1..10).map { ProyectoActividadDto(id = it.toLong(), estatus = if (it < 8) "finalizada" else "pendiente", periodoInicio = "2026-12-%02d".format(it + 5)) }
        val c = ProyectoResumenRules.cronologia(acts, hoy)
        val v = ProyectoResumenRules.ventana(c.dias, hoy)
        assertEquals(listOf(13, 14, 15).map { "2026-12-$it" }, v.map { it.fecha.toString() })
    }

    @Test
    fun paraCerrarCuentaRequerimientosTrabajoYActa() {
        val p = ProyectoDetalleDto(
            requirements = listOf(
                ProyectoRequerimientoDto(id = 1, titulo = "Planos as-built", status = "CUMPLIDO", responsable = david, completedAt = "2026-12-10T12:00:00Z"),
                ProyectoRequerimientoDto(id = 2, titulo = "Capacitación", status = "PENDIENTE", dueDate = "2026-12-20"),
                ProyectoRequerimientoDto(id = 3, titulo = "No aplica", status = "NO_APLICA"),
            ),
            resumen = ProyectoResumenSaludDto(avance = ProyectoAvanceDto(total = 8, cerradas = 5)),
            documents = listOf(ProyectoDocumentoDto(id = 1, nombre = "Acta de entrega firmada.pdf", createdAt = "2026-12-16T12:00:00Z")),
        )
        val r = ProyectoResumenRules.paraCerrar(p, hoy)
        assertEquals(4, r.total)
        assertEquals(2, r.listos)
        assertEquals("2 de 4 · no se puede cerrar con pendientes", r.texto)
        assertEquals("Van 5 de 8", r.items.first { it.id == "trabajo" }.detalle)
        assertTrue(r.items.first { it.id == "acta" }.hecho)
        assertTrue(r.items.first { it.id == "req-2" }.detalle.startsWith("Para el"))
    }

    @Test
    fun equipoPoneAlResponsableArribaYDineroAvisaSiSePasa() {
        val p = ProyectoDetalleDto(
            responsable = david,
            members = listOf(
                ProyectoMiembroDto(id = 10, userId = 7, role = "INSTALADOR", user = ProyectoPersonaDto(id = 7, nombre = "Óscar", puesto = "Técnico")),
            ),
        )
        val e = ProyectoResumenRules.equipo(p)
        assertEquals(listOf("David", "Óscar"), e.map { it.persona.nombre })
        assertTrue(e[0].responsable)
        assertEquals("Técnico", e[1].hace)
        assertEquals("Instalador", e[1].papel)

        val d = ProyectoResumenRules.dinero(CostosProyectoDto(CostoDirectoDto(cotizado = 100000.0, real = 60000.0), avance = 40.0))
        assertTrue(d.pasado)
        assertEquals("Vas en 60 % de lo cotizado con 40 % de avance.", d.nota)
        assertEquals("de $100,000.00", d.deCotizado)
        val sin = ProyectoResumenRules.dinero(CostosProyectoDto(CostoDirectoDto(cotizado = null, real = 500.0)))
        assertNull(sin.barra)
        assertFalse(sin.pasado)
    }
}
