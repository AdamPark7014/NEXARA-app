package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.EvidenciaSugeridaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EvidenciaIARulesTest {
    @Test
    fun laDescripcionEsObligatoria() {
        assertTrue(EvidenciaIARules.descripcionCorta("curso"))
        assertTrue(EvidenciaIARules.motivoDeBloqueo("curso", null)!!.startsWith("Describe la actividad"))
    }

    @Test
    fun siFaltaDetalleNoDejaGuardar() {
        val d = "Curso de capacitación de cámaras para el equipo"
        val falta = EvidenciaSugeridaDto(suficiente = false, faltan = listOf("¿Cuántas horas dura?"))
        assertEquals("Falta detalle en la descripción: ¿Cuántas horas dura?", EvidenciaIARules.motivoDeBloqueo(d, falta))
        assertNull(EvidenciaIARules.motivoDeBloqueo(d, EvidenciaSugeridaDto(suficiente = true)))
    }
}
