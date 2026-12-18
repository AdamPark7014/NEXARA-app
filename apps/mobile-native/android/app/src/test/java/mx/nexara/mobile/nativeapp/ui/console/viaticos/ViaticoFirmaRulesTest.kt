package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Tras la revisión de Liz firman dirección (cualquier monto) y David (hasta $5,000), como la API (18-12-2026). */
class ViaticoFirmaRulesTest {
    @Test
    fun direccionYDavidFirmanDespuesDeLaRevision() {
        assertFalse(ViaticoFirmaRules.lePuedeTocar("ceo", 0, 900.0))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("ceo", 1, 20_000.0))
        assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", null, 900.0))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 1, 5_000.0))
        assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 1, 5_000.01))
        // Liz (paso 0) y super admin (rol null) como siempre.
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_admin", 0, 900.0))
        assertTrue(ViaticoFirmaRules.lePuedeTocar(null, 0, 900.0))
    }

    @Test
    fun quienAsignoNoApruebaYLoFirmanDavidYDireccion() {
        // Liz asignó (id 7): no lo aprueba; ve «Lo autorizan David y dirección».
        assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_admin", 0, 900.0, "ASIGNACION", 7L, 7L))
        assertTrue(ViaticoFirmaRules.loAsigneYo("coord_admin", "ASIGNACION", 7L, 7L))
        // Otro de administración sí lo revisa; lo pedido por la persona, como siempre.
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_admin", 0, 900.0, "ASIGNACION", 7L, 8L))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_admin", 0, 900.0, "SOLICITUD", null, 7L))
        // Lo asignado: David firma el paso 0 sin tope; dirección el paso 1, ya no el 0.
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 0, 20_000.0, "ASIGNACION", 7L, 4L))
        assertFalse(ViaticoFirmaRules.lePuedeTocar("ceo", 0, 20_000.0, "ASIGNACION", 7L, 3L))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("ceo", 1, 20_000.0, "ASIGNACION", 7L, 3L))
        assertFalse(ViaticoFirmaRules.loAsigneYo("ceo", "ASIGNACION", 3L, 3L))
        assertFalse(ViaticoFirmaRules.lePuedeTocar("ceo", 0, 900.0, "SOLICITUD", null, 3L))
    }

    @Test
    fun elBotonSaleSoloCuandoLeToca() {
        fun estado(rol: String?, paso: Int?) = ViaticoDetalleUiState(
            viatico = ViaticoDto(id = 1, usuarioId = 5, estatus = "Pendiente", montoSolicitado = 1_200.0, approvalStep = paso),
            miUsuarioId = 9,
            administraViaticos = true,
            rol = rol,
        )
        assertFalse(estado("coord_operaciones", 0).puedeDecidir)
        assertTrue(estado("coord_operaciones", 1).puedeDecidir)
        assertTrue(estado("ceo", 1).puedeDecidir)
    }
}
