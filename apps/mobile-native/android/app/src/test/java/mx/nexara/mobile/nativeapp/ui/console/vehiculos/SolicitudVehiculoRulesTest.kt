package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.SolicitudResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 2 de «funciones que faltan» (20-12-2026): «Cancelar solicitud» en Mis solicitudes de vehículo, solo en las pendientes. */
class SolicitudVehiculoRulesTest {
    private fun s(estatus: String?, id: Long? = 5) = SolicitudResumenDto(id = id, nombreVehiculo = "Nissan Frontier", placasVehiculo = "TXA-12-34", estatusAprobacion = estatus)

    @Test
    fun soloLoPendienteSeCancela() {
        assertTrue(SolicitudVehiculoRules.puedeCancelar(s("Pendiente")))
        assertTrue("sin estatus se trata como pendiente", SolicitudVehiculoRules.puedeCancelar(s(null)))
        assertFalse(SolicitudVehiculoRules.puedeCancelar(s("Aprobada")))
        assertFalse(SolicitudVehiculoRules.puedeCancelar(s("Rechazada")))
        assertFalse("ya cancelada no se cancela dos veces", SolicitudVehiculoRules.puedeCancelar(s("Cancelado")))
        assertFalse("sin id no hay a cuál cancelar", SolicitudVehiculoRules.puedeCancelar(s("Pendiente", id = null)))
        assertFalse(SolicitudVehiculoRules.puedeCancelar(s("Pendiente", id = 0)))
    }

    @Test
    fun laCanceladaSeReconoceEnAmbosGeneros() {
        assertTrue(SolicitudVehiculoRules.estaCancelada(s("Cancelado")))
        assertTrue(SolicitudVehiculoRules.estaCancelada(s("cancelada")))
        assertFalse(SolicitudVehiculoRules.estaCancelada(s("Pendiente")))
    }

    @Test
    fun cadaEstadoTieneSuTono() {
        assertEquals(NxTone.Neutral, SolicitudVehiculoRules.tono(s("Cancelado")))
        assertEquals(NxTone.Success, SolicitudVehiculoRules.tono(s("Aprobada")))
        assertEquals(NxTone.Danger, SolicitudVehiculoRules.tono(s("Rechazada")))
        assertEquals(NxTone.Warning, SolicitudVehiculoRules.tono(s("Pendiente")))
    }

    @Test
    fun laHojaDeConfirmacionDiceCualEs() {
        assertEquals("Nissan Frontier · TXA-12-34", SolicitudVehiculoRules.resumen(s("Pendiente")))
        assertEquals("Solicitud de vehículo", SolicitudVehiculoRules.resumen(SolicitudResumenDto(id = 1)))
        assertEquals("Nissan Frontier", SolicitudVehiculoRules.resumen(SolicitudResumenDto(id = 1, nombreVehiculo = "Nissan Frontier", placasVehiculo = " ")))
    }
}
