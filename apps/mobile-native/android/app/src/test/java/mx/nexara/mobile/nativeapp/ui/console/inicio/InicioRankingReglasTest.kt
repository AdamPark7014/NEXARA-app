package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoGrupoDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoRankingDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Cómo va cada puesto» del Inicio de dirección y el chip/leyenda del mapa del equipo (igual que iOS). */
class InicioRankingReglasTest {
    private fun fila(id: Long, lugar: Int?) = DesempenoFilaDto(
        persona = DesempenoPersonaDto(id = id, nombre = "Persona $id"),
        lugar = lugar,
        resumen = DesempenoResumenDto(indice = 90.0 - id, medidas = 10, alto = 5, enTiempo = 3, noCumplidas = 2),
    )

    @Test
    fun losLugaresVanSeguidosYCompletoSalenTodos() {
        val r = DesempenoRankingDto(filas = (1..6).map { fila(it.toLong(), it) } + fila(7, null))
        assertEquals(listOf(1, 2, 3, 4, 5), InicioRankingReglas.filas(r, completo = false).map { it.lugar })
        assertEquals(listOf(1, 2, 3, 4, 5, 6, null), InicioRankingReglas.filas(r, completo = true).map { it.lugar })
        assertEquals("Ver completo · 7 personas", InicioRankingReglas.botonCompleto(r, completo = false))
        assertEquals("Ver menos", InicioRankingReglas.botonCompleto(r, completo = true))
    }

    @Test
    fun siYaSeVenTodosNoHayBotonYSinLugarSeOfreceVerlos() {
        assertNull(InicioRankingReglas.botonCompleto(DesempenoRankingDto(filas = listOf(fila(1, 1), fila(2, 2))), completo = false))
        val nadie = DesempenoRankingDto(filas = listOf(fila(1, null)))
        assertTrue(InicioRankingReglas.filas(nadie, completo = false).isEmpty())
        assertEquals("Ver completo · 1 persona", InicioRankingReglas.botonCompleto(nadie, completo = false))
    }

    @Test
    fun aQuienNoTieneLugarSeLeDiceCuantasLeFaltan() {
        fun con(medidas: Int, lugar: Int? = null) = DesempenoFilaDto(persona = DesempenoPersonaDto(id = 1), lugar = lugar, resumen = DesempenoResumenDto(medidas = medidas))
        assertEquals("faltan 3", InicioRankingReglas.faltan(con(0), 3))
        assertEquals("falta 1", InicioRankingReglas.faltan(con(2), 3))
        assertNull(InicioRankingReglas.faltan(con(3, lugar = 1), 3))
        assertEquals("Sin actividades medidas esta semana", InicioRankingReglas.detalle(DesempenoResumenDto()))
        assertEquals("2 no cumplidas", InicioRankingReglas.detalle(DesempenoResumenDto(noCumplidas = 2)))
    }

    @Test
    fun detalleYChip() {
        assertEquals("8 de 10 a tiempo · 2 no cumplidas", InicioRankingReglas.detalle(fila(1, 1).resumen))
        assertEquals("Campo y soporte", InicioRankingReglas.chip(DesempenoGrupoDto("campo")))
        assertEquals("Administración y mandos", InicioRankingReglas.chip(DesempenoGrupoDto("mandos")))
    }

    @Test
    fun chipYLeyendaDelMapa() {
        assertEquals("Nadie en jornada ahora", InicioMapaRules.chipMapa(0, "todos"))
        assertEquals("13 en jornada · todos", InicioMapaRules.chipMapa(13, "todos"))
        val p = NxPuntoMapa(19.0, -98.0)
        val personas = listOf(InicioMapaRules.Persona(1, "A", p), InicioMapaRules.Persona(2, "B", p), InicioMapaRules.Persona(3, "C", p))
        val l = InicioMapaRules.leyenda(personas, mapOf(2L to InicioMapaRules.Atencion.ATRASADA))
        assertEquals(listOf("2 sin actividades atrasadas", "1 con actividad atrasada"), l.map { "${it.cantidad} ${it.texto}" })
    }
}
