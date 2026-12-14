package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.data.api.ServicioEvidenciaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioRefDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ServiciosRulesTest {
    private fun ticket(estado: String, atiende: Long? = 7, abierta: Long? = null, fotos: List<String> = emptyList()) = ServicioTicketDto(
        id = 1,
        estado = estado,
        atiende = atiende?.let { ServicioRefDto(it, "Diego") },
        miVisitaAbierta = abierta,
        evidencias = fotos.map { ServicioEvidenciaDto(momento = it) },
    )

    @Test
    fun `el boton grande es entrar si te toca y salir si estas dentro`() {
        assertEquals(ServiciosRules.Accion.ENTRADA, ServiciosRules.accion(ticket("ASIGNADO"), miId = 7))
        assertEquals(ServiciosRules.Accion.NINGUNA, ServiciosRules.accion(ticket("ASIGNADO"), miId = 8))
        assertEquals(ServiciosRules.Accion.NINGUNA, ServiciosRules.accion(ticket("ABIERTO", atiende = null), miId = 7))
        assertEquals(ServiciosRules.Accion.SALIDA, ServiciosRules.accion(ticket("EN_SITIO", abierta = 3), miId = 7))
        assertEquals(ServiciosRules.Accion.NINGUNA, ServiciosRules.accion(ticket("RESUELTO"), miId = 7))
    }

    @Test
    fun `para resolver hacen falta las dos fotos, con el texto de la API`() {
        assertEquals("Sube al menos una foto de antes y una de después.", ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO"))))
        assertEquals("Falta la foto de después.", ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO", fotos = listOf("ANTES")))))
        assertEquals("Falta la foto de antes.", ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO", fotos = listOf("DESPUES")))))
        assertNull(ServiciosRules.faltaParaResolver(ServiciosRules.fotos(ticket("EN_SITIO", fotos = listOf("ANTES", "DESPUES")))))
    }

    @Test
    fun `urgentes y en sitio primero, el resto en el orden de la API`() {
        val lista = listOf(
            ServicioTicketFilaDto(1, estado = "ASIGNADO"),
            ServicioTicketFilaDto(2, estado = "EN_SITIO"),
            ServicioTicketFilaDto(3, estado = "ASIGNADO", prioridad = "URGENTE"),
            ServicioTicketFilaDto(4, estado = "ABIERTO"),
        )
        assertEquals(listOf(3L, 2L, 1L, 4L), ServiciosRules.ordenar(lista).map { it.id })
    }

    @Test
    fun `lugar, prioridad y duracion se dicen cortos`() {
        assertEquals("SE · Centro (SE-014)", ServiciosRules.lugar("SE", "Centro", "SE-014"))
        assertEquals("TASK US", ServiciosRules.lugar("TASK US", null, null))
        assertNull(ServiciosRules.marcaPrioridad("NORMAL"))
        assertEquals("Urgente", ServiciosRules.marcaPrioridad("URGENTE")?.first)
        assertEquals("1 h 25 min", ServiciosRules.duracion(85))
        assertEquals("40 min", ServiciosRules.duracion(40))
        assertNull(ServiciosRules.duracion(0))
        assertEquals("Sin asignar", ServiciosRules.etiquetaEstado("ABIERTO"))
    }
}
