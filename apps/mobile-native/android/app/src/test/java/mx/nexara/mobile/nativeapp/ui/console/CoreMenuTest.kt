package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.data.SessionUser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * El menú de Core por rol — espejo del sidebar web con `CORE_SURFACE_ONLY`:
 * `CORE_OLA1_MODULE_IDS` filtrado por url-matrix (`me/navigation.paths`) y, para
 * Clientes, por los sectores del correo.
 */
class CoreMenuTest {

    private fun user(
        email: String = "prueba@nexara.com.mx",
        roleKey: String? = null,
        isSuperAdmin: Boolean = false,
        navPaths: List<String>? = null,
        navModuleKeys: List<String>? = null,
        isClient: Boolean = false,
    ) = SessionUser(
        id = 1L,
        nombre = "Prueba",
        email = email,
        role = "",
        department = "",
        token = "t",
        permissions = emptyList(),
        isSuperAdmin = isSuperAdmin,
        isClient = isClient,
        roleKey = roleKey,
        navModuleKeys = navModuleKeys,
        navPaths = navPaths,
    )

    /** `CORE_OLA1_URL_RULES` + my-profile, como los recibe ING_CAMPO. */
    private val coreOla1Rules = listOf(
        "/erp/mis-actividades", "/erp/mis-actividades/**",
        "/erp/pizarra", "/erp/pizarra/**",
        "/erp/asistencias", "/erp/asistencias/**",
        "/erp/chat", "/erp/chat/**",
        "/erp/clientes", "/erp/clientes/**",
        "/erp/my-profile",
        "/api/activities/**",
    )

    private val all = CoreModule.entries.toList()
    private val sinClientes = listOf(CoreModule.ACTIVIDADES, CoreModule.ASISTENCIAS, CoreModule.CHAT, CoreModule.MI_PERFIL)

    @Test
    fun ingenieroSeesChatActividadesAsistenciasYMiPerfil() {
        val ingeniero = user(email = "joan.sanchez@nexara.com.mx", roleKey = "ing_campo", navPaths = coreOla1Rules)
        assertEquals(sinClientes, CoreMenu.modulesFor(ingeniero))
    }

    @Test
    fun lizNoVeAsistenciasYOtroCoordinadorSi() {
        val liz = user(email = "lizeth.antonio@nexara.com.mx", roleKey = "coord_admin", navPaths = coreOla1Rules)
        assertEquals(sinClientes - CoreModule.ASISTENCIAS, CoreMenu.modulesFor(liz))
        assertEquals(sinClientes, CoreMenu.modulesFor(user(email = "otro@nexara.com.mx", roleKey = "coord_admin", navPaths = coreOla1Rules)))
    }

    @Test
    fun ceoAlsoSeesClientes() {
        val ceo = user(email = "gerencia@nexara.com.mx", roleKey = "ceo", navPaths = listOf("/erp/**", "/api/**"))
        assertEquals(all, CoreMenu.modulesFor(ceo))
    }

    @Test
    fun aBareErpRuleDoesNotOpenEveryCoreModule() {
        // RH tiene `{path:'/erp'}` suelto: la coincidencia laxa de la web le abría todo.
        val rh = user(roleKey = "rh", navPaths = listOf("/erp", "/erp/chat", "/erp/my-profile", "/api/**"))
        assertEquals(listOf(CoreModule.CHAT, CoreModule.MI_PERFIL), CoreMenu.modulesFor(rh))
    }

    @Test
    fun apiRulesNeverOpenAScreen() {
        val u = user(email = "operaciones@nexara.com.mx", navPaths = listOf("/api/ventas/clientes/**", "/erp/chat"))
        assertEquals(listOf(CoreModule.CHAT, CoreModule.MI_PERFIL), CoreMenu.modulesFor(u))
    }

