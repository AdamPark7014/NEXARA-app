package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ArticuloRecibidoDto
import mx.nexara.mobile.nativeapp.data.api.OrdenPorRecibirDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPorRecibirDto
import mx.nexara.mobile.nativeapp.data.api.RecepcionRecienteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Gemela de `PorRecibirReglasTests.swift`. */
class PorRecibirRulesTest {
    private val orden = OrdenPorRecibirDto(
        id = 5,
        folio = "PO-000005",
        proveedor = "Syscom",
        enParte = true,
        partidas = listOf(
            PartidaPorRecibirDto(id = 1, descripcion = "Cámara domo", unidad = "pz", pedido = 1000.0, falta = 1000.0),
            PartidaPorRecibirDto(id = 2, descripcion = "Cable", pedido = 2.5, falta = 0.3),
        ),
    )

    @Test
    fun empiezaCompletaYSinSeparadorDeMiles() {
        assertEquals(mapOf(1L to "1000", 2L to "0.3"), PorRecibirRules.inicial(orden))
        assertNull(PorRecibirRules.problema(orden, PorRecibirRules.inicial(orden)))
        assertEquals("Con esto la orden queda completa.", PorRecibirRules.loQueFaltara(orden, PorRecibirRules.inicial(orden)))
    }

    @Test
    fun loRecibidoHacePocoCabeEnUnRenglon() {
        val uno = ArticuloRecibidoDto("Cámara domo", 4.0)
        assertEquals("PO-1 · 4 × Cámara domo", PorRecibirRules.resumen(RecepcionRecienteDto(orden = "PO-1", articulos = listOf(uno))))
        assertEquals("4 × Cámara domo y 1 más", PorRecibirRules.resumen(RecepcionRecienteDto(articulos = listOf(uno, ArticuloRecibidoDto(" ", 0.5)))))
        assertEquals(listOf("0.5 × Artículo"), PorRecibirRules.articulos(RecepcionRecienteDto(articulos = listOf(ArticuloRecibidoDto(" ", 0.5)))))
        assertEquals("Nada en camino. Ve lo recibido hace poco", PorRecibirRules.cuenta(emptyList()))
    }

    @Test
    fun diceLoQueImpideRegistrar() {
        assertEquals("Indica al menos una cantidad que haya llegado", PorRecibirRules.problema(orden, mapOf(1L to "", 2L to "0")))
        assertEquals("Revisa la cantidad de «Cámara domo»", PorRecibirRules.problema(orden, mapOf(1L to "-1")))
        assertEquals("Revisa la cantidad de «Cámara domo»", PorRecibirRules.problema(orden, mapOf(1L to "diez")))
        assertEquals(
            "De «Cable» solo faltan 0.3. Si llegó de más, regístralo como entrada.",
            PorRecibirRules.problema(orden, mapOf(1L to "1", 2L to "0,4")),
        )
    }

    @Test
    fun mandaSoloLoQueLlegoYAvisaLoQueFalta() {
        val captura = mapOf(1L to "996", 2L to "")
        val cuerpo = PorRecibirRules.cuerpo(orden, captura, 3, "  Una caja golpeada ")
        assertEquals(listOf(1L to 996.0), cuerpo.partidas.map { it.id to it.cantidad })
        assertEquals("Una caja golpeada", cuerpo.nota)
        assertEquals(3L, cuerpo.almacenId)
        assertEquals("Quedan por llegar: 4 × Cámara domo, 0.3 × Cable.", PorRecibirRules.loQueFaltara(orden, captura))
        assertNull(PorRecibirRules.cuerpo(orden, captura, null, " ").nota)
    }

    @Test
    fun loQueSeLeeEnLaLista() {
        assertEquals("Syscom · 2 artículos · llegó una parte", PorRecibirRules.resumen(orden))
        assertEquals("Faltan 1000 de 1000 pz", PorRecibirRules.avance(orden.partidas!![0]))
        assertEquals("1 orden espera mercancía", PorRecibirRules.cuenta(listOf(orden)))
        assertEquals("2 órdenes esperan mercancía, 1 atrasada", PorRecibirRules.cuenta(listOf(orden, orden.copy(atrasada = true))))
    }
}
