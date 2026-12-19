package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.CampoFormularioDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Paso «Formulario» por tipo de actividad (API `formulario-por-tipo.ts`, 19-12-2026). */
class FormularioPorTipoTest {
    private val compra = listOf(
        CampoFormularioDto("proveedor", "Proveedor", obligatorio = true, ejemplo = "CT Internacional"),
        CampoFormularioDto("folio", "Folio o factura", obligatorio = true),
        CampoFormularioDto("notas", "Notas", obligatorio = false, largo = true),
    )

    @Test
    fun conFormularioDelTipoSalenSusCampos() {
        val campos = CoreActivityRules.camposFormulario("tarea", compra)
        assertEquals(listOf("proveedor", "folio", "notas"), campos.map { it.key })
        assertTrue(campos[0].required)
        assertFalse(campos[2].required)
        assertTrue(campos[2].multiline)
        assertFalse(campos[0].multiline)
        assertEquals("CT Internacional", campos[0].ejemplo)
    }

    @Test
    fun sinFormularioQuedaElDeAntesPorClase() {
        assertEquals(listOf("queHiciste"), CoreActivityRules.camposFormulario("tarea", null).map { it.key })
        assertEquals(listOf("queHiciste"), CoreActivityRules.camposFormulario("tarea", emptyList()).map { it.key })
    }

    @Test
    fun elCuerpoDelTipoLlevaMarcaYEtiquetas() {
        val campos = CoreActivityRules.camposFormulario("tarea", compra)
        val cuerpo = CoreActivityRules.cuerpoFormulario(campos, mapOf("proveedor" to " CT ", "folio" to "A-1"), porTipo = true)
        assertEquals("CT", cuerpo["proveedor"])
        assertEquals("", cuerpo["notas"])
        assertEquals("tipo", cuerpo["_formulario"])
        assertEquals("Folio o factura", (cuerpo["_etiquetas"] as Map<*, *>)["folio"])
        val viejo = CoreActivityRules.cuerpoFormulario(CoreActivityRules.camposFormulario("tarea", null), mapOf("queHiciste" to "x"), porTipo = false)
        assertFalse(viejo.containsKey("_formulario"))
    }

    @Test
    fun alVerLaEvidenciaSeUsanSusEtiquetasYNoSeEnsenanLasLlavesOcultas() {
        val guardado = mapOf(
            "proveedor" to "CT",
            "folio" to "A-1",
            "_formulario" to "tipo",
            "_etiquetas" to mapOf("proveedor" to "Proveedor", "folio" to "Folio o factura"),
        )
        val filas = CoreActivityRules.formEntries(guardado, "tarea")
        assertEquals(listOf("Proveedor" to "CT", "Folio o factura" to "A-1"), filas)
    }
}
