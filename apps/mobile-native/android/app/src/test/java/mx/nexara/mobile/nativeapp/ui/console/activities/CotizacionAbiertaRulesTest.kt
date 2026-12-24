package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.CotizacionDeActividadDto
import mx.nexara.mobile.nativeapp.data.api.PartidaAbiertaDto
import mx.nexara.mobile.nativeapp.data.api.PartidaAbiertaRequest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CotizacionAbiertaRulesTest {
    private val servidor = listOf(PartidaAbiertaDto(7, "Cámara", "pieza", 2.0, 1500.5))

    @Test
    fun `sin tocar nada manda lo mismo que llego`() {
        val l = CotizacionAbiertaRules.desde(servidor)
        assertNull(CotizacionAbiertaRules.falta(l))
        assertEquals(listOf(PartidaAbiertaRequest(7, "Cámara", "pieza", 2, 1500.5)), CotizacionAbiertaRules.cuerpo("v1", l).partidas)
        assertEquals(3001.0, CotizacionAbiertaRules.suma(l), 0.001)
    }

    @Test
    fun `una partida nueva en blanco no viaja y a medias se senala`() {
        val l = CotizacionAbiertaRules.conOtro(CotizacionAbiertaRules.desde(servidor))
        assertEquals(1, CotizacionAbiertaRules.cuerpo("v1", l).partidas.size)
        val nueva = l.last()
        fun con(r: CotizacionAbiertaRules.Renglon) = CotizacionAbiertaRules.falta(l.dropLast(1) + r)
        assertEquals("Revisa el precio de «Cable»", con(nueva.copy(concepto = "Cable")))
        assertEquals("Escribe el concepto de cada partida", con(nueva.copy(precio = "10")))
        assertEquals("La cantidad de «Cable» va en enteros", con(nueva.copy(concepto = "Cable", precio = "10", cantidad = "1.5")))
        assertNull(con(nueva.copy(concepto = "Cortesía", precio = "0")))
    }

    @Test
    fun `borrar el concepto de una existente no la quita en silencio`() {
        val l = CotizacionAbiertaRules.desde(servidor).map { it.copy(concepto = "", precio = "") }
        assertEquals("Escribe el concepto de cada partida", CotizacionAbiertaRules.falta(l))
    }

    @Test
    fun `dice a cada quien lo suyo`() {
        val a = CotizacionDeActividadDto(estado = "abierto", folio = "C-12", para = "Oscar", otorgadoPor = "Luis", cambios = 1, soyQuienLaTrabaja = true)
        assertEquals("Te abrieron la cotización C-12", CotizacionAbiertaRules.encabezado(a))
        assertEquals("Solo esta, hasta que termines la actividad. Te la abrió Luis. 1 cambio guardado.", CotizacionAbiertaRules.detalle(a))
        val cerrada = a.copy(soyQuienLaTrabaja = false, estado = "revocado", cambios = 0)
        assertEquals("Cotización C-12 abierta a Oscar", CotizacionAbiertaRules.encabezado(cerrada))
        assertEquals("El acceso se cerró antes de terminar. Sin cambios todavía.", CotizacionAbiertaRules.detalle(cerrada))
    }
}
