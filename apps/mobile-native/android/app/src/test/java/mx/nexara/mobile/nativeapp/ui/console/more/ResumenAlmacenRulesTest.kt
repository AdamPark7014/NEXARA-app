package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ConteoQueTocaDto
import mx.nexara.mobile.nativeapp.data.api.FaltanteDto
import mx.nexara.mobile.nativeapp.data.api.PedidoDelArticuloDto
import mx.nexara.mobile.nativeapp.data.api.PuedeEnAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.RenglonConteoDto
import mx.nexara.mobile.nativeapp.data.api.ResumenAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.ResumenConteoDto
import mx.nexara.mobile.nativeapp.data.api.StockProductoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemelo de `ResumenAlmacenTests.swift`: mismos casos. */
class ResumenAlmacenRulesTest {
    private val bobina = FaltanteDto(
        stockLevelId = 1, sku = "UTP-6", producto = "Bobina UTP", unidad = "caja", lugar = "Central",
        existencia = 2.0, minimo = 5.0, sugerido = 7.2, agotado = false,
    )
    private val conector = bobina.copy(stockLevelId = 2, sku = "RJ45", producto = "Conector RJ45", unidad = "pz", existencia = 0.0, sugerido = 0.0, agotado = true)

    private fun renglon(id: Long, nombre: String, sistema: String, contado: String? = null) =
        RenglonConteoDto(id = id, productId = id, expectedQty = sistema, countedQty = contado, product = StockProductoDto(name = nombre))

    private fun resumen(conteo: ResumenConteoDto, mover: Boolean = true) =
        ResumenAlmacenDto(hoy = "2026-12-24", articulos = 40, conteo = conteo, puede = PuedeEnAlmacenDto(mover))

    @Test
    fun `dice cuanto queda y si ya se pidio`() {
        assertEquals("Quedan 2 cajas · mínimo 5 · Central", ResumenAlmacenRules.detalle(bobina))
        assertEquals("Sin existencia · mínimo 5 · Central", ResumenAlmacenRules.detalle(conector))
        assertEquals("Agotado", ResumenAlmacenRules.chip(conector).first)
        assertEquals("Ya pedido", ResumenAlmacenRules.chip(conector.copy(pedido = PedidoDelArticuloDto("REQ-1", "PEDIDO"))).first)
        assertEquals("En camino", ResumenAlmacenRules.chip(bobina.copy(pedido = PedidoDelArticuloDto("REQ-1", "EN_CAMINO"))).first)
        assertEquals("140 pz", ResumenAlmacenRules.conUnidad(140.0, "pz"))
        assertEquals("1 caja", ResumenAlmacenRules.conUnidad(1.0, "Caja"))
    }

    @Test
    fun `el pedido sale lleno con lo que falta`() {
        val uno = ResumenAlmacenRules.formulario(listOf(bobina))
        assertEquals("Reponer Bobina UTP", uno.para)
        assertEquals(listOf("Bobina UTP (UTP-6)" to "8"), uno.renglones.map { it.material to it.cantidad })
        assertEquals(false, uno.urgente)
        val dos = ResumenAlmacenRules.formulario(listOf(bobina, conector))
        assertEquals("Reponer 2 artículos de almacén", dos.para)
        assertEquals("5", dos.renglones[1].cantidad)
        assertTrue(dos.urgente)
        assertNull(PedirCompraRules.falta(dos))
        assertEquals(300, ResumenAlmacenRules.descripcion(bobina.copy(producto = "x".repeat(400))).length)
    }

    @Test
    fun `lo ya pedido no se vuelve a pedir`() {
        val pedido = conector.copy(pedido = PedidoDelArticuloDto("REQ-1", "APROBADO"))
        assertEquals(listOf(1L), ResumenAlmacenRules.sinPedir(listOf(bobina, pedido)).map { it.stockLevelId })
    }

    @Test
    fun `avisa del conteo que toca o de que hace falta uno`() {
        val toca = ConteoQueTocaDto(id = 3, almacen = "Central", para = "2026-12-25", articulos = 12, empezado = false)
        val pendiente = ResumenAlmacenRules.avisoDeConteo(resumen(ResumenConteoDto(1, 40, toca)))
        assertEquals("Conteo pendiente · Central", pendiente?.titulo)
        assertEquals("12 artículos, para mañana · el último fue hace 40 días", pendiente?.detalle)
        assertEquals("Empezar conteo", pendiente?.boton)
        val amedias = ResumenAlmacenRules.avisoDeConteo(resumen(ResumenConteoDto(1, 1, toca.copy(empezado = true, articulos = 1))))
        assertEquals("Conteo a medias · Central", amedias?.titulo)
        assertEquals("1 artículo · el último fue ayer", amedias?.detalle)
        assertEquals("Nunca se ha contado", ResumenAlmacenRules.avisoDeConteo(resumen(ResumenConteoDto(0, null, null)))?.detalle)
        assertNull(ResumenAlmacenRules.avisoDeConteo(resumen(ResumenConteoDto(0, 10, null))))
        // A quien no puede programarlo no se le dice.
        assertNull(ResumenAlmacenRules.avisoDeConteo(resumen(ResumenConteoDto(0, null, null), mover = false)))
    }

