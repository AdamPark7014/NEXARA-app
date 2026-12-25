package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** El hub «Más»: grupos por lo que la persona viene a hacer y subtítulos de una línea, sin jerga. */
class MoreHubRulesTest {

    private val roles = listOf(
        MoreHubRules.Rol(),
        MoreHubRules.Rol(direccion = true),
        MoreHubRules.Rol(operaAlmacen = true),
        MoreHubRules.Rol(administraHerramientas = true),
        MoreHubRules.Rol(daDeAltaUnidades = true),
    )

    @Test
    fun `Cotizaciones y Proyectos ya no van bajo Hoy sino en Clientes y obra`() {
        assertEquals(MoreHubRules.Seccion.CLIENTES_OBRA, MoreHubRules.seccionDe(CoreExtraModule.COTIZACIONES))
        assertEquals(MoreHubRules.Seccion.CLIENTES_OBRA, MoreHubRules.seccionDe(CoreExtraModule.PROYECTOS))
        assertEquals(MoreHubRules.Seccion.EQUIPO, MoreHubRules.seccionDe(CoreExtraModule.APROBACIONES))
        assertEquals(MoreHubRules.Seccion.EQUIPO, MoreHubRules.seccionDe(CoreExtraModule.KPIS_EQUIPO))
        assertEquals(MoreHubRules.Seccion.DINERO, MoreHubRules.seccionDe(CoreExtraModule.VIATICOS))
    }

    @Test
    fun `los grupos salen en orden y los vacios no salen`() {
        val grupos = MoreHubRules.agrupar(CoreExtraModule.entries.toList())
        assertEquals(
            listOf("Clientes y obra", "Trabajo del equipo", "Recursos", "Dinero", "Dirección"),
            grupos.map { it.first.titulo },
        )
        // Cada módulo aparece una sola vez.
        assertEquals(CoreExtraModule.entries.size, grupos.sumOf { it.second.size })
        // Sin Control ni Usuarios (rol de personal) no hay grupo «Dirección».
        val sinControl = MoreHubRules.agrupar(
            CoreExtraModule.entries.filter { it != CoreExtraModule.CONTROL && it != CoreExtraModule.USUARIOS },
        )
        assertFalse(sinControl.any { it.first == MoreHubRules.Seccion.DIRECCION })
        // Con solo los de todo el personal: Recursos y Dinero.
        val personal = MoreHubRules.agrupar(
            listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS, CoreExtraModule.VIATICOS),
        )
        assertEquals(listOf("Recursos", "Dinero"), personal.map { it.first.titulo })
    }

    @Test
    fun `cada subtitulo cabe en una linea y no lleva jerga ni nombres propios`() {
        val prohibidas = listOf("jerárquic", "padrón", "iván", "pide tu sí", "pizarra", "unidades", "reglas rotas", "vmr", "lft")
        for (modulo in CoreExtraModule.entries) for (rol in roles) {
            val texto = MoreHubRules.resumen(modulo, rol)
            assertTrue("«$texto» pasa de ${MoreHubRules.MAX_CARACTERES} caracteres", texto.length <= MoreHubRules.MAX_CARACTERES)
            assertFalse("«$texto» trae salto de línea", texto.contains('\n'))
            prohibidas.forEach { assertFalse("«$texto» dice «$it»", texto.lowercase().contains(it)) }
        }
        assertTrue(MoreHubRules.RESUMEN_CLIENTES.length <= MoreHubRules.MAX_CARACTERES)
    }

    @Test
    fun `los textos pedidos por el capataz`() {
        assertEquals("Fichas y sucursales", MoreHubRules.RESUMEN_CLIENTES)
        assertEquals("Lo que espera tu aprobación", MoreHubRules.resumen(CoreExtraModule.APROBACIONES))
    }

    @Test
    fun `el resumen cambia segun lo que la persona hace ahi`() {
        assertEquals("Existencias y movimientos", MoreHubRules.resumen(CoreExtraModule.ALMACEN, MoreHubRules.Rol(direccion = true)))
        assertEquals("Entradas, salidas y altas", MoreHubRules.resumen(CoreExtraModule.ALMACEN, MoreHubRules.Rol(operaAlmacen = true)))
        assertEquals("Préstamos, entregas y altas", MoreHubRules.resumen(CoreExtraModule.HERRAMIENTAS, MoreHubRules.Rol(administraHerramientas = true)))
        assertEquals("Saca, regresa y carga gasolina", MoreHubRules.resumen(CoreExtraModule.VEHICULOS))
    }
}