    @Test
    fun clientesDependsOnTheEmailSectors() {
        val monica = user(email = "soluciones@nexara.com.mx", roleKey = "administrativo", navPaths = coreOla1Rules)
        assertTrue(CoreModule.CLIENTES in CoreMenu.modulesFor(monica))

        val developer = user(email = "developer@nexara.com.mx", isSuperAdmin = true)
        assertEquals(all, CoreMenu.modulesFor(developer))

        // Super admin sin sectores: la web tampoco le pinta Clientes.
        val otroSuper = user(email = "otro@nexara.com.mx", isSuperAdmin = true)
        assertEquals(sinClientes, CoreMenu.modulesFor(otroSuper))
    }

    @Test
    fun offlineFallbackUsesTheSameRoleTable() {
        assertEquals(sinClientes, CoreMenu.modulesFor(user(roleKey = "ing_campo")))
        assertEquals(sinClientes, CoreMenu.modulesFor(user(roleKey = "coord_operaciones")))
        assertEquals(listOf(CoreModule.CHAT, CoreModule.MI_PERFIL), CoreMenu.modulesFor(user(roleKey = "vendedor")))
        assertEquals(sinClientes, CoreMenu.modulesFor(user(roleKey = "dir_operaciones")))
        assertEquals(sinClientes, CoreMenu.modulesFor(user(roleKey = "coord_admin")))
        assertEquals(sinClientes, CoreMenu.modulesFor(user(roleKey = "rh")))
        assertEquals(listOf(CoreModule.CHAT, CoreModule.MI_PERFIL), CoreMenu.modulesFor(user()))
    }

    @Test
    fun theMenuIsNeverEmptyWithASession() {
        assertTrue(CoreMenu.modulesFor(user(navPaths = listOf("/nada"))).isNotEmpty())
        assertTrue(CoreMenu.modulesFor(null).isEmpty())
    }

    @Test
    fun misActividadesOpensActividades() {
        val ingeniero = user(roleKey = "ing_campo")
        assertTrue(CoreMenu.canOpen(ingeniero, "my-activities"))
        assertTrue(CoreMenu.canOpen(ingeniero, "activities"))
        assertFalse(CoreMenu.canOpen(ingeniero, "erp-clients"))
        assertFalse(CoreMenu.canOpen(ingeniero, "dashboard"))
    }

    // ── «Más»: el resto de Core (`me/navigation.moduleKeys`) ────────────────

    @Test
    fun masListaLosModulosQueConcedeLaNavegacion() {
        val ingeniero = user(
            roleKey = "ing_campo",
            // `erp-organigrama` llega de la web, pero la app ya no tiene ese módulo: se ignora.
            navModuleKeys = listOf("activities", "attendance", "erp-herramientas", "erp-vehiculos", "erp-organigrama"),
        )
        assertEquals(
            // Viáticos va siempre: el gasto de bolsillo no depende del rol
            // (ver `CoreExtraModule.paraTodoElPersonal`).
            listOf(
                CoreExtraModule.HERRAMIENTAS,
                CoreExtraModule.VEHICULOS,
                CoreExtraModule.VIATICOS,
            ),
            CoreMenu.extraModulesFor(ingeniero),
        )
        assertTrue(CoreMenu.canOpenExtra(ingeniero, "erp-vehiculos"))
        assertFalse(CoreMenu.canOpenExtra(ingeniero, "erp-almacen"))
    }

    @Test
    fun masRespetaElOrdenDelCatalogo() {
        val almacen = user(
            roleKey = "coord_admin",
            navModuleKeys = listOf("erp-vehiculos", "erp-almacen", "erp-cotizaciones", "erp-herramientas"),
        )
        assertEquals(
            listOf(
                CoreExtraModule.COTIZACIONES,
                CoreExtraModule.ALMACEN,
                CoreExtraModule.HERRAMIENTAS,
                CoreExtraModule.VEHICULOS,
                CoreExtraModule.VIATICOS,
            ),
            CoreMenu.extraModulesFor(almacen),
        )
    }

