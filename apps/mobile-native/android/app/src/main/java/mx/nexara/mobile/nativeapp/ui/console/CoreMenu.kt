package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.access.ClientSectors
import mx.nexara.mobile.nativeapp.access.CoreKeys
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.access.RoleKeys
import mx.nexara.mobile.nativeapp.data.SessionUser

/**
 * Menú de NEXARA Core — exactamente los módulos de `CORE_OLA1_MODULE_IDS`
 * (`apps/web/lib/core-surface.ts`), con `mis-actividades` y `pizarra` como una
 * sola entrada, «Actividades».
 *
 * Quién ve qué:
 *   1. Super admin → todo (bypass de url-matrix).
 *   2. `GET me/navigation` → `paths` (reglas de url-matrix del rol), con la
 *      coincidencia estricta de `checkUrlAccess`: `/erp` con doble comodín abre
 *      todo /erp, una regla sin comodín solo abre esa ruta exacta. La coincidencia
 *      laxa de la web (`base.startsWith(full)`) dejaba pasar todo con un `/erp` suelto.
 *   3. Sin navegación (sin conexión, sesión restaurada) → la misma tabla por rol.
 *   4. Clientes, además, exige sectores por correo (`client-sectors.ts`): el
 *      ingeniero tiene la ruta pero no el padrón, así que no lo ve.
 */
enum class CoreModule(
    val key: String,
    val label: String,
    /** Rutas web que abren el módulo; basta con una. */
    val webPaths: List<String>,
) {
    ACTIVIDADES(CoreKeys.ACTIVITIES, "Actividades", listOf("/erp/pizarra", "/erp/mis-actividades")),
    ASISTENCIAS(CoreKeys.ATTENDANCE, "Asistencias", listOf("/erp/asistencias")),
    CHAT(CoreKeys.CHAT, "Chat", listOf("/erp/chat")),
    CLIENTES(CoreKeys.CLIENTS, "Clientes", listOf("/erp/clientes")),
    MI_PERFIL(CoreKeys.MY_PROFILE, "Mi perfil", listOf("/erp/my-profile")),
}

/**
 * El resto de Core, en «Más». Todos tienen pantalla dentro de la app: los módulos que solo
 * mandaban a la web (Ejecutivo y Documentos) se quitaron el 05-10-2026 a pedido de Adam.
 * [webPath] queda para emparejar enlaces y reglas de `me/navigation`, no para abrir el navegador.
 *
 * [key] es la misma clave que manda `GET me/navigation` en `moduleKeys`
 * (`apps/api/src/me/navigation-module-map.ts`, `CORE_EXTRA_MODULES`).
 */
