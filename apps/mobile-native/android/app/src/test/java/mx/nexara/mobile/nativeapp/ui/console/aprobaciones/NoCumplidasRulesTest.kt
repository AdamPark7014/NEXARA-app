package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import mx.nexara.mobile.nativeapp.data.api.NoCumplidaDto
import mx.nexara.mobile.nativeapp.data.api.NoCumplidasPorReprogramarDto
import mx.nexara.mobile.nativeapp.data.api.PersonaNoCumplidaDto
import mx.nexara.mobile.nativeapp.data.api.ReprogramarLoteRespuestaDto
import mx.nexara.mobile.nativeapp.data.api.ResultadoNoCumplidaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NoCumplidasRulesTest {

    private val dto = NoCumplidasPorReprogramarDto(
        items = listOf(
            NoCumplidaDto(
                id = 7,
                titulo = "  Revisar NVR IPADE ",
                fecha = "2026-12-19T16:30:00.000Z",
                responsable = PersonaNoCumplidaDto(id = 3, nombre = "Oscar Muñoz"),
                causaEtiqueta = "Sin material",
                fechaSugerida = "2026-12-21T16:30:00.000Z",
            ),
            NoCumplidaDto(id = null, titulo = "Sin id"),
            NoCumplidaDto(id = 9, titulo = ""),
        ),
    )

    @Test
    fun `items descarta las filas sin id y pone un titulo de respaldo`() {
        val items = NoCumplidasRules.items(dto)
        assertEquals(listOf(7L, 9L), items.map { it.id })
        assertEquals("Revisar NVR IPADE", items[0].titulo)
        assertEquals("Actividad 9", items[1].titulo)
        assertEquals(emptyList<NoCumplidasRules.Item>(), NoCumplidasRules.items(null))
    }

    @Test
    fun `la fecha se lee en la hora de la empresa`() {
        val item = NoCumplidasRules.items(dto)[0]
        assertTrue(item.era, item.era.contains("19") && item.era.contains("10:30"))
        assertTrue(item.pasaA, item.pasaA.contains("21"))
        assertEquals("sin fecha", NoCumplidasRules.cuando(null))
        assertEquals("sin fecha", NoCumplidasRules.cuando("no-es-fecha"))
    }

    @Test
    fun `linea junta persona y causa`() {
        val item = NoCumplidasRules.items(dto)[0]
        assertEquals("Oscar Muñoz · Sin material", NoCumplidasRules.linea(item))
        assertEquals("", NoCumplidasRules.linea(NoCumplidasRules.items(dto)[1]))
    }

    @Test
    fun `el motivo pide diez letras sin contar espacios de las orillas`() {
        assertFalse(NoCumplidasRules.motivoValido(null))
        assertFalse(NoCumplidasRules.motivoValido("   corto   "))
        assertTrue(NoCumplidasRules.motivoValido("se cruzó con IPADE"))
    }

    @Test
    fun `textos del boton y de la hoja`() {
        assertEquals("Reprogramar", NoCumplidasRules.textoBoton(0))
        assertEquals("Reprogramar (3)", NoCumplidasRules.textoBoton(3))
        assertEquals("Reprogramar 1 actividad", NoCumplidasRules.tituloHoja(1))
        assertEquals("Reprogramar 2 actividades", NoCumplidasRules.tituloHoja(2))
    }

    @Test
    fun `el resultado dice cuantas y cuales fallaron, y esas quedan elegidas`() {
        val items = NoCumplidasRules.items(dto)
        val r = ReprogramarLoteRespuestaDto(
            reprogramadas = 1,
            fallidas = 1,
            resultados = listOf(ResultadoNoCumplidaDto(id = 7, ok = true), ResultadoNoCumplidaDto(id = 9, ok = false, error = "Ya no está No cumplida")),
        )
        assertEquals(
            "Se reprogramó 1 actividad. No se pudieron 1: Actividad 9 (Ya no está No cumplida)",
            NoCumplidasRules.mensajeResultado(r, items),
        )
        assertEquals(setOf(9L), NoCumplidasRules.fallidas(r))
        val todo = ReprogramarLoteRespuestaDto(resultados = listOf(ResultadoNoCumplidaDto(id = 7, ok = true), ResultadoNoCumplidaDto(id = 9, ok = true)))
        assertEquals("Se reprogramaron 2 actividades.", NoCumplidasRules.mensajeResultado(todo, items))
        assertEquals(emptySet<Long>(), NoCumplidasRules.fallidas(todo))
    }
}
