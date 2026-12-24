package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.data.api.PersonaOrgDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Mismos casos que iOS `OrganigramaRulesTests`. */
class OrganigramaRulesTest {
    private val ana = PersonaOrgDto(id = 3, nombre = "Ana", puesto = "Técnica", managerId = 2)
    private val beto = PersonaOrgDto(id = 2, nombre = "Beto", puesto = " Ingeniero ", managerId = 1, children = listOf(ana))
    private val alvaro = PersonaOrgDto(id = 4, nombre = "Álvaro", managerId = 1, lateralDeId = 2)
    private val jefa = PersonaOrgDto(id = 1, nombre = "Zoe", puesto = "Directora", children = listOf(alvaro, beto))
    private val filas = OrganigramaRules.filas(listOf(jefa))

    @Test
    fun cadaJefeVaSeguidoDeSuGente() {
        assertEquals(listOf(1L, 4L, 2L, 3L), filas.map { it.persona.id })
        assertEquals(listOf(0, 1, 1, 2), filas.map { it.nivel })
    }

    @Test
    fun laSangriaTieneTope() {
        var p = PersonaOrgDto(id = 10, nombre = "Último")
        repeat(7) { p = PersonaOrgDto(id = 11L + it, nombre = "N$it", children = listOf(p)) }
        assertEquals(OrganigramaRules.NIVEL_MAXIMO, OrganigramaRules.filas(listOf(p)).last().nivel)
    }

    @Test
    fun elRenglonDicePuestoGenteYColocacion() {
        assertEquals("Directora · 3 a cargo", OrganigramaRules.subtitulo(filas[0]))
        assertEquals("Al lado de Beto", OrganigramaRules.subtitulo(filas[1]))
        assertEquals("Ingeniero · 1 a cargo", OrganigramaRules.subtitulo(filas[2]))
    }

    @Test
    fun buscaSinAcentosYSinSangria() {
        assertEquals(listOf(4L), OrganigramaRules.buscar(filas, " alvaro ").map { it.persona.id })
        assertEquals(listOf(0), OrganigramaRules.buscar(filas, "TECNICA").map { it.nivel })
        assertEquals(filas, OrganigramaRules.buscar(filas, " "))
    }

    @Test
    fun nadieReportaASuPropiaGente() {
        assertEquals(listOf("Álvaro", "Zoe"), OrganigramaRules.opciones(filas, beto).map { it.nombre })
        assertEquals(emptyList<PersonaOrgDto>(), OrganigramaRules.opciones(filas, jefa))
    }

    @Test
    fun avisaAntesDeCambiarDeJefe() {
        assertNull(OrganigramaRules.avisoDeJefe(1, 1, "Zoe"))
        assertEquals("Sus solicitudes y su equipo pasan a Beto.", OrganigramaRules.avisoDeJefe(1, 2, "Beto"))
        assertEquals("Se queda sin jefe: nadie recibirá sus solicitudes como jefe directo.", OrganigramaRules.avisoDeJefe(1, null, null))
    }
}
