package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.data.api.CategoriaMotivoDto
import mx.nexara.mobile.nativeapp.data.api.MotivoAvisoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class MotivosAvisoRulesTest {
    private val ahora = Instant.parse("2026-12-04T18:00:00Z")
    private fun motivo(estado: String = "pendiente", aviso: String = "sin_entrada", hasta: String? = null) =
        MotivoAvisoDto(id = 1, aviso = aviso, estado = estado, etiqueta = "Turno nocturno", hasta = hasta)

    @Test
    fun `el aviso del dia sale de la jornada`() {
        assertEquals("sin_entrada", MotivosAvisoRules.avisoDelDia(esHoy = true, jornadaAbierta = false, hayEntrada = false))
        assertEquals("sin_actividad", MotivosAvisoRules.avisoDelDia(esHoy = true, jornadaAbierta = true, hayEntrada = true))
        assertNull(MotivosAvisoRules.avisoDelDia(esHoy = true, jornadaAbierta = false, hayEntrada = true))
        assertNull(MotivosAvisoRules.avisoDelDia(esHoy = false, jornadaAbierta = false, hayEntrada = false))
        assertEquals(false, MotivosAvisoRules.seOfrece("sin_actividad", conActividadEnCurso = true))
        assertEquals(true, MotivosAvisoRules.seOfrece("sin_actividad", conActividadEnCurso = false))
        assertEquals(true, MotivosAvisoRules.seOfrece("sin_entrada", conActividadEnCurso = true))
    }

    @Test
    fun `calla el pendiente o aceptado vigente, nunca el objetado ni el vencido`() {
        assertEquals(1L, MotivosAvisoRules.vigente(listOf(motivo()), "sin_entrada", ahora)?.id)
        assertEquals(1L, MotivosAvisoRules.vigente(listOf(motivo("aceptado")), "sin_entrada", ahora)?.id)
        assertNull(MotivosAvisoRules.vigente(listOf(motivo("objetado")), "sin_entrada", ahora))
        assertNull(MotivosAvisoRules.vigente(listOf(motivo(aviso = "sin_actividad", hasta = "2026-12-04T17:00:00Z")), "sin_actividad", ahora))
        assertEquals(1L, MotivosAvisoRules.vigente(listOf(motivo(aviso = "sin_actividad", hasta = "2026-12-04T19:00:00Z")), "sin_actividad", ahora)?.id)
        assertNull(MotivosAvisoRules.vigente(listOf(motivo()), "sin_actividad", ahora))
    }

    @Test
    fun `textos y minimo`() {
        assertEquals("Hoy no entro: dejar motivo", MotivosAvisoRules.boton("sin_entrada"))
        assertTrue(MotivosAvisoRules.textoVigente(motivo(), { "1:00 p. m." }).contains("pendiente de que tu jefe lo revise"))
        assertEquals(15, MotivosAvisoRules.minimo(null))
        assertEquals(30, MotivosAvisoRules.minimo(CategoriaMotivoDto(clave = "otro", detalleMinimo = 30)))
    }
}
