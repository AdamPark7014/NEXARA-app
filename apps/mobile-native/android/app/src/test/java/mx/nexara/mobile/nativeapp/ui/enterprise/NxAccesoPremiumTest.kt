package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pantallas de acceso premium (20-12-2026): los colores que van sobre el panel marino y los tintados de marca se miden con
 * contraste WCAG (≥ 4.5:1 para texto), en claro y en oscuro. La baldosa del glifo y la geometría son del dibujo; aquí van
 * solo los números que una captura no puede garantizar.
 */
class NxAccesoPremiumTest {

    private val panel = listOf(NxAcceso.PanelArriba, NxAcceso.PanelMedio, NxAcceso.PanelAbajo)

    @Test
    fun letraBlancaDelPanel_cumpleAAAsobreTodoElDegradado() {
        panel.forEach { fondo ->
            val c = NxProfundidad.contraste(NxAcceso.LetraPanel, fondo)
            assertTrue("blanco sobre ${fondo.value} da ${"%.2f".format(c)}:1", c >= 7.0)
        }
    }

    @Test
    fun lemaDelPanel_cumpleAA_sobreTodoElDegradado() {
        panel.forEach { fondo ->
            val c = NxProfundidad.contraste(NxAcceso.ApoyoPanel, fondo)
            assertTrue("el lema sobre ${fondo.value} da ${"%.2f".format(c)}:1", c >= 4.5)
        }
    }

    @Test
    fun lemaDelPanel_cumpleAA_sobreLasLucesDondeRealmenteVa() {
        // El lema va a la izquierda (x 30 a ~260 dp, y ~190 dp de 296). La luz verde nace en la esquina de arriba a la derecha con
        // 30 % y se apaga a 0,78 del ancho: a 222 dp de ella queda ~8 %; la de cielo nace abajo a la izquierda con 20 % y se apaga a
        // 0,62 del ancho: a ~120 dp queda ~10 %. Se mide con holgura (15 % verde y 12 % cielo juntos).
        val base = NxProfundidad.mezclar(NxAcceso.TealPanel, 0.15f, NxAcceso.PanelArriba)
        val luz = NxProfundidad.mezclar(NxAcceso.CieloPanel, 0.12f, base)
        val c = NxProfundidad.contraste(NxAcceso.ApoyoPanel, luz)
        assertTrue("el lema sobre las luces da ${"%.2f".format(c)}:1", c >= 4.5)
    }

    @Test
    fun usarHuellaOCodigo_letraDeMarcaSobreElRellenoSuave_cumpleAAEnClaroYOscuro() {
        // Claro: el relleno suave va sobre la hoja blanca. Oscuro: es translúcido (14 %) sobre la hoja oscura.
        val claro = NxProfundidad.contraste(NxLightPalette.brandText, NxLightPalette.brandSoft)
        assertTrue("claro ${"%.2f".format(claro)}:1", claro >= 4.5)
        val fondoOscuro = NxDarkPalette.card
        val sueloOscuro = NxProfundidad.mezclar(NxDarkPalette.brandSoft.copy(alpha = 1f), NxDarkPalette.brandSoft.alpha, fondoOscuro)
        val oscuro = NxProfundidad.contraste(NxDarkPalette.brandText, sueloOscuro)
        assertTrue("oscuro ${"%.2f".format(oscuro)}:1", oscuro >= 4.5)
    }

    @Test
    fun cerrarSesion_textoDePeligroSobreElFondoDelDesbloqueo_cumpleAA() {
        val claro = NxProfundidad.contraste(NxLightPalette.dangerText, NxLightPalette.surface)
        val oscuro = NxProfundidad.contraste(NxDarkPalette.dangerText, NxDarkPalette.surface)
        assertTrue("claro ${"%.2f".format(claro)}:1", claro >= 4.5)
        assertTrue("oscuro ${"%.2f".format(oscuro)}:1", oscuro >= 4.5)
    }

    @Test
    fun textoDeApoyoDelPaso_cumpleAASobreLosHalosDelFondo() {
        // «Paso 2 de 2», la nota de privacidad y «Puedes cambiarlo…» usan `fg2` directo sobre el fondo con halos.
        val luzClaro = NxProfundidad.mezclar(NxProfundidad.MarcaClaro, NxProfundidad.AlfaMarcaClaro, NxLightPalette.surface)
        val luzOscuro = NxProfundidad.mezclar(NxProfundidad.MarcaOscuro, NxProfundidad.AlfaMarcaOscuro, NxDarkPalette.surface)
        assertTrue(NxProfundidad.contraste(NxLightPalette.fg2, luzClaro) >= 4.5)
        assertTrue(NxProfundidad.contraste(NxDarkPalette.fg2, luzOscuro) >= 4.5)
    }

    @Test
    fun glifo_losDosVerdesDelArcoSonDistintosYSeLeenSobreElFondo() {
        // El arco es decorativo, pero no debe perderse: ≥ 3:1 contra el fondo de página en claro y oscuro (WCAG 1.4.11).
        val claro = NxProfundidad.contraste(NxAcceso.g1(false), NxLightPalette.surface)
        val oscuro = NxProfundidad.contraste(NxAcceso.g1(true), NxDarkPalette.surface)
        assertTrue("claro ${"%.2f".format(claro)}:1", claro >= 3.0)
        assertTrue("oscuro ${"%.2f".format(oscuro)}:1", oscuro >= 3.0)
        assertTrue(NxAcceso.g1(false) != NxAcceso.g2(false))
        assertTrue(NxAcceso.g1(true) != NxAcceso.g2(true))
    }

    @Test
    fun medidas_elPanelYLaHojaSolapanComoLaMaqueta() {
        // Maqueta: panel de 322 con 54 de barra del iPhone = 268 sin barra; la hoja arranca en 252 (70 sobre el panel).
        assertEquals(268f, NxAcceso.AltoPanel.value, 0.01f)
        assertEquals(70f, NxAcceso.SolapeHoja.value, 0.01f)
        assertEquals(34f, NxAcceso.RadioHoja.value, 0.01f)
        assertTrue(NxAcceso.AltoPanelCorto < NxAcceso.AltoPanel)
    }

    @Test
    fun paneles_nuncaSonTransparentes() {
        panel.forEach { assertEquals(1f, it.alpha, 0f) }
        assertEquals(Color.White, NxAcceso.LetraPanel)
    }
}
