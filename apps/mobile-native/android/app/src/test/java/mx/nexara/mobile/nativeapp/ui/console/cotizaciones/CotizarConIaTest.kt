package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaCotizacionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Cotizar con IA» en la app: lo que devuelve `POST cotizaciones/interpretar` se vuelve partidas del borrador sin inventar nada. */
class CotizarConIaTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    @Test fun lee_la_respuesta_de_la_api() {
        val json = """{"via":"codigo","cliente":{"salesClientId":7,"nombre":"Bodega Norte","seguridad":"alta","parecidos":[]},
            "proyecto":"CCTV bodega","segmento":"COMERCIAL","margen":null,"conIva":true,
            "partidas":[{"pedido":"8 cámaras domo","cantidad":8,"unidad":"PZA","fuente":"usada","seguridad":"alta","name":"Cámara domo 4 MP",
            "description":null,"brand":"Hikvision","model":"DS-2CD","unitCost":800.5,"unitPrice":1200,"grupo":null,"imagenUrl":null,"veces":3,
            "ultimaVez":null,"stock":null,"productCtId":null,"alternativas":[]}],"complementos":[],"parecida":null,"avisos":[],"margenPorOmision":30,"uso":null}"""
        val r = moshi.adapter(PropuestaCotizacionDto::class.java).fromJson(json)!!
        assertEquals(7L, r.cliente?.salesClientId)
        val p = NuevaCotizacionRules.partidaDePropuesta(r.partidas!!.single(), 1)!!
        assertEquals("Cámara domo 4 MP", p.nombre)
        assertEquals(8, p.cantidad)
        assertEquals(120000L, p.precioCentavos)
        assertEquals(80050L, p.costoCentavos)
        assertFalse(p.revisar)
    }

    @Test fun lo_dudoso_o_sin_precio_queda_para_revisar() {
        val media = NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(pedido = "cable", cantidad = 2.4, seguridad = "media", name = "Bobina UTP", unitPrice = "3000"), 1)!!
        assertTrue(media.revisar)
        assertEquals(3, media.cantidad)
        val libre = NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(pedido = "mano de obra", seguridad = "ninguna"), 2)!!
        assertEquals("mano de obra", libre.nombre)
        assertEquals(0L, libre.precioCentavos)
        assertTrue(libre.revisar)
        assertNull(NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(), 3))
    }

    @Test fun el_resumen_dice_cuantas_revisar() {
        assertEquals("Agregué 3 partidas; 1 está marcada para revisar.", NuevaCotizacionRules.resumenDeIa(3, 1))
        assertTrue(NuevaCotizacionRules.resumenDeIa(0, 0).startsWith("No encontré"))
    }
}
