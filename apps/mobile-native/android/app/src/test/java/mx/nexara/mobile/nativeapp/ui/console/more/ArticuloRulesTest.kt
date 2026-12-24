package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ArticuloDto
import mx.nexara.mobile.nativeapp.data.api.ArticuloRequest
import mx.nexara.mobile.nativeapp.data.api.EmpaqueDeArticuloDto
import mx.nexara.mobile.nativeapp.data.api.EmpaqueDeArticuloRequest
import mx.nexara.mobile.nativeapp.ui.console.more.ArticuloRules.Formulario
import mx.nexara.mobile.nativeapp.ui.console.more.ArticuloRules.Tipo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ArticuloRulesTest {
    private val bote = Formulario(Tipo.CONSUMIBLE, "Cincho negro", "", "Fijación", "Bote", "100")

    @Test
    fun `el alta manda tipo, unidad y empaque`() {
        assertNull(ArticuloRules.falta(bote, null))
        assertEquals("1 bote = 100 pz", ArticuloRules.previa(bote))
        assertEquals(
            ArticuloRequest("Cincho negro", "CONSUMIBLE", null, "Fijación", "pz", EmpaqueDeArticuloRequest("Bote", 100.0)),
            ArticuloRules.cuerpo(bote, alta = true),
        )
    }

    @Test
    fun `al corregir no manda la clave ni la unidad`() {
        val antes = ArticuloRules.desde(
            ArticuloDto(4, "SKU-0004", "Cable", "Cableado", "MEDIDA", listOf(EmpaqueDeArticuloDto("Bobina", "305"), EmpaqueDeArticuloDto("Rollo", "50"))),
        )
        assertEquals(Formulario(Tipo.MEDIDA, "Cable", "SKU-0004", "Cableado", "Bobina", "305"), antes)
        assertEquals(
            ArticuloRequest("Cable", "MEDIDA", null, "Cableado", null, EmpaqueDeArticuloRequest("Bobina", 152.5)),
            ArticuloRules.cuerpo(antes.copy(trae = "152,5"), alta = false),
        )
    }

    @Test
    fun `el equipo no lleva empaque aunque haya quedado escrito`() {
        val equipo = bote.copy(tipo = Tipo.EQUIPO, trae = "")
        assertNull(ArticuloRules.falta(equipo, bote))
        assertNull(ArticuloRules.previa(equipo))
        assertNull(ArticuloRules.cuerpo(equipo, alta = true)?.empaque)
    }

    @Test
    fun `dice lo que falta`() {
        assertEquals("Elige qué es: de eso depende cómo se cuenta", ArticuloRules.falta(Formulario(), null))
        assertEquals("Escribe el nombre del artículo", ArticuloRules.falta(bote.copy(nombre = " "), null))
        assertEquals("Escribe cuántas piezas trae", ArticuloRules.falta(bote.copy(trae = "0"), null))
        assertEquals("Escribe en qué viene: bobina, rollo, tramo", ArticuloRules.falta(bote.copy(tipo = Tipo.MEDIDA, empaque = ""), null))
        assertNull(ArticuloRules.falta(bote.copy(empaque = "", trae = ""), null))
    }

    @Test
    fun `vaciar categoria o empaque al corregir avisa que no se quitan`() {
        assertEquals("La categoría se cambia, no se quita: escribe otra", ArticuloRules.falta(bote.copy(categoria = ""), bote))
        assertEquals("El empaque se cambia, no se quita: escribe otro", ArticuloRules.falta(bote.copy(empaque = "", trae = ""), bote))
    }

    @Test
    fun `propone las categorias que ya existen`() {
        val hay = listOf("Cableado", "CCTV", "Fijación")
        assertEquals(listOf("Cableado"), ArticuloRules.sugerencias(hay, "cab"))
        assertEquals(emptyList<String>(), ArticuloRules.sugerencias(hay, "cctv"))
        assertEquals(hay, ArticuloRules.sugerencias(hay, ""))
    }
}
