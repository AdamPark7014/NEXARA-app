package mx.nexara.mobile.nativeapp.ui.shared

import mx.nexara.mobile.nativeapp.data.offline.LecturaGuardada
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La banda pone un dato por renglón y ofrece Reintentar solo cuando puede salir algo. */
class OfflineBannerTextoTest {

    @Test
    fun unDatoPorRenglon() {
        assertEquals(
            listOf("Sin conexión", "3 por enviar (con fotos)"),
            lineasOfflineBanner(isOffline = true, pendingMutations = 3),
        )
        assertEquals(
            listOf("Sin conexión", "Tus cambios y fotos se enviarán al volver la señal"),
            lineasOfflineBanner(isOffline = true, pendingMutations = 0),
        )
        assertEquals(listOf("Pendientes de enviar: 3"), lineasOfflineBanner(isOffline = false, pendingMutations = 3))
        assertEquals(emptyList<String>(), lineasOfflineBanner(isOffline = false, pendingMutations = 0))
    }

    @Test
    fun loQueElServidorNegoVaAntesQueLoQueEstaPorSalir() {
        assertEquals("Un cambio no se pudo enviar", lineasOfflineBanner(false, 3, rechazadas = 1).first())
        assertEquals("2 cambios no se pudieron enviar", lineasOfflineBanner(false, 0, rechazadas = 2).first())
        assertEquals("Sin conexión", lineasOfflineBanner(true, 0, rechazadas = 2).first())
    }

    @Test
    fun conMalaSenalDiceQueVesLoGuardado() {
        assertEquals(
            listOf("El servidor no contesta", "Ves lo último guardado; puede haber cambiado"),
            lineasOfflineBanner(false, 0, guardado = true),
        )
        assertEquals("Ves lo último guardado · 2 por enviar", lineasOfflineBanner(false, 2, guardado = true).last())
        assertEquals("Sin conexión", lineasOfflineBanner(true, 0, guardado = true).first())
        assertEquals("Un cambio no se pudo enviar", lineasOfflineBanner(false, 0, rechazadas = 1, guardado = true).first())
    }

    @Test
    fun elAvisoSeQuitaConAlgoPedidoDespues() {
        val lectura = LecturaGuardada()
        lectura.contesto(pedidaEn = 1)
        assertFalse(lectura.viendo.value)
        lectura.guardada(ahora = 10)
        lectura.contesto(pedidaEn = 9)
        assertTrue(lectura.viendo.value)
        lectura.contesto(pedidaEn = 11)
        assertFalse(lectura.viendo.value)
    }

    @Test
    fun reintentarSoloConSenalYCola() {
        assertTrue(ofreceReintentarOffline(isOffline = false, pendingMutations = 3))
        assertFalse(ofreceReintentarOffline(isOffline = true, pendingMutations = 3))
        assertFalse(ofreceReintentarOffline(isOffline = false, pendingMutations = 0))
    }
}