enum class CoreExtraModule(
    val key: String,
    val label: String,
    /** Página web del módulo (se abre en `https://app.nexara.com.mx`). */
    val webPath: String,
    val summary: String,
    /** Grupo del hub «Más», alineado con la web: Hoy / Recursos / Finanzas / Gobierno. */
    val group: Group,
    /**
     * Lo ve todo el personal, tenga o no su clave en `me/navigation`.
     *
     * Solo Viáticos. Los demás módulos de «Más» se conceden por rol, pero el
     * gasto de bolsillo lo hace cualquiera y lo autoriza la dirección: las
     * reglas del CEO son comodines de ruta (todo `/erp`, y `/api` en GET, con
     * doble asterisco) y no producen
     * la clave `viatics`, así que filtrar por navegación se lo escondería justo
     * a quien tiene que aprobar desde la calle. Quien no tenga el permiso ve el
     * mensaje del 403 del API, que es quien de verdad decide.
     */
    val paraTodoElPersonal: Boolean = false,
) {
    COTIZACIONES(CoreKeys.COTIZACIONES, "Cotizaciones", "/erp/cotizaciones", "Propuestas técnicas: folio, envío y seguimiento.", Group.HOY),
    SERVICIOS(CoreKeys.SERVICIOS, "Servicios", "/erp/servicios", "Tickets de los clientes de servicio: entrada, salida y fotos.", Group.HOY),
    OPERATIVO(CoreKeys.OPERATIVO, "Operativo", "/erp/operativo", "Tareas de la oficina, actividades comerciales y clientes finales.", Group.HOY),
    VENTAS(CoreKeys.VENTAS, "Ventas", "/erp/ventas", "Tus prospectos y lo que estás por cerrar.", Group.HOY),
    DOCUMENTOS(CoreKeys.DOCUMENTOS, "Documentos", "/erp/documentos", "Cartas, oficios e informes con la portada de NEXARA.", Group.HOY),
    PROYECTOS(CoreKeys.PROYECTOS, "Proyectos", "/erp/proyectos", "Fechas, cronograma, alcance, equipo, presupuesto y documentos.", Group.HOY),
    SUPERVISION(CoreKeys.SUPERVISION, "Supervisión", "/erp/supervision", "El plan de mañana y el cierre del día.", Group.HOY),
    KPIS_EQUIPO(CoreKeys.KPIS_EQUIPO, "Desempeño", "/erp/desempeno", "Contra lo planeado, por semana o mes.", Group.HOY),
    ALMACEN(CoreKeys.ALMACEN, "Almacén", "/erp/almacen", "Inventario, entradas y salidas, y reabastecimiento.", Group.RECURSOS),
    HERRAMIENTAS(CoreKeys.HERRAMIENTAS, "Herramientas", "/erp/almacen/herramientas", "Pide herramienta, revisa tu kit y tus préstamos.", Group.RECURSOS),
    VEHICULOS(CoreKeys.VEHICULOS, "Vehículos", "/erp/vehiculos", "Pide un vehículo; entrega y recepción con fotos.", Group.RECURSOS),
    REUNIONES(CoreKeys.REUNIONES, "Reuniones", "/erp/reuniones", "Tu agenda, las minutas, las llamadas y los acuerdos que siguen abiertos.", Group.RECURSOS),
    GASTOS(CoreKeys.GASTOS, "Gastos", "/erp/finance/expenses", "Captura y aprobación de gastos.", Group.FINANZAS),
    FACTURAS(CoreKeys.FACTURAS, "Facturación", "/erp/invoicing", "Factura, timbra, cobra y manda el PDF y el XML.", Group.FINANZAS),
    APROBACIONES(CoreKeys.APROBACIONES, "Aprobaciones", "/erp/approvals", "Esperan tu aprobación.", Group.HOY),
    PAGOS_EMPLEADOS(
        CoreKeys.PAGOS_EMPLEADOS,
        "Nómina",
        "/erp/finance/employee-payments",
        "Control semanal, sugerencia de nómina y pagos al personal (no CFDI).",
        Group.FINANZAS,
    ),
    VIATICOS(
        CoreKeys.VIATICOS,
        "Viáticos",
        "/erp/finance/viatics",
        "Lo que pides o apruebas, con la foto del ticket.",
        Group.FINANZAS,
        paraTodoElPersonal = true,
    ),

    /**
     * Centro de control de Nexara Piloto: lo que encontró, lo que hizo sola y lo que espera decisión.
     * Solo la plataforma (super admin): rige para todas las empresas. Ver [CoreMenu.extraModulesFor].
     */
    /** Usuarios y roles, solo consulta (Adam, 13-12-2026). Los mismos roles que la web: `ADMIN_PLUS`. */
    USUARIOS(CoreKeys.USUARIOS, "Usuarios", "/erp/users", "Quién tiene cuenta, su puesto y su último acceso.", Group.GOBIERNO),

    CONTROL(CoreKeys.CONTROL, "Centro de control", "/erp/control", "Lo que Nexara encontró, hizo sola y espera tu aprobación.", Group.GOBIERNO),
    ;

    /** URL completa en la web de Core. */
    val webUrl: String get() = CoreMenu.CORE_WEB_BASE + webPath

    /**
     * Claves con las que `me/navigation` puede nombrar este módulo. Casi
     * siempre una; Viáticos llega como `viatics` o como `my-viatics` según la
     * ruta que tenga el rol en url-matrix.
     */
    val claves: Set<String>
        get() = if (this == VIATICOS) setOf(CoreKeys.VIATICOS, CoreKeys.MIS_VIATICOS) else setOf(key)

    companion object {
        fun fromKey(key: String?): CoreExtraModule? =
            key?.trim()?.lowercase()?.let { k -> entries.firstOrNull { k in it.claves } }
    }

    /** Grupos del hub «Más», alineados con la web ERP. */
    enum class Group(val title: String) {
        HOY("Hoy"),
        RECURSOS("Recursos"),
        FINANZAS("Finanzas"),
        GOBIERNO("Gobierno"),
    }
}

