package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Primero el project manager y después dirección; administración no aprueba (21-12-2026), como la API. */
class ViaticoFirmaRulesTest {
    @Test
    fun primeroElProjectManagerYDespuesDireccion() {
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", null, 20_000.0))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 0, 900.0))
        assertFalse(ViaticoFirmaRules.lePuedeTocar("ceo", 0, 900.0))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("ceo", 1, 20_000.0))
        // Super admin (rol null), como siempre.
        assertTrue(ViaticoFirmaRules.lePuedeTocar(null, 0, 900.0))
    }

    @Test
    fun elArquitectoFirmaLosDeSusProyectosPeroNoAsigna() {
        assertFalse(ViaticoFirmaRules.puedeAsignar(administra = true, rol = " Arquitecto "))
        assertTrue(ViaticoFirmaRules.puedeAsignar(administra = true, rol = "coord_operaciones"))
        assertTrue(ViaticoFirmaRules.puedeAsignar(administra = true, rol = null))
        assertFalse(ViaticoFirmaRules.puedeAsignar(administra = false, rol = "ing_campo"))
        // Sin el dato de la API no se sabe si el proyecto es suyo: no se le ofrece firmar.
        assertFalse(ViaticoFirmaRules.lePuedeTocar("arquitecto", 0, 900.0))
    }

    @Test
    fun administracionNoApruebaNinguno() {
        for (paso in listOf(null, 0, 1, 2)) {
            assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_admin", paso, 900.0))
            assertFalse(ViaticoFirmaRules.lePuedeTocar(" Coord_Admin ", paso, 900.0, "SOLICITUD", null, 7L))
            assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_admin", paso, 900.0, "ASIGNACION", 7L, 8L))
        }
    }

    @Test
    fun losQueYaVenianEnCaminoSiguenConSuTope() {
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 1, 5_000.0))
        assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 1, 5_000.01))
    }

    @Test
    fun quienAsignoNoAprueba() {
        assertFalse(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 0, 900.0, "ASIGNACION", 7L, 7L))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("coord_operaciones", 0, 20_000.0, "ASIGNACION", 7L, 4L))
        assertTrue(ViaticoFirmaRules.loAsigneYo("coord_admin", "ASIGNACION", 7L, 7L))
        assertFalse(ViaticoFirmaRules.loAsigneYo("ceo", "ASIGNACION", 3L, 3L))
        assertTrue(ViaticoFirmaRules.lePuedeTocar("ceo", 1, 20_000.0, "ASIGNACION", 3L, 3L))
    }

    @Test
    fun elBotonSaleSoloCuandoLeToca() {
        fun estado(rol: String?, paso: Int?) = ViaticoDetalleUiState(
            viatico = ViaticoDto(id = 1, usuarioId = 5, estatus = "Pendiente", montoSolicitado = 1_200.0, approvalStep = paso),
            miUsuarioId = 9,
            administraViaticos = true,
            rol = rol,
        )
        assertTrue(estado("coord_operaciones", 0).puedeDecidir)
        assertFalse(estado("ceo", 0).puedeDecidir)
        assertTrue(estado("ceo", 1).puedeDecidir)
        assertFalse(estado("coord_admin", 0).puedeDecidir)
    }
}
