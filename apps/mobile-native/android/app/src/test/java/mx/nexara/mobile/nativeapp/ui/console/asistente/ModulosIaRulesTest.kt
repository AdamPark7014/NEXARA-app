package mx.nexara.mobile.nativeapp.ui.console.asistente

import mx.nexara.mobile.nativeapp.data.api.PreguntaIaDto
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Pregunta
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Las preguntas de la IA una por una, con las mismas reglas que la web (`asistente-ia-modulos.spec.ts`). */
class ModulosIaRulesTest {
    private val sistema = Pregunta("sistema", "¿Qué sistema es?", listOf("CCTV", "Accesos"), true, listOf(0), "Sistema", "opciones", null, "Es de {r}")
    private val cantidad = Pregunta("cantidad", "¿Cuántas cámaras?", emptyList(), false, listOf(0), "Cantidad", "numero")
    private val lugar = Pregunta("lugar", "¿Dónde es?", listOf("Sin traslado"), false, listOf(0))
    private val todas = listOf(sistema, cantidad, lugar)
    private fun r(vararg p: Pair<Pregunta, String?>) = p.associate { (q, v) -> ModulosIaRules.clave(q) to v }

    @Test
    fun seSabeComoSeContestaAunqueLaApiSeaAnterior() {
        assertEquals("numero", ModulosIaRules.entradaDe(cantidad))
        assertEquals("opciones", ModulosIaRules.entradaDe(lugar))
        assertEquals("texto", ModulosIaRules.entradaDe(lugar.copy(opciones = emptyList())))
        // Si dice «opciones» pero no trae ninguna, se escribe.
        assertEquals("texto", ModulosIaRules.entradaDe(sistema.copy(opciones = emptyList())))
        // Con una sola opción, el campo para escribir ya sale abierto.
        assertTrue(ModulosIaRules.campoAbierto(lugar))
        assertFalse(ModulosIaRules.campoAbierto(sistema))
        assertFalse(ModulosIaRules.campoAbierto(cantidad))
        assertEquals("Lugar", ModulosIaRules.tituloDe(lugar))
        assertEquals("Dato", ModulosIaRules.tituloDe(lugar.copy(clave = "otra")))
    }

    @Test
    fun loObligatorioNoSeSaltaYEnviarSaleAlFinal() {
        assertFalse(ModulosIaRules.sePuedeMandar(todas, r(cantidad to "4")))
        assertTrue(ModulosIaRules.sePuedeMandar(todas, r(sistema to "CCTV")))
        assertFalse(ModulosIaRules.esFinal(todas, 0, r(sistema to "CCTV")))
        assertTrue(ModulosIaRules.esFinal(todas, 2, r(sistema to "CCTV", cantidad to null)))
        assertTrue(ModulosIaRules.quedaPendiente(todas, r(sistema to " ", cantidad to null, lugar to null)))
        assertFalse(ModulosIaRules.quedaPendiente(todas, r(sistema to "CCTV", cantidad to null, lugar to null)))
        // Solo opcionales y todas saltadas: no hay nada que mandar.
        assertFalse(ModulosIaRules.sePuedeMandar(listOf(lugar), r(lugar to null)))
    }

    @Test
    fun vaALaSiguienteSinContestarYLuegoALasDeAtras() {
        assertEquals(2, ModulosIaRules.siguiente(todas, 0, r(sistema to "CCTV", cantidad to null)))
        assertEquals(0, ModulosIaRules.siguiente(todas, 2, r(lugar to "Sin traslado", cantidad to "4")))
        assertEquals(1, ModulosIaRules.siguiente(todas, 1, r(sistema to "CCTV", cantidad to "4", lugar to null)))
    }

    @Test
    fun cadaRespuestaSeEntiendeSola() {
        assertEquals("Es de CCTV\nCantidad: 4\nSin traslado", ModulosIaRules.componer(todas, r(sistema to " CCTV ", cantidad to "4", lugar to "Sin traslado")))
        assertEquals("En el acceso  norte".replace("  ", " "), ModulosIaRules.componer(listOf(lugar), r(lugar to "En el acceso  norte")))
        val otro = lugar.copy(texto = "¿Dónde es la otra?")
        assertEquals("En la 2: Sin traslado", ModulosIaRules.componer(listOf(lugar, otro), r(otro to "Sin traslado")))
        assertEquals(listOf(ModulosIaRules.clave(cantidad), ModulosIaRules.clave(lugar)), ModulosIaRules.omitidas(todas, r(sistema to "CCTV")))
    }

    @Test
    fun loOpcionalSeDiceOpcional() {
        assertEquals("Me falta un dato y 2 opcionales", ModulosIaRules.tituloDeFaltantes(todas))
        assertEquals("Me falta un dato y 1 opcional", ModulosIaRules.tituloDeFaltantes(listOf(sistema, lugar)))
        assertEquals("Me falta un dato", ModulosIaRules.tituloDeFaltantes(listOf(sistema)))
        assertEquals("Me faltan 2 datos", ModulosIaRules.tituloDeFaltantes(listOf(sistema, sistema.copy(clave = "que"))))
        assertEquals("2 datos opcionales", ModulosIaRules.tituloDeFaltantes(listOf(cantidad, lugar)))
        assertEquals("1 dato opcional", ModulosIaRules.tituloDeFaltantes(listOf(lugar)))
    }

    @Test
    fun loEscritoEnLaCajaNoSePierdeNiSeRepite() {
        assertEquals("CCTV", ModulosIaRules.conLoEscrito(" ", "CCTV"))
        assertEquals("CCTV\nes el jueves", ModulosIaRules.conLoEscrito("es el jueves", "CCTV"))
        assertEquals("CCTV\nes el jueves", ModulosIaRules.conLoEscrito("CCTV\nes el jueves", "CCTV"))
        assertEquals("120", ModulosIaRules.cantidadEscrita("0a120"))
        assertEquals("9999", ModulosIaRules.cantidadEscrita("99999"))
    }

    @Test
    fun losCamposNuevosLleganDeLaApi() {
        val q = AsistenteIaRules.aPreguntas(listOf(PreguntaIaDto("cantidad", " ¿Cuántas? ", null, true, listOf(0), " Cantidad ", "numero", " ", "Son {r}", "¿Cuántas?"))).single()
        assertEquals(Pregunta("cantidad", "¿Cuántas?", emptyList(), true, listOf(0), "Cantidad", "numero", null, "Son {r}", "¿Cuántas?"), q)
    }
}
