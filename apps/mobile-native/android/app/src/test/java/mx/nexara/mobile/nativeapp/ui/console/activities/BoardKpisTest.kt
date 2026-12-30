package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.TeamBoardKpisDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Contrato C: los números de la persona en el rango, sin inventar lo que no llega. */
class BoardKpisTest {

    @Test
    fun `sin kpis no se pinta la tira`() {
        assertTrue(BoardKpis.tiles(null).isEmpty())
    }

    @Test
    fun `porcentajes redondeados y con su color`() {
        assertEquals("87 %", BoardKpis.pct(86.6))
        assertEquals("—", BoardKpis.pct(null))
        assertEquals("—", BoardKpis.pct(Double.NaN))
        assertEquals(CoreActivityRules.VERDE, BoardKpis.colorPct(92.0))
        assertEquals(CoreActivityRules.NARANJA, BoardKpis.colorPct(70.0))
        assertEquals(CoreActivityRules.ROJO, BoardKpis.colorPct(40.0))
        assertEquals(CoreActivityRules.GRIS, BoardKpis.colorPct(null))
    }

    @Test
    fun `cerradas de asignadas`() {
        assertEquals("4/6", BoardKpis.razon(4, 6))
        assertEquals("0/3", BoardKpis.razon(null, 3))
        assertEquals("—", BoardKpis.razon(null, null))
    }

    @Test
    fun `las rechazadas se dicen en singular y plural`() {
        assertEquals("ninguna rechazada", BoardKpis.rechazadasTexto(0))
        assertEquals("1 rechazada", BoardKpis.rechazadasTexto(1))
        assertEquals("3 rechazadas", BoardKpis.rechazadasTexto(3))
        assertEquals("de lo asignado", BoardKpis.rechazadasTexto(null))
    }

    @Test
    fun `la tira trae a tiempo, eficiencia, productividad y cerradas`() {
        val tiles = BoardKpis.tiles(
            TeamBoardKpisDto(
                asignadas = 6,
                cerradas = 4,
                aTiempo = 3,
                aTiempoPct = 75.0,
                minutosPlan = 480.0,
                minutosReales = 540.0,
                eficienciaPct = 88.9,
                minutosAsistidos = 520.0,
                minutosEnActividad = 400.0,
                productividadPct = 76.9,
                rechazadas = 1,
            ),
        )
        assertEquals(listOf("A tiempo", "Eficiencia", "Productividad", "Cerradas"), tiles.map { it.etiqueta })
        assertEquals("75 %", tiles[0].valor)
        assertEquals("3/4 cerradas", tiles[0].pie)
        assertEquals("89 %", tiles[1].valor)
        assertEquals("plan 8 h\nreal 9 h", tiles[1].pie)
        assertEquals("77 %", tiles[2].valor)
        assertEquals("6 h 40 min\nde 8 h 40 min", tiles[2].pie)
        assertEquals("4/6", tiles[3].valor)
        assertEquals("1 rechazada", tiles[3].pie)
    }

    @Test
    fun `con menos de una hora de jornada la productividad no se califica`() {
        val recien = BoardKpis.tiles(TeamBoardKpisDto(minutosAsistidos = 7.0, minutosEnActividad = 7.0, productividadPct = 100.0))[2]
        assertEquals("—", recien.valor)
        assertEquals(CoreActivityRules.GRIS, recien.color)
        assertEquals("100 %", BoardKpis.tiles(TeamBoardKpisDto(minutosAsistidos = 60.0, minutosEnActividad = 60.0, productividadPct = 100.0))[2].valor)
    }

    @Test
    fun `a quién le toca la evidencia se dice junto al botón`() {
        assertEquals("Le toca a Diego Santillán. Si la apruebas, lo haces en su lugar.", CoreActivityRules.leTocaATexto("Diego Santillán"))
        assertEquals(null, CoreActivityRules.leTocaATexto(" "))
    }

    @Test
    fun `eficiencia y productividad van un dato por renglón`() {
        val tiles = BoardKpis.tiles(
            TeamBoardKpisDto(
                minutosPlan = 480.0,
                minutosReales = 540.0,
                minutosEnActividad = 400.0,
                minutosAsistidos = 520.0,
            ),
        )
        // Texto viejo, a 390 px, en un solo renglón: «plan 8 h · real 9 h»
        val eficienciaVieja = "plan 8 h · real 9 h"
        assertEquals("plan 8 h\nreal 9 h", tiles[1].pie)
        assertNotEquals(eficienciaVieja, tiles[1].pie)
        assertFalse(tiles[1].pie.contains(" · "))
        // Texto viejo: «6 h 40 min de 8 h 40 min»
        val productividadVieja = "6 h 40 min de 8 h 40 min"
        assertEquals("6 h 40 min\nde 8 h 40 min", tiles[2].pie)
        assertNotEquals(productividadVieja, tiles[2].pie)
    }
}
