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
    fun `su seccion manda sobre el segmento`() {
        assertEquals(DestinoCotizacion.OPERATIVO, DestinoCotizacionRules.sugerido("COMERCIAL", "OPERATIVO"))
        assertEquals(DestinoCotizacion.SERVICIO, DestinoCotizacionRules.sugerido("OBRA", "SERVICIO"))
        assertEquals(DestinoCotizacion.PROYECTO, DestinoCotizacionRules.sugerido("OBRA", "SIN_DESTINO"))
        assertEquals(null, DestinoCotizacionRules.sugerido("COMERCIAL", "SIN_DESTINO"))
    }

    @Test
    fun `mientras falta el boton lleva a elegirlo`() {
        assertEquals("Elegir destino", DestinoCotizacionRules.botonFalta(null))
        assertEquals("Elegir cliente final", DestinoCotizacionRules.botonFalta(DestinoCotizacion.OPERATIVO))
        val sinServicios = OpcionesMandarA(clientesServicio = null)
        assertTrue(DestinoCotizacionRules.abreLista(DestinoCotizacion.PROYECTO, sinServicios, null))
        assertTrue(DestinoCotizacionRules.abreLista(DestinoCotizacion.PROYECTO, null, null))
        // Sin destino, sin Servicios o con error no hay lista que abrir: se enseña la sección.
        assertFalse(DestinoCotizacionRules.abreLista(null, sinServicios, null))
        assertFalse(DestinoCotizacionRules.abreLista(DestinoCotizacion.SERVICIO, sinServicios, null))
        assertFalse(DestinoCotizacionRules.abreLista(DestinoCotizacion.PROYECTO, null, "Sin conexión"))
    }

    @Test
    fun `el cliente que ya trae la cotizacion va elegido`() {
        val o = OpcionesMandarA(
            proyectos = listOf(1L to "Colegio Montebello"),
            clientesServicio = null,
            clientesFinales = listOf(7L to "Colegio  Montebéllo", 8L to "Hotel Sol", 9L to "Hotel Sol"),
        )
        assertEquals(7L, DestinoCotizacionRules.propio(DestinoCotizacion.OPERATIVO, o, listOf(null, "colegio montebello"))?.first)
        // Dos con el mismo nombre, sin lista, sin destino o un proyecto: se pregunta.
        assertNull(DestinoCotizacionRules.propio(DestinoCotizacion.OPERATIVO, o, listOf("Hotel Sol")))
        assertNull(DestinoCotizacionRules.propio(DestinoCotizacion.SERVICIO, o, listOf("Colegio Montebello")))
        assertNull(DestinoCotizacionRules.propio(DestinoCotizacion.PROYECTO, o, listOf("Colegio Montebello")))
        assertNull(DestinoCotizacionRules.propio(null, o, listOf("Colegio Montebello")))
        assertNull(DestinoCotizacionRules.propio(DestinoCotizacion.OPERATIVO, null, listOf("Colegio Montebello")))
        assertNull(DestinoCotizacionRules.propio(DestinoCotizacion.OPERATIVO, o, listOf(null, " ")))
    }

    @Test
    fun `si su cliente no esta dado de alta va elegido y se da de alta al mandarla`() {
        val vacia = OpcionesMandarA()
        val propio = DestinoCotizacionRules.propio(DestinoCotizacion.OPERATIVO, vacia, listOf(null, " Plaza Norte "))
        assertEquals(DestinoCotizacionRules.SU_CLIENTE to "Plaza Norte (nuevo)", propio)
        assertTrue(DestinoCotizacionRules.elegido(DestinoCotizacion.OPERATIVO, propio?.first)?.esSuCliente == true)
        assertFalse(DestinoCotizacionElegido(DestinoCotizacion.OPERATIVO, 7L).esSuCliente)
        // Un cliente de servicio no se da de alta desde aquí.
        assertNull(DestinoCotizacionRules.propio(DestinoCotizacion.SERVICIO, vacia, listOf("Plaza Norte")))
    }

    @Test
    fun `si ya es cliente de un proyecto va elegido sin decir nuevo`() {
        val cliente = listOf("Colegio Montebello", null)
        val o = OpcionesMandarA(clientesDeProyecto = listOf("Colegio  Montebéllo"), clientesFinales = listOf(8L to "Hotel Sol"))
        assertEquals(DestinoCotizacionRules.SU_CLIENTE to "Colegio Montebello", DestinoCotizacionRules.propio(DestinoCotizacion.OPERATIVO, o, cliente))
        assertEquals(
            listOf(DestinoCotizacionRules.SU_CLIENTE to "Colegio Montebello", 8L to "Hotel Sol"),
            DestinoCotizacionRules.conSuCliente(o, cliente)?.clientesFinales,
        )
        // Si ya está entre los finales, o la cotización no trae cliente, la lista queda igual.
        assertEquals(o, DestinoCotizacionRules.conSuCliente(o, listOf("hotel sol")))
        assertEquals(o, DestinoCotizacionRules.conSuCliente(o, listOf(null, " ")))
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