    @Test
    fun masSinNavegacionDaLosTresDeTodoElPersonal() {
        // Sin conexión o con sesión restaurada: herramientas, vehículos y viáticos.
        assertEquals(
            listOf(
                CoreExtraModule.HERRAMIENTAS,
                CoreExtraModule.VEHICULOS,
                CoreExtraModule.VIATICOS,
            ),
            CoreMenu.extraModulesFor(user(roleKey = "ing_campo")),
        )
        // El super admin ve todo el catálogo; cliente y sucursal, nada.
        assertEquals(CoreExtraModule.entries.toList(), CoreMenu.extraModulesFor(user(isSuperAdmin = true)))
        // El Centro de control es solo de la plataforma: ni el CEO lo ve, aunque la navegación lo nombrara.
        assertFalse(CoreExtraModule.CONTROL in CoreMenu.extraModulesFor(user(roleKey = "ceo", navModuleKeys = listOf("erp-control", "erp-aprobaciones"))))
        assertTrue(CoreMenu.extraModulesFor(user(isClient = true)).isEmpty())
        assertTrue(CoreMenu.extraModulesFor(null).isEmpty())
    }

    @Test
    fun cadaModuloDeMasApuntaASuPaginaDeCore() {
        for (module in CoreExtraModule.entries) {
            assertTrue(module.webPath.startsWith("/erp/"))
            assertEquals(CoreMenu.CORE_WEB_BASE + module.webPath, module.webUrl)
            assertEquals(module, CoreExtraModule.fromKey(module.key))
        }
        assertTrue(CoreExtraModule.fromKey("pizarra") == null)
    }

    /**
     * `me/navigation` nombra los viáticos de dos formas según la ruta que tenga
     * el rol en url-matrix (`navigation-module-map.ts`: `viatics`,
     * `my-viatics`). Las dos tienen que abrir el mismo módulo.
     */
    @Test
    fun viaticosRespondenASusDosClaves() {
        assertEquals(CoreExtraModule.VIATICOS, CoreExtraModule.fromKey("viatics"))
        assertEquals(CoreExtraModule.VIATICOS, CoreExtraModule.fromKey("my-viatics"))

        val soporte = user(roleKey = "ing_soporte", navModuleKeys = listOf("activities", "my-viatics"))
        assertTrue(CoreMenu.canOpenExtra(soporte, "viatics"))
        assertTrue(CoreMenu.extraModulesFor(soporte).contains(CoreExtraModule.VIATICOS))

        // Y a quien la navegación no se los nombra, se los da igual: el CEO
        // solo tiene comodines de panel y es quien tiene que autorizar.
        val ceo = user(roleKey = "ceo", navModuleKeys = listOf("activities", "attendance", "chat"))
        assertTrue(CoreMenu.extraModulesFor(ceo).contains(CoreExtraModule.VIATICOS))
    }

    /** Tere (rh) no hace salidas propias: sin Viáticos aunque la navegación los nombre. Igual que `ExternasTests.swift`. */
    @Test
    fun rhNoTieneViaticos() {
        val tere = user(roleKey = "rh", navModuleKeys = listOf("activities", "attendance", "chat", "viatics"))
        assertFalse(CoreMenu.extraModulesFor(tere).contains(CoreExtraModule.VIATICOS))
    }

    /** Adam (13-12-2026): Usuarios en el teléfono, solo consulta, para los mismos roles que la web (`ADMIN_PLUS`). */
    @Test
    fun usuariosLeSaleALosRolesDeLaWeb() {
        // El CEO solo trae comodines de panel: le sale por rol.
        assertTrue(CoreExtraModule.USUARIOS in CoreMenu.extraModulesFor(user(roleKey = "ceo", navModuleKeys = listOf("activities"))))
        assertTrue(CoreExtraModule.USUARIOS in CoreMenu.extraModulesFor(user(roleKey = "rh", navModuleKeys = listOf("activities"))))
        // Aunque la navegación nombre `users`, un ingeniero no lo ve.
        assertFalse(CoreExtraModule.USUARIOS in CoreMenu.extraModulesFor(user(roleKey = "ing_campo", navModuleKeys = listOf("users"))))
        assertEquals(CoreExtraModule.USUARIOS, CoreExtraModule.fromKey("users"))
    }

