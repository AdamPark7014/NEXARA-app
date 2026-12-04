package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/** El chip del vehículo que traes dice en qué está; km con miles; sin nombres propios. */
class VehiculosPresentacionTest {

    @Test
    fun `el chip dice en que esta el vehiculo, no de donde salio`() {
        assertEquals("En uso", FlotillaRules.estadoDeAsignacion(pideSalida = false, pideDevolucion = true))
        assertEquals("Por recoger", FlotillaRules.estadoDeAsignacion(pideSalida = true, pideDevolucion = false))
        assertEquals("Asignado", FlotillaRules.estadoDeAsignacion(pideSalida = false, pideDevolucion = false))
        // Con salida y regreso a la vez manda lo que ya está pasando: el vehículo está afuera.
        assertEquals("En uso", FlotillaRules.estadoDeAsignacion(pideSalida = true, pideDevolucion = true))
    }

    @Test
    fun `los kilometros llevan coma de miles`() {
        assertEquals("48,210 km", NxFormatoCampo.km(48210.0))
        assertEquals("48,210 km", FlotillaRules.km(48210.0))
    }

    @Test
    fun `el vacio no nombra a una persona`() {
        assertFalse(FlotillaRules.vacioVehiculos(daDeAlta = false).contains("Iván"))
        assertFalse(FlotillaRules.vacioVehiculos(daDeAlta = true).contains("Iván"))
    }
}
