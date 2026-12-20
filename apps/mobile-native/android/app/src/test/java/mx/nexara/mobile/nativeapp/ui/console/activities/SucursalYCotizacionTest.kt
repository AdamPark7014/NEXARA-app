package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** ff58df40a: sucursal en trabajos de campo sin proyecto y la cotización ligada al asignar. */
class SucursalYCotizacionTest {
    private val k = CoreActivityKinds

    @Test fun pide_sucursal_solo_en_campo_sin_proyecto_y_no_en_traslados() {
        val sin = CoreActivityKinds.FormState(projectMode = "without_project", tipoClave = "servicios.correctivo")
        assertTrue(k.pideSucursal("campo", sin))
        assertFalse(k.pideSucursal("escritorio", sin))
        assertFalse(k.pideSucursal("campo", sin.copy(projectMode = k.WITH_PROJECT)))
        assertFalse(k.pideSucursal("campo", sin.copy(tipoClave = "servicios.traslado")))
    }

    @Test fun manda_sucursal_y_cotizacion() {
        val f = CoreActivityKinds.FormState(titulo = "Correctivo", responsableId = 3, projectMode = "without_project", branchName = " Angelópolis ", branchCity = "Puebla", cotizacionId = 12)
        val r = k.buildRequest(f, projectClientId = null, creadoPorId = 1)
        assertEquals("Angelópolis", r.branchName)
        assertEquals("Puebla", r.branchCity)
        assertEquals(null, r.branchNumber)
        assertEquals(12L, r.cotizacionId)
    }

    @Test fun primero_las_del_cliente_sin_acentos() {
        val todas = listOf(
            CotizacionResumenDto(id = 1, folio = "A", clienteEmpresa = "Bodega Norte"),
            CotizacionResumenDto(id = 2, folio = "B", clienteEmpresa = "Clínica Sur"),
        )
        assertEquals(listOf(2L), CotizacionLigaRules.opciones(todas, "clinica sur", null).map { it.id })
        assertEquals(listOf(1L, 2L), CotizacionLigaRules.opciones(todas, "Nadie", null).map { it.id })
        assertEquals(listOf(1L, 2L), CotizacionLigaRules.opciones(todas, "Clínica", 1).map { it.id })
        assertEquals("B · Clínica Sur", CotizacionLigaRules.etiqueta(todas[1]))
    }
}
