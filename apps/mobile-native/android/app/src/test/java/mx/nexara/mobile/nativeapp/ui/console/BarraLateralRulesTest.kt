package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.ui.console.BarraLateralRules.Destino
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** La barra lateral de pantalla ancha: grupos como la web y un solo renglón marcado. */
class BarraLateralRulesTest {
    private val r = BarraLateralRules
    private val pestanas = listOf(
        ConsoleRoutes.Inicio to "Inicio",
        ConsoleRoutes.Activities to "Actividades",
        ConsoleRoutes.More to "Módulos",
    )
    private val extras = listOf(CoreExtraModule.VIATICOS, CoreExtraModule.PROYECTOS, CoreExtraModule.COTIZACIONES, CoreExtraModule.ALMACEN)

    @Test
    fun pestanasPrimeroLuegoModulosEnLosGruposDelHub() {
        val g = r.grupos(pestanas, extras)
        assertEquals(listOf(r.GRUPO_PRINCIPAL, "Clientes y obra", "Recursos", "Dinero"), g.map { it.titulo })
        assertEquals(listOf("Inicio", "Actividades", "Módulos"), g[0].destinos.map { it.etiqueta })
        assertEquals(listOf(CoreExtraModule.PROYECTOS, CoreExtraModule.COTIZACIONES).toSet(), g[1].destinos.map { (it as Destino.Modulo).modulo }.toSet())
    }

    @Test
    fun sinModulosSoloElGrupoPrincipal() {
        assertEquals(1, r.grupos(pestanas, emptyList()).size)
        assertTrue(r.grupos(emptyList(), emptyList()).isEmpty())
    }

    @Test
    fun unModuloAbiertoNoMarcaTambienModulos() {
        val ruta = ConsoleRoutes.forExtra(CoreExtraModule.VIATICOS)
        val pestana = ConsoleRoutes.pestanaDe(ruta)
        assertTrue(r.marcado(Destino.Modulo(CoreExtraModule.VIATICOS), pestana, ruta, extras))
        assertFalse(r.marcado(Destino.Pestana(ConsoleRoutes.More, "Módulos"), pestana, ruta, extras))
        assertFalse(r.marcado(Destino.Modulo(CoreExtraModule.ALMACEN), pestana, ruta, extras))
    }

    @Test
    fun enUnaPestanaSeMarcaLaPestana() {
        assertTrue(r.marcado(Destino.Pestana(ConsoleRoutes.Inicio, "Inicio"), ConsoleRoutes.Inicio, ConsoleRoutes.Inicio, extras))
        assertTrue(r.marcado(Destino.Pestana(ConsoleRoutes.More, "Módulos"), ConsoleRoutes.More, ConsoleRoutes.More, extras))
        assertFalse(r.marcado(Destino.Modulo(CoreExtraModule.VIATICOS), ConsoleRoutes.Inicio, ConsoleRoutes.Inicio, extras))
    }
}
