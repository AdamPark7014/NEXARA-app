package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Inicio v2: lo que se aprueba deslizando, la frase del día, las cifras con comparación y los accesos rápidos. */
class InicioV2RulesTest {

    private fun espera(origen: InicioV2Rules.Origen = InicioV2Rules.Origen.WORKFLOW, centavos: Long?, id: Long? = 1L) =
        InicioV2Rules.Espera("c", origen, "Gasto 1", "x", centavos, aprobacionId = id)

    @Test
    fun soloSeDeslizaBajoCincoMilConImporteConocido() {
        assertTrue(espera(centavos = 4_999_99).sePuedeDeslizar)
        assertTrue(espera(centavos = 1_000_00).sePuedeDeslizar)
        assertFalse("5,000 exactos ya van por la hoja", espera(centavos = 5_000_00).sePuedeDeslizar)
        assertFalse(espera(centavos = 150_000_00).sePuedeDeslizar)
        assertFalse("sin importe, siempre la hoja", espera(centavos = null).sePuedeDeslizar)
        assertFalse(espera(origen = InicioV2Rules.Origen.PAGOS, centavos = 100_00, id = null).sePuedeDeslizar)
        assertFalse(espera(origen = InicioV2Rules.Origen.EVIDENCIAS, centavos = null, id = null).sePuedeDeslizar)
        assertEquals(5_000, InicioV2Rules.UMBRAL_DESLIZAR_CENTAVOS / 100)
        assertEquals(5_000L, InicioV2Rules.PLAZO_DESHACER_MS)
    }

    @Test
    fun laFraseDelDia() {
        assertEquals("Nada espera tu aprobación", InicioV2Rules.resumenDelDia(emptyList()))
        assertEquals("1 aprobación espera", InicioV2Rules.resumenDelDia(listOf(espera(centavos = null))))
        assertEquals("2 aprobaciones esperan", InicioV2Rules.resumenDelDia(listOf(espera(centavos = 100_00), espera(centavos = null))))
        // Solo se suma si TODAS traen importe: una suma parcial sería una cifra falsa.
        assertEquals("2 aprobaciones esperan · $1,500.00", InicioV2Rules.resumenDelDia(listOf(espera(centavos = 1_000_00), espera(centavos = 500_00))))
    }

    @Test
    fun lasComparaciones() {
        assertEquals("▲ 4 vs semana pasada", InicioV2Rules.comparar(86, 82)!!.texto)
        assertEquals(true, InicioV2Rules.comparar(86, 82)!!.sube)
        assertEquals("▼ 2 vs semana pasada", InicioV2Rules.comparar(80, 82)!!.texto)
        assertEquals(false, InicioV2Rules.comparar(80, 82)!!.sube)
        assertNull(InicioV2Rules.comparar(80, 80)!!.sube)
        assertNull("sin dato anterior no hay comparación", InicioV2Rules.comparar(80, null))
        assertEquals("▲ 12 % vs semana pasada", InicioV2Rules.compararPorcentaje(112.0, 100.0)!!.texto)
        assertNull(InicioV2Rules.compararPorcentaje(10.0, 0.0))
    }

    @Test
    fun accesosRapidosSoloDeLoQueElRolAbre() {
        val tecnico = listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS, CoreExtraModule.VIATICOS)
        val disp = InicioV2Rules.accesosDisponibles(tecnico)
        assertTrue(disp.none { it == InicioV2Rules.Acceso.PEDIR_MATERIAL })
        assertTrue(disp.containsAll(listOf(InicioV2Rules.Acceso.PEDIR_HERRAMIENTA, InicioV2Rules.Acceso.REGISTRAR_VIATICO)))
        assertTrue(InicioV2Rules.accesosEfectivos(null, tecnico).size <= InicioV2Rules.MAX_ACCESOS)
        // Lo guardado que el rol ya no abre se cae solo; el orden elegido se respeta.
        val e = InicioV2Rules.accesosEfectivos(listOf("registrar-viatico", "pedir-material", "pedir-herramienta"), tecnico)
        assertEquals(listOf(InicioV2Rules.Acceso.REGISTRAR_VIATICO, InicioV2Rules.Acceso.PEDIR_HERRAMIENTA), e)
        assertTrue(InicioV2Rules.Acceso.entries.all { it.etiqueta.first().isUpperCase() })
    }

    @Test
    fun laJornadaEnUnaLinea() {
        assertEquals("En jornada · entrada 08:52 · GPS activo", InicioV2Rules.lineaJornada(true, "08:52", true))
        assertEquals("En jornada · entrada 08:52", InicioV2Rules.lineaJornada(true, "08:52", false))
        assertEquals("Sin entrada registrada", InicioV2Rules.lineaJornada(false, null, false))
    }

    @Test
    fun elMiniReproductorSoloFueraDeInicioYDelDetalle() {
        assertTrue(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", hayEnCurso = true, enDetalle = false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/inicio", "console/inicio", true, false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", false, false))
        assertFalse(InicioV2Rules.mostrarMiniReproductor("console/chat", "console/inicio", true, true))
        assertFalse(InicioV2Rules.mostrarMiniReproductor(null, "console/inicio", true, false))
    }

    // ── «Deshacer» de 5 s: lo aprobado deslizando no sale hasta que pasa el plazo ──

    @Test
    fun loDeslizadoSoloSaleSiNoSeDeshace() {
        var salio = 0
        var deshecho = 0
        Deshacer.ofrecerLocal("Aprobaste Gasto 1", null, alDeshacer = { deshecho++ }, alVencer = { salio++ })
        val oferta = Deshacer.oferta.value!!
        assertEquals(Deshacer.TIPO_LOCAL, oferta.tipo)
        assertEquals(0, salio)
        Deshacer.vencer(oferta)
        assertEquals(1, salio)
        Deshacer.vencer(oferta) // ya no está: no se manda dos veces
        assertEquals(1, salio)
        assertEquals(0, deshecho)
        assertNull(Deshacer.oferta.value)
    }

    @Test
    fun unaOfertaNuevaVenceLaAnteriorQueQuedaHecha() {
        var primera = 0
        var segunda = 0
        Deshacer.ofrecerLocal("Aprobaste A", null, alDeshacer = {}, alVencer = { primera++ })
        Deshacer.ofrecerLocal("Aprobaste B", null, alDeshacer = {}, alVencer = { segunda++ })
        assertEquals(1, primera)
        assertEquals(0, segunda)
        Deshacer.oferta.value?.let { Deshacer.descartar(it.clave) }
    }
}
