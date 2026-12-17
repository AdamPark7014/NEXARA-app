package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.DestinoPropuestoDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaDeTrasladoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrasladoDestinoRulesTest {
    private val r = TrasladoDestinoRules
    private val proyectos = listOf(
        TrasladoDestinoRules.Proyecto(1, "Renovación CCTV", 10),
        TrasladoDestinoRules.Proyecto(2, "Migración Centro de monitoreo", 10),
        TrasladoDestinoRules.Proyecto(3, "Sitio CDMX", 20),
    )

    @Test
    fun `reconoce traslado con o sin acento y en plural`() {
        assertTrue(r.pareceTraslado("Traslado Tlaxcala"))
        assertTrue(r.pareceTraslado("TRASLADOS a IPADE"))
        assertTrue(r.pareceTraslado("Regreso: traslado"))
        assertFalse(r.pareceTraslado("Trasladora de equipo"))
        assertFalse(r.pareceTraslado("Instalación día 1"))
    }

    @Test
    fun `con proyecto propuesto lo preelige y lo explica`() {
        val resp = PropuestaDeTrasladoDto(true, true, DestinoPropuestoDto(proyectoId = 1, clienteId = 10, cliente = "IPADE", texto = "IPADE · Renovación CCTV"))
        assertEquals(1L, r.preelegido(resp, tocado = false))
        assertNull(r.preelegido(resp, tocado = true))
        assertEquals(proyectos, r.lista(resp, proyectos, todos = false))
        assertEquals("Lo propuso el título: IPADE · Renovación CCTV. Cámbialo si no es.", r.nota(resp, proyectos[0], tocado = false))
        assertEquals("Su pasaje y sus gastos entran a «Sitio CDMX».", r.nota(resp, proyectos[2], tocado = true))
    }

    @Test
    fun `solo cliente ofrece sus proyectos y otro cliente`() {
        val resp = PropuestaDeTrasladoDto(true, true, DestinoPropuestoDto(proyectoId = null, clienteId = 10, cliente = "IPADE"))
        assertEquals(listOf(1L, 2L), r.lista(resp, proyectos, todos = false).map { it.id })
        assertTrue(r.ofreceOtroCliente(resp, todos = false))
        assertEquals(3, r.lista(resp, proyectos, todos = true).size)
        assertFalse(r.ofreceOtroCliente(resp, todos = true))
        assertEquals("Parece de IPADE: elige cuál de sus proyectos.", r.nota(resp, null, tocado = false))
    }

    @Test
    fun `sin pista pide el proyecto si se exige`() {
        val exige = PropuestaDeTrasladoDto(true, true, null)
        assertTrue(r.nota(exige, null, false).startsWith("¿De qué es?"))
        assertEquals("Sin proyecto, su pasaje queda en Operativo.", r.nota(PropuestaDeTrasladoDto(true, false, null), null, false))
    }

    @Test
    fun `ofrece clientes de servicio y oficina salvo cuando se quedo en un cliente`() {
        val servicios = listOf(TrasladoDestinoRules.ClienteServicio(30, "TEKSERVE"))
        val libre = r.elecciones(PropuestaDeTrasladoDto(true, true, null), proyectos, servicios, false)
        assertEquals(5, libre.size)
        assertEquals(TrasladoDestinoRules.Eleccion.DeOficina, libre.last())
        assertEquals("TEKSERVE · cliente de servicio", r.texto(libre[3]) { null })
        val deCliente = PropuestaDeTrasladoDto(true, true, DestinoPropuestoDto(proyectoId = null, clienteId = 10, cliente = "IPADE", texto = "IPADE"))
        assertEquals(2, r.elecciones(deCliente, proyectos, servicios, false).size)
        val exige = PropuestaDeTrasladoDto(true, true, null)
        assertEquals(
            "De oficina: sin proyecto ni cliente, su pasaje queda en Operativo.",
            r.nota(exige, null, true, TrasladoDestinoRules.Eleccion.DeOficina),
        )
        assertTrue(r.nota(exige, null, true, libre[3]).endsWith("TEKSERVE."))
    }
}
