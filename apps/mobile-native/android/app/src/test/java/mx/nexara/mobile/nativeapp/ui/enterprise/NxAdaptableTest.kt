package mx.nexara.mobile.nativeapp.ui.enterprise

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Pantallas anchas (16-12-2026): qué navegación, cuántas columnas y qué tope toca en cada tamaño. */
class NxAdaptableTest {
    private val a = NxAdaptable

    @Test
    fun telefonoVerticalSigueIgual() {
        assertFalse(a.usaRiel(390, 844))
        assertFalse(a.dosColumnas(390, 844))
        assertFalse(a.cabeceraCompacta(390, 844))
        assertNull(a.tope(390))
        assertNull(a.tope(390, a.TOPE_FORMULARIO))
    }

    @Test
    fun telefonoAcostadoComoAntes() {
        assertTrue(a.usaRiel(844, 390))
        assertTrue(a.dosColumnas(844, 390))
        assertTrue(a.cabeceraCompacta(844, 390))
        // Los módulos usan todo el ancho; el formulario de entrar se centra.
        assertNull(a.tope(844))
        assertEquals(a.TOPE_FORMULARIO, a.tope(844, a.TOPE_FORMULARIO))
    }

    @Test
    fun pantallaDeLaOficinaUsaRielDosColumnasYTope() {
        // 1920×1080 a 1.5×.
        assertTrue(a.usaRiel(1280, 720))
        assertTrue(a.dosColumnas(1280, 720))
        assertFalse(a.cabeceraCompacta(1280, 720))
        assertEquals(a.TOPE_CONTENIDO, a.tope(1280))
        // 1920×1080 a 1× (televisión).
        assertTrue(a.usaRiel(1920, 1080))
        assertEquals(a.TOPE_CONTENIDO, a.tope(1920))
    }

    @Test
    fun tabletaVerticalUsaRielYDosColumnas() {
        assertTrue(a.usaRiel(800, 1280))
        assertFalse(a.dosColumnas(800, 1280))
        assertTrue(a.dosColumnas(840, 1340))
        assertFalse(a.cabeceraCompacta(800, 1280))
        assertNull(a.tope(800))
    }

    @Test
    fun elTopeSoloCuandoSobraHolgura() {
        assertNull(a.tope(a.TOPE_CONTENIDO + a.HOLGURA_TOPE - 1))
        assertEquals(a.TOPE_CONTENIDO, a.tope(a.TOPE_CONTENIDO + a.HOLGURA_TOPE))
    }

    @Test
    fun modoEscritorioEnTodaTabletaDesde740x500() {
        assertTrue(a.modoEscritorio(1280, 720))
        assertTrue(a.modoEscritorio(1920, 1080))
        assertTrue(a.modoEscritorio(1024, 1366))
        // Teléfono grande acostado: sigue con riel.
        assertFalse(a.modoEscritorio(915, 412))
        // Tableta parada: igual que acostada. Plegable abierto: riel.
        assertTrue(a.modoEscritorio(800, 1280))
        assertFalse(a.modoEscritorio(673, 841))
    }
}
