package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionCompaneroDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionHiloDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionHiloProyectoDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionSeguimientoRules.Accion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Las mismas acciones por estado que la web (`planDeAcciones`) y el iPhone (`CotizacionAccionesRules`). */
class CotizacionSeguimientoRulesTest {

    private fun acciones(estado: String?) = CotizacionSeguimientoRules.acciones(CotizacionDetalleDto(id = 1L, estado = estado))

    @Test
    fun `cada estado ofrece solo lo que el servidor permite`() {
        assertEquals(listOf(Accion.PASAR, Accion.REVISAR, Accion.DESCARTAR), acciones("BORRADOR"))
        assertEquals(listOf(Accion.PERDER, Accion.REVISAR), acciones("ENVIADA"))
        assertEquals(listOf(Accion.RETOMAR, Accion.REVISAR), acciones("RECHAZADA"))
        assertEquals(listOf(Accion.RETOMAR, Accion.REVISAR), acciones("VENCIDA"))
        assertTrue(acciones("APROBADA").isEmpty())
        assertTrue(acciones(null).isEmpty())
    }

    @Test
    fun `pedir apoyo solo sale en un borrador y a quien reparte trabajo`() {
        fun con(estado: String) = CotizacionSeguimientoRules.acciones(CotizacionDetalleDto(id = 1L, estado = estado), puedeAsignar = true)
        assertEquals(listOf(Accion.PASAR, Accion.APOYO, Accion.REVISAR, Accion.DESCARTAR), con("BORRADOR"))
        assertFalse(Accion.APOYO in con("ENVIADA"))
        assertTrue(CotizacionSeguimientoRules.puedeAsignar(true, emptyList(), null))
        assertTrue(CotizacionSeguimientoRules.puedeAsignar(false, listOf("activities.manage"), "dir_operaciones"))
        assertTrue(CotizacionSeguimientoRules.puedeAsignar(false, emptyList(), "enc_soporte"))
        assertFalse(CotizacionSeguimientoRules.puedeAsignar(false, listOf("cotizaciones.access"), "coord_ventas"))
    }

    @Test
    fun `una ganada sin proyecto lo puede crear`() {
        fun con(hilo: CotizacionHiloDto?) = CotizacionSeguimientoRules.acciones(CotizacionDetalleDto(id = 1L, estado = "APROBADA", hilo = hilo))
        assertEquals(listOf(Accion.CREAR_PROYECTO), con(CotizacionHiloDto()))
        assertTrue(con(CotizacionHiloDto(proyecto = CotizacionHiloProyectoDto())).isEmpty())
        assertTrue(con(null).isEmpty())
        assertEquals("Se creó su proyecto.", CotizacionSeguimientoRules.avisoDeProyecto(" "))
        assertEquals("El proyecto no se pudo crear: Falta el responsable", CotizacionSeguimientoRules.avisoDeProyecto("Falta el responsable"))
    }

    @Test
    fun `los motivos de un toque pasan el minimo del servidor`() {
        assertTrue(CotizacionSeguimientoRules.MOTIVOS_DE_PERDIDA.all(CotizacionSeguimientoRules::motivoValido))
        assertFalse(CotizacionSeguimientoRules.motivoValido("  no  "))
        assertTrue(CotizacionSeguimientoRules.motivoValido(" caro. "))
    }

    @Test
    fun `el companero se lee con su puesto si lo tiene`() {
        assertEquals("Ana López · Ventas", CotizacionSeguimientoRules.lineaDeCompanero(CotizacionCompaneroDto(3L, "Ana López ", "Ventas")))
        assertEquals("Ana López", CotizacionSeguimientoRules.lineaDeCompanero(CotizacionCompaneroDto(3L, "Ana López", " ")))
        assertEquals("Sin nombre", CotizacionSeguimientoRules.lineaDeCompanero(CotizacionCompaneroDto(3L)))
    }

    @Test
    fun `ganarla dice si su proyecto no se pudo crear`() {
        assertEquals("Cotización ganada. Se creó su proyecto.", CotizacionesRules.avisoDeGanada(null))
        assertTrue(CotizacionesRules.avisoDeGanada("Falta el responsable").endsWith("no se pudo crear: Falta el responsable"))
        assertEquals(
            listOf("FIRMA", "WHATSAPP", "CORREO", "EN_PERSONA"),
            CotizacionesRules.MedioAceptacion.entries.map { it.clave },
        )
    }
}
