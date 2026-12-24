package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.ActivityIncidentDto
import mx.nexara.mobile.nativeapp.data.api.ActivityRecommendationCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.ActivityRecommendationDto
import mx.nexara.mobile.nativeapp.data.api.SimpleUserDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `IncidenciasRulesTests.swift`. */
class IncidenciasRulesTest {
    private val inc = ActivityIncidentDto(
        id = 1, activityId = 5, tipo = "FALTA_MATERIAL", severidad = "ALTA", descripcion = "Faltó cable",
        horasPerdidas = 1.5, reportadoPor = SimpleUserDto(8, "David"),
    )
    private val rec = ActivityRecommendationDto(
        id = 2, activityId = 5, tipo = "MEJORA", prioridad = "ALTA", estado = "ABIERTA", descripcion = "Cambiar switch",
        costoEstimado = 4500.0, creadoPor = SimpleUserDto(7, "Luis"),
    )

    @Test
    fun `la incidencia abierta dice su severidad y la resuelta, que se resolvio y por quien`() {
        assertEquals("Alta", IncidenciasRules.marca(inc).texto)
        assertEquals("Reportó David · 1.5 h perdidas", IncidenciasRules.pie(inc))
        val lista = inc.copy(horasPerdidas = 2.0, resueltoAt = "2026-12-24T12:00:00Z", resueltoPor = SimpleUserDto(7, "Luis"))
        assertEquals("Resuelta", IncidenciasRules.marca(lista).texto)
        assertEquals("Reportó David · 2 h perdidas · resuelta por Luis", IncidenciasRules.pie(lista))
    }

    @Test
    fun `la recomendacion dice quien, prioridad, costo y cotizacion solo si llegan`() {
        assertEquals("Propuso Luis · prioridad alta · estimado $4,500", IncidenciasRules.pie(rec))
        val sin = rec.copy(costoEstimado = null, creadoPor = null, cotizacion = ActivityRecommendationCotizacionDto(3, "C-12"))
        assertEquals("Sin autor · prioridad alta · cotización C-12", IncidenciasRules.pie(sin))
    }

    @Test
    fun `se descarta y se reabre, lo que ya lleva ventas no se mueve`() {
        assertEquals("DESCARTADA", IncidenciasRules.siguienteEstado(rec))
        assertEquals("ABIERTA", IncidenciasRules.siguienteEstado(rec.copy(estado = "DESCARTADA")))
        assertNull(IncidenciasRules.siguienteEstado(rec.copy(estado = "COTIZADA")))
    }

    @Test
    fun `los numeros a mano`() {
        assertEquals(1.5, IncidenciasRules.numero("1,5")!!, 0.0)
        assertEquals(4500.0, IncidenciasRules.numero("$4,500")!!, 0.0)
        assertEquals(1234567.5, IncidenciasRules.numero("1,234,567.50")!!, 0.0)
        assertNull(IncidenciasRules.numero("-2"))
        assertNull(IncidenciasRules.numero("dos"))
    }

    @Test
    fun `que falta para registrar`() {
        assertEquals("Escribe qué pasó", IncidenciasRules.falta(" ", "", IncidenciasRules.HORAS))
        assertEquals("Escribe qué se recomienda", IncidenciasRules.falta("", "", IncidenciasRules.COSTO))
        assertEquals("Revisa las horas perdidas: solo números", IncidenciasRules.falta("x", "dos", IncidenciasRules.HORAS))
        assertNull(IncidenciasRules.falta("x", "", IncidenciasRules.HORAS))
        assertEquals("Otra cosa", IncidenciasRules.nombre(IncidenciasRules.TIPOS_INCIDENCIA, "OTRA_COSA"))
    }
}
