package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionTerminoParteDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionTerminosDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TerminosCotizacionRulesTest {
    private val r = TerminosCotizacionRules
    private fun parte(clave: String, texto: String) = CotizacionTerminoParteDto(clave, "T $clave", texto)
    private val d = CotizacionDetalleDto(
        id = 1,
        updatedAt = "v1",
        depositPercent = "0",
        issueDate = "2026-12-01T00:00:00.000Z",
        validUntil = "2026-12-16T00:00:00.000Z",
        // «noIncluye» se vació y «alcance» se reescribió.
        terminos = CotizacionTerminosDto(partes = listOf(parte("pago", "Contra entrega."), parte("alcance", "Solo el equipo."), parte("garantia", "Un año."))),
        terminosBase = CotizacionTerminosDto(
            partes = listOf(parte("pago", "Contra entrega."), parte("alcance", "Suministro."), parte("noIncluye", "Obra civil."), parte("vigencia", "15 días")),
        ),
        opciones = mapOf("moneda" to "MXN", "condiciones" to mapOf("garantia" to "Un año.", "formaPago" to "")),
    )

    private fun con(clave: String, texto: String) = r.terminos(d).map { if (it.clave == clave) it.copy(texto = texto) else it }

    @Test
    fun `junta los del segmento, los reescritos, los vaciados y las condiciones`() {
        val t = r.terminos(d)
        assertEquals(listOf("pago", "alcance", "noIncluye", "disponibilidad", "otras", "entrega", "garantia", "vigencia"), t.map { it.clave })
        assertEquals(listOf("alcance", "noIncluye", "garantia"), t.filter { it.editado }.map { it.clave })
        assertEquals("", t.first { it.clave == "noIncluye" }.texto)
        assertEquals("15 días naturales (vence el 16/12/2026)", t.last().texto)
        assertEquals("La de la fecha de validez.", r.vigencia(null, null))
    }

    @Test
    fun `sin cambios no manda nada y uno cambiado conserva los demas`() {
        assertNull(r.cuerpo(d, r.terminos(d), true))
        val c = r.cuerpo(d, con("pago", " De contado. "), true)
        assertEquals("Forma de pago:\nDe contado.\n\nAlcance de la cotización:\nSolo el equipo.\n\nNo incluye:", c?.note)
        assertEquals("v1", c?.versionEsperada)
        assertNull(c?.opciones)
        assertEquals("Forma de pago:\nContra entrega!\n\nNo incluye:", r.escribir(con("pago", "Contra entrega!").map { if (it.clave == "alcance") it.copy(texto = it.base) else it }))
    }

    @Test
    fun `las condiciones van en opciones sin perder el resto`() {
        val c = r.cuerpo(d, con("garantia", ""), true)
        assertNull(c?.note)
        assertEquals("MXN", c?.opciones?.get("moneda"))
        assertEquals(mapOf("garantia" to "", "formaPago" to ""), c?.opciones?.get("condiciones").let { m -> (m as Map<*, *>).filterKeys { it != "x" } })
        assertEquals("", (r.cuerpo(d, con("garantia", r.GARANTIA), true)?.opciones?.get("condiciones") as Map<*, *>)["garantia"])
        assertEquals("30 días", (r.cuerpo(d, con("entrega", "30 días"), true)?.opciones?.get("condiciones") as Map<*, *>)["tiempoEntrega"])
    }

    @Test
    fun `apagar los terminos deja la forma de pago y las condiciones`() {
        assertTrue(r.incluidos(d))
        assertEquals(mapOf("terminos" to false), r.cuerpo(d, r.terminos(d), false)?.opciones?.get("secciones"))
        assertFalse(r.incluidos(d.copy(opciones = mapOf("secciones" to mapOf("terminos" to false)))))
        assertEquals(listOf("pago", "entrega", "garantia", "vigencia"), r.visibles(r.terminos(d), false).map { it.clave })
    }

    @Test
    fun `avisa si queda un anticipo que ya no se pide`() {
        val t = con("pago", "Con Anticipo del 50 %").first()
        assertTrue(r.mencionaAnticipo(d, t))
        assertFalse(r.mencionaAnticipo(d.copy(depositPercent = "50"), t))
        assertFalse(r.mencionaAnticipo(d.copy(segmento = "LICITACION"), t))
    }

    @Test
    fun `los costos de hoy`() {
        assertNull(r.avisoDeCostos(emptyList()))
        assertEquals("1 partida cuesta distinto hoy en CT" to "La mayor diferencia: +12 %", r.avisoDeCostos(listOf(0.12)))
        assertEquals("2 partidas cuestan distinto hoy en CT" to "La mayor diferencia: −20 %", r.avisoDeCostos(listOf(0.05, -0.2)))
    }
}
