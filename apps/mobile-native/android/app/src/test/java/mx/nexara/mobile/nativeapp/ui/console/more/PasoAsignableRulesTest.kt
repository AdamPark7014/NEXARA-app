package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.FlujoProyectoDto
import mx.nexara.mobile.nativeapp.data.api.PasoFlujoDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TipoActividadDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Paso del proyecto hecho actividad (18-12-2026): mismo criterio que la web. */
class PasoAsignableRulesTest {
    @Test
    fun soloLosPasosQueSeAsignanYSinActividadProgramada() {
        assertEquals("planos", PasoAsignableRules.pasoActual(FlujoProyectoDto(actual = "planos")))
        assertNull(PasoAsignableRules.pasoActual(FlujoProyectoDto(actual = "cotizacion")))
        val programado = FlujoProyectoDto(actual = "levantamiento", pasos = listOf(PasoFlujoDto(clave = "levantamiento", detalle = "Programado el 20-12")))
        assertNull(PasoAsignableRules.pasoActual(programado))
        assertNull(PasoAsignableRules.pasoActual(null))
        assertEquals("cronologia", PasoAsignableRules.pasoActual(FlujoProyectoDto(actual = "cronologia")))
        assertNull(PasoAsignableRules.pasoActual(FlujoProyectoDto(actual = "cronologia"), actividades = 7))
    }

    @Test
    fun enElProyectoSeEligeElTipoYElLevantamientoEstaIncluido() {
        val levantamiento = TipoActividadDto(clave = "proyectos.levantamiento", area = "proyectos", nombre = "Levantamiento", titulo = "Levantamiento: ")
        val cableado = TipoActividadDto(clave = "proyectos.cableado", area = "proyectos", nombre = "Cableado")
        val correctivo = TipoActividadDto(clave = "servicios.correctivo", area = "servicios", nombre = "Correctivo")
        val catalogo = CatalogoTiposDto(tipos = listOf(levantamiento, cableado, correctivo))
        assertEquals(listOf(levantamiento, cableado), PasoAsignableRules.tiposDeProyecto(catalogo))
        assertEquals("levantamiento", PasoAsignableRules.pasoDeTipo("proyectos.levantamiento"))
        assertNull(PasoAsignableRules.pasoDeTipo("proyectos.cableado"))
        assertNull(PasoAsignableRules.pasoDeTipo(null))
        // El arranque cambia con el tipo, salvo que ya se haya escrito algo.
        val inicio = PasoAsignableRules.tituloAlCambiarTipo("", null, levantamiento, "Plaza Norte")
        assertEquals("Levantamiento: Plaza Norte", inicio)
        assertEquals("", PasoAsignableRules.tituloAlCambiarTipo(inicio, levantamiento, cableado, "Plaza Norte"))
        assertEquals("Medir azotea", PasoAsignableRules.tituloAlCambiarTipo("Medir azotea", levantamiento, cableado, "Plaza Norte"))
    }

    @Test
    fun indicacionesUnaPorRenglon() {
        assertEquals("• Fotos\n• Medidas", PasoAsignableRules.indicacionesComoTexto("- Fotos\n\n  Medidas "))
        assertNull(PasoAsignableRules.indicacionesComoTexto("  \n "))
        assertEquals("Instalación: IPADE", PasoAsignableRules.tituloInicial("cronologia", "IPADE"))
    }
}
