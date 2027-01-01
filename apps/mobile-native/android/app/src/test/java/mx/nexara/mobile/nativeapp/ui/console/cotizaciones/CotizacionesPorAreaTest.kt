package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.ui.console.ConsoleRoutes
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules.Area
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

/** Adam, 30-12-2026: el módulo trae todas divididas; cada sala, solo las suyas. */
class CotizacionesPorAreaTest {
    private fun c(id: Long, seccion: String?) = CotizacionResumenDto(id = id, estado = "BORRADOR", total = "1000", seccion = seccion)

    private val filas = listOf(c(1, "OPERATIVO"), c(2, "PROYECTO"), c(3, null), c(4, "PROYECTO"), c(5, "ALGO_NUEVO"))

    @Test
    fun `sin elegir salen todas, divididas en orden y sin las vacias`() {
        assertEquals(filas, CotizacionesRules.deArea(filas, null))
        val g = CotizacionesRules.porArea(filas)
        assertEquals(listOf(Area.SIN_DESTINO, Area.PROYECTO, Area.OPERATIVO), g.map { it.first })
        // Una sección que la app no conoce no se pierde: cae en «Sin sección».
        assertEquals(listOf(3L, 5L), g.first().second.map { it.id })
        assertEquals(filas.size, g.sumOf { it.second.size })
    }

    @Test
    fun `cada sala solo trae las suyas`() {
        assertEquals(listOf(2L, 4L), CotizacionesRules.deArea(filas, Area.PROYECTO).map { it.id })
        assertEquals(emptyList<Long>(), CotizacionesRules.deArea(filas, Area.SERVICIO).map { it.id })
        assertEquals(mapOf(Area.OPERATIVO to 1, Area.PROYECTO to 2, Area.SIN_DESTINO to 2), CotizacionesRules.conteosPorArea(filas))
    }

    @Test
    fun `se elige entre las tres salas, con los nombres de la web`() {
        assertEquals(listOf("Proyectos", "Servicios", "Comercial"), Area.ELEGIBLES.map { it.etiqueta })
        assertEquals("Ahora es de Servicios.", CotizacionesRules.avisoDeArea(Area.SERVICIO))
        assertFalse(Area.SIN_DESTINO in Area.ELEGIBLES)
    }

    @Test
    fun `las listas de sala llevan la tinta de su modulo y se releen juntas`() {
        assertEquals(ConsoleRoutes.moduloDe(ConsoleRoutes.Proyectos), ConsoleRoutes.moduloDe(ConsoleRoutes.CotizacionesDeProyectos))
        assertEquals(ConsoleRoutes.moduloDe(ConsoleRoutes.Servicios), ConsoleRoutes.moduloDe(ConsoleRoutes.CotizacionesDeServicios))
        assertEquals(ConsoleRoutes.moduloDe(ConsoleRoutes.Operativo), ConsoleRoutes.moduloDe(ConsoleRoutes.CotizacionesDeComercial))
        assertEquals(4, ConsoleRoutes.LISTAS_DE_COTIZACIONES.distinct().size)
        // Una API vieja no manda la sección en la ficha y no se inventa.
        assertNull(mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto(id = 1).seccion)
    }
}
