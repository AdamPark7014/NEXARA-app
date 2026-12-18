package mx.nexara.mobile.nativeapp.ui.console.archivo

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoClienteDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar… que los puedas ver». */
class ArchivoRulesTest {
    private val hoy = LocalDate.of(2026, 12, 18)

    @Test
    fun laCotizacionArchivadaDiceFolioClienteYCuandoVencio() {
        val f = ArchivoRules.deCotizacion(CotizacionResumenDto(id = 9, folio = "NEX-9", clienteEmpresa = "IPADE", estadoEtiqueta = "Vencida", validUntil = "2026-12-01T00:00:00.000Z"))!!
        assertEquals("NEX-9 · IPADE", f.titulo)
        assertEquals("Vencida · venció el 1 dic 2026", f.detalle)
        assertFalse(f.vencioFin)
    }

    @Test
    fun elProyectoConElFinPasadoPideFechaNueva() {
        val f = ArchivoRules.deProyecto(ProyectoResumenDto(id = 7, title = "CCTV Tox", status = "PLANNED", endDate = "2026-12-01", client = ProyectoClienteDto(1, "Tox")), hoy)!!
        assertEquals("CCTV Tox · Tox", f.titulo)
        assertEquals("Planeado · su fin era el 1 dic 2026", f.detalle)
        assertTrue(f.vencioFin)
        assertEquals("Esa fecha ya pasó: elige una de hoy en adelante.", ArchivoRules.problemaDeFecha("2026-12-10", hoy))
        assertNull(ArchivoRules.problemaDeFecha("2027-01-31", hoy))
        assertEquals("Escribe la fecha como 2027-01-31.", ArchivoRules.problemaDeFecha("31/01/27", hoy))
    }
}