    /** Adam (04-11-2026): Pagos a empleados es solo de dirección, aunque `me/navigation` lo nombre. */
    @Test
    fun pagosAEmpleadosSoloLeSaleADireccion() {
        val claves = listOf("erp-vehiculos", CoreExtraModule.PAGOS_EMPLEADOS.key)

        val contadora = user(roleKey = "administrativo", navModuleKeys = claves)
        assertFalse(CoreExtraModule.PAGOS_EMPLEADOS in CoreMenu.extraModulesFor(contadora))
        assertFalse(CoreMenu.canOpenExtra(contadora, CoreExtraModule.PAGOS_EMPLEADOS.key))
        // Lo demás que le da la navegación se queda.
        assertTrue(CoreExtraModule.VEHICULOS in CoreMenu.extraModulesFor(contadora))

        val ceo = user(roleKey = "ceo", navModuleKeys = claves)
        assertTrue(CoreExtraModule.PAGOS_EMPLEADOS in CoreMenu.extraModulesFor(ceo))
        val christian = user(email = "gerencia@nexara.com.mx", roleKey = null, navModuleKeys = claves)
        assertTrue(CoreExtraModule.PAGOS_EMPLEADOS in CoreMenu.extraModulesFor(christian))

        // Si la navegación no se lo da, tampoco se inventa: sin clave no le sale ni a dirección.
        val ceoSinClave = user(roleKey = "ceo", navModuleKeys = listOf("erp-vehiculos"))
        assertFalse(CoreExtraModule.PAGOS_EMPLEADOS in CoreMenu.extraModulesFor(ceoSinClave))
    }

    @Test
    fun ruleMatchingIsStrict() {
        assertTrue(CoreMenu.ruleMatches("/erp/**", "/erp/pizarra"))
        assertTrue(CoreMenu.ruleMatches("/**", "/erp/chat"))
        assertTrue(CoreMenu.ruleMatches("/erp/pizarra/**", "/erp/pizarra"))
        assertTrue(CoreMenu.ruleMatches("/erp/chat", "/erp/chat"))
        assertFalse(CoreMenu.ruleMatches("/erp", "/erp/pizarra"))
        assertFalse(CoreMenu.ruleMatches("/erp/pizarra", "/erp/pizarra/33"))
        assertFalse(CoreMenu.ruleMatches("/erp/chatx/**", "/erp/chat"))
    }

    // ── Lo que se le quitó a la persona (25-12-2026) ─────────────────────────

    @Test
    fun `lo quitado sale del menu aunque su puesto lo enseñe`() {
        val claves = listOf("activities", "erp-proyectos", "erp-videovigilancia", "viatics")
        val arquitecto = user(roleKey = "arquitecto", navModuleKeys = claves)
        assertTrue(CoreExtraModule.VIATICOS in CoreMenu.extraModulesFor(arquitecto))
        assertTrue(CoreExtraModule.APROBACIONES in CoreMenu.extraModulesFor(arquitecto))
        val recortado = arquitecto.copy(navQuitados = listOf("viatics", "my-viatics", "approvals", "erp-aprobaciones"))
        assertFalse(CoreExtraModule.VIATICOS in CoreMenu.extraModulesFor(recortado))
        assertFalse(CoreExtraModule.APROBACIONES in CoreMenu.extraModulesFor(recortado))
        assertTrue(CoreExtraModule.PROYECTOS in CoreMenu.extraModulesFor(recortado))
    }

    @Test
    fun `sin red tampoco reaparece lo quitado`() {
        val sinNavegacion = user(roleKey = "ing_campo", navModuleKeys = null).copy(navQuitados = listOf("erp-vehiculos"))
        assertFalse(CoreExtraModule.VEHICULOS in CoreMenu.extraModulesFor(sinNavegacion))
        assertTrue(CoreExtraModule.HERRAMIENTAS in CoreMenu.extraModulesFor(sinNavegacion))
    }
}
