package mx.nexara.mobile.nativeapp.ui.console.gastos

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.data.api.GastoPersonaDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Tanda 2 de «funciones que faltan» (20-12-2026): MI gasto se corrige o se cancela solo mientras sigue Pendiente. Ajuste del API: es de
 * quien lo CAPTURÓ (`createdById`), no de a quien se le carga (`usuarioId`).
 */
class GastoPropioRulesTest {
    private fun gasto(
        id: Long? = 90,
        capturo: Long? = 7,
        cargadoA: Long? = 7,
        estatus: String? = "Pendiente",
        monto: String? = "1250.50",
        fecha: String? = "2026-12-10T00:00:00.000Z",
    ) = GastoDto(
        id = id, concepto = "Gasolina ruta Atlixco", categoria = "Gasolina", montoSolicitado = monto, estatusPago = estatus,
        fechaGasto = fecha, esRecurrente = false, usuarioId = cargadoA, createdById = capturo,
    )

    @Test
    fun quienLoCapturoConElGastoPendienteLoPuedeCancelarYEditar() {
        assertTrue(GastoPropioRules.puedeCancelarOEditar(gasto(), 7))
    }

    @Test
    fun aQuienSeLeCargaNoBastaSiLoCapturoOtro() {
        // Ana (7) captura un gasto que se le carga a Beto (8): Beto no lo corrige ni lo cancela; Ana sí.
        val g = gasto(capturo = 7, cargadoA = 8)
        assertFalse(GastoPropioRules.puedeCancelarOEditar(g, 8))
        assertTrue(GastoPropioRules.puedeCancelarOEditar(g, 7))
    }

    @Test
    fun sinSaberQuienLoCapturoNoSeOfrece() {
        assertFalse(GastoPropioRules.puedeCancelarOEditar(gasto(capturo = null, cargadoA = 7), 7))
        // Si solo viene el objeto createdBy, de ahí se lee.
        val soloObjeto = gasto(capturo = null).copy(createdBy = GastoPersonaDto(id = 7, nombre = "Ana"))
        assertEquals(7L, GastoPropioRules.capturadoPor(soloObjeto))
        assertTrue(GastoPropioRules.puedeCancelarOEditar(soloObjeto, 7))
        assertFalse(GastoPropioRules.puedeCancelarOEditar(gasto(), null))
        assertFalse(GastoPropioRules.puedeCancelarOEditar(gasto(id = null), 7))
    }

    @Test
    fun siYaNoEstaPendienteSoloContabilidadLoToca() {
        for (e in listOf("Aprobado", "Pagado", "Rechazado")) {
            assertFalse(e, GastoPropioRules.puedeCancelarOEditar(gasto(estatus = e), 7))
        }
    }

    @Test
    fun sinCambiosNoHayNadaQueGuardar() {
        assertNull(GastoPropioRules.cambios(gasto(), "Gasolina ruta Atlixco", "1250.50", "Gasolina", false, null))
        assertNull(GastoPropioRules.cambios(gasto(), " Gasolina ruta Atlixco ", "1,250.5", "gasolina", false, LocalDate.of(2026, 12, 10)))
    }

    @Test
    fun soloViajaLoQueCambio() {
        val g = gasto()
        val c = GastoPropioRules.cambios(g, "Gasolina ruta Atlixco", "1300", "Gasolina", false, null)!!
        assertEquals(130000L, c.centavos)
        assertNull(c.concepto)
        assertNull(c.categoria)
        assertNull(c.esRecurrente)
        assertNull(c.fecha)

        val varios = GastoPropioRules.cambios(g, "Gasolina ruta Cholula", "1250.50", "Peajes", true, LocalDate.of(2026, 12, 11))!!
        assertEquals("Gasolina ruta Cholula", varios.concepto)
        assertEquals("Peajes", varios.categoria)
        assertEquals(true, varios.esRecurrente)
        assertEquals("2026-12-11", varios.fecha)
        assertNull(varios.centavos)
    }

    @Test
    fun laFotoNuevaSolaYaEsUnCambio() {
        val g = gasto()
        assertNull(GastoPropioRules.cambios(g, "Gasolina ruta Atlixco", "1250.50", "Gasolina", false, null, fotoNueva = false))
        val c = GastoPropioRules.cambios(g, "Gasolina ruta Atlixco", "1250.50", "Gasolina", false, null, fotoNueva = true)!!
        assertTrue(c.vacio)
    }

    @Test
    fun losCamposInvalidosApagaGuardar() {
        val g = gasto()
        assertNull(GastoPropioRules.cambios(g, "  ", "900", "Gasolina", false, null))
        assertNull(GastoPropioRules.cambios(g, "Gasolina", "", "Gasolina", false, null))
        assertNull(GastoPropioRules.cambios(g, "Gasolina", "abc", "Gasolina", false, null))
        assertNull(GastoPropioRules.cambios(g, "Gasolina", "0", "Gasolina", false, null))
        assertNull(GastoPropioRules.cambios(g, "x".repeat(GastoPropioRules.CONCEPTO_MAX + 1), "900", "Gasolina", false, null))
        assertEquals("Captura cuánto se gastó", GastoPropioRules.errorDeImporte(""))
        assertEquals("Ese importe no se entiende", GastoPropioRules.errorDeImporte("abc"))
        assertEquals("El importe tiene que ser mayor que cero", GastoPropioRules.errorDeImporte("0"))
        assertNull(GastoPropioRules.errorDeImporte("85"))
    }

    @Test
    fun elCampoDelImporteArrancaConLoQueHayHoy() {
        assertEquals("1250.50", GastoPropioRules.importeTexto(gasto()))
        assertEquals("", GastoPropioRules.importeTexto(gasto(monto = null)))
    }
}
