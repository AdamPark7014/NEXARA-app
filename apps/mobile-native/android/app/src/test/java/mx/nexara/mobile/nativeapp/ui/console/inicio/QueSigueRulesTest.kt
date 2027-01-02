package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.api.EnEsperaDto
import mx.nexara.mobile.nativeapp.data.api.FilaEnEsperaDto
import mx.nexara.mobile.nativeapp.data.api.SugerenciaDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QueSigueRulesTest {
    @Test
    fun soloSiNoTraeNadaCorriendoYNoEsDireccion() {
        assertTrue(QueSigueRules.mostrar(esDireccion = false, algoCorriendo = false))
        assertFalse(QueSigueRules.mostrar(esDireccion = false, algoCorriendo = true))
        assertFalse(QueSigueRules.mostrar(esDireccion = true, algoCorriendo = false))
    }

    @Test
    fun laActividadSaleDeSuLiga() {
        assertEquals(412L, QueSigueRules.actividadDe("/erp/actividades/412"))
        assertNull(QueSigueRules.actividadDe("/erp/proyectos/obra"))
        assertNull(QueSigueRules.actividadDe(null))
    }

    @Test
    fun cadaSugerenciaLlevaSuBoton() {
        val empezar = SugerenciaDto(clave = "fija:escritorio", accion = "empezar")
        assertEquals(QueSigueRules.Boton.EMPEZAR, QueSigueRules.botonDe(empezar))
        val abierta = SugerenciaDto(clave = "abierta:9", accion = "abrir", href = "/erp/actividades/9")
        assertEquals(QueSigueRules.Boton.ABRIR_ACTIVIDAD, QueSigueRules.botonDe(abierta))
        val revisar = SugerenciaDto(clave = "revisar", accion = "abrir", href = "/erp/pizarra?vista=revision")
        assertEquals(QueSigueRules.Boton.ABRIR_ACTIVIDADES, QueSigueRules.botonDe(revisar))
    }

    @Test
    fun loQueViveEnLaWebSeLeeSinBotonQueNoLleveANingunLado() {
        val obra = SugerenciaDto(clave = "obra", accion = "abrir", href = "/erp/proyectos/obra")
        assertEquals(QueSigueRules.Boton.NINGUNO, QueSigueRules.botonDe(obra))
    }

    @Test
    fun loQueDebeAbreSuModuloSiLoTiene() {
        val vehiculo = SugerenciaDto(clave = "vehiculo:7", tipo = "vehiculo", accion = "abrir", href = "/erp/vehiculos")
        assertTrue(QueSigueRules.esSuya(vehiculo))
        assertTrue(QueSigueRules.esSuya(SugerenciaDto(clave = "puesto:timbrar", tipo = "puesto")))
        assertEquals(QueSigueRules.Boton.ABRIR_MODULO, QueSigueRules.botonDe(vehiculo, listOf(CoreExtraModule.VEHICULOS)))
        assertEquals(QueSigueRules.Boton.NINGUNO, QueSigueRules.botonDe(vehiculo, listOf(CoreExtraModule.VIATICOS)))
        assertFalse(QueSigueRules.esSuya(SugerenciaDto(clave = "fija:escritorio", tipo = "fija")))
        assertTrue(QueSigueRules.esTrabajoSuyo(SugerenciaDto(clave = "abierta:1", tipo = "abierta")))
        assertFalse(QueSigueRules.esTrabajoSuyo(SugerenciaDto(clave = "fija:escritorio", tipo = "fija")))
        assertTrue(QueSigueRules.saleArriba(SugerenciaDto(clave = "revisar", tipo = "revisar")))
        assertFalse(QueSigueRules.saleArriba(SugerenciaDto(clave = "abierta:1", tipo = "abierta")))
    }

    @Test
    fun loQuePidioLlevaElDibujoDeSuModulo() {
        val frontier = FilaEnEsperaDto(clave = "vehiculo:7", tipo = "vehiculo", titulo = "Nissan Frontier", href = "/erp/vehiculos")
        val viatico = FilaEnEsperaDto(clave = "viatico:9", tipo = "viatico", titulo = "Viático", href = "/erp/finance/viatics")
        assertEquals("vehiculo", QueSigueRules.dibujoDelRenglon(EnEsperaDto("Nissan Frontier · hoy, de 09:00 a 18:00", listOf(frontier))))
        assertEquals("aprobaciones", QueSigueRules.dibujoDelRenglon(EnEsperaDto("Nissan Frontier y un viático", listOf(frontier, viatico))))
        assertEquals("herramientas", QueSigueRules.dibujoDeEspera("herramienta"))
        assertEquals("almacen", QueSigueRules.dibujoDeEspera("material"))
        assertEquals("maleta", QueSigueRules.dibujoDeEspera("viatico"))
        assertEquals("aprobaciones", QueSigueRules.dibujoDeEspera("otra-cosa"))
        assertEquals("aprobaciones", QueSigueRules.dibujoDeEspera(null))
    }

    @Test
    fun loQuePidioAbreElModuloYLaPestanaDondeSeVe() {
        // Las ligas las manda la API (`me/en-espera.ts`): cada una tiene que abrir un módulo del teléfono.
        val todos = CoreExtraModule.values().toList()
        assertEquals(CoreExtraModule.VEHICULOS, QueSigueRules.moduloDeEspera("/erp/vehiculos", todos))
        assertEquals(CoreExtraModule.HERRAMIENTAS, QueSigueRules.moduloDeEspera("/erp/almacen/herramientas?tab=myloans", todos))
        assertEquals(CoreExtraModule.HERRAMIENTAS, QueSigueRules.moduloDeEspera("/erp/almacen/herramientas?tab=material", todos))
        assertEquals(CoreExtraModule.VIATICOS, QueSigueRules.moduloDeEspera("/erp/finance/viatics", todos))
        assertNull(QueSigueRules.moduloDeEspera("/erp/vehiculos", listOf(CoreExtraModule.VIATICOS)))
        assertNull(QueSigueRules.moduloDeEspera(null, todos))
        // La herramienta y el material viven en la misma pantalla: la liga dice la pestaña, con los nombres de la web.
        assertEquals(HerramientasRules.Vista.PRESTAMOS, QueSigueRules.pestanaDeEspera("/erp/almacen/herramientas?tab=myloans"))
        assertEquals(HerramientasRules.Vista.MATERIAL, QueSigueRules.pestanaDeEspera("/erp/almacen/herramientas?tab=material"))
        assertNull(QueSigueRules.pestanaDeEspera("/erp/vehiculos"))
        assertNull(QueSigueRules.pestanaDeEspera("/erp/almacen/herramientas?tab=otra"))
        assertNull(QueSigueRules.pestanaDeEspera(null))
    }

    @Test
    fun unPendienteVacioODemasiadoLargoNoSeGuarda() {
        assertTrue(QueSigueRules.pendienteValido(" Pedir la fianza "))
        assertFalse(QueSigueRules.pendienteValido("   "))
        assertFalse(QueSigueRules.pendienteValido("x".repeat(QueSigueRules.LARGO_PENDIENTE + 1)))
    }
}
