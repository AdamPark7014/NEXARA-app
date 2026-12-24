package mx.nexara.mobile.nativeapp.data.offline

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Quien gestiona Servicios necesita la respuesta (y el acceso al portal lleva contraseña); el técnico en sitio sí trabaja sin señal. */
class OfflineGestionDeServiciosTest {
    private val base = "https://app.nexara.com.mx/api/servicios"

    @Test
    fun `clientes accesos y decisiones del ticket no se encolan`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/clientes", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/clientes/7/acceso", "PUT"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/sucursales/7", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/sucursales/7/acceso", "PUT"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/viaticos", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/tickets", "POST"))
        for (paso in listOf("asignar", "cerrar", "reabrir", "cancelar")) {
            assertFalse(paso, OfflineHttpInterceptor.isQueueable("$base/tickets/7/$paso", "POST"))
        }
    }

    @Test
    fun `entrada salida y resuelto si se encolan`() {
        for (paso in listOf("entrada", "salida", "resolver")) {
            assertTrue(paso, OfflineHttpInterceptor.isQueueable("$base/tickets/7/$paso", "POST"))
        }
    }
}
