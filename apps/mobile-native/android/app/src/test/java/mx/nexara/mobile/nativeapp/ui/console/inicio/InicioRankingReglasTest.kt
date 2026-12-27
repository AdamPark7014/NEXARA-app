package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoGrupoDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoPersonaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoRankingDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import org.junit.Assert.assertEquals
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
    fun tomaLosTresPrimerosYElUltimoConLugar() {
        val r = DesempenoRankingDto(filas = listOf(fila(1, 1), fila(2, 2), fila(3, 3), fila(4, 4), fila(5, 5), fila(6, null)))
        val f = InicioRankingReglas.filas(r)
        assertEquals(listOf(1, 2, 3, 5), f.map { it.lugar })
        assertTrue(f.last().ultimo)
    }

    @Test
    fun conTresOMenosNoHayUltimoYSinLugarNoHayFilas() {
        assertEquals(2, InicioRankingReglas.filas(DesempenoRankingDto(filas = listOf(fila(1, 1), fila(2, 2)))).size)
        assertTrue(InicioRankingReglas.filas(DesempenoRankingDto(filas = listOf(fila(1, null)))).isEmpty())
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
        assertEquals(listOf("2 al día", "1 atrasado"), l.map { "${it.cantidad} ${it.texto}" })
    }
}
