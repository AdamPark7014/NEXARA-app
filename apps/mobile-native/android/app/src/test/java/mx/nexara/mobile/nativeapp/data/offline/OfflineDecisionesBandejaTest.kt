package mx.nexara.mobile.nativeapp.data.offline

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Las decisiones de «Lo que me toca decidir» (Aprobaciones) son SOLO EN LÍNEA, como las correcciones de asistencia: encoladas, la
 * pantalla diría «autorizado» de algo que el servidor todavía puede negar. Lo demás de esos módulos sigue como estaba.
 */
class OfflineDecisionesBandejaTest {
    private val base = "https://app.nexara.com.mx/api"

    @Test
    fun `autorizar o rechazar un gasto no se encola sin senal`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/expenses/41/approve", "PATCH"))
        assertTrue(OfflineHttpInterceptor.esDecisionDeBandeja("/api/expenses/41/approve"))
    }

    @Test
    fun `aprobar o rechazar un prestamo de vehiculo no se encola sin senal`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/vehicles/7/approve", "PATCH"))
    }

    @Test
    fun `aprobar o rechazar una herramienta no se encola sin senal`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/tool-requests/9/approve", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/tool-requests/9/reject", "POST"))
    }

    @Test
    fun `con barra final o parametros sigue sin encolarse`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/expenses/41/approve/", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/expenses/41/approve?x=1", "PATCH"))
    }

    @Test
    fun `lo que no es decidir sigue como estaba`() {
        // Pedir lo propio sigue encolandose: no mueve dinero ajeno ni decide por otro.
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/expenses", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/vehicles", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/tool-requests", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/tool-requests/9/renewal-request", "POST"))
        // Y lo que ya era solo en linea lo sigue siendo.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/viatics/7/approve", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/tool-requests/7/deliver", "POST"))
        // Otras rutas parecidas no se confunden.
        assertFalse(OfflineHttpInterceptor.esDecisionDeBandeja("/api/workflow/approvals/7/decide"))
    }
}
