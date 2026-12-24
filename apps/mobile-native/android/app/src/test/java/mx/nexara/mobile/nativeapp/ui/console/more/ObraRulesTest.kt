package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.ObraLigadaDto
import mx.nexara.mobile.nativeapp.data.api.ObraPorSitioDto
import mx.nexara.mobile.nativeapp.data.api.ObraPorTipoDto
import mx.nexara.mobile.nativeapp.data.api.TiemposDeObraDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ObraRulesTest {
    @Test
    fun `la ven los mismos puestos que en la web`() {
        listOf("ceo", "dir_operaciones", "coord_operaciones", "arquitecto").forEach { assertTrue(it, ObraRules.laVe(false, it)) }
        listOf("rh", "coord_admin", "ing_campo", null).forEach { assertFalse("$it", ObraRules.laVe(false, it)) }
        assertTrue(ObraRules.laVe(true, null))
    }

    @Test
    fun `resume con singular y plural`() {
        assertEquals("12 actividades terminadas · 86 h · 5 ligadas a un proyecto", ObraRules.resumen(TiemposDeObraDto(12, 5170, 5)))
        assertEquals("1 actividad terminada · 1 h · 1 ligada a un proyecto", ObraRules.resumen(TiemposDeObraDto(1, 60, 1)))
    }

    @Test
    fun `sin tiempo calculado lo dice y no marca que se paso`() {
        val sin = ObraPorTipoDto("Cableado", 8, 190.0, null)
        assertEquals("8 veces · sin tiempo calculado", ObraRules.detalleDeTipo(sin))
        assertFalse(ObraRules.sePaso(sin))
        val con = ObraPorTipoDto("Cableado", 1, 190.0, 150.0)
        assertEquals("1 vez · calculado 2 h 30 min", ObraRules.detalleDeTipo(con))
        assertEquals("3 h 10 min", ObraRules.real(con))
        assertTrue(ObraRules.sePaso(con))
        assertFalse(ObraRules.sePaso(con.copy(realMin = 150.0)))
    }

    @Test
    fun `el sitio y lo que quedo`() {
        assertEquals("3 actividades · 5 h", ObraRules.detalleDeSitio(ObraPorSitioDto("Bodega", 3, 300.0, listOf(4))))
        assertEquals("3 actividades ligadas al proyecto.", ObraRules.quedo(ObraLigadaDto(3, 0)))
        assertEquals("1 actividad ligada al proyecto. 2 ya no se podían ligar.", ObraRules.quedo(ObraLigadaDto(1, 2)))
    }
}
