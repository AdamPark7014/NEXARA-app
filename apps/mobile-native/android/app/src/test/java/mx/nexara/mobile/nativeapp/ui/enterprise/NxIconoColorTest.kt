package mx.nexara.mobile.nativeapp.ui.enterprise

import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import org.junit.Assert.assertEquals
import org.junit.Test

/** Adam (12-2026): «todos deben tener distinto icono». Supervisión salía con el de Actividades. */
class NxIconoColorTest {
    @Test
    fun ningunModuloComparteDibujoConOtro() {
        val porDibujo = (CoreExtraModule.entries.map { it.name } + listOf("actividades", "asistencia", "chat"))
            .mapNotNull { clave -> NxIconoColor.dibujo(clave)?.let { it to clave } }
            .groupBy({ it.first }, { it.second })
        assertEquals(emptyMap<String, List<String>>(), porDibujo.filterValues { it.size > 1 })
    }
}
