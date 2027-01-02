package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ProductoCodigoDto
import mx.nexara.mobile.nativeapp.data.api.StockAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.data.api.StockProductoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * La lista de «Entrada» y «Salida»: un renglón por artículo, y lo que no se puede sacar dice por qué en vez de
 * dejar que el servidor lo rechace después de llenar el formulario. Los mismos casos que `EntradaSalidaReglasTests.swift`.
 */
class EntradaSalidaRulesTest {

    private fun nivel(
        productoId: Long,
        nombre: String,
        clave: String? = "C-$productoId",
        cantidad: String? = "10",
        apartado: String? = null,
        unidad: String? = null,
        almacenId: Long = 1L,
    ) = StockLevelDto(
        id = productoId * 10 + almacenId,
        quantity = cantidad,
        reservedQty = apartado,
        product = StockProductoDto(id = productoId, name = nombre, sku = clave, unitName = unidad),
        warehouse = StockAlmacenDto(id = almacenId, code = "A$almacenId", name = "Almacén $almacenId"),
    )

    @Test
    fun `un renglon por articulo con lo que hay entre todos los almacenes`() {
        val lista = EntradaSalidaRules.deInventario(
            listOf(
                nivel(2L, "Conector RJ45", cantidad = "1"),
                nivel(1L, "Cable UTP", cantidad = "600", unidad = "metro"),
                nivel(1L, "Cable UTP", cantidad = "10", unidad = "metro", almacenId = 2L),
            ),
            sale = false,
        )
        assertEquals(listOf("Cable UTP", "Conector RJ45"), lista.map { it.nombre })
        assertEquals("Hay 610 metros", lista[0].detalle)
        assertEquals("C-1", lista[0].clave)
        assertEquals(1L, lista[0].productId)
        assertEquals("Hay 1", lista[1].detalle)
        assertTrue(lista.all { it.bloqueo == null })
    }

    @Test
    fun `en una salida va primero lo que se puede sacar y lo demas dice por que no`() {
        val lista = EntradaSalidaRules.deInventario(
            listOf(
                nivel(1L, "Abrazadera", cantidad = "0"),
                nivel(2L, "Cable UTP", cantidad = "80", apartado = "80"),
                nivel(3L, "Conector RJ45", cantidad = "200", apartado = "50"),
                nivel(4L, "Tornillo", clave = " "),
                nivel(5L, "Zapata", cantidad = "3"),
            ),
            sale = true,
        )
        assertEquals(listOf("Conector RJ45", "Zapata", "Abrazadera", "Cable UTP", "Tornillo"), lista.map { it.nombre })
        assertEquals("Hay 200 · 150 libres", lista[0].detalle)
        assertNull(lista[0].bloqueo)
        assertEquals("Hay 3", lista[1].detalle)
        assertEquals(EntradaSalidaRules.SIN_EXISTENCIA, lista[2].bloqueo)
        // El renglón ya lo dice: no se repite al final.
        assertEquals("Sin existencia", lista[2].detalle)
        assertNull(lista[2].motivoAlFinal)
        assertEquals("Hay 80", lista[3].detalle)
        assertEquals(EntradaSalidaRules.TODO_APARTADO, lista[3].motivoAlFinal)
        assertEquals(EntradaSalidaRules.SIN_CLAVE, lista[4].motivoAlFinal)
    }

    @Test
    fun `lo apartado no estorba a una entrada`() {
        val lista = EntradaSalidaRules.deInventario(
            listOf(nivel(2L, "Cable UTP", cantidad = "80", apartado = "80"), nivel(1L, "Abrazadera", cantidad = "0")),
            sale = false,
        )
        assertEquals(listOf("Abrazadera", "Cable UTP"), lista.map { it.nombre })
        assertEquals("Sin existencia", lista[0].detalle)
        assertNull(lista[0].bloqueo)
        assertEquals("Hay 80", lista[1].detalle)
        assertNull(lista[1].bloqueo)
    }

    @Test
    fun `se busca por nombre o por clave y el catalogo no repite lo que ya esta`() {
        val propios = EntradaSalidaRules.deInventario(
            listOf(nivel(1L, "Cable UTP", clave = "CAB-6"), nivel(2L, "Conector RJ45", clave = "CON-45")),
            sale = false,
        )
        assertEquals(listOf("Cable UTP"), EntradaSalidaRules.filtrar(propios, " cab-6 ").map { it.nombre })
        assertEquals(listOf("Conector RJ45"), EntradaSalidaRules.filtrar(propios, "rj").map { it.nombre })
        assertEquals(2, EntradaSalidaRules.filtrar(propios, "  ").size)
        assertTrue(EntradaSalidaRules.filtrar(propios, "domo").isEmpty())

        val otros = EntradaSalidaRules.delCatalogo(
            listOf(
                ProductoCodigoDto(id = 1L, sku = "CAB-6", name = "Cable UTP"),
                ProductoCodigoDto(id = 9L, sku = "cab-6", name = "El mismo con otra ficha"),
                ProductoCodigoDto(id = 7L, sku = "CAM-1", name = "Cámara domo"),
                ProductoCodigoDto(id = 8L, sku = " ", name = "Sin clave alguna"),
            ),
            propios,
        )
        assertEquals(listOf("Cámara domo", "Sin clave alguna"), otros.map { it.nombre })
        assertEquals("Sin existencia · clave CAM-1", otros[0].detalle)
        assertEquals("CAM-1", otros[0].clave)
        assertNull(otros[0].bloqueo)
        assertEquals(EntradaSalidaRules.SIN_CLAVE, otros[1].motivoAlFinal)
    }

    @Test
    fun `la lista vacia dice que hacer`() {
        assertEquals("¿Qué entra?", EntradaSalidaRules.titulo(sale = false))
        assertEquals("¿Qué sale?", EntradaSalidaRules.titulo(sale = true))
        assertTrue(EntradaSalidaRules.vacio(sale = true, consulta = "").startsWith("Todavía no hay nada en el almacén"))
        assertEquals("Nada del almacén coincide con «xyz».", EntradaSalidaRules.vacio(sale = true, consulta = " xyz "))
        assertTrue(EntradaSalidaRules.vacio(sale = false, consulta = "").startsWith("El almacén todavía no tiene artículos"))
        assertTrue(EntradaSalidaRules.vacio(sale = false, consulta = "x").startsWith("Escribe al menos dos letras"))
        assertEquals("Ningún artículo coincide con «xyz».", EntradaSalidaRules.vacio(sale = false, consulta = "xyz"))
        // Solo una entrada pregunta al catálogo, y no con una sola letra.
        assertTrue(EntradaSalidaRules.buscaEnCatalogo(sale = false, consulta = "ca"))
        assertFalse(EntradaSalidaRules.buscaEnCatalogo(sale = false, consulta = " c "))
        assertFalse(EntradaSalidaRules.buscaEnCatalogo(sale = true, consulta = "cable"))
    }

    @Test
    fun `con muchos articulos se dice cuantos faltan por ver`() {
        assertNull(EntradaSalidaRules.losDeMas(EntradaSalidaRules.A_LA_VISTA))
        assertEquals(
            "Hay 1 más. Escribe el nombre o la clave para encontrarlo.",
            EntradaSalidaRules.losDeMas(EntradaSalidaRules.A_LA_VISTA + 1),
        )
        assertEquals(
            "Hay 12 más. Escribe el nombre o la clave para encontrarlos.",
            EntradaSalidaRules.losDeMas(EntradaSalidaRules.A_LA_VISTA + 12),
        )
    }
}
