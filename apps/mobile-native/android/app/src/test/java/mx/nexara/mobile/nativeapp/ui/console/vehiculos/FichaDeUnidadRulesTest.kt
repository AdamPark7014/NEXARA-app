package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.data.api.EspecificacionDeUnidadDto
import mx.nexara.mobile.nativeapp.data.api.MantenimientoDeUnidadDto
import mx.nexara.mobile.nativeapp.data.api.VehiculoDeFichaDto
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.FichaDeUnidadRules.Campo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FichaDeUnidadRulesTest {
    private val ficha = MantenimientoDeUnidadDto(
        vehiculo = VehiculoDeFichaDto(id = 3, nombre = "Hilux", placas = "ABC-1"),
        especificacion = EspecificacionDeUnidadDto(marca = "Toyota", anio = 2022.0, rendimientoOficial = 11.5, tanqueLitros = 80.0),
    )
    private val antes = FichaDeUnidadRules.valores(ficha)

    @Test
    fun `los numeros guardados se leen sin decimales de sobra`() {
        assertEquals("2022", antes[Campo.ANIO])
        assertEquals("11.5", antes[Campo.RENDIMIENTO])
        assertEquals("80", antes[Campo.TANQUE])
        assertEquals("", antes[Campo.KILOMETRAJE])
    }

    @Test
    fun `solo viaja lo que cambio y lo borrado viaja como nulo`() {
        assertTrue(FichaDeUnidadRules.cambios(antes, antes).isEmpty())
        val ahora = antes + mapOf(Campo.MARCA to " ", Campo.KILOMETRAJE to "48,210", Campo.TANQUE to "76.5")
        assertEquals(mapOf("marca" to null, "tanqueLitros" to 76.5, "odometroAlta" to 48210L), FichaDeUnidadRules.cambios(antes, ahora))
    }

    @Test
    fun `dice cual dato no se puede guardar`() {
        assertNull(FichaDeUnidadRules.falta(antes))
        assertEquals("Escribe el nombre.", FichaDeUnidadRules.falta(antes + (Campo.NOMBRE to " ")))
        assertEquals("Año: revisa la cifra.", FichaDeUnidadRules.falta(antes + (Campo.ANIO to "22")))
        assertEquals("Kilometraje al registrarla: escribe solo números.", FichaDeUnidadRules.falta(antes + (Campo.KILOMETRAJE to "48 mil")))
        assertEquals("Kilometraje al registrarla: sin decimales.", FichaDeUnidadRules.falta(antes + (Campo.KILOMETRAJE to "10.5")))
        assertEquals("Placas: hasta 20 letras.", FichaDeUnidadRules.falta(antes + (Campo.PLACAS to "A".repeat(21))))
    }
}