object CoreMenu {

    /** Donde vive la web de Core; «Abrir en la web» arma sus enlaces aquí. */
    const val CORE_WEB_BASE = "https://app.nexara.com.mx"

    /**
     * Los de «Más» que todo el personal tiene: herramientas, vehículos y
     * viáticos (ver [CoreExtraModule.paraTodoElPersonal]). El organigrama no es
     * un módulo: está en el Perfil y, para dirección y RH, en Usuarios.
     */
    private val EVERYONE_EXTRAS = listOf(
        CoreExtraModule.HERRAMIENTAS,
        CoreExtraModule.VEHICULOS,
        CoreExtraModule.VIATICOS,
    )

    /**
     * Módulos de «Más» que el rol puede abrir, en el orden de [CoreExtraModule]:
     *   1. Super admin → todos.
     *   2. `GET me/navigation` → los de `moduleKeys` (la API ya los deriva de url-matrix:
     *      las reglas de cada página y el comodín de todo /erp que tiene dirección).
     *   3. Sin navegación (sin conexión, sesión restaurada) → los que tiene todo el personal.
     * Cuentas de cliente o sucursal nunca ven Core.
     */
    fun extraModulesFor(user: SessionUser?): List<CoreExtraModule> {
        if (user == null || user.isClient || user.isBranchUser) return emptyList()
        if (user.isSuperAdmin) return CoreExtraModule.entries.toList()
        val keys = user.navModuleKeys?.map { it.trim().lowercase() }?.filter { it.isNotEmpty() }?.toSet()
        // Lo que se le quitó a la persona gana sobre todo lo que su puesto enseña (Viáticos, Usuarios, Aprobaciones).
        val quitados = user.navQuitados.orEmpty().map { it.trim().lowercase() }.toSet()
        if (keys.isNullOrEmpty()) return EVERYONE_EXTRAS.filter { m -> m.claves.none { it in quitados } }
        return CoreExtraModule.entries.filter { modulo ->
            if (modulo.claves.any { it in quitados }) return@filter false
            // Centro de control: solo la plataforma, aunque la navegación lo nombrara.
            if (modulo == CoreExtraModule.CONTROL) return@filter false
            // Usuarios: los roles de la web (`ADMIN_PLUS` en access-matrix.ts: CEO, dirección administrativa y RH).
            // Va por rol porque el CEO solo trae comodines de panel; el 403 del API sigue mandando.
            if (modulo == CoreExtraModule.USUARIOS) return@filter canonicalRole(user) in VEN_USUARIOS
            // Pagos / prenómina: dirección o RH (Tere).
            if (modulo == CoreExtraModule.PAGOS_EMPLEADOS &&
                !PorRol.esDireccion(user) &&
                canonicalRole(user) != RoleKeys.RH
            ) return@filter false
            // Tere (rh) no hace salidas propias: sin Viáticos aunque sea «para todo el personal» (API 7adeb41), como en iPhone.
            if (modulo == CoreExtraModule.VIATICOS && canonicalRole(user) == RoleKeys.RH && !PorRol.esDireccion(user)) return@filter false
            modulo.paraTodoElPersonal || modulo.claves.any { it in keys } ||
                (modulo == CoreExtraModule.APROBACIONES && canonicalRole(user) in REVISAN_EVIDENCIAS)
        }
    }

