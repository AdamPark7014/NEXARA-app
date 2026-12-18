package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.data.api.FlujoProyectoDto
import mx.nexara.mobile.nativeapp.data.api.PasoFlujoDto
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
    }

    @Test
    fun indicacionesUnaPorRenglon() {
        assertEquals("• Fotos\n• Medidas", PasoAsignableRules.indicacionesComoTexto("- Fotos\n\n  Medidas "))
        assertNull(PasoAsignableRules.indicacionesComoTexto("  \n "))
        assertEquals("Instalación: IPADE", PasoAsignableRules.tituloInicial("cronologia", "IPADE"))
    }
}
