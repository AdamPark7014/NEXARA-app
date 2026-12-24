package mx.nexara.mobile.nativeapp.ui.console.usuarios

import mx.nexara.mobile.nativeapp.data.api.EvaluacionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Gemelo de `EvaluacionTests.swift`. */
class EvaluacionRulesTest {
    @Test
    fun `pide persona, fecha y calificacion`() {
        val f = EvaluacionRules.Formulario(fecha = "2026-12-24")
        assertEquals("Elige a la persona", EvaluacionRules.falta(null, f))
        assertEquals("Elige la calificación", EvaluacionRules.falta(3, f))
        assertEquals("Elige la fecha", EvaluacionRules.falta(3, f.copy(fecha = "")))
        assertNull(EvaluacionRules.falta(3, f.copy(calificacion = 4.0)))
    }

    @Test
    fun `al corregir, lo borrado viaja vacio y la fecha completa`() {
        val leida = EvaluacionRules.desde(
            EvaluacionDto(id = 1, period = "MONTHLY", reviewDate = "2026-12-01T00:00:00.000Z", overallRating = 4.5, goals = "Certificarse"),
        )
        val c = EvaluacionRules.cuerpo(null, leida.copy(metas = " "))
        assertEquals("", c.goals)
        assertEquals("2026-12-01T00:00:00.000Z", c.reviewDate)
        assertEquals(4.5, c.overallRating!!, 0.0)
        assertNull(c.userId)
        assertNull(c.status)
    }

    @Test
    fun `se lee como en la web`() {
        assertEquals("4 de 5", EvaluacionRules.calificacion(4.0))
        assertEquals("4.5 de 5", EvaluacionRules.calificacion(4.5))
        assertNull(EvaluacionRules.calificacion(null))
        assertEquals(listOf("Borrador", "Enviada", "Recibida"), listOf("DRAFT", "SUBMITTED", "ACKNOWLEDGED").map(EvaluacionRules::estado))
    }
}