    /** `ADMIN_PLUS` de la web: quién abre Usuarios. */
    private val VEN_USUARIOS = setOf(RoleKeys.CEO, RoleKeys.DIR_ADMIN, RoleKeys.RH)

    /** Revisan a su gente aunque `me/navigation` no les dé la bandeja de firmas. */
    private val REVISAN_EVIDENCIAS = setOf("arquitecto", "enc_soporte")

    fun canOpenExtra(user: SessionUser?, key: String): Boolean {
        val buscado = key.trim().lowercase()
        return extraModulesFor(user).any { buscado in it.claves }
    }

    /** Roles con todo Core en url-matrix (todo /erp o `CORE_OLA1_URL_RULES`). */
    private val FULL_CORE_ROLES = setOf(
        RoleKeys.SUPER_ADMIN, RoleKeys.CEO, RoleKeys.ARQUITECTO, RoleKeys.DIR_ADMIN,
        RoleKeys.DIR_OPERACIONES, RoleKeys.COORD_ADMIN, RoleKeys.RH,
        RoleKeys.ADMINISTRATIVO, RoleKeys.COORD_OPERACIONES, RoleKeys.ING_CAMPO, RoleKeys.ING_SOPORTE,
    )

    fun canonicalRole(user: SessionUser): String? = RoleKeys.canonicalRoleKey(
        roleKey = user.roleKey,
        orgRoleKey = user.orgRoleKey,
        roleDisplayName = user.role,
    )

    /** Módulos visibles, en el orden de la barra inferior. Nunca vacío con sesión. */
    fun modulesFor(user: SessionUser?): List<CoreModule> {
        if (user == null) return emptyList()
        val byRoute = CoreModule.entries.filter { module -> routeAllows(user, module) }
        return byRoute.filter { module ->
            when (module) {
                CoreModule.CLIENTES -> ClientSectors.canSeeModule(user.email)
                // Liz no checa ni supervisa asistencia (Adam, 18-12-2026), aunque su puesto abra la ruta. Tere sí la supervisa.
                CoreModule.ASISTENCIAS -> !PlatformAccounts.esLiz(user.email)
                else -> true
            }
        }
    }

    fun canOpen(user: SessionUser?, key: String): Boolean =
        modulesFor(user).any { it.key == key || (key == CoreKeys.MY_ACTIVITIES && it == CoreModule.ACTIVIDADES) }

    private fun routeAllows(user: SessionUser, module: CoreModule): Boolean {
        if (user.isSuperAdmin) return true
        // `me/navigation` siempre suma Mi perfil.
        if (module == CoreModule.MI_PERFIL) return true
        val rules = user.navPaths?.map { it.trim() }?.filter { it.isNotEmpty() && !it.startsWith("/api") }
        if (!rules.isNullOrEmpty()) {
            return module.webPaths.any { path -> rules.any { rule -> ruleMatches(rule, path) } }
        }
        val role = canonicalRole(user)
        return when {
            role in FULL_CORE_ROLES -> true
            else -> module == CoreModule.CHAT
        }
    }

    /** `checkUrlAccess` de url-matrix: doble comodín → prefijo, sin comodín → igualdad exacta. */
    internal fun ruleMatches(rule: String, path: String): Boolean {
        val clean = rule.trimEnd('/')
        if (clean.isEmpty() || clean == "/**") return true
        return when {
            clean.endsWith("/**") -> {
                val base = clean.removeSuffix("/**")
                path == base || path.startsWith("$base/")
            }
            clean.endsWith("/*") -> {
                val base = clean.removeSuffix("/*")
                path.startsWith("$base/") && !path.removePrefix("$base/").contains('/')
            }
            else -> path == clean
        }
    }
}
