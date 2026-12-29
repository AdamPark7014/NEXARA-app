package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.OpcionNombreDto
import mx.nexara.mobile.nativeapp.data.api.OpcionProyectoDto
import mx.nexara.mobile.nativeapp.data.api.OpcionesDocumentoDto
import mx.nexara.mobile.nativeapp.data.api.OpcionesServicioCotizacionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Punto 8.2: una cotización no sale ni se gana sin decir a qué proyecto, cliente de servicio o cliente final va. */
class MandarCotizacionTest {

    @Test
    fun `solo se pide cuando el servidor lo dice`() {
        assertTrue(DestinoCotizacionRules.pide(CotizacionDetalleDto(faltaDestino = true)))
        assertFalse(DestinoCotizacionRules.pide(CotizacionDetalleDto(faltaDestino = false)))
        // API vieja: sin el campo no se estorba.
        assertFalse(DestinoCotizacionRules.pide(CotizacionDetalleDto()))
    }

    @Test
    fun `empieza elegido lo que dice su segmento`() {
        assertEquals(DestinoCotizacion.PROYECTO, DestinoCotizacionRules.sugerido("OBRA"))
        assertEquals(DestinoCotizacion.PROYECTO, DestinoCotizacionRules.sugerido("LICITACION"))
        assertEquals(DestinoCotizacion.SERVICIO, DestinoCotizacionRules.sugerido("SERVICIO"))
        assertEquals(null, DestinoCotizacionRules.sugerido("COMERCIAL"))
        assertEquals(null, DestinoCotizacionRules.sugerido(null))
    }

    @Test
    fun `dice que falta con el texto del servidor`() {
        assertEquals(
            "Elige si va a un proyecto, a un cliente de servicio o a un cliente final.",
            DestinoCotizacionRules.falta(null, null),
        )
        assertEquals("Elige el proyecto.", DestinoCotizacionRules.falta(DestinoCotizacion.PROYECTO, null))
        assertEquals("Elige el cliente de servicio.", DestinoCotizacionRules.falta(DestinoCotizacion.SERVICIO, null))
        assertEquals("Elige el cliente final.", DestinoCotizacionRules.falta(DestinoCotizacion.OPERATIVO, null))
        assertNull(DestinoCotizacionRules.falta(DestinoCotizacion.OPERATIVO, 3L))
        assertEquals(
            DestinoCotizacionElegido(DestinoCotizacion.PROYECTO, 9L),
            DestinoCotizacionRules.elegido(DestinoCotizacion.PROYECTO, 9L),
        )
        assertNull(DestinoCotizacionRules.elegido(DestinoCotizacion.PROYECTO, null))
    }

    @Test
    fun `arma las opciones como la web`() {
        val o = DestinoCotizacionRules.opcionesMandarA(
            OpcionesDocumentoDto(
                proyectos = listOf(
                    OpcionProyectoDto(id = 9, titulo = "CCTV IPADE", cliente = "IPADE", terminado = false),
                    OpcionProyectoDto(id = 10, titulo = "Red JOI", cliente = null, terminado = true),
                    OpcionProyectoDto(id = null, titulo = "Sin id"),
                ),
                clientesFinales = listOf(OpcionNombreDto(id = 3, nombre = "Hotel Sol")),
            ),
            OpcionesServicioCotizacionDto(clientes = listOf(OpcionNombreDto(id = 4, nombre = "Plaza Norte"))),
        )
        assertEquals(listOf(9L to "CCTV IPADE · IPADE", 10L to "Red JOI (terminado)"), o.proyectos)
        assertEquals(listOf(3L to "Hotel Sol"), o.de(DestinoCotizacion.OPERATIVO))
        assertEquals(listOf(4L to "Plaza Norte"), o.de(DestinoCotizacion.SERVICIO))
    }

    @Test
    fun `sin modulo de servicios la opcion queda nula`() {
        val o = DestinoCotizacionRules.opcionesMandarA(OpcionesDocumentoDto(), null)
        assertNull(o.de(DestinoCotizacion.SERVICIO))
        assertEquals(emptyList<Pair<Long, String>>(), o.de(DestinoCotizacion.PROYECTO))
    }
}
