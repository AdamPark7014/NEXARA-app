package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.SimpleUserDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoProyectoRefDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoVehiculoRefDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: el buscador de Viáticos (mismos criterios que Actividades, Vehículos y Aprobaciones). */
class ViaticosBuscarTest {
    private val lista = listOf(
        ViaticoDto(id = 1, estatus = "Pendiente", categoria = "TRANSPORTE", motivo = "Pasaje a Tehuacán", montoSolicitado = 350.0, usuario = SimpleUserDto(2, "Ana Pérez"), project = ViaticoProyectoRefDto(1, "Clínica Santa Elena")),
        ViaticoDto(id = 2, estatus = "Aprobado", categoria = "ALIMENTACION", motivo = "Comida en obra", montoSolicitado = 180.5, montoAprobado = 160.0, usuario = SimpleUserDto(3, "Luis Gómez")),
        ViaticoDto(id = 3, estatus = "Pendiente", categoria = "COMBUSTIBLE", montoSolicitado = 1200.0, usuario = SimpleUserDto(4, "Marta Ruiz"), vehicle = ViaticoVehiculoRefDto(9, "Hilux blanca", "PUE-123-A")),
    )

    private fun ids(consulta: String) = ViaticosBandejaRules.buscar(lista, consulta).map { it.id }

    @Test
    fun sinConsultaDevuelveLaMismaLista() {
        assertSame(lista, ViaticosBandejaRules.buscar(lista, ""))
    }

    @Test
    fun buscaPorPersonaMotivoProyectoOVehiculo() {
        assertEquals(listOf(1L), ids("ana"))
        assertEquals(listOf(2L), ids("comida"))
        assertEquals(listOf(1L), ids("clinica"))
        assertEquals(listOf(3L), ids("hilux"))
        assertEquals(listOf(3L), ids("pue-123"))
    }

    @Test
    fun buscaPorMontoYPorEstado() {
        assertEquals(listOf(3L), ids("1200"))
        assertEquals(listOf(2L), ids("160"))
        assertEquals(listOf(1L, 3L), ids("pendiente"))
    }

    @Test
    fun buscaPorElNombreDeLaCategoriaComoLaVeLaPersona() {
        assertTrue(ids(etiquetaCategoria("COMBUSTIBLE")).contains(3L))
    }

    @Test
    fun sinCoincidenciasQuedaVacio() {
        assertTrue(ids("submarino").isEmpty())
    }
}