    @Test
    fun `el dia se dice como se habla`() {
        assertEquals("hoy", ResumenAlmacenRules.diaCercano("2026-12-24", "2026-12-24"))
        assertEquals("lun 28", ResumenAlmacenRules.diaCercano("2026-12-28", "2026-12-24"))
        assertEquals("15 ene", ResumenAlmacenRules.diaCercano("2027-01-15", "2026-12-24"))
        assertNull(ResumenAlmacenRules.diaCercano(null, "2026-12-24"))
    }

    @Test
    fun `contar cero cuenta y lo vacio no`() {
        val items = listOf(renglon(1, "Taquete", "1200"), renglon(2, "Cable", "10"), renglon(3, "Abrazadera", "4", contado = "4"))
        val captura = mapOf(1L to "1197.5", 2L to "0", 3L to "")
        assertEquals("2 de 3 contados", ResumenAlmacenRules.progreso(items, captura))
        assertEquals(listOf(1L to 1197.5, 2L to 0.0), ResumenAlmacenRules.cuerpo(items, captura).map { it.productId to it.countedQty })
        assertEquals("En sistema 1,200 · faltan 2.5", ResumenAlmacenRules.comparacion(items[0], "1197.5"))
        assertEquals("En sistema 10 · sobran 1", ResumenAlmacenRules.comparacion(items[1], "11"))
        assertEquals("En sistema 10 · cuadra", ResumenAlmacenRules.comparacion(items[1], "10"))
        assertEquals("En sistema 10", ResumenAlmacenRules.comparacion(items[1], ""))
        assertEquals("«Abrazadera» ya estaba contado: escribe cuánto hay", ResumenAlmacenRules.capturaMala(items, captura))
        assertNull(ResumenAlmacenRules.capturaMala(items, captura + (3L to "4")))
        assertEquals("Revisa la cantidad de «Cable»", ResumenAlmacenRules.capturaMala(items, mapOf(2L to "-3")))
        assertEquals(listOf("Cable", "Taquete", "Abrazadera"), ResumenAlmacenRules.ordenar(items).map(ResumenAlmacenRules::nombre))
        assertEquals(mapOf(3L to "4"), ResumenAlmacenRules.capturaInicial(items))
        assertEquals(mapOf(1L to "1200"), ResumenAlmacenRules.capturaInicial(listOf(renglon(1, "Taquete", "1200", contado = "1200"))))
    }

    @Test
    fun `al cerrar dice que pasa con lo que falta`() {
        val items = listOf(renglon(1, "A", "1"), renglon(2, "B", "1"), renglon(3, "C", "1"))
        assertTrue("Faltan 2 artículos por contar: se quedan como están." in ResumenAlmacenRules.avisoDeCierre(items, mapOf(1L to "1")))
        assertTrue("Falta 1 artículo por contar: se queda como está." in ResumenAlmacenRules.avisoDeCierre(items, mapOf(1L to "1", 2L to "2")))
        assertTrue("Falta" !in ResumenAlmacenRules.avisoDeCierre(items, mapOf(1L to "1", 2L to "2", 3L to "0")))
    }

    @Test
    fun `el valor dice cuantos articulos suma y cuantos no traen costo`() {
        val r = ResumenAlmacenDto(articulos = 40, valor = mx.nexara.mobile.nativeapp.data.api.ValorAlmacenDto(1500.0, 3))
        assertEquals("40 artículos · 3 sin costo capturado", ResumenAlmacenRules.detalleDelValor(r))
        assertEquals("Faltan costos para saber cuánto vale el inventario", ResumenAlmacenRules.tituloDelValor(r.copy(valor = null)))
        assertEquals("1 artículo", ResumenAlmacenRules.detalleDelValor(r.copy(articulos = 1, valor = null)))
        // Nadie ha capturado un costo: $0.00 sería mentira.
        assertTrue(ResumenAlmacenRules.seSabeElValor(r))
        assertTrue(!ResumenAlmacenRules.seSabeElValor(r.copy(valor = mx.nexara.mobile.nativeapp.data.api.ValorAlmacenDto(0.0, 4))))
        assertTrue(ResumenAlmacenRules.seSabeElValor(r.copy(valor = mx.nexara.mobile.nativeapp.data.api.ValorAlmacenDto(0.0, 0))))
    }
}
