package mx.nexara.mobile.nativeapp.ui.console.modulos

import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionesRules
import mx.nexara.mobile.nativeapp.ui.console.more.MoreHubRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** La lanzadera «Módulos»: doce módulos, cinco familias, favoritos sin repetirse y búsqueda sin acentos. */
class ModulosRulesTest {
    private val todos = ModulosRules.visibles(CoreExtraModule.entries.toList(), tieneClientes = true)

    @Test
    fun haceDoceModulosYSusClavesNoSeRepiten() {
        assertEquals(20, ModulosRules.CATALOGO.size)
        assertEquals(20, ModulosRules.CATALOGO.map { it.clave }.toSet().size)
        CoreExtraModule.entries.forEach { assertNotNull("${it.label} no está en la lanzadera", ModulosRules.porClave(it.key)) }
    }

    @Test
    fun cincoFamiliasEnOrden() {
        val fam = ModulosRules.porFamilia(todos).map { it.first }
        assertEquals(
            listOf(NxFamiliaModulo.CLIENTES_OBRA, NxFamiliaModulo.EQUIPO, NxFamiliaModulo.RECURSOS, NxFamiliaModulo.DINERO, NxFamiliaModulo.PLATAFORMA),
            fam,
        )
        assertEquals(listOf("Clientes y obra", "Equipo", "Recursos", "Dinero", "Plataforma"), fam.map { it.titulo })
    }

    @Test
    fun quienNoSupervisaANadieVeMiPlan() {
        val suyos = ModulosRules.visibles(listOf(CoreExtraModule.SUPERVISION, CoreExtraModule.PROYECTOS), tieneClientes = false, soloMiPlan = true)
        assertEquals(listOf("Proyectos", "Mi plan"), suyos.map { it.etiqueta })
        assertEquals("Tu plan del día", ModulosRules.resumen(suyos.last(), MoreHubRules.Rol()))
        assertEquals("Supervisión", ModulosRules.visibles(listOf(CoreExtraModule.SUPERVISION), tieneClientes = false).single().etiqueta)
    }

