package mx.nexara.mobile.nativeapp.ui.console.viaticos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.LocalDate

class AsignarViaticoRulesTest {
    @Test
    fun `pide personas, actividad e importe, y el concepto es opcional`() {
        assertNull(AsignarViaticoRules.falta(listOf(1), listOf(7), 100))
        assertNotNull(AsignarViaticoRules.falta(emptyList(), listOf(7), 100))
        assertNotNull(AsignarViaticoRules.falta(listOf(1), emptyList(), 100))
        assertNotNull(AsignarViaticoRules.falta(listOf(1), listOf(7), 0))
        assertNotNull(AsignarViaticoRules.falta((1L..51L).toList(), listOf(7), 100))
    }

    @Test
    fun `sin actividad no se asigna`() {
        assertEquals("Elige la actividad a la que se carga", AsignarViaticoRules.falta(listOf(1), emptyList(), 100))
        assertNull(AsignarViaticoRules.falta(listOf(1), listOf(7, 8), 100))
    }

    @Test
    fun `lo que asigna direccion ya sale autorizado`() {
        assertEquals("Ya va aprobado, falta depositarlo", AsignarViaticoRules.detalleAsignado(listOf("Aprobado", "Aprobado")))
        assertEquals("Les avisamos en unos segundos", AsignarViaticoRules.detalleAsignado(listOf("Aprobado", "Pendiente")))
        assertEquals("Le avisamos en unos segundos", AsignarViaticoRules.detalleAsignado(listOf(null)))
    }

    @Test
    fun `el periodo no termina antes de empezar`() {
        assertNotNull(AsignarViaticoRules.falta(listOf(1), listOf(7), 100, "2026-12-24", "2026-12-20"))
        assertNull(AsignarViaticoRules.falta(listOf(1), listOf(7), 100, "2026-12-24", "2026-12-24"))
        assertNull(AsignarViaticoRules.falta(listOf(1), listOf(7), 100, "2026-12-24", ""))
    }

    @Test
    fun `la cuenta multiplica lo de cada quien`() {
        assertEquals("3 personas × ${Dinero.pesos(50_000)} = ${Dinero.pesos(150_000)}", AsignarViaticoRules.cuenta(3, 50_000, 0))
        assertEquals("1 persona × ${Dinero.pesos(50_000)} = ${Dinero.pesos(50_000)}, repartido entre 2 actividades", AsignarViaticoRules.cuenta(1, 50_000, 2))
        assertEquals("2 viáticos asignados · ${Dinero.pesos(100_000)} en total", AsignarViaticoRules.avisoAsignado(2, 100_000))
    }

    @Test
    fun `la semana va de lunes a domingo`() {
        assertEquals("2026-12-21" to "2026-12-27", AsignarViaticoRules.semana(LocalDate.of(2026, 12, 24)))
        assertEquals("2026-12-21" to "2026-12-27", AsignarViaticoRules.semana(LocalDate.of(2026, 12, 27)))
    }

    @Test
    fun `elige, quita y busca sin importar mayusculas`() {
        assertEquals(listOf(1L, 2L), AsignarViaticoRules.alternar(listOf(1), 2))
        assertEquals(listOf(2L), AsignarViaticoRules.alternar(listOf(1, 2), 1))
        val p = listOf(1L to "Carolina Juárez", 2L to "Iván Camargo")
        assertEquals(listOf(2L to "Iván Camargo"), AsignarViaticoRules.filtrarPersonas(p, " iván "))
        assertEquals(p, AsignarViaticoRules.filtrarPersonas(p, ""))
    }
}
