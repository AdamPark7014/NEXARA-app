package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.CompaneroDto
import mx.nexara.mobile.nativeapp.data.api.SolicitudCompaneroDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Los mismos casos que `SolicitudesCompanerosRulesTests.swift`. */
class SolicitudesCompanerosRulesTest {
    private fun s(estado: String) = SolicitudCompaneroDto(id = 1, status = estado)

    @Test
    fun `el resumen dice lo que me toca y lo que espero`() {
        assertEquals("1 por contestar · 2 enviadas esperando", SolicitudesCompanerosRules.resumen(listOf(s("PENDING"), s("ACCEPTED")), listOf(s("PENDING"), s("PENDING"))))
        assertEquals("1 enviada esperando", SolicitudesCompanerosRules.resumen(emptyList(), listOf(s("PENDING"))))
        assertEquals("Todas contestadas", SolicitudesCompanerosRules.resumen(listOf(s("REJECTED")), listOf(s("ACCEPTED"))))
    }

    @Test
    fun `una pendiente solo llama la atencion si me toca contestarla`() {
        assertEquals(NxTone.Warning, SolicitudesCompanerosRules.tono(s("PENDING"), recibida = true))
        assertEquals(NxTone.Neutral, SolicitudesCompanerosRules.tono(s("PENDING"), recibida = false))
        assertEquals("Rechazada", SolicitudesCompanerosRules.estado(s("REJECTED")))
    }

    @Test
    fun `que falta para pedir y para rechazar`() {
        val ana = CompaneroDto(2, "Ana Ruíz", "Técnica")
        assertEquals("Elige a quién se la pides", SolicitudesCompanerosRules.faltaPedir(null, "Apoyo"))
        assertEquals("Escribe qué le pides", SolicitudesCompanerosRules.faltaPedir(ana, " a "))
        assertNull(SolicitudesCompanerosRules.faltaPedir(ana, "Apoyo"))
        assertEquals("Escribe por qué no puedes", SolicitudesCompanerosRules.faltaRechazar("no"))
        assertNull(SolicitudesCompanerosRules.faltaRechazar("Estoy en sitio"))
    }

    @Test
    fun `se busca por nombre o puesto sin acentos`() {
        val lista = listOf(CompaneroDto(2, "Ana Ruíz", "Técnica"), CompaneroDto(3, "Beto Luna", null))
        assertEquals(listOf(2L), SolicitudesCompanerosRules.buscar(lista, "ruiz").map { it.id })
        assertEquals(listOf(2L), SolicitudesCompanerosRules.buscar(lista, "TECNICA").map { it.id })
        assertEquals(2, SolicitudesCompanerosRules.buscar(lista, " ").size)
    }
}
