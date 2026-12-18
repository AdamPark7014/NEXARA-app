package mx.nexara.mobile.nativeapp.ui.console.activities

import org.junit.Assert.assertEquals
import org.junit.Test

class ProyectoEtiquetaRulesTest {
    @Test
    fun elProyectoDiceDeQueClienteEs() {
        assertEquals("Gestión de vigilancia · IBERO PUEBLA", ProyectoEtiquetaRules.etiqueta("Gestión de vigilancia", "IBERO PUEBLA"))
        assertEquals("Biblioteca Tlaxcala", ProyectoEtiquetaRules.etiqueta("Biblioteca Tlaxcala", "Biblioteca Tlaxcala"))
        assertEquals("Suministro de equipos", ProyectoEtiquetaRules.etiqueta("Suministro de equipos", null))
    }

    @Test
    fun conOtroProyectoElegidoBodegaCuautitlanSigueALaMano() {
        val lista = listOf(18 to 69, 3 to 74, 5 to 44)
        val orden = ProyectoEtiquetaRules.ordenar(lista, 69) { it.second }
        assertEquals(listOf(18, 3, 5), orden.map { it.first })
        assertEquals(lista, ProyectoEtiquetaRules.ordenar(lista, null) { it.second })
    }
}