    @Test
    fun soloSalenLosModulosQueElRolAbre() {
        val tecnico = ModulosRules.visibles(listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS, CoreExtraModule.VIATICOS), tieneClientes = false)
        assertEquals(listOf("herramientas", "vehiculos", "viaticos").size, tecnico.size)
        assertFalse(tecnico.any { it.clave == ModulosRules.CLAVE_CLIENTES })
        assertTrue(ModulosRules.porFamilia(tecnico).none { it.first == NxFamiliaModulo.PLATAFORMA })
        assertTrue(ModulosRules.visibles(emptyList(), false).isEmpty())
    }

    @Test
    fun losFavoritosPorOmisionSonLosQueFirma() {
        assertEquals(listOf(CoreExtraModule.APROBACIONES.key, CoreExtraModule.COTIZACIONES.key), ModulosRules.favoritosPorOmision(todos))
        val tecnico = ModulosRules.visibles(listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VIATICOS), false)
        assertEquals(listOf(CoreExtraModule.HERRAMIENTAS.key, CoreExtraModule.VIATICOS.key), ModulosRules.favoritosPorOmision(tecnico))
        // Cada puesto empieza con lo suyo; si no abre nada de eso, rige lo de siempre.
        val gestora = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto.GESTORA
        assertEquals(listOf(CoreExtraModule.VIATICOS.key, CoreExtraModule.VEHICULOS.key), ModulosRules.favoritosPorOmision(todos, gestora))
        assertEquals(emptyList<String>(), ModulosRules.favoritosPorOmision(emptyList(), gestora))
    }

    @Test
    fun losFavoritosNoSeRepitenAbajoSalvoEditando() {
        val fav = ModulosRules.favoritos(null, todos)
        val abajo = ModulosRules.restantes(todos, fav, editando = false)
        assertEquals(todos.size - fav.size, abajo.size)
        assertTrue(abajo.none { a -> fav.any { it.clave == a.clave } })
        assertEquals(todos.size, ModulosRules.restantes(todos, fav, editando = true).size)
    }

    @Test
    fun unFavoritoQueElRolPerdioDejaDeSalir() {
        val sinCotizaciones = ModulosRules.visibles(CoreExtraModule.entries.filter { it != CoreExtraModule.COTIZACIONES }, true)
        val cot = CoreExtraModule.COTIZACIONES.key
        val apr = CoreExtraModule.APROBACIONES.key
        val fav = ModulosRules.favoritos(listOf(cot, apr, apr), sinCotizaciones)
        assertEquals(listOf(apr), fav.map { it.clave })
    }

    @Test
    fun noPasaDeCuatroFavoritos() {
        var lista = emptyList<String>()
        val cuatro = listOf(ModulosRules.CLAVE_CLIENTES, CoreExtraModule.COTIZACIONES.key, CoreExtraModule.PROYECTOS.key, CoreExtraModule.APROBACIONES.key)
        cuatro.forEach { lista = ModulosRules.alternarFavorito(lista, it).first }
        val (igual, cupo) = ModulosRules.alternarFavorito(lista, CoreExtraModule.ALMACEN.key)
        assertFalse(cupo)
        assertEquals(lista, igual)
        assertEquals(3, ModulosRules.alternarFavorito(lista, ModulosRules.CLAVE_CLIENTES).first.size)
    }

    @Test
    fun laBusquedaNoDistingueAcentosNiMayusculas() {
        val m = ModulosRules.porClave(CoreExtraModule.ALMACEN.key)!!
        assertTrue(ModulosRules.coincide(m, "ALMACEN", ""))
        assertTrue(ModulosRules.coincide(m, "almacén", ""))
        assertTrue(ModulosRules.coincide(m, "recursos", ""))
        assertFalse(ModulosRules.coincide(m, "nomina", MoreHubRules.resumen(CoreExtraModule.ALMACEN)))
        // El que empieza con lo escrito va antes que el que solo lo menciona.
        assertEquals(0, ModulosRules.cercania(m, "alma"))
        assertEquals(1, ModulosRules.cercania(m, "macen"))
        assertEquals(2, ModulosRules.cercania(m, "recursos"))
        assertFalse(ModulosRules.consultaRemota("a"))
        assertTrue(ModulosRules.consultaRemota("sa"))
    }

    @Test
    fun conLetraGrandeLaCuadriculaPasaALista() {
        assertFalse(ModulosRules.usaLista(1.0f))
        assertTrue(ModulosRules.usaLista(1.3f))
    }

    @Test
    fun losResultadosSeAgrupanEnOrdenYConTope() {
        val r = (1..9).map { ModulosRules.Resultado(ModulosRules.TipoResultado.PERSONA, it.toLong(), "p$it", "Persona $it", null) } +
            ModulosRules.Resultado(ModulosRules.TipoResultado.MODULO, 0, "almacen", "Almacén", "Recursos")
        val g = ModulosRules.agruparResultados(r, maxPorGrupo = 5)
        assertEquals(listOf(ModulosRules.TipoResultado.MODULO, ModulosRules.TipoResultado.PERSONA), g.map { it.first })
        assertEquals(5, g[1].second.size)
    }

    @Test
    fun elControlSeEscribeEnUnaLinea() {
        assertEquals("Control", ModulosRules.porClave(CoreExtraModule.CONTROL.key)!!.etiquetaCorta)
        ModulosRules.CATALOGO.forEach { assertTrue("«${it.etiquetaCorta}» es larga para el mosaico", it.etiquetaCorta.length <= 12) }
    }

    @Test
    fun laDescripcionDeTalkBackDiceLaCifra() {
        val m = ModulosRules.porClave(CoreExtraModule.APROBACIONES.key)!!
        assertEquals("Aprobaciones, 6 por aprobar, favorito", ModulosRules.descripcion(m, ModulosRules.cifraAprobaciones(6), favorito = true))
    }

    @Test
    fun laCifraDeCotizacionesUsaElFormatoUnicoYDiceLaMoneda() {
        assertEquals("$297,133.00", ModulosRules.cifraCotizaciones("$297,133.00").valor)
        assertEquals("$297,133.50", ModulosRules.cifraCotizaciones("$297,133.50").valor)
        assertEquals("por cerrar · MXN", ModulosRules.cifraCotizaciones("$1.00").pie)
    }

    @Test
    fun conDolaresLaCifraNoLosHacePasarPorPesos() {
        val usd = listOf(CotizacionesRules.OtraMoneda("USD", 30_000L, 0L))
        val conPesos = CotizacionesRules.Cifras(100_000L, 2, 0L, 0, usd)
        assertEquals(ModulosRules.Cifra("$1,000.00", "por cerrar · MXN"), ModulosRules.cifraCotizaciones(conPesos))
        assertEquals(ModulosRules.Cifra("$300.00", "por cerrar · USD"), ModulosRules.cifraCotizaciones(conPesos.copy(porCerrarCentavos = 0L)))
    }

    @Test
    fun quienLlevaProyectosYClientesVeLasCuatroAreasYNoSeRepitenAbajo() {
        val v = ModulosRules.vertientes(todos)
        // Mismo orden y frases que la web (18-12-2026).
        assertEquals(
            listOf(ModulosRules.Vertiente.PROYECTOS, ModulosRules.Vertiente.SERVICIOS, ModulosRules.Vertiente.COMERCIAL, ModulosRules.Vertiente.OPERATIVO),
            v.map { it.vertiente },
        )
        assertEquals("Clientes que solo piden suministro de equipo", ModulosRules.Vertiente.COMERCIAL.frase)
        assertEquals("Tareas internas, traslados y lo administrativo", ModulosRules.Vertiente.OPERATIVO.frase)
        // Comercial y Operativo abren el módulo Operativo, cada una en su área; Clientes queda abajo.
        assertEquals(
            listOf(CoreExtraModule.PROYECTOS.key, CoreExtraModule.SERVICIOS.key, CoreExtraModule.OPERATIVO.key, CoreExtraModule.OPERATIVO.key),
            v.map { it.modulo?.clave },
        )
        assertEquals(
            listOf(null, null, mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules.Area.COMERCIAL, mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules.Area.INTERNA),
            v.map { mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules.areaDeTarjeta(it.vertiente) },
        )
        val abajo = ModulosRules.sinVertientes(todos, v).map { it.clave }
        assertFalse(CoreExtraModule.PROYECTOS.key in abajo)
        assertFalse(CoreExtraModule.SERVICIOS.key in abajo)
        assertFalse(CoreExtraModule.OPERATIVO.key in abajo)
        assertTrue(ModulosRules.CLAVE_CLIENTES in abajo)
        assertEquals(todos.size - 3, abajo.size)
    }

    @Test
    fun loQueAtiendeCadaPuestoVaAlFrenteDeLaTira() {
        val puestos = mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules.Puesto.entries
        val claves = listOf("resumen", "actividades", "asistencia", "erp-gastos", "viatics", "invoicing", "erp-vehiculos")
        assertEquals(
            listOf("resumen", "invoicing", "viatics", "erp-gastos", "actividades", "asistencia", "erp-vehiculos"),
            ModulosRules.ordenDeTira(claves, puestos.first { it.name == "CONTADORA" }),
        )
        assertEquals(listOf("viatics", "actividades", "asistencia"), ModulosRules.ordenDeTira(listOf("actividades", "asistencia", "viatics"), puestos.first { it.name == "GESTORA" }))
        assertEquals(claves, ModulosRules.ordenDeTira(claves, puestos.first { it.name == "POR_MODULOS" }))
    }

    @Test
    fun elPersonalDeCampoNoVeVertientesYConservaSusModulos() {
        val tecnico = ModulosRules.visibles(listOf(CoreExtraModule.HERRAMIENTAS, CoreExtraModule.VEHICULOS, CoreExtraModule.VIATICOS), tieneClientes = false)
        val v = ModulosRules.vertientes(tecnico)
        assertTrue(v.isEmpty())
        assertEquals(tecnico, ModulosRules.sinVertientes(tecnico, v))
    }

    @Test
    fun unCuadroSoloNoAgrupaNadaYSuModuloVaConLosDemas() {
        val soloProyectos = ModulosRules.visibles(listOf(CoreExtraModule.PROYECTOS, CoreExtraModule.GASTOS), tieneClientes = false)
        assertTrue(ModulosRules.vertientes(soloProyectos).isEmpty())
        val conOperativo = ModulosRules.visibles(listOf(CoreExtraModule.PROYECTOS, CoreExtraModule.SERVICIOS), tieneClientes = false)
        assertEquals(listOf(ModulosRules.Vertiente.PROYECTOS, ModulosRules.Vertiente.SERVICIOS), ModulosRules.vertientes(conOperativo).map { it.vertiente })
    }

    @Test
    fun sinElModuloServiciosElCuadroAbreClientes() {
        val conClientes = ModulosRules.visibles(listOf(CoreExtraModule.PROYECTOS), tieneClientes = true)
        assertEquals(
            listOf(CoreExtraModule.PROYECTOS.key, ModulosRules.CLAVE_CLIENTES),
            ModulosRules.vertientes(conClientes).map { it.modulo?.clave },
        )
    }
}
