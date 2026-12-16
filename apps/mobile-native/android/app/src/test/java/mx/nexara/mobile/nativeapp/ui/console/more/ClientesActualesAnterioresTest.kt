package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.SituacionClienteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ClientesActualesAnterioresTest {
    private val filas = listOf(
        SituacionClienteDto(salesClientId = 1, serviceClientId = 10, grupo = "ANTERIOR", motivo = "PROYECTOS_TERMINADOS", texto = "Su proyecto ya terminó"),
        SituacionClienteDto(salesClientId = 2, serviceClientId = 20, grupo = "ACTUAL"),
        // Sin cliente de operación no tiene proyectos en la app: se ignora.
        SituacionClienteDto(salesClientId = 3, serviceClientId = null, grupo = "ANTERIOR"),
        SituacionClienteDto(salesClientId = 4, serviceClientId = 40, grupo = "RARO"),
    )

    @Test
    fun `lee la situacion por el cliente de operacion`() {
        val mapa = ProyectosRules.situaciones(filas)
        assertEquals(setOf(10L, 20L), mapa.keys)
        assertEquals(ProyectosRules.GrupoCliente.ANTERIOR, ProyectosRules.situacionDe(mapa, 10).grupo)
        assertEquals("Su proyecto ya terminó", ProyectosRules.situacionDe(mapa, 10).texto)
    }

    @Test
    fun `sin dato el cliente queda en actuales`() {
        val s = ProyectosRules.situacionDe(emptyMap(), 99)
        assertEquals(ProyectosRules.GrupoCliente.ACTUAL, s.grupo)
        assertNull(s.texto)
    }

    @Test
    fun `cuenta por grupo`() {
        val mapa = ProyectosRules.situaciones(filas)
        val clientes = listOf(
            ProyectosRules.ClienteDeProyecto(10, "A", 0, 0, 1),
            ProyectosRules.ClienteDeProyecto(20, "B", 1, 0, 1),
            ProyectosRules.ClienteDeProyecto(30, "C", 1, 0, 1),
        )
        val n = ProyectosRules.porGrupo(clientes, mapa)
        assertEquals(2, n[ProyectosRules.GrupoCliente.ACTUAL])
        assertEquals(1, n[ProyectosRules.GrupoCliente.ANTERIOR])
    }
}
