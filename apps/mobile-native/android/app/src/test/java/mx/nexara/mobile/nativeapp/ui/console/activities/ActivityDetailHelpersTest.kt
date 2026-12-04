package mx.nexara.mobile.nativeapp.ui.console.activities

import org.junit.Assert.assertEquals
import org.junit.Test

/** Un solo vocabulario de estatus en el detalle de actividad: el del API se traduce, no se enseña crudo. */
class ActivityDetailHelpersTest {

    @Test
    fun enProcesoSeDiceEnCurso() {
        assertEquals("En curso", estatusVisible("En Proceso"))
        assertEquals("En curso", estatusVisible("en proceso"))
        assertEquals("En revisión", estatusVisible("Por Validar"))
        assertEquals("Terminada", estatusVisible("Finalizada"))
    }

    @Test
    fun losEstatusPropiosDeLaEdicionConservanSuPalabra() {
        assertEquals("Pendiente", estatusVisible("Pendiente"))
        assertEquals("Asignada", estatusVisible("Asignada"))
        assertEquals("Reprogramar", estatusVisible("Reprogramar"))
        assertEquals("Cancelada", estatusVisible("Cancelada"))
        assertEquals("No cumplida", estatusVisible("No cumplida"))
    }

    @Test
    fun sinEstatusNoSeInventaUno() {
        assertEquals("Sin estado", estatusVisible(null))
        assertEquals("Sin estado", estatusVisible("  "))
    }

    @Test
    fun todosLosEstatusQueSeEditanSeLeenConElVocabularioUnico() {
        val visibles = ACTIVITY_STATUSES.map { estatusVisible(it) }
        assertEquals(
            listOf("Pendiente", "Asignada", "En curso", "En revisión", "Terminada", "Cancelada", "Reprogramar"),
            visibles,
        )
    }
}
