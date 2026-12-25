package mx.nexara.mobile.nativeapp.ui.shared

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
            listOf("Sin conexión", "tus cambios y fotos se enviarán al volver la señal"),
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
    fun reintentarSoloConSenalYCola() {
        assertTrue(ofreceReintentarOffline(isOffline = false, pendingMutations = 3))
        assertFalse(ofreceReintentarOffline(isOffline = true, pendingMutations = 3))
        assertFalse(ofreceReintentarOffline(isOffline = false, pendingMutations = 0))
    }
}
