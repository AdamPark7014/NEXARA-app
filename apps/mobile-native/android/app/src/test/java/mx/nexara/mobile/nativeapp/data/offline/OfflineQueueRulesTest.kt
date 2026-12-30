package mx.nexara.mobile.nativeapp.data.offline

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineQueueRulesTest {
    private val base = "https://api.nexara.com.mx/api"

    @Test
    fun `lo cotidiano se encola sin conexion`() {
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/ventas/clientes", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/activity-evidence/12/entrada", "POST"))
    }

    @Test
    fun `decisiones de un superior solo en linea`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/ventas/clientes/5/desactivar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/operational-projects/3/reactivar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/ventas/clientes/5", "DELETE"))
        // Pagar un viático con la evidencia levanta la póliza: nunca se encola.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/viatics/panel/7/pagar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/operational-projects/3", "DELETE"))
        // Borrar un artículo para siempre (nivel alto) tampoco se encola.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/stock/products/9", "DELETE"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/activities/9/cancelar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/activities/9/reasignar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/justificaciones", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/client-portal/projects/4/sala", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/auth/login", "POST"))
    }

    @Test
    fun `corregir la asistencia de alguien solo en linea`() {
        // Poner una checada, cambiar su hora, quitar una entrada o deshacer una salida: el servidor decide (equipo, día, salida).
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/registro-asistido", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/41/correccion", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/41/quitar-entrada", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/41/uniforme", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/activity-evidence/9/geocerca/alertas/3/revision", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/activity-evidence/9/geocerca/alertas/3/justificacion", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/justificaciones/7", "DELETE"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/attendance/41/deshacer-salida", "POST"))
        // Lo que sí se encola de la asistencia no cambia: la checada propia y el estado de ubicación.
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/attendance", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/attendance/estado-ubicacion", "POST"))
    }

    @Test
    fun `el asistente y las tarjetas del chat solo en linea`() {
        // Encolada, la pregunta gastaría IA horas después y la respuesta no le llegaría a nadie.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/asistente", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/ligas", "POST"))
        // Un mensaje del chat sí se encola, como siempre.
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/chat/channels/3/messages", "POST"))
    }

    @Test
    fun `lo que se sube al chat no se encola`() {
        // Encolada, el mensaje salía sin su video o su nota de voz y la grabación se perdía.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/upload", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/stickers", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/stickers/4", "DELETE"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/messages/9/sticker", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/chat/messages/9/reactions", "POST"))
    }

    @Test
    fun `marcar leida una conversacion no se encola`() {
        // Encolada, daría por leído lo que llegó mientras no había señal.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/channels/3/read", "PATCH"))
        // Cuáles mensajes se vieron sí espera: va con sus números y no marca nada más.
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/chat/channels/3/reads", "POST"))
    }

    @Test
    fun `el chat privado del asistente y la mesa de clientes solo en linea`() {
        // Borrar la conversación con el asistente: encolado, se borraría también lo que se pregunte después.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/asistente/conversacion", "DELETE"))
        // Una nota en el hilo de un prospecto y meter o sacar gente del hilo: sin señal se dice, no se da por hecho.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/mesa-clientes/6/mensajes", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/mesa-clientes/6/personas", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/chat/mesa-clientes/6/personas/18", "DELETE"))
    }

    @Test
    fun `iniciar una actividad solo en linea`() {
        // Guarda la hora real de inicio: encolada quedaría la hora de cuando regrese la señal.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/9/iniciar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/9/aceptar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/9/rechazar", "POST"))
    }

    @Test
    fun `pausar y reanudar el reloj solo en linea`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/9/pausar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/9/reanudar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/board/4/activities/9/pausar", "POST"))
    }

    @Test
    fun `escaner de almacen y herramientas solo en linea`() {
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/stock/movements/por-codigo", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/stock/products/por-codigo", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/stock/reservations", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/stock/reservations/4/release", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/ai/complejidad/sugerir", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/7/trayectos", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/7/trayectos/terminar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/me/activities/7/trayectos/punto", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/proyectos/7/hitos", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/proyectos/7/equipo/3", "DELETE"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/crm/prospectos/7/tomar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/crm/oportunidades/7", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/operativo/prospectos/7/mandar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/supervision/cierre", "PUT"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/tool-requests/7/deliver", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/tool-requests/7/return", "POST"))
        // La prórroga del propio préstamo sí se encola.
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/tool-requests/7/renewal-request", "POST"))
    }

    @Test
    fun `cancelar y corregir lo propio solo en linea`() {
        // Cancelar: ya cubierto por «/cancelar».
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/viatics/7/cancelar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/expenses/7/cancelar", "POST"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/vehicles/7/cancelar", "POST"))
        // Corregir: el PATCH al registro (viático, gasto, contacto del cliente) lo decide el servidor.
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/viatics/7", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/expenses/7", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/ventas/clientes/7", "PATCH"))
        assertFalse(OfflineHttpInterceptor.isQueueable("$base/ventas/clientes/7/", "PATCH"))
        // Lo que ya se encolaba sigue igual: comprobar un viático, crear, y la revisión de un gasto.
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/viatics/7/comprobar", "PATCH"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/viatics", "POST"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/expenses/7/pagado", "PATCH"))
        assertTrue(OfflineHttpInterceptor.isQueueable("$base/ventas/clientes", "POST"))
    }
}
