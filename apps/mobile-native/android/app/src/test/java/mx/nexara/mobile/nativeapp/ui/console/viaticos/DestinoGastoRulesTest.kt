package mx.nexara.mobile.nativeapp.ui.console.viaticos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DestinoGastoRulesTest {
    @Test
    fun `hospedaje y casetas solo fuera de la ciudad`() {
        val local = DestinoGastoRules.rubros(false).map { it.first }
        val foraneo = DestinoGastoRules.rubros(true).map { it.first }
        assertEquals(listOf("ALIMENTACION", "COMBUSTIBLE", "HERRAMIENTA", "TRANSPORTE", "OTROS"), local)
        assertEquals(listOf("ALIMENTACION", "COMBUSTIBLE", "HERRAMIENTA", "TRANSPORTE", "HOSPEDAJE", "CASETA", "OTROS"), foraneo)
        assertEquals("ALIMENTACION", DestinoGastoRules.rubroVigente("HOSPEDAJE", DestinoGastoRules.rubros(false)))
        assertEquals("CASETA", DestinoGastoRules.rubroVigente("CASETA", DestinoGastoRules.rubros(true)))
    }

    @Test
    fun `cada destino pide su liga con el texto de la API`() {
        assertEquals("Di si el gasto es de un proyecto, de un servicio u operativo.", DestinoGastoRules.falta(null, null, null))
        assertEquals("Elige el proyecto", DestinoGastoRules.falta(DestinoGasto.PROYECTO, null, null))
        assertEquals("Elige el cliente de servicio", DestinoGastoRules.falta(DestinoGasto.SERVICIO, 4, null))
        assertNull(DestinoGastoRules.falta(DestinoGasto.OPERATIVO, null, null))
        assertNull(DestinoGastoRules.falta(DestinoGasto.PROYECTO, 7, null))
    }

    @Test
    fun `solo manda la liga del destino elegido`() {
        assertEquals(
            DestinoElegido(DestinoGasto.SERVICIO, proyectoId = null, servicioClienteId = 3, foraneo = true),
            DestinoGastoRules.elegido(DestinoGasto.SERVICIO, 9, 3, true),
        )
        assertNull(DestinoGastoRules.elegido(DestinoGasto.PROYECTO, null, 3, false))
    }
}
