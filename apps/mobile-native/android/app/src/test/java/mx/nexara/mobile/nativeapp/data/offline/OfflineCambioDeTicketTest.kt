package mx.nexara.mobile.nativeapp.data.offline

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Corregir, quitar, juntar o revisar un ticket es solo en línea; subirlo sí se encola (la API reconoce la misma foto). */
class OfflineCambioDeTicketTest {
    private val base = "https://app.nexara.com.mx/api/gestion-viaticos/tickets"

    @Test
    fun `cambiar un ticket no se encola sin senal`() {
        for (accion in listOf("corregir", "quitar", "mismo-gasto", "otro-gasto", "revisar")) {
            assertFalse(accion, OfflineHttpInterceptor.isQueueable("$base/7/$accion", "POST"))
        }
        assertFalse(OfflineHttpInterceptor.isQueueable("https://app.nexara.com.mx/api/gestion-viaticos/viaticos/7/registrar-foto", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("https://app.nexara.com.mx/api/gestion-viaticos/viaticos/7/leer-foto", "POST"))
    }

    @Test
    fun `subir un ticket si se encola`() {
        assertTrue(OfflineHttpInterceptor.isQueueable(base, "POST"))
    }
}
