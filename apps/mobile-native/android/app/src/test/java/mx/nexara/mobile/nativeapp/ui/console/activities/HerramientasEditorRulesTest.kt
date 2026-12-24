package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.HerramientaInventarioDto
import mx.nexara.mobile.nativeapp.data.api.HerramientaRequisitoDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.ui.console.activities.HerramientasEditorRules.Renglon
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Gemelo de `HerramientasEditorTests.swift`. */
class HerramientasEditorRulesTest {
    private val guardada = Renglon(id = 7, descripcion = "Taladro", toolId = 61, serie = "S-1")

    @Test
    fun `lo repetido se detecta sin acentos ni mayusculas`() {
        val lista = listOf(Renglon(descripcion = "Multímetro"))
        assertEquals("Esa herramienta ya está en la lista.", HerramientasEditorRules.impedimento(lista, "  MULTIMETRO "))
        assertEquals("Escribe qué herramienta.", HerramientasEditorRules.impedimento(lista, "  "))
        assertNull(HerramientasEditorRules.impedimento(lista, "Escalera"))
        assertEquals(lista, HerramientasEditorRules.agregar(lista, HerramientasEditorRules.escrita("multimetro")))
        assertFalse(HerramientasEditorRules.atajos(lista).contains("Multímetro"))
    }

    @Test
    fun `la lista tiene tope`() {
        val llena = (1..40).map { Renglon(descripcion = "Pieza $it") }
        assertEquals("La lista llega hasta 40 herramientas.", HerramientasEditorRules.impedimento(llena, "Otra"))
        assertTrue(HerramientasEditorRules.atajos(llena).isEmpty())
    }

    @Test
    fun `la cantidad no baja de uno y respeta los decimales`() {
        assertEquals(1.0, HerramientasEditorRules.masOMenos(1.0, -1), 0.0)
        assertEquals(3.0, HerramientasEditorRules.masOMenos(2.0, 1), 0.0)
        assertEquals(29.5, HerramientasEditorRules.masOMenos(30.5, -1), 0.0)
        assertEquals(0.5, HerramientasEditorRules.masOMenos(0.5, -1), 0.0)
    }

    @Test
    fun `sin piezas guardadas se manda una sola vez`() {
        val nueva = HerramientasEditorRules.dePieza(KitPiezaDto(id = 9, toolName = "Rotomartillo", model = "GBH", serialNumber = "R-2"))
        assertEquals("Rotomartillo GBH · Serie R-2", nueva.descripcion)
        val intentos = HerramientasEditorRules.intentos(listOf(Renglon(id = 3, descripcion = "Escalera"), nueva))
        assertEquals(1, intentos.size)
        assertEquals(listOf(null, "INVENTORY"), intentos[0].map { it.toolSource })
        assertEquals(3L, intentos[0][0].id)
    }

    @Test
    fun `una pieza ya prestada termina anotada por su nombre y conserva su renglon`() {
        val nueva = Renglon(descripcion = "Rotomartillo", toolId = 9)
        val intentos = HerramientasEditorRules.intentos(listOf(guardada, nueva))
        assertEquals(listOf("INVENTORY", "KIT", null), intentos.map { it[0].toolSource })
        assertEquals(listOf(61L, 61L, null), intentos.map { it[0].toolId })
        assertEquals("Taladro · Serie S-1", intentos[2][0].descripcion)
        assertTrue(intentos.all { it[0].id == 7L && it[1].toolSource == "INVENTORY" })
    }

    @Test
    fun `lee lo guardado y avisa como quedo`() {
        val dto = HerramientaRequisitoDto(
            id = 7, descripcion = "Taladro", toolId = 61, herramienta = HerramientaInventarioDto(serie = "S-1"),
        )
        assertEquals(listOf(guardada), HerramientasEditorRules.desde(listOf(dto)))
        assertEquals("Guardado: 1 herramienta por llevar.", HerramientasEditorRules.aviso(1, false))
        assertTrue(HerramientasEditorRules.aviso(0, false).startsWith("Sin lista"))
        assertTrue(HerramientasEditorRules.aviso(2, true).contains("por su nombre"))
    }
}
