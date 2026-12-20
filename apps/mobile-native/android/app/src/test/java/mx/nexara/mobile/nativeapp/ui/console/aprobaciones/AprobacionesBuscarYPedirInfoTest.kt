package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import java.time.Instant
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.AprobacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.WfInstanciaDto
import mx.nexara.mobile.nativeapp.data.api.WfPersonaDto
import mx.nexara.mobile.nativeapp.data.api.WfResumenDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 1 de «funciones que faltan»: buscar en la bandeja y «Pedir más información» al solicitante. */
class AprobacionesBuscarYPedirInfoTest {
    private val ahora = Instant.parse("2026-12-20T18:00:00Z")
    private val zona = ZoneId.of("GMT-06:00")

    private fun fila(id: Long, solicitante: String?, solicitanteId: Long?, titulo: String, detalle: String? = null, entidad: Long = id): AprobacionesRules.Pendiente =
        AprobacionesRules.aPendiente(
            AprobacionPendienteDto(
                id = id,
                createdAt = "2026-12-19T15:00:00.000Z",
                instance = WfInstanciaDto(
                    id = id + 100,
                    entityId = entidad,
                    entityType = "EXPENSE",
                    startedBy = solicitante?.let { WfPersonaDto(id = solicitanteId, nombre = it) },
                ),
                resumen = WfResumenDto(titulo = titulo, detalle = detalle),
            ),
            ahora,
            zona,
        )

    private val lista = listOf(
        fila(1, "Ana Pérez", 7, "Gasto 482", "Gasolina · Proyecto Clínica"),
        fila(2, "Luis Gómez", 8, "Gasto 483", "Papelería · Oficina"),
        fila(3, "Ana Torres", 9, "Gasto 490", "Casetas · Proyecto Hotel"),
    )

    @Test
    fun elSolicitanteTraeSuId() {
        assertEquals(7L, lista[0].solicitaId)
        assertNull(fila(4, null, null, "Gasto 1").solicitaId)
        assertNull("un id 0 no es una persona", fila(5, "Sin id", 0, "Gasto 2").solicitaId)
    }

    @Test
    fun sinConsultaSeVeTodo() {
        assertEquals(lista, AprobacionesRules.buscar(lista, ""))
        assertEquals(lista, AprobacionesRules.buscar(lista, "   "))
    }

    @Test
    fun buscaPorSolicitanteProveedorOFolio() {
        assertEquals(listOf(1L, 3L), AprobacionesRules.buscar(lista, "ana").map { it.aprobacionId })
        assertEquals(listOf(3L), AprobacionesRules.buscar(lista, "ana hotel").map { it.aprobacionId })
        assertEquals(listOf(2L), AprobacionesRules.buscar(lista, "PAPELERIA").map { it.aprobacionId })
        assertTrue(AprobacionesRules.buscar(lista, "zzz").isEmpty())
    }

    @Test
    fun laBusquedaSeSumaAlFiltroDePastillas() {
        val atrasadas = AprobacionesRules.aplicar(lista, AprobacionesRules.Filtro.ATRASADAS)
        val ambas = AprobacionesRules.buscar(atrasadas, "ana")
        assertTrue(ambas.all { it in atrasadas })
    }

    @Test
    fun elBorradorLlevaElFolioYElPrimerNombre() {
        val b = AprobacionesRules.borradorMasInformacion(lista[0])
        assertTrue(b.startsWith("Hola Ana, "))
        assertTrue(b.contains(lista[0].titulo))
        assertTrue(b.endsWith(" "))
        // Sin solicitante conocido no se inventa un nombre.
        assertFalse(AprobacionesRules.borradorMasInformacion(fila(6, null, null, "Gasto 9")).contains("Sin solicitante"))
    }

    @Test
    fun pedirInformacionSoloAOtraPersonaIdentificada() {
        assertTrue(AprobacionesRules.puedePedirInformacion(lista[0], yoId = 3L))
        assertFalse("no te pides información a ti mismo", AprobacionesRules.puedePedirInformacion(lista[0], yoId = 7L))
        assertFalse(AprobacionesRules.puedePedirInformacion(fila(7, null, null, "Gasto 3"), yoId = 3L))
    }
}
