package mx.nexara.mobile.nativeapp.ui.console.activities

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Modelo único Área → Tipo (18-12-2026): mismo filtro y mismas piezas que la web. */
class TiposActividadRulesTest {
    private val catalogo = CatalogoTiposDto(
        areas = listOf(AreaActividadDto("proyectos", "Proyectos"), AreaActividadDto("servicios", "Servicios"), AreaActividadDto("operativo", "Operativo")),
        tipos = listOf(
            TipoActividadDto("proyectos.instalacion", "proyectos", "Instalación", coreKind = "obra", ticketType = "INSTALACION", pide = listOf("proyecto", "horario")),
            TipoActividadDto("servicios.preventivo", "servicios", "Preventivo", coreKind = "servicio", ticketType = "PREVENTIVO"),
            TipoActividadDto("operativo.compra", "operativo", "Compra", coreKind = "tarea", ticketTypeCustom = "Compra de material", titulo = "Compra: "),
        ),
    )

    @Test
    fun soloAreasConTiposQueSePuedenAsignar() {
        val p = TiposActividadRules.permitidos(catalogo, listOf("tarea", "obra"))
        assertEquals(listOf("proyectos", "operativo"), p.areas.map { it.clave })
        assertEquals(2, p.tipos.size)
        assertTrue(TiposActividadRules.permitidos(null, listOf("tarea")).tipos.isEmpty())
    }

    @Test
    fun elTipoFijaTicketProyectoYHorario() {
        val meta = CoreActivityKinds.meta("obra")!!
        val m = TiposActividadRules.metaDelTipo(meta, catalogo.tipos[0])
        assertEquals("INSTALACION", m.ticketType)
        assertEquals(CoreActivityKinds.WITH_PROJECT, m.projectMode)
        assertTrue(m.requiresSchedule)
        val f = TiposActividadRules.formInicial(CoreActivityKinds.FormState(), catalogo.tipos[2])
        assertEquals("Compra: ", f.titulo)
        assertEquals("operativo.compra", f.tipoClave)
    }

    @Test
    fun dicenQueVaAPedir() {
        assertEquals("Te va a pedir: proyecto · día y hora", TiposActividadRules.pideTexto(catalogo.tipos[0]))
        assertEquals(null, TiposActividadRules.pideTexto(catalogo.tipos[1]))
    }
}
