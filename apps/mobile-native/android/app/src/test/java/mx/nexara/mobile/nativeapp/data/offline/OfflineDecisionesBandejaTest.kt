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
    fun `lo demas de Te toca decidir tampoco se encola sin senal`() {
        listOf(
            "fines/3/approve" to "PATCH",
            "tool-requests/renewals/4/approve" to "POST",
            "tool-requests/renewals/4/reject" to "POST",
            "users/bajas/5/aprobar" to "POST",
            "users/bajas/5/rechazar" to "POST",
            "hr/expediente/solicitudes/6/decidir" to "POST",
            "me/activity-requests/7/accept" to "PATCH",
            "me/activity-requests/7/reject" to "PATCH",
            "procurement/requisitions/8/approve" to "PATCH",
            "attendance/motivos-aviso/9/decidir" to "POST",
            "me/activities/12/evidencias/7/revision" to "POST",
            "me/revisiones/aprobar-lote" to "POST",
        ).forEach { (ruta, metodo) -> assertFalse(ruta, OfflineHttpInterceptor.isQueueable("$base/$ruta", metodo)) }
        // Dar un motivo no es decidirlo: sigue su propia regla.
        assertFalse(OfflineHttpInterceptor.esDecisionDeBandeja("/api/attendance/motivos-aviso"))
        assertFalse(OfflineHttpInterceptor.esDecisionDeBandeja("/api/users/bajas/5"))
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
