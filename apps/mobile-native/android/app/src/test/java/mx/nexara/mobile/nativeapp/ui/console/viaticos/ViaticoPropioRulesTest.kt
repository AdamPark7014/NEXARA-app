package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoRepartoDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tanda 2 de «funciones que faltan» (20-12-2026): cancelar y corregir MI viático solo mientras nadie lo ha tocado. */
class ViaticoPropioRulesTest {
    private fun viatico(
        usuarioId: Long? = 7,
        estatus: String? = "Pendiente",
        step: Int? = 0,
        trail: Any? = emptyList<Any>(),
        origen: String? = "SOLICITUD",
        poliza: String? = null,
        monto: Double? = 1000.0,
        repartos: List<ViaticoRepartoDto>? = null,
    ) = ViaticoDto(
        id = 41, usuarioId = usuarioId, estatus = estatus, categoria = "Comida", motivo = "Comida con cliente", montoSolicitado = monto,
        approvalStep = step, approvalTrail = trail, origen = origen, contabilidadRef = poliza, repartos = repartos,
    )

    @Test
    fun elDuenoConUnViaticoPendienteSinTocarPuedeCancelarYEditar() {
        assertTrue(ViaticoPropioRules.puedeCancelarOEditar(viatico(), 7))
        assertTrue("una API vieja sin approvalStep ni rastro", ViaticoPropioRules.puedeCancelarOEditar(viatico(step = null, trail = null, origen = null), 7))
    }

    @Test
    fun ajenoOSinSaberQuienSoyNuncaSeOfrece() {
        assertFalse(ViaticoPropioRules.puedeCancelarOEditar(viatico(usuarioId = 8), 7))
        assertFalse(ViaticoPropioRules.puedeCancelarOEditar(viatico(usuarioId = null), 7))
        assertFalse(ViaticoPropioRules.puedeCancelarOEditar(viatico(), null))
        assertFalse(ViaticoPropioRules.puedeCancelarOEditar(viatico(), 0))
    }

    @Test
    fun conUnaFirmaUnaPolizaOUnEstadoDistintoYaNoEsDelDueno() {
        assertFalse("ya avanzó de paso", ViaticoPropioRules.puedeCancelarOEditar(viatico(step = 1), 7))
        assertFalse("hay una firma en el rastro", ViaticoPropioRules.puedeCancelarOEditar(viatico(trail = listOf(mapOf("action" to "aprobar"))), 7))
        assertFalse("tiene póliza", ViaticoPropioRules.puedeCancelarOEditar(viatico(poliza = "PD-12"), 7))
        for (e in listOf("Aprobado", "Rechazado", "Pagado", "Cancelado", "Comprobado")) {
            assertFalse(e, ViaticoPropioRules.puedeCancelarOEditar(viatico(estatus = e), 7))
        }
    }

    @Test
    fun loQueTeAsignaronNoLoCancelasTu() {
        assertFalse(ViaticoPropioRules.puedeCancelarOEditar(viatico(origen = "ASIGNACION"), 7))
        assertTrue(ViaticoPropioRules.puedeCancelarOEditar(viatico(origen = "solicitud"), 7))
    }

    @Test
    fun sinCambiosNoHayNadaQueGuardar() {
        val v = viatico()
        assertNull(ViaticoPropioRules.cambios(v, "Comida", "Comida con cliente", "1000.00"))
        assertNull("con espacios y otra caja es lo mismo", ViaticoPropioRules.cambios(v, " comida ", "  Comida con cliente ", "1,000"))
    }

    @Test
    fun soloViajaLoQueCambio() {
        val v = viatico()
        val monto = ViaticoPropioRules.cambios(v, "Comida", "Comida con cliente", "1250.50")!!
        assertEquals(125050L, monto.centavos)
        assertNull(monto.categoria)
        assertNull(monto.motivo)
        assertFalse(monto.deshacerReparto)

        val motivo = ViaticoPropioRules.cambios(v, "Comida", "Comida con cliente y proveedor", "1000")!!
        assertEquals("Comida con cliente y proveedor", motivo.motivo)
        assertNull(motivo.centavos)

        val categoria = ViaticoPropioRules.cambios(v, "Hotel", "Comida con cliente", "1000")!!
        assertEquals("Hotel", categoria.categoria)
    }

    @Test
    fun siElMontoCambiaYHayRepartoSeAvisaYSeDeshaceEnElMismoGuardado() {
        val v = viatico(repartos = listOf(ViaticoRepartoDto(actividadId = 1, monto = 400.0), ViaticoRepartoDto(actividadId = 2, monto = 600.0)))
        assertEquals(2, ViaticoPropioRules.repartidoEn(v))
        val aviso = ViaticoPropioRules.avisoDeReparto(v, 90000L)
        assertNotNull(aviso)
        assertTrue(aviso!!.contains("2 actividades"))
        assertNull("mismo monto: no hay aviso", ViaticoPropioRules.avisoDeReparto(v, 100000L))
        assertNull("sin monto nuevo: no hay aviso", ViaticoPropioRules.avisoDeReparto(v, null))
        assertNull("sin reparto: no hay aviso", ViaticoPropioRules.avisoDeReparto(viatico(), 90000L))

        val c = ViaticoPropioRules.cambios(v, "Comida", "Comida con cliente", "900")!!
        assertTrue(c.deshacerReparto)
        // Solo la categoría cambia: el reparto se queda como está.
        val soloCategoria = ViaticoPropioRules.cambios(v, "Hotel", "Comida con cliente", "1000")!!
        assertFalse(soloCategoria.deshacerReparto)
    }

    @Test
    fun losCamposInvalidosApagaGuardar() {
        val v = viatico()
        assertNull(ViaticoPropioRules.cambios(v, "Comida", "   ", "900"))
        assertNull(ViaticoPropioRules.cambios(v, "Comida", "Comida con cliente", ""))
        assertNull(ViaticoPropioRules.cambios(v, "Comida", "Comida con cliente", "0"))
        assertNull(ViaticoPropioRules.cambios(v, "Comida", "x".repeat(ViaticoPropioRules.MOTIVO_MAX + 1), "900"))
        assertEquals("Di en qué se gastó", ViaticoPropioRules.errorDeMotivo(""))
        assertEquals("Captura un importe mayor que cero", ViaticoPropioRules.errorDeMonto("0"))
        assertNull(ViaticoPropioRules.errorDeMonto("12.50"))
    }

    @Test
    fun elCampoDelMontoArrancaConLoQueHayHoy() {
        assertEquals("1000.00", ViaticoPropioRules.montoTexto(viatico()))
        assertEquals("", ViaticoPropioRules.montoTexto(viatico(monto = null)))
    }
}
