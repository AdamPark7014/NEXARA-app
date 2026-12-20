package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.ConductorRefDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoFlotaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: buscar una unidad por nombre, placas o conductor. */
class VehiculosBuscarRulesTest {
    private val flota = listOf(
        VehiculoFlotaDto(id = 1, nombre = "Hilux blanca", placas = "PUE-123-A"),
        VehiculoFlotaDto(id = 2, nombre = "Nissan NP300", placas = "TLX-456-B", conductor = ConductorRefDto(5, "Luis Gómez")),
        VehiculoFlotaDto(id = 3, nombre = "Ranger gris", placas = "PUE-789-C", estatus = "En taller"),
        VehiculoFlotaDto(id = 4, nombre = "Camioneta Urvan", placas = "QRO-111-D"),
        VehiculoFlotaDto(id = 5, nombre = "Moto reparto", placas = "ABC-12"),
    )

    @Test
    fun laLupaSoloApareceConUnaFlotaQueLaJustifica() {
        assertFalse(VehiculosBuscarRules.ofreceBuscar(0))
        assertFalse(VehiculosBuscarRules.ofreceBuscar(VehiculosBuscarRules.MINIMO_PARA_BUSCAR - 1))
        assertTrue(VehiculosBuscarRules.ofreceBuscar(VehiculosBuscarRules.MINIMO_PARA_BUSCAR))
    }

    @Test
    fun sinConsultaSeVeToda() {
        assertSame(flota, VehiculosBuscarRules.buscar(flota, ""))
    }

    @Test
    fun buscaPorNombrePlacasConductorOEstado() {
        assertEquals(listOf(1L), VehiculosBuscarRules.buscar(flota, "hilux").map { it.id })
        assertEquals(listOf(1L, 3L), VehiculosBuscarRules.buscar(flota, "pue").map { it.id })
        assertEquals(listOf(2L), VehiculosBuscarRules.buscar(flota, "luis").map { it.id })
        assertEquals(listOf(3L), VehiculosBuscarRules.buscar(flota, "taller").map { it.id })
        assertEquals(listOf(3L), VehiculosBuscarRules.buscar(flota, "pue 789").map { it.id })
    }

    @Test
    fun sinCoincidenciasQuedaVacia() {
        assertTrue(VehiculosBuscarRules.buscar(flota, "tractor").isEmpty())
    }
}
