package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Textos de Aprobaciones sin jerga («Cierran contigo», «parada», «traen cifra») y sin «#». */
class AprobacionesPresentacionTest {

    @Test
    fun `el filtro de la ultima firma ya no se llama Cierran contigo`() {
        assertEquals("Tu aprobación es la última", AprobacionesRules.Filtro.CIERRAN.etiqueta)
        assertEquals(listOf("Todas", "Atrasadas", "Tu aprobación es la última"), AprobacionesRules.Filtro.entries.map { it.etiqueta })
    }

    @Test
    fun `la espera se dice sin resolver, no parada`() {
        listOf(0L, 1L, 5L, 30L, 73L).forEach {
            val texto = AprobacionesRules.esperaTexto(it)
            assertFalse("«$texto»", texto.contains("parada"))
        }
        assertEquals("Lleva 2 días sin resolver", AprobacionesRules.esperaTexto(50L))
    }

    private fun pendiente(cierra: Boolean, atrasada: Boolean) = AprobacionesRules.Pendiente(
        aprobacionId = 1,
        instanciaId = 7,
        tipo = "Gasto",
        titulo = "Gasto 482",
        flujo = "Autorización de gastos",
        paso = "Paso 3 de 3",
        cierraElFlujo = cierra,
        solicita = "Ana López",
        solicitaRol = "Compras",
        importe = "—",
        importeCentavos = null,
        recibida = "Hoy 10:00",
        horasEsperando = if (atrasada) 60L else 2L,
        atrasada = atrasada,
        esperaTexto = AprobacionesRules.esperaTexto(if (atrasada) 60L else 2L),
        cadena = emptyList(),
    )

    @Test
    fun `la tira de cifras usa las palabras nuevas y una pista corta`() {
        val celdas = AprobacionesRules.metricas(listOf(pendiente(cierra = true, atrasada = false))).associateBy { it.clave }
        assertEquals("Tu aprobación es la última", celdas[AprobacionesRules.METRICA_CIERRAN]?.etiqueta)
        assertEquals("cierran el flujo", celdas[AprobacionesRules.METRICA_CIERRAN]?.pista)
        val sinCierre = AprobacionesRules.metricas(listOf(pendiente(cierra = false, atrasada = false))).associateBy { it.clave }
        assertEquals("en ninguna", sinCierre[AprobacionesRules.METRICA_CIERRAN]?.pista)
    }

    @Test
    fun `el titulo no lleva almohadilla`() {
        assertEquals("Gasto 482", pendiente(cierra = false, atrasada = false).titulo)
        assertFalse(pendiente(cierra = false, atrasada = false).titulo.contains("#"))
    }
}
