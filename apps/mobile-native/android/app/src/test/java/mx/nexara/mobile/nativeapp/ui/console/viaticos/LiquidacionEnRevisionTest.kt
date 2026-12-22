package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.api.ViaticoLiquidacionDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Antonio (21-12-2026): los tickets subidos que esperan a la gestora no son adeudo. Espejo de `LiquidacionEnRevisionTests.swift`. */
class LiquidacionEnRevisionTest {
    private fun liq(saldo: Double?, estado: String, enRevision: Double?, n: Int? = null) =
        ViaticoLiquidacionDto(entregado = 1000.0, comprobado = 500.0, saldo = saldo, estado = estado, enRevision = enRevision, ticketsEnRevision = n)

    @Test
    fun loEnRevisionQueCubreElSaldoNoSeVeComoAdeudo() {
        val l = liq(500.0, "POR_DEVOLVER", 500.0, 2)
        assertEquals("Tickets en revisión" to NxTone.Info, resumenLiquidacion(l))
        assertTrue(explicacionLiquidacion(l)!!.startsWith("2 tickets por \$500.00 esperan la revisión"))
    }

    @Test
    fun siNoAlcanzaDiceCuantoFaltaDespuesDeLaRevision() {
        assertEquals("Falta comprobar \$300.00" to NxTone.Warning, resumenLiquidacion(liq(500.0, "POR_DEVOLVER", 200.0, 1)))
    }

    @Test
    fun siSumanMasQueLoEntregadoSeDice() {
        // Dos tickets iguales contra un solo gasto: antes el detalle solo decía «queda comprobado».
        val dos = explicacionLiquidacion(liq(500.0, "POR_DEVOLVER", 1000.0, 2))!!
        assertTrue(dos.endsWith("Suman \$500.00 más que lo entregado: revisa que ninguno esté repetido."))
        assertTrue(explicacionLiquidacion(liq(500.0, "POR_DEVOLVER", 600.0, 1))!!.endsWith("Suman \$100.00 más que lo entregado."))
    }

    @Test
    fun losQueRepitenElImporteSeDicenYNoSuman() {
        val l = liq(500.0, "POR_DEVOLVER", 500.0, 1)
        assertTrue(explicacionLiquidacion(l.copy(ticketsSinConfirmar = 1))!!.endsWith("Hay otro ticket por el mismo importe que no se suma hasta confirmar si es otro gasto."))
        assertTrue(explicacionLiquidacion(l.copy(ticketsSinConfirmar = 2))!!.endsWith("Hay otros 2 tickets por el mismo importe que no se suman hasta confirmar si son otros gastos."))
    }

    @Test
    fun conApiViejaSinCampoSigueIgual() {
        assertEquals("Falta comprobar \$500.00" to NxTone.Warning, resumenLiquidacion(liq(500.0, "POR_DEVOLVER", null)))
    }
}
