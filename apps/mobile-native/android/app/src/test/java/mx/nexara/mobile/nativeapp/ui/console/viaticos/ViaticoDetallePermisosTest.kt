package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * «Pagar» genera la póliza y la API lo pide a `contabilidad.manage` (`PATCH viatics/:id/pagado`); quien solo
 * administra viáticos (un coordinador) autoriza pero ya no paga (VI-07). La app esconde lo que el servidor negaría.
 */
class ViaticoDetallePermisosTest {

    private fun estado(estatus: String, administraViaticos: Boolean, administraContabilidad: Boolean) = ViaticoDetalleUiState(
        viatico = ViaticoDto(id = 1, usuarioId = 5, estatus = estatus),
        miUsuarioId = 9,
        administraViaticos = administraViaticos,
        administraContabilidad = administraContabilidad,
    )

    @Test
    fun soloContabilidadPagaLoAprobado() {
        assertTrue(estado("Aprobado", administraViaticos = false, administraContabilidad = true).puedePagar)
        assertTrue(estado("Aprobado", administraViaticos = true, administraContabilidad = true).puedePagar)
    }

    @Test
    fun quienSoloAdministraViaticosNoPaga() {
        assertFalse(estado("Aprobado", administraViaticos = true, administraContabilidad = false).puedePagar)
    }

    @Test
    fun nadiePagaLoQueNoEstaAprobado() {
        assertFalse(estado("Pendiente", administraViaticos = true, administraContabilidad = true).puedePagar)
        assertFalse(estado("Pagado", administraViaticos = true, administraContabilidad = true).puedePagar)
        assertFalse(estado("Rechazado", administraViaticos = true, administraContabilidad = true).puedePagar)
    }

    @Test
    fun losTicketsLosSubeSoloQuienGasto() {
        // Adam, 18-12-2026: quien paga solo sube la evidencia del pago; los tickets, el dueño del viático.
        assertFalse(estado("Aprobado", administraViaticos = true, administraContabilidad = true).puedeComprobar)
        assertFalse(estado("Pagado", administraViaticos = true, administraContabilidad = true).puedeComprobar)
        val mio = ViaticoDetalleUiState(viatico = ViaticoDto(id = 1, usuarioId = 9, estatus = "Pagado"), miUsuarioId = 9)
        assertTrue(mio.puedeComprobar)
    }

    @Test
    fun autorizarSigueSiendoDeQuienAdministraViaticos() {
        assertTrue(estado("Pendiente", administraViaticos = true, administraContabilidad = false).puedeDecidir)
        assertFalse(estado("Pendiente", administraViaticos = false, administraContabilidad = true).puedeDecidir)
    }
}
