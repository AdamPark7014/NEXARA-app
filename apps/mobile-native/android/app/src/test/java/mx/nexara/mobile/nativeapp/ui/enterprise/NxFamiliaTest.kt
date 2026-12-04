package mx.nexara.mobile.nativeapp.ui.enterprise

import org.junit.Assert.assertEquals
import org.junit.Test

/** Los colores ARGB de las reglas se traducen a la familia del tema: nada queda fijo en claro. */
class NxFamiliaTest {
    @Test
    fun `cada color heredado cae en su familia`() {
        assertEquals(NxFamilia.VERDE, nxFamiliaDeColor(0xFF16A34AL))
        assertEquals(NxFamilia.VERDE, nxFamiliaDeColor(0xFF22C55EL))
        assertEquals(NxFamilia.ROJO, nxFamiliaDeColor(0xFFDC2626L))
        assertEquals(NxFamilia.ROJO, nxFamiliaDeColor(0xFFEF4444L))
        assertEquals(NxFamilia.AMBAR, nxFamiliaDeColor(0xFFD97706L))
        assertEquals(NxFamilia.AMBAR, nxFamiliaDeColor(0xFFEAB308L))
        assertEquals(NxFamilia.AZUL, nxFamiliaDeColor(0xFF2563EBL))
        assertEquals(NxFamilia.AZUL, nxFamiliaDeColor(0xFF0284C7L))
        assertEquals(NxFamilia.MORADO, nxFamiliaDeColor(0xFF7C3AEDL))
        assertEquals(NxFamilia.GRIS, nxFamiliaDeColor(0xFF94A3B8L))
        assertEquals(NxFamilia.GRIS, nxFamiliaDeColor(0xFF64748BL))
    }

    @Test
    fun `el texto semantico siempre sale de los tokens de texto`() {
        assertEquals(NxLightPalette.dangerText, NxLightPalette.tinta(0xFFDC2626L))
        assertEquals(NxLightPalette.warningText, NxLightPalette.tinta(0xFFD97706L))
        assertEquals(NxLightPalette.successText, NxLightPalette.tinta(0xFF16A34AL))
        assertEquals(NxDarkPalette.dangerText, NxDarkPalette.tinta(0xFFDC2626L))
        assertEquals(NxDarkPalette.muted, NxDarkPalette.tinta(0xFF94A3B8L))
    }
}
