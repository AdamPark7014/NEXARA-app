package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ApartadoDto
import mx.nexara.mobile.nativeapp.data.api.ExistenciaCodigoDto
import mx.nexara.mobile.nativeapp.data.api.StockAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.StockPersonaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `ApartadoReglasTests.swift`. */
class ApartadoRulesTest {
    private val matriz = ApartadoRules.Opcion(1, "Matriz", 3.0)

    @Test
    fun soloSeOfreceDondeQuedaAlgoSinApartar() {
        val opciones = ApartadoRules.opciones(
            listOf(
                ExistenciaCodigoDto(warehouseId = 1, almacen = "Matriz", cantidad = 5.0, reservado = 2.0),
                ExistenciaCodigoDto(warehouseId = 2, almacen = "Obra", cantidad = 4.0, reservado = 4.0),
            ),
        )
        assertEquals(listOf(matriz), opciones)
        assertEquals(emptyList<ApartadoRules.Opcion>(), ApartadoRules.opciones(null))
    }

    @Test
    fun diceQueFaltaAntesDeMandar() {
        assertEquals("Elige de qué almacén.", ApartadoRules.error(1.0, null, "COT-1"))
        assertEquals("Escribe una cantidad mayor a cero.", ApartadoRules.error(null, matriz, "COT-1"))
        assertEquals("No alcanza: ahí quedan 3 sin apartar.", ApartadoRules.error(4.0, matriz, "COT-1"))
        assertEquals("Escribe para qué se aparta.", ApartadoRules.error(3.0, matriz, "  "))
        assertNull(ApartadoRules.error(3.0, matriz, "COT-1"))
    }

    @Test
    fun loApartadoSeLeeCompleto() {
        val apartado = ApartadoDto(
            id = 1, quantity = "3.0000", reason = "COT-12", warehouse = StockAlmacenDto(name = "Matriz"),
            createdBy = StockPersonaDto(nombre = "Iván"),
        )
        assertEquals("3 en Matriz", ApartadoRules.titulo(apartado))
        assertEquals("COT-12 · vence 30 dic · Iván", ApartadoRules.detalle(apartado, "30 dic"))
        assertEquals("COT-12 · Iván", ApartadoRules.detalle(apartado, null))
    }

    @Test
    fun enLaFichaSeLeeParaQueYQuienLoAparto() {
        val deMatriz = ApartadoDto(
            id = 1, quantity = "80.0000", reason = "Material para Marco Ruiz", warehouse = StockAlmacenDto(id = 1, name = "Matriz"),
            createdBy = StockPersonaDto(nombre = "Iván"),
        )
        val deObra = ApartadoDto(id = 2, quantity = "5", reason = "  ", warehouse = StockAlmacenDto(id = 2, name = "Obra"))
        val sinAlmacen = ApartadoDto(id = 3, quantity = "1", reason = "COT-9")
        val todos = listOf(deMatriz, deObra, sinAlmacen)
        assertEquals(listOf(deMatriz, sinAlmacen), ApartadoRules.deEsteAlmacen(todos, 1L))
        assertEquals(todos, ApartadoRules.deEsteAlmacen(todos, null))
        assertEquals("Material para Marco Ruiz", ApartadoRules.paraQue(deMatriz))
        assertEquals("Sin motivo escrito", ApartadoRules.paraQue(deObra))
        assertEquals("Lo apartó Iván · vence 30 dic", ApartadoRules.quienYHasta(deMatriz, "30 dic"))
        assertEquals("Lo apartó Iván", ApartadoRules.quienYHasta(deMatriz, null))
        assertNull(ApartadoRules.quienYHasta(deObra, null))
    }
}
