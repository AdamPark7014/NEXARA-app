package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.DeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ReunionesRulesTest {
    @Test
    fun `una reunion sin titulo se llama como su tipo`() {
        assertEquals("Avance de obra", ReunionesRules.titulo(ReunionDto(tipo = "DIARIA", titulo = " Avance de obra ")))
        assertEquals("Junta de cierre", ReunionesRules.titulo(ReunionDto(tipo = "CIERRE_SEMANAL", titulo = " ")))
        assertEquals("Reunión", ReunionesRules.titulo(ReunionDto()))
    }

    @Test
    fun `de que es solo se dice cuando no es interna`() {
        assertEquals("Proyecto · IPADE Santa Fe", ReunionesRules.deQueEs(DeQueEsDto("PROYECTO", 3, "IPADE Santa Fe", "Proyecto · IPADE Santa Fe")))
        assertNull(ReunionesRules.deQueEs(DeQueEsDto("INTERNA", null, null, "Interna")))
        assertNull(ReunionesRules.deQueEs(null))
        assertEquals("Interna", ReunionesRules.deQueEsDetalle(null))
    }
}
