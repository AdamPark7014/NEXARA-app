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
    fun `pasada la hora de salida dice sin recoger`() {
        val nueve = java.time.Instant.parse("2026-12-29T15:00:00Z")
        assertEquals(false, FlotillaRules.sinRecoger(nueve, nueve.plusSeconds(10 * 60L)))
        assertEquals(true, FlotillaRules.sinRecoger(nueve, nueve.plusSeconds(16 * 60L)))
        assertEquals(false, FlotillaRules.sinRecoger(null, nueve))
        assertEquals("Sin recoger", FlotillaRules.estadoDeAsignacion(pideSalida = true, pideDevolucion = false, sinRecoger = true))
        assertEquals("En uso", FlotillaRules.estadoDeAsignacion(pideSalida = false, pideDevolucion = true, sinRecoger = true))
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

    @Test
    fun `el medidor de combustible marca bajo con un cuarto o menos y medio hasta la mitad`() {
        assertEquals(FlotillaRules.NivelCombustible.BAJO, FlotillaRules.nivelCombustible(0))
        assertEquals(FlotillaRules.NivelCombustible.BAJO, FlotillaRules.nivelCombustible(25))
        assertEquals(FlotillaRules.NivelCombustible.MEDIO, FlotillaRules.nivelCombustible(26))
        assertEquals(FlotillaRules.NivelCombustible.MEDIO, FlotillaRules.nivelCombustible(50))
        assertEquals(FlotillaRules.NivelCombustible.BIEN, FlotillaRules.nivelCombustible(75))
        assertEquals("Combustible 75 %", FlotillaRules.descripcionCombustible(75))
        assertEquals("Combustible 20 %, bajo: carga antes de salir", FlotillaRules.descripcionCombustible(20))
        assertEquals("Combustible 100 %", FlotillaRules.descripcionCombustible(130))
    }
}
