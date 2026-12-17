package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EquipoVerTest {
    private val ana = TeamBoardUserDto(
        id = 1,
        nombre = "Ana",
        openActivities = listOf(
            TeamBoardOpenActivityDto(id = 10, titulo = "Instalar", clase = "campo", vertiente = "PROYECTO", lugar = "Proyecto IPADE"),
        ),
    )
    private val beto = TeamBoardUserDto(
        id = 2,
        nombre = "Beto",
        openActivities = listOf(
            TeamBoardOpenActivityDto(id = 11, titulo = "Cotizar", clase = "administrativa", vertiente = "OPERATIVO", lugar = "Operativo"),
            TeamBoardOpenActivityDto(id = 12, titulo = "Mantenimiento", clase = "campo", vertiente = "SERVICIO", lugar = "Servicio de TaskUs"),
        ),
    )
    private val carla = TeamBoardUserDto(id = 3, nombre = "Carla")

    @Test
    fun `cuenta actividades abiertas por tipo y vertiente, sin las vacias`() {
        val op = EquipoEstado.opcionesVer(listOf(ana, beto, carla)).toMap()
        assertEquals(2, op[EquipoEstado.Ver.CAMPO])
        assertEquals(1, op[EquipoEstado.Ver.ADMINISTRATIVA])
        assertEquals(1, op[EquipoEstado.Ver.PROYECTO])
        assertEquals(1, op[EquipoEstado.Ver.SERVICIO])
        assertEquals(1, op[EquipoEstado.Ver.TAREA])
    }

    @Test
    fun `con una API vieja no se ofrece el filtro`() {
        val viejo = TeamBoardUserDto(id = 4, openActivities = listOf(TeamBoardOpenActivityDto(id = 1, titulo = "X")))
        assertTrue(EquipoEstado.opcionesVer(listOf(viejo)).isEmpty())
    }

    @Test
    fun `filtra a quien trae al menos una de esa clase`() {
        val todos = listOf(ana, beto, carla)
        assertEquals(listOf(ana, beto), EquipoEstado.filtrarVer(todos, EquipoEstado.Ver.CAMPO))
        assertEquals(listOf(beto), EquipoEstado.filtrarVer(todos, EquipoEstado.Ver.SERVICIO))
        assertEquals(todos, EquipoEstado.filtrarVer(todos, null))
    }

    @Test
    fun `el lugar es el de la primera abierta`() {
        assertEquals("Proyecto IPADE", EquipoEstado.lugar(ana))
        assertEquals("Operativo", EquipoEstado.lugar(beto))
        assertNull(EquipoEstado.lugar(carla))
    }

    @Test
    fun `de que es manda sobre la vertiente y un traslado es traslado`() {
        val t = TeamBoardOpenActivityDto(id = 20, titulo = "Traslado Tlaxcala", clase = "campo", vertiente = "PROYECTO", deQueEs = "TRASLADO", lugar = "Traslado del proyecto IPADE")
        assertEquals("TRASLADO", EquipoEstado.deQueEs(t))
        assertEquals(listOf("De campo", "Traslado"), EquipoEstado.etiquetas(t))
        val dani = TeamBoardUserDto(id = 5, nombre = "Dani", openActivities = listOf(t))
        assertEquals(listOf(dani), EquipoEstado.filtrarVer(listOf(ana, dani), EquipoEstado.Ver.TRASLADO))
        assertEquals(listOf(ana), EquipoEstado.filtrarVer(listOf(ana, dani), EquipoEstado.Ver.PROYECTO))
    }

    @Test
    fun `con api vieja operativo es tarea`() {
        val a = TeamBoardOpenActivityDto(id = 21, titulo = "Cotizar", clase = "administrativa", vertiente = "OPERATIVO")
        assertEquals(listOf("Administrativa", "Interna"), EquipoEstado.etiquetas(a))
        assertEquals(emptyList<String>(), EquipoEstado.etiquetas(null))
    }
}
