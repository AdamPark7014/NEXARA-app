package mx.nexara.mobile.nativeapp.ui.console.more

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AlmacenDto
import mx.nexara.mobile.nativeapp.data.api.LoteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemela de `LotesReglasTests.swift`. */
class LotesRulesTest {
    private val hoy = LocalDate.of(2026, 12, 24)

    @Test
    fun `la caducidad avisa con 30 dias`() {
        assertEquals("Sin caducidad", LotesRules.caducidad(null, hoy).texto)
        assertEquals("Caducó hace 1 día", LotesRules.caducidad("2026-12-23T00:00:00.000Z", hoy).texto)
        assertTrue(LotesRules.caducidad("2026-12-23", hoy).vencido)
        assertEquals("Caduca hoy", LotesRules.caducidad("2026-12-24", hoy).texto)
        assertEquals("Caduca en 30 días", LotesRules.caducidad("2027-01-23", hoy).texto)
        assertFalse(LotesRules.caducidad("2027-01-24", hoy).urgente)
    }

    @Test
    fun `lo que caduca antes va arriba y se cuenta`() {
        val lotes = listOf(
            LoteDto(id = 1),
            LoteDto(id = 2, expirationDate = "2027-06-01"),
            LoteDto(id = 3, expirationDate = "2026-12-30"),
        )
        assertEquals(listOf(3L, 2L, 1L), LotesRules.ordenados(lotes).map { it.id })
        assertEquals("3 lotes · 1 por caducar o caducado", LotesRules.resumen(lotes, hoy))
        assertEquals("1 lote", LotesRules.resumen(lotes.take(1), hoy))
    }

    @Test
    fun `que falta para guardar un lote`() {
        assertEquals("Elige el producto", LotesRules.falta("L-1", null, "", ""))
        assertEquals("Escribe el número de lote", LotesRules.falta(" ", 2, "", ""))
        assertEquals("La caducidad no puede ser antes de la fabricación", LotesRules.falta("L-1", 2, "2026-12-10", "2026-12-09"))
        assertNull(LotesRules.falta("L-1", 2, "2026-12-10", "2026-12-10"))
    }

    @Test
    fun `el codigo del almacen se arma con el nombre`() {
        val c = LotesRules.cuerpo(AlmacenDto(name = " Bodega Norte ", city = " Puebla "))
        assertEquals("BODEGA", c.code)
        assertEquals("Bodega Norte", c.name)
        assertEquals("Puebla", c.city)
        assertEquals("", c.address)
        assertEquals("ALM-01", LotesRules.cuerpo(AlmacenDto(name = "Central", code = "alm-01")).code)
        assertEquals("LA-PAZ", LotesRules.codigo("La Paz"))
    }

    @Test
    fun `las presentaciones se cuentan en piezas`() {
        assertEquals("Caja (12 pz)", LotesRules.presentacion("Caja", 12.0))
        assertEquals("Son 36 piezas", LotesRules.enPiezas(3.0, 12.0))
        assertNull(LotesRules.enPiezas(null, 12.0))
        assertEquals("Escribe cuántas piezas trae", LotesRules.faltaPresentacion("Caja", 0.0))
        assertNull(LotesRules.faltaPresentacion("Caja", 12.0))
    }

    @Test
    fun `al corregir lo vacio viaja para quitarse y en un alta no`() {
        val alta = LotesRules.cuerpo(" L-1 ", 2, "", "2027-01-10", " ", corrige = false)
        assertEquals("L-1", alta.lotNumber)
        assertNull(alta.manufacturingDate)
        assertNull(alta.notes)
        val correccion = LotesRules.cuerpo("L-1", 2, "", "2027-01-10", " ", corrige = true)
        assertEquals("", correccion.manufacturingDate)
        assertEquals("", correccion.notes)
        assertEquals("2027-01-10", correccion.expirationDate)
    }
}
