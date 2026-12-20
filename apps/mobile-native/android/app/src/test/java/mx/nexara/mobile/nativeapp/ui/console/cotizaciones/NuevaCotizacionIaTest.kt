package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.ClienteParecidoDto
import mx.nexara.mobile.nativeapp.data.api.ClientePropuestoDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaCotizacionDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.ClienteIa
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Valores
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Cotizar con IA», editar una partida y las condiciones en el teléfono. Lo que no puede fallar: que la propuesta de la API se lea tal cual llega (números
 * y textos), que nunca se pierda lo ya capturado, que lo dudoso quede marcado para revisar y que las condiciones cambiadas viajen al guardar y a la vista previa.
 */
class NuevaCotizacionIaTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    /** Lo que contesta `POST cotizaciones/interpretar` (forma de `RespuestaCotizar`), con importes como número. */
    private val json = """
        {"via":"codigo","cliente":{"salesClientId":12,"nombre":"Bodega Norte","seguridad":"alta","parecidos":[]},
         "proyecto":"CCTV patio","segmento":"COMERCIAL","margen":30,"conIva":true,
         "partidas":[
           {"pedido":"6 camaras bala 4mp","cantidad":6,"unidad":"pieza","fuente":"usada","seguridad":"alta","name":"Cámara bala 4 MP","description":null,
            "brand":"Hikvision","model":"DS-2CD1043G2","unitCost":980.5,"unitPrice":1450,"grupo":"Equipos","imagenUrl":null,"veces":7,"ultimaVez":"2026-11-02",
            "stock":null,"productCtId":null,"alternativas":[]},
           {"pedido":"300 m de cable","cantidad":2.4,"unidad":"bobina","fuente":"catalogo","seguridad":"media","name":"Cable UTP Cat6","description":null,
            "brand":null,"model":null,"unitCost":null,"unitPrice":0,"grupo":"Materiales","imagenUrl":null,"veces":0,"ultimaVez":null,"stock":3,"productCtId":5,"alternativas":[]}
         ],
         "complementos":[{"pedido":"fuente","cantidad":1,"unidad":"pieza","fuente":"usada","seguridad":"alta","name":"Fuente 12 V 10 A","unitPrice":650,"alternativas":[]}],
         "parecida":{"id":88,"folio":"COT-2026-0412","cliente":"Bodega Norte","proyecto":"Patio","enComun":5,"deLineas":6},
         "margenPorOmision":20,"uso":null,"avisos":["No encontré precio para «cable»: ponlo tú."]}
    """.trimIndent()

    private fun propuesta() = moshi.adapter(PropuestaCotizacionDto::class.java).fromJson(json)!!

    @Test fun `la respuesta de la API se lee completa aunque traiga campos que la app no usa`() {
        val p = propuesta()
        assertEquals("Bodega Norte", p.cliente?.nombre)
        assertEquals(2, p.partidas?.size)
        assertEquals("1450", p.partidas!![0].unitPrice?.removeSuffix(".0"))
        assertEquals(88L, p.parecida?.id)
        assertEquals(1, p.avisos?.size)
    }

    @Test fun `las partidas propuestas se suman a las ya capturadas y lo dudoso queda marcado`() {
        val ya = Partida(clave = 1, nombre = "Instalación", cantidad = 1, precioCentavos = 250_000)
        val b = NuevaCotizacionRules.conPropuesta(Borrador(partidas = listOf(ya)), propuesta())
        assertEquals(3, b.partidas.size)
        assertEquals("Instalación", b.partidas[0].nombre)
        val camara = b.partidas[1]
        assertEquals(6, camara.cantidad)
        assertEquals(145_000L, camara.precioCentavos)
        assertEquals(98_050L, camara.costoCentavos)
        assertFalse("alta y con precio no se marca", camara.revisar)
        val cable = b.partidas[2]
        assertEquals("2.4 bobinas se redondea hacia arriba", 3, cable.cantidad)
        assertEquals("Bobina", cable.unidad)
        assertTrue(cable.revisar)
        assertEquals(setOf(1L, 2L, 3L), b.partidas.map { it.clave }.toSet())
        assertEquals("CCTV patio", b.proyecto)
        assertEquals(30.0, b.margenPct!!, 0.0)
    }

    @Test fun `el proyecto ya escrito no se pisa`() {
        val b = NuevaCotizacionRules.conPropuesta(Borrador(proyecto = "Oficinas"), propuesta())
        assertEquals("Oficinas", b.proyecto)
    }

    @Test fun `una partida sin precio propuesta por la IA no deja guardar hasta ponerle precio`() {
        val b = NuevaCotizacionRules.conPropuesta(Borrador(cliente = Cliente(12, "Bodega Norte")), propuesta())
        assertEquals("Hay una partida sin precio: tócala para ponérselo", NuevaCotizacionRules.faltante(b))
        val cable = b.partidas.first { it.nombre == "Cable UTP Cat6" }
        val editadas = NuevaCotizacionRules.conEdicion(b.partidas, cable.clave, "Cable UTP Cat6 305 m", "1", "2,350.50")
        assertNotNull(editadas)
        val nuevo = editadas!!.first { it.clave == cable.clave }
        assertEquals(235_050L, nuevo.precioCentavos)
        assertEquals(1, nuevo.cantidad)
        assertFalse(nuevo.revisar)
        assertNull(NuevaCotizacionRules.faltante(b.copy(partidas = editadas)))
        assertEquals(0, NuevaCotizacionRules.porRevisar(editadas))
    }

    @Test fun `editar una partida con datos malos no cambia nada`() {
        val ps = listOf(Partida(clave = 4, nombre = "NVR", precioCentavos = 100))
        assertNull(NuevaCotizacionRules.conEdicion(ps, 4, " ", "1", "10"))
        assertNull(NuevaCotizacionRules.conEdicion(ps, 4, "NVR", "0", "10"))
        assertNull(NuevaCotizacionRules.conEdicion(ps, 99, "NVR", "1", "10"))
    }

    @Test fun `el cliente se resuelve segun lo segura que esta la API`() {
        assertEquals(ClienteIa.Elegido(Cliente(12, "Bodega Norte")), NuevaCotizacionRules.clienteDePropuesta(propuesta()))
        val media = PropuestaCotizacionDto(cliente = ClientePropuestoDto(salesClientId = 3, nombre = "Hotel Azul", seguridad = "media",
            parecidos = listOf(ClienteParecidoDto(3, "Hotel Casa Azul"), ClienteParecidoDto(9, "Hotel Azul Atlixco"))))
        val r = NuevaCotizacionRules.clienteDePropuesta(media) as ClienteIa.Confirmar
        assertEquals(listOf(3L, 9L), r.opciones.map { it.id })
        assertEquals(ClienteIa.Nuevo("Taller Reyes"), NuevaCotizacionRules.clienteDePropuesta(PropuestaCotizacionDto(cliente = ClientePropuestoDto(nombre = " Taller  Reyes ", seguridad = "nuevo"))))
        assertEquals(ClienteIa.SinCambio, NuevaCotizacionRules.clienteDePropuesta(PropuestaCotizacionDto(cliente = ClientePropuestoDto(nombre = "", seguridad = "falta"))))
        assertEquals(ClienteIa.SinCambio, NuevaCotizacionRules.clienteDePropuesta(PropuestaCotizacionDto()))
    }

    @Test fun `los complementos que ya estan no se vuelven a ofrecer`() {
        val p = propuesta()
        assertEquals(1, NuevaCotizacionRules.complementosDe(p, Borrador()).size)
        assertEquals(0, NuevaCotizacionRules.complementosDe(p, Borrador(partidas = listOf(Partida(1, "fuente 12 v 10 a")))).size)
        assertEquals("Ya cotizaste casi lo mismo: COT-2026-0412 para Bodega Norte (Patio) · 5 de 6 partidas iguales", NuevaCotizacionRules.textoParecida(p))
    }

    @Test fun `texto para cotizar y dictado`() {
        assertNull(NuevaCotizacionRules.textoParaCotizar("  a "))
        assertEquals("4 cámaras", NuevaCotizacionRules.textoParaCotizar("  4   cámaras "))
        assertEquals("4 cámaras y un NVR", NuevaCotizacionRules.unirDictado("4 cámaras ", " y un NVR"))
        assertEquals("y un NVR", NuevaCotizacionRules.unirDictado("", "y un NVR"))
    }

    @Test fun `las condiciones cambiadas viajan al guardar y a la vista previa`() {
        val b = Borrador(
            cliente = Cliente(1, "Clínica"),
            partidas = listOf(Partida(1, "Cámara", cantidad = 2, precioCentavos = 100_000)),
            margenPct = 25.5, anticipoPct = 60, vigenciaDias = 30, conIva = false,
        )
        val hoy = LocalDate.of(2026, 12, 20)
        val cuerpo = NuevaCotizacionRules.cuerpo(b, hoy, Valores.RESPALDO)
        assertEquals(25.5, cuerpo.marginPercent!!, 0.0)
        assertEquals(60, cuerpo.depositPercent)
        assertEquals("2027-01-19", cuerpo.validUntil)
        assertEquals(false, cuerpo.conIva)
        val vp = NuevaCotizacionRules.cuerpoVistaPrevia(b, Valores.RESPALDO)!!
        assertEquals(25.5, vp.marginPercent!!, 0.0)
        assertEquals(60, vp.depositPercent)
        assertEquals(false, vp.conIva)
        assertTrue(NuevaCotizacionRules.condicionesCambiadas(b))
        assertFalse(NuevaCotizacionRules.condicionesCambiadas(Borrador()))
    }

    @Test fun `sin cambios rigen las de la empresa`() {
        val b = Borrador(cliente = Cliente(1, "Clínica"), partidas = listOf(Partida(1, "Cámara", precioCentavos = 100)))
        val cuerpo = NuevaCotizacionRules.cuerpo(b, LocalDate.of(2026, 12, 20), Valores.RESPALDO)
        assertEquals(20.0, cuerpo.marginPercent!!, 0.0)
        assertEquals(50, cuerpo.depositPercent)
        assertEquals("2027-01-04", cuerpo.validUntil)
        assertEquals(true, cuerpo.conIva)
    }

    @Test fun `validacion de condiciones escritas`() {
        assertEquals(22.5, NuevaCotizacionRules.margenDe(" 22,5 % ")!!, 0.0)
        assertNull(NuevaCotizacionRules.margenDe("500"))
        assertNull(NuevaCotizacionRules.margenDe("abc"))
        assertEquals(0, NuevaCotizacionRules.anticipoDe("0"))
        assertNull(NuevaCotizacionRules.anticipoDe("101"))
        assertEquals(30L, NuevaCotizacionRules.vigenciaDe("30"))
        assertNull(NuevaCotizacionRules.vigenciaDe("0"))
        assertEquals("1 día", NuevaCotizacionRules.textoDias(1))
        assertEquals("15 días", NuevaCotizacionRules.textoDias(15))
    }

    @Test fun `una partida propuesta sin nombre se descarta`() {
        assertNull(NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(name = " ", pedido = null), 1))
        assertEquals("cosa rara", NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(name = null, pedido = "cosa rara", seguridad = "ninguna"), 1)?.nombre)
    }
}
