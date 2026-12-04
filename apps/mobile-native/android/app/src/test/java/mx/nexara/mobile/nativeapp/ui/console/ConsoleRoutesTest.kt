package mx.nexara.mobile.nativeapp.ui.console

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** «Más» queda seleccionada en sus pantallas hijas; Actividades en las suyas. */
class ConsoleRoutesTest {
    @Test
    fun `mas sigue marcada en todas sus pantallas hijas`() {
        listOf(
            ConsoleRoutes.More,
            ConsoleRoutes.Aprobaciones,
            ConsoleRoutes.Almacen,
            ConsoleRoutes.Herramientas,
            ConsoleRoutes.Vehiculos,
            ConsoleRoutes.Gastos,
            ConsoleRoutes.PagosEmpleados,
            ConsoleRoutes.Viaticos,
            ConsoleRoutes.Control,
            ConsoleRoutes.Clients,
            ConsoleRoutes.Cotizaciones,
            ConsoleRoutes.Proyectos,
            ConsoleRoutes.KpisEquipo,
            ConsoleRoutes.MyProfile,
        ).forEach { assertEquals(it, ConsoleRoutes.More, ConsoleRoutes.pestanaDe(it)) }
    }

    @Test
    fun `cada pestana marca la suya`() {
        assertEquals(ConsoleRoutes.Inicio, ConsoleRoutes.pestanaDe(ConsoleRoutes.Inicio))
        assertEquals(ConsoleRoutes.Chat, ConsoleRoutes.pestanaDe(ConsoleRoutes.Chat))
        assertEquals(ConsoleRoutes.Attendance, ConsoleRoutes.pestanaDe(ConsoleRoutes.Attendance))
        assertEquals(ConsoleRoutes.Activities, ConsoleRoutes.pestanaDe(ConsoleRoutes.Activities))
        assertEquals(ConsoleRoutes.Activities, ConsoleRoutes.pestanaDe(ConsoleRoutes.BoardPerson))
        assertEquals(ConsoleRoutes.Activities, ConsoleRoutes.pestanaDe(ConsoleRoutes.NewActivity))
    }

    @Test
    fun `la bandeja de avisos no marca ninguna pestana`() {
        assertNull(ConsoleRoutes.pestanaDe(ConsoleRoutes.Notifications))
        assertNull(ConsoleRoutes.pestanaDe(null))
    }
}
