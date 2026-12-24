package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Ola 1 de UI/UX de teléfono (19-12-2026), puntos 1 y 3: el cromo (barra inferior y mini-reproductor) es de las pestañas y de las
 * listas de módulo; un detalle, un formulario o una pantalla de una sola tarea no lo llevan. Y cada ruta de módulo conoce su tinta.
 */
class ConsoleRoutesCromoTest {

    @Test
    fun `las pestanas y las listas de modulo llevan barra inferior`() {
        listOf(
            ConsoleRoutes.Inicio, ConsoleRoutes.Resumen, ConsoleRoutes.Activities, ConsoleRoutes.Attendance, ConsoleRoutes.Chat, ConsoleRoutes.More,
            ConsoleRoutes.Clients, ConsoleRoutes.Cotizaciones, ConsoleRoutes.Viaticos, ConsoleRoutes.Gastos, ConsoleRoutes.PagosEmpleados,
            ConsoleRoutes.Ventas, ConsoleRoutes.Proyectos, ConsoleRoutes.Vehiculos, ConsoleRoutes.Almacen, ConsoleRoutes.Herramientas,
            ConsoleRoutes.Notifications, ConsoleRoutes.OfflineQueue,
        ).forEach { assertTrue("$it debería llevar barra inferior", ConsoleRoutes.conBarraInferior(it)) }
    }

    @Test
    fun `los detalles, formularios y pantallas de una tarea no llevan barra ni mini-reproductor`() {
        listOf(
            ConsoleRoutes.ActivityDetail, ConsoleRoutes.ActivityHistorial, ConsoleRoutes.ProyectoHistorial, ConsoleRoutes.VehiculoHistorial,
            ConsoleRoutes.NewActivity, ConsoleRoutes.Formatos, ConsoleRoutes.BoardPerson,
            ConsoleRoutes.ClientDetail, ConsoleRoutes.NewClient,
            ConsoleRoutes.ProyectoDetalle, ConsoleRoutes.ReunionDetalle, ConsoleRoutes.ArchivoProyectos,
            ConsoleRoutes.CotizacionDetalle, ConsoleRoutes.NuevaCotizacion, ConsoleRoutes.ArchivoCotizaciones,
            ConsoleRoutes.NuevoViatico, ConsoleRoutes.AsignarViatico, ConsoleRoutes.ViaticoDetalle, ConsoleRoutes.RepartoViatico,
            ConsoleRoutes.VehiculosRevision, ConsoleRoutes.MyProfile,
            // «Mis recibos de nómina» cuelga de Perfil y cada recibo es una pantalla de una sola tarea (revisar y firmar).
            ConsoleRoutes.Recibos, ConsoleRoutes.ReciboDetalle, ConsoleRoutes.Ausencias,
        ).forEach { assertFalse("$it NO debería llevar barra inferior", ConsoleRoutes.conBarraInferior(it)) }
    }

    @Test
    fun `los recibos de nomina llevan la tinta de Nomina y su ruta de detalle lleva el id`() {
        assertEquals(CoreExtraModule.PAGOS_EMPLEADOS.key, ConsoleRoutes.moduloDe(ConsoleRoutes.Recibos))
        assertEquals(CoreExtraModule.PAGOS_EMPLEADOS.key, ConsoleRoutes.moduloDe(ConsoleRoutes.ReciboDetalle))
        assertEquals("console/recibos/12", ConsoleRoutes.reciboDetalle(12))
        assertFalse(ConsoleRoutes.esRaizDeModulo(ConsoleRoutes.Recibos))
    }

    @Test
    fun `cada modulo de mas tiene raiz con cabecera grande y la raiz lleva barra`() {
        CoreExtraModule.entries.forEach { m ->
            val ruta = ConsoleRoutes.forExtra(m)
            assertTrue("${m.name}: su lista es raíz de módulo", ConsoleRoutes.esRaizDeModulo(ruta))
            assertTrue("${m.name}: su lista lleva barra inferior", ConsoleRoutes.conBarraInferior(ruta))
        }
        assertTrue(ConsoleRoutes.esRaizDeModulo(ConsoleRoutes.Clients))
        listOf(ConsoleRoutes.Inicio, ConsoleRoutes.Chat, ConsoleRoutes.More, ConsoleRoutes.CotizacionDetalle, ConsoleRoutes.NuevoViatico)
            .forEach { assertFalse("$it no es raíz de módulo", ConsoleRoutes.esRaizDeModulo(it)) }
    }

    @Test
    fun `la tinta del modulo vale en su lista, su ficha y su alta, y no en las pestanas`() {
        assertEquals(CoreExtraModule.COTIZACIONES.key, ConsoleRoutes.moduloDe(ConsoleRoutes.Cotizaciones))
        assertEquals(CoreExtraModule.COTIZACIONES.key, ConsoleRoutes.moduloDe(ConsoleRoutes.CotizacionDetalle))
        assertEquals(CoreExtraModule.COTIZACIONES.key, ConsoleRoutes.moduloDe(ConsoleRoutes.NuevaCotizacion))
        assertEquals(CoreExtraModule.VIATICOS.key, ConsoleRoutes.moduloDe(ConsoleRoutes.ViaticoDetalle))
        assertEquals(CoreExtraModule.VIATICOS.key, ConsoleRoutes.moduloDe(ConsoleRoutes.NuevoViatico))
        assertEquals(CoreExtraModule.PROYECTOS.key, ConsoleRoutes.moduloDe(ConsoleRoutes.ProyectoDetalle))
        assertEquals(ModulosRules.CLAVE_CLIENTES, ConsoleRoutes.moduloDe(ConsoleRoutes.Clients))
        assertEquals(ModulosRules.CLAVE_CLIENTES, ConsoleRoutes.moduloDe(ConsoleRoutes.ClientDetail))
        listOf(ConsoleRoutes.Inicio, ConsoleRoutes.Activities, ConsoleRoutes.Attendance, ConsoleRoutes.Chat, ConsoleRoutes.More, ConsoleRoutes.MyProfile, null)
            .forEach { assertNull("$it no tiene módulo", ConsoleRoutes.moduloDe(it)) }
    }

    @Test
    fun `toda clave de modulo que da una ruta tiene tinta en el catalogo`() {
        val rutas = CoreExtraModule.entries.map { ConsoleRoutes.forExtra(it) } + ConsoleRoutes.Clients
        rutas.forEach { ruta ->
            val clave = ConsoleRoutes.moduloDe(ruta)
            assertNotNull("$ruta sin módulo", clave)
            // No debe lanzar: toda clave tiene su tinta (clara y oscura).
            ModulosRules.tintaDe(clave!!, false)
            ModulosRules.tintaDe(clave, true)
        }
    }
}
