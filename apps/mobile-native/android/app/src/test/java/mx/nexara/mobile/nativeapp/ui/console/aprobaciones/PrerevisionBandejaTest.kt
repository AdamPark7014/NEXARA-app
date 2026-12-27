package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import mx.nexara.mobile.nativeapp.data.api.PersonaRevisionDto
import mx.nexara.mobile.nativeapp.data.api.PrerevisionDto
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Revisión previa en la bandeja (20-12-2026): espejo de la web (`revisiones-api.ts`) y de iOS. */
class PrerevisionBandejaTest {
    private fun rev(id: Long, estado: String?, motivo: String = "Falta la foto de salida.") = RevisionPendienteDto(
        activityId = id,
        persona = PersonaRevisionDto(id = id + 100),
        paraTi = true,
        prerevision = estado?.let { PrerevisionDto(estado = it, motivos = listOf(motivo), fuente = "regla", iaPendiente = true) },
    )

    @Test
    fun `con la API nueva el lote son solo las que se ven bien`() {
        val e = BandejaRules.separar(listOf(rev(1, "bien"), rev(2, "revisalo"), rev(3, null), rev(4, "bien")))
        assertEquals(listOf(1L, 4L), BandejaRules.loteDe(e).map { it.activityId })
        assertEquals("2 revísalo primero · 2 se ven bien", BandejaRules.resumenPrevio(e))
        assertEquals(listOf(2L, 3L, 1L, 4L), BandejaRules.ordenPrevio(e.teTocan).map { it.activityId })
        assertEquals("Aprobar las 2 que se ven bien", BandejaRules.textoBotonLote(2, soloBien = true))
    }

    @Test
    fun `con una API anterior todo sigue como antes`() {
        val e = BandejaRules.separar(listOf(rev(1, null), rev(2, null)))
        assertEquals(2, BandejaRules.loteDe(e).size)
        assertNull(BandejaRules.resumenPrevio(e))
        assertNull(BandejaRules.lineaPrevia(e.teTocan.first()))
    }

    @Test
    fun `la linea de cada fila dice el primer motivo`() {
        assertEquals("Revísalo · Falta la foto de salida.", BandejaRules.lineaPrevia(rev(1, "revisalo")))
        assertEquals("Se ve bien, falta el visto bueno", BandejaRules.lineaPrevia(rev(1, "bien")))
    }
}
