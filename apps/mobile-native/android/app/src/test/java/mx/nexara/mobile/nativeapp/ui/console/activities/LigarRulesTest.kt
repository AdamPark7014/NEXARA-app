package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.LigarActualDto
import mx.nexara.mobile.nativeapp.data.api.LigarClienteDto
import mx.nexara.mobile.nativeapp.data.api.LigarOpcionesDto
import mx.nexara.mobile.nativeapp.data.api.LigarPadronDto
import mx.nexara.mobile.nativeapp.data.api.LigarProyectoDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardOpenActivityDto
import mx.nexara.mobile.nativeapp.ui.console.activities.LigarRules.Destino
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LigarRulesTest {
    private val ops = LigarOpcionesDto(
        actual = LigarActualDto(destino = "PROYECTO", projectId = 7, clientId = 3, clase = "campo"),
        soloAdministrativa = false,
        proyectos = listOf(LigarProyectoDto(7, "Renovación CCTV", "IPADE"), LigarProyectoDto(8, "Planta Tlaxcala", "Ánfora")),
        clientesServicio = listOf(LigarClienteDto(3, "TEKSERVE")),
        clientesComerciales = listOf(LigarClienteDto(11, "Hotel Centro")),
    )

    @Test fun deCampoSoloConProyectoOServicio() {
        assertTrue(LigarRules.admiteCampo(Destino.PROYECTO, false))
        assertTrue(LigarRules.admiteCampo(Destino.SERVICIO, false))
        assertFalse(LigarRules.admiteCampo(Destino.COMERCIAL, false))
        assertFalse(LigarRules.admiteCampo(Destino.INTERNO, false))
        assertFalse(LigarRules.admiteCampo(Destino.PROYECTO, true))
        assertEquals("administrativa", LigarRules.claseFinal(Destino.INTERNO, "campo", false))
        assertEquals("Es una cotización o un plano: es administrativa.", LigarRules.notaDeCampo(Destino.PROYECTO, true))
        assertNull(LigarRules.notaDeCampo(Destino.SERVICIO, false))
    }

    @Test fun pedidoLlevaSoloElIdDeSuDestino() {
        val p = LigarRules.pedido(Destino.SERVICIO, 3, "campo", false)
        assertEquals("SERVICIO", p.destino)
        assertEquals(3L, p.clientId)
        assertNull(p.projectId)
        assertNull(p.clienteFinalId)
        assertEquals("campo", p.clase)
        val i = LigarRules.pedido(Destino.INTERNO, 9, "campo", false)
        assertNull(i.projectId); assertNull(i.clientId); assertNull(i.clienteFinalId)
        assertEquals("administrativa", i.clase)
    }

    @Test fun elResumenDiceDondeViveYSiEsDeCampo() {
        assertEquals("Proyecto Renovación CCTV · de campo", LigarRules.resumen(ops))
        assertEquals("Interna (oficina) · administrativa", LigarRules.resumen(LigarOpcionesDto()))
        assertEquals(
            "Servicio de TEKSERVE · administrativa",
            LigarRules.resumen(ops.copy(actual = LigarActualDto(destino = "SERVICIO", clientId = 3, clase = "administrativa"))),
        )
    }

    @Test fun faltaElegirSalvoInterna() {
        assertEquals("Elige el proyecto.", LigarRules.falta(Destino.PROYECTO, null))
        assertEquals("Elige el cliente comercial.", LigarRules.falta(Destino.COMERCIAL, null))
        assertNull(LigarRules.falta(Destino.INTERNO, null))
        assertNull(LigarRules.falta(Destino.PROYECTO, 7))
    }

    @Test fun abreConLoQueYaTiene() {
        val e = LigarRules.elegidosIniciales(ops)
        assertEquals(7L, e[Destino.PROYECTO])
        // Con proyecto, el cliente del proyecto no cuenta como cliente de servicio elegido.
        assertNull(e[Destino.SERVICIO])
        assertEquals(Destino.INTERNO, Destino.de("NINGUNO"))
        assertEquals(Destino.COMERCIAL, Destino.de("comercial"))
    }

    @Test fun buscaPorProyectoOClienteSinAcentos() {
        assertEquals(listOf(8L), LigarRules.opciones(ops, Destino.PROYECTO, "anfora").map { it.id })
        assertEquals(listOf(7L), LigarRules.opciones(ops, Destino.PROYECTO, "cctv").map { it.id })
        assertTrue(LigarRules.opciones(ops, Destino.INTERNO, "").isEmpty())
        assertEquals("Nada coincide con la búsqueda.", LigarRules.vacio(Destino.PROYECTO, true))
    }

    @Test fun deQuienEnPalabras() {
        assertEquals("IPADE · Renovación CCTV", LigarRules.deQuienTexto(TeamBoardOpenActivityDto(id = 1, cliente = "IPADE", proyecto = "Renovación CCTV")))
        assertEquals("Hotel Centro", LigarRules.deQuienTexto(TeamBoardOpenActivityDto(id = 1, cliente = "Hotel Centro")))
        assertNull(LigarRules.deQuienTexto(TeamBoardOpenActivityDto(id = 1)))
    }

    @Test fun comercialesDelPadronSeLiganConSuFicha() {
        val o = ops.copy(clientesDelPadron = listOf(LigarPadronDto(55, "Abarrotes Sol")))
        val lista = LigarRules.opciones(o, Destino.COMERCIAL, "")
        assertEquals(listOf("Abarrotes Sol", "Hotel Centro"), lista.map { it.nombre })
        val padron = LigarRules.pedido(Destino.COMERCIAL, lista.first().id, "campo", false)
        assertEquals(55L, padron.salesClientId)
        assertNull(padron.clienteFinalId)
        val final = LigarRules.pedido(Destino.COMERCIAL, 11, "campo", false)
        assertEquals(11L, final.clienteFinalId)
        assertNull(final.salesClientId)
    }

    @Test fun soloProyectosPropiosOfreceProyectoEInterna() {
        assertEquals(Destino.entries.toList(), LigarRules.destinos(ops))
        assertEquals(listOf(Destino.PROYECTO, Destino.INTERNO), LigarRules.destinos(ops.copy(soloProyectosPropios = true)))
        val servicio = ops.copy(soloProyectosPropios = true, actual = LigarActualDto(destino = "SERVICIO", clientId = 3))
        assertEquals(Destino.PROYECTO, LigarEstado.de(servicio).destino)
    }
}
