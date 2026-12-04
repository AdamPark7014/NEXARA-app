package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Cotizaciones v2: «Esta semana» y «Antes», y «MXN» una sola vez. */
class CotizacionesSeccionesTest {
    private val viernes = LocalDate.of(2026, 12, 4)

    private fun c(estado: String, enviada: String? = null, creada: String? = null, moneda: String? = "MXN") =
        CotizacionResumenDto(id = 1, estado = estado, sentAt = enviada, createdAt = creada, total = "1000", currency = moneda)

    @Test
    fun laSemanaVaDeLunesAHoy() {
        assertEquals(CotizacionesRules.Seccion.ESTA_SEMANA, CotizacionesRules.seccionDe(c("ENVIADA", enviada = "2026-12-01T10:00:00Z"), viernes))
        assertEquals(CotizacionesRules.Seccion.ESTA_SEMANA, CotizacionesRules.seccionDe(c("ENVIADA", enviada = "2026-11-30"), viernes))
        assertEquals(CotizacionesRules.Seccion.ANTES, CotizacionesRules.seccionDe(c("ENVIADA", enviada = "2026-11-29"), viernes))
    }

    @Test
    fun unBorradorSeUbicaPorCuandoSeCreo_yUnaEnviadaPorCuandoSalio() {
        assertEquals(CotizacionesRules.Seccion.ESTA_SEMANA, CotizacionesRules.seccionDe(c("BORRADOR", creada = "2026-12-02", enviada = "2026-10-01"), viernes))
        assertEquals(CotizacionesRules.Seccion.ANTES, CotizacionesRules.seccionDe(c("ENVIADA", creada = "2026-12-02", enviada = "2026-10-01"), viernes))
        assertEquals(CotizacionesRules.Seccion.ANTES, CotizacionesRules.seccionDe(c("ENVIADA"), viernes))
    }

    @Test
    fun lasSeccionesVacíasNoSalen() {
        val g = CotizacionesRules.porSemana(listOf(c("BORRADOR", creada = "2026-12-03")), viernes)
        assertEquals(listOf(CotizacionesRules.Seccion.ESTA_SEMANA), g.map { it.first })
        assertEquals(listOf("Esta semana", "Antes"), CotizacionesRules.Seccion.entries.map { it.titulo })
    }

    @Test
    fun mxnSeDiceUnaVezSoloSiTodasEstanEnPesos() {
        assertTrue(CotizacionesRules.todasEnPesos(listOf(c("ENVIADA"), c("ENVIADA", moneda = null))))
        assertFalse(CotizacionesRules.todasEnPesos(listOf(c("ENVIADA"), c("ENVIADA", moneda = "USD"))))
        assertEquals("$1,000.00", CotizacionesRules.montoDeFila(c("ENVIADA")))
        assertEquals("$1,000.00 USD", CotizacionesRules.montoDeFila(c("ENVIADA", moneda = "USD")))
    }
}
