package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.console.more.ProyectosRules.GrupoCliente as G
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
        SituacionClienteDto(salesClientId = 5, serviceClientId = 50, grupo = "PROGRAMADO", texto = "Su proyecto arranca el 5 ene 2027"),
    )

    @Test
    fun `lee la situacion por el cliente de operacion`() {
        val mapa = ProyectosRules.situaciones(filas)
        assertEquals(setOf(10L, 20L, 50L), mapa.keys)
        assertEquals(ProyectosRules.GrupoCliente.PROGRAMADO, ProyectosRules.situacionDe(mapa, 50).grupo)
        assertEquals("Su proyecto arranca el 5 ene 2027", ProyectosRules.situacionDe(mapa, 50).texto)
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


    @Test
    fun `solo actuales no lleva chips`() {
        assertEquals(emptyList<ProyectosRules.GrupoCliente>(), ProyectosRules.gruposVisibles(mapOf(G.ACTUAL to 3, G.PROGRAMADO to 0, G.ANTERIOR to 0)))
        assertEquals(G.ACTUAL, ProyectosRules.grupoMostrado(null, mapOf(G.ACTUAL to 3)))
    }

    @Test
    fun `programados va entre actuales y anteriores`() {
        assertEquals(listOf(G.ACTUAL, G.PROGRAMADO, G.ANTERIOR), ProyectosRules.gruposVisibles(mapOf(G.ACTUAL to 5, G.PROGRAMADO to 1, G.ANTERIOR to 3)))
        assertEquals(listOf(G.ACTUAL, G.PROGRAMADO), ProyectosRules.gruposVisibles(mapOf(G.ACTUAL to 5, G.PROGRAMADO to 1, G.ANTERIOR to 0)))
    }

    @Test
    fun `sin actuales abre en el primer grupo con alguien`() {
        val cuenta = mapOf(G.ACTUAL to 0, G.PROGRAMADO to 2, G.ANTERIOR to 3)
        assertEquals(G.PROGRAMADO, ProyectosRules.grupoMostrado(null, cuenta))
        assertEquals(G.ANTERIOR, ProyectosRules.grupoMostrado(G.ANTERIOR, cuenta))
        assertEquals(G.ANTERIOR, ProyectosRules.grupoMostrado(null, mapOf(G.ACTUAL to 0, G.PROGRAMADO to 0, G.ANTERIOR to 3)))
    }

    @Test
    fun `lo elegido que ya no tiene chip vuelve al primero con alguien`() {
        assertEquals(G.ACTUAL, ProyectosRules.grupoMostrado(G.PROGRAMADO, mapOf(G.ACTUAL to 2, G.PROGRAMADO to 0, G.ANTERIOR to 1)))
    }
}
