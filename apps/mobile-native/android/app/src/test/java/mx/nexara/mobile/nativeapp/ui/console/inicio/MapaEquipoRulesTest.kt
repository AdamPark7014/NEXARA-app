package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.access.ClientSectors
import mx.nexara.mobile.nativeapp.access.OrgEmails
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.GpsUserDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** El mapa grande del equipo y las tres áreas de arriba de Inicio: mismo contrato que iOS (`MapaEquipoRulesTests`, `InicioDirectorV2Tests`). */
class MapaEquipoRulesTest {
    private fun punto(id: Long, lat: Any, lng: Any, foto: String? = null) =
        GpsLocationDto(id = id, usuarioId = id, latitud = lat, longitud = lng, usuario = GpsUserDto(id, "Diego Pérez", avatarUrl = foto))

    @Test fun `el pin lleva la foto que manda la API`() {
        val personas = InicioMapaRules.equipoEnCampo(listOf(punto(1, 19.04, -98.2, " /uploads/a.jpg "), punto(2, 19.05, -98.2, "")), excluyendo = null)
        assertEquals(listOf("/uploads/a.jpg", null), personas.map { it.avatarUrl })
    }

    @Test fun `la linea de tiempo nombra inicio y ultimo, y salta lo que no tiene punto`() {
        val paradas = MapaEquipoRules.paradas(listOf(punto(1, 19.0, -98.0), punto(2, 0, 0), punto(3, 19.1, -98.1), punto(4, 19.2, -98.2)))
        assertEquals(listOf("Inicio", "Punto 2", "Último punto"), paradas.map { it.titulo })
    }

    @Test fun `mas de doce puntos se reparten y conservan los extremos`() {
        val todas = MapaEquipoRules.paradas((1L..100L).map { punto(it, 19.0 + it / 1000.0, -98.0) })
        val v = MapaEquipoRules.visibles(todas)
        assertEquals(12, v.size)
        assertEquals(todas.first(), v.first())
        assertEquals(todas.last(), v.last())
        assertEquals(todas.take(5), MapaEquipoRules.visibles(todas.take(5)))
    }

    @Test fun `el detalle dice solo lo que se sabe`() {
        assertEquals("Sin señal reciente", MapaEquipoRules.detalle(null, null))
        assertEquals("1 punto hoy", MapaEquipoRules.detalle(null, 1))
        assertTrue(MapaEquipoRules.detalle("2026-12-24T18:00:00.000Z", 18).endsWith(" · 18 puntos hoy"))
    }

    @Test fun `las tres areas van sin Comercial y solo para quien lleva proyectos o servicios`() {
        fun areas(vararg extras: CoreExtraModule) =
            InicioVertientesRules.cuadros(ModulosRules.vertientes(ModulosRules.visibles(extras.toList(), tieneClientes = false))).map { it.vertiente.titulo }
        assertEquals(listOf("Proyectos", "Servicios", "Operativo"), areas(CoreExtraModule.PROYECTOS, CoreExtraModule.SERVICIOS, CoreExtraModule.OPERATIVO))
        assertEquals(listOf("Proyectos", "Servicios"), areas(CoreExtraModule.PROYECTOS, CoreExtraModule.SERVICIOS))
        assertTrue(areas(CoreExtraModule.PROYECTOS).isEmpty())
        assertTrue(areas(CoreExtraModule.VIATICOS).isEmpty())
    }

    @Test fun `quien solo lleva clientes comerciales ve Comercial primero`() {
        val extras = listOf(CoreExtraModule.PROYECTOS, CoreExtraModule.SERVICIOS, CoreExtraModule.OPERATIVO)
        val todas = ModulosRules.vertientes(ModulosRules.visibles(extras, tieneClientes = false))
        assertEquals(listOf("Comercial", "Proyectos", "Servicios"), InicioVertientesRules.cuadros(todas, comercialPrimero = true).map { it.vertiente.titulo })
        assertTrue(ClientSectors.soloComercial(OrgEmails.DANIELA))
        listOf(OrgEmails.CEO, OrgEmails.DAVID, OrgEmails.LUIS, null).forEach { assertTrue(!ClientSectors.soloComercial(it)) }
    }

    @Test fun `la cifra del area es la primera que no vale cero`() {
        val c = { v: Int, e: String -> InicioCifrasRules.Cifra(v, e) }
        assertEquals("3 por cerrar", InicioVertientesRules.cifra(listOf(c(0, "en obra"), c(3, "por cerrar"))))
        assertNull(InicioVertientesRules.cifra(listOf(c(0, "en obra"))))
        assertNull(InicioVertientesRules.cifra(null))
    }
}
