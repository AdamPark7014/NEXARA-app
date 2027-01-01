package mx.nexara.mobile.nativeapp.ui.console

import mx.nexara.mobile.nativeapp.access.OrgEmails
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.access.RoleKeys
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.more.ObraRules

/**
 * Quién es quién en la app: dirección, quien administra (Iván) y el personal.
 *
 * Adam (04-11-2026): «al CEO le aparece para escanear una herramienta y ya eso que él debería ver todo
 * lo relacionado a lo administrativo [...] el que debe dar de alta es Iván [...] y la gente debe poder
 * solamente solicitar préstamos».
 *
 * Esto solo decide qué se enseña. Quien manda es el servidor: su 403 se enseña tal cual. Sin Android:
 * se prueba en la JVM (`PorRolTest`). Espejo: `CoreOrg.esDireccion` en iOS.
 */
object PorRol {
    private const val TOOLS_MANAGE = "tools.manage"
    private const val TOOLS_INVENTORY = "tools.inventory"
    private const val STOCK_MANAGE = "stock.manage"
    private const val VEHICLES_CREATE = "vehicles.create"

    fun esDireccion(user: SessionUser?): Boolean {
        if (user == null) return false
        return user.isSuperAdmin ||
            PlatformAccounts.esDireccion(user.email, user.roleKey) ||
            RoleKeys.canonicalRoleKey(user.roleKey, user.orgRoleKey, user.role) == RoleKeys.CEO
    }

    private fun tiene(user: SessionUser?, permiso: String): Boolean =
        user?.permissions.orEmpty().any { it.trim().equals(permiso, ignoreCase = true) }

    /**
     * Nivel alto: Christian, Getzemani y Adam. Además de dar de alta con el escáner, son los únicos que borran
     * para siempre un artículo o una herramienta (Adam, 20-12-2026). Iván solo registra entradas y salidas.
     */
    fun puedeBorrarDefinitivo(user: SessionUser?): Boolean =
        user != null && PlatformAccounts.puedeBorrarDefinitivo(user.email)

    /** Iván y el nivel alto: aprueban préstamos, entregan, reciben y dan de alta herramientas. */
    fun administraHerramientas(user: SessionUser?): Boolean =
        puedeBorrarDefinitivo(user) || (!esDireccion(user) && tiene(user, TOOLS_MANAGE))

    /** Los mandos: ven el inventario y los préstamos de todos, sin aprobar ni entregar. También piden lo suyo. */
    fun consultaHerramientas(user: SessionUser?): Boolean =
        !esDireccion(user) && !administraHerramientas(user) && tiene(user, TOOLS_INVENTORY)

    /** Iván y el nivel alto: escanean, dan de alta artículos y registran entradas y salidas. */
    fun operaAlmacen(user: SessionUser?): Boolean =
        puedeBorrarDefinitivo(user) || (!esDireccion(user) && tiene(user, STOCK_MANAGE))

    /** Crea órdenes de compra y da de alta proveedores: lo mismo que pide `POST procurement/purchase-orders`. */
    fun creaOrdenesDeCompra(user: SessionUser?): Boolean =
        user != null && (user.isSuperAdmin || tiene(user, "procurement.manage"))

    /** Elige al proveedor de una comparación, lo que crea la orden: lo mismo que pide `POST procurement/rfq/:id/award`. */
    fun apruebaCompras(user: SessionUser?): Boolean =
        user != null && (user.isSuperAdmin || tiene(user, "procurement.approve"))

    /** Da de alta y corrige artículos: lo mismo que pide `POST catalog/products`. */
    fun corrigeArticulos(user: SessionUser?): Boolean =
        user != null && (user.isSuperAdmin || tiene(user, "catalog.manage"))

    /** Da de alta y corrige almacenes: lo mismo que pide `POST warehouse`. */
    fun administraAlmacenes(user: SessionUser?): Boolean =
        user != null && (user.isSuperAdmin || tiene(user, "warehouse.manage"))

    /** «Obra» en Proyectos: tiempos de obra. */
    fun veTiemposDeObra(user: SessionUser?): Boolean =
        user != null && ObraRules.laVe(esDireccion(user), rol(user))

    /** Dirección que solo consulta (el rol CEO de prueba, Claudia): el nivel alto ya opera. */
    fun direccionQueConsulta(user: SessionUser?): Boolean = esDireccion(user) && !puedeBorrarDefinitivo(user)

    /**
     * Quien da de alta unidades, como en la web: la gestora de vehículos (Lizeth) y dirección. El servidor decide a quién le
     * llega el permiso; Iván y los mandos de operaciones solo corrigen las que ya están.
     */
    fun daDeAltaUnidades(user: SessionUser?): Boolean =
        user != null && (user.isSuperAdmin || tiene(user, VEHICLES_CREATE))

    private val FACTURAN = setOf(RoleKeys.SUPER_ADMIN, RoleKeys.CEO, RoleKeys.DIR_ADMIN, RoleKeys.CONTABILIDAD, RoleKeys.ADMINISTRATIVO)

    private fun rol(user: SessionUser): String? = RoleKeys.canonicalRoleKey(user.roleKey, user.orgRoleKey, user.role)

    private val SOLO_SUS_TAREAS = setOf(RoleKeys.COORD_ADMIN, RoleKeys.ADMINISTRATIVO, RoleKeys.COORD_VENTAS, RoleKeys.VENDEDOR)

    /** Lizeth, ventas y finanzas agregan tareas solo para sí mismas (Adam, 28-12-2026). Lo exige la API: `soloSusTareas`. */
    fun soloSusTareas(user: SessionUser?): Boolean =
        user != null && !user.isSuperAdmin && !PlatformAccounts.isCeoEquivalentEmail(user.email) && rol(user) in SOLO_SUS_TAREAS

    private val SOLO_ABRE_SUS_ACTIVIDADES = setOf(RoleKeys.COORD_ADMIN, RoleKeys.COORD_VENTAS, RoleKeys.VENDEDOR, RoleKeys.CONTABILIDAD)

    /** Ven viáticos, gastos o herramientas de otros, pero no su actividad (`ROLES_SOLO_ACTIVIDAD_PROPIA` de la API). */
    fun soloAbreSusActividades(user: SessionUser?): Boolean =
        user != null && !user.isSuperAdmin && !PlatformAccounts.isCeoEquivalentEmail(user.email) && rol(user) in SOLO_ABRE_SUS_ACTIVIDADES

    /** Quien atiende los viáticos y los vehículos de los demás (coordinación administrativa). */
    fun gestionaViaticosYVehiculos(user: SessionUser?): Boolean = user != null && rol(user) == RoleKeys.COORD_ADMIN

    /** A qué viene cada quien, para ordenar sus accesos rápidos. La contadora se reconoce por su cuenta: su rol es el mismo de ventas. */
    fun puestoDeAccesos(user: SessionUser?): InicioV2Rules.Puesto = when {
        user == null || user.isSuperAdmin -> InicioV2Rules.Puesto.POR_MODULOS
        gestionaViaticosYVehiculos(user) -> InicioV2Rules.Puesto.GESTORA
        rol(user) == RoleKeys.CONTABILIDAD || OrgEmails.norm(user.email) == OrgEmails.PAULINA -> InicioV2Rules.Puesto.CONTADORA
        rol(user) == RoleKeys.ARQUITECTO -> InicioV2Rules.Puesto.OBRA
        // «enc_soporte» no está en el catálogo de roles de la app: se lee tal como llega.
        rol(user) == RoleKeys.ING_SOPORTE || user.roleKey?.trim().equals("enc_soporte", ignoreCase = true) -> InicioV2Rules.Puesto.SOPORTE
        rol(user) in setOf(RoleKeys.LIDER_DISENO, RoleKeys.DISENADOR) -> InicioV2Rules.Puesto.DISENO
        // Iván: técnico instalador que además lleva el almacén.
        rol(user) == RoleKeys.ING_CAMPO && tiene(user, STOCK_MANAGE) -> InicioV2Rules.Puesto.ALMACEN
        rol(user) == RoleKeys.RH -> InicioV2Rules.Puesto.RH
        else -> InicioV2Rules.Puesto.POR_MODULOS
    }

    /** Emite y cobra facturas: los mismos puestos que la web (Adam, 24-12-2026: todo administrativo; Tere y Liz no). */
    fun puedeFacturar(user: SessionUser?): Boolean = user != null && (user.isSuperAdmin || rol(user) in FACTURAN)

    /** Crear las series que falten con el proveedor: dirección y contabilidad. */
    fun puedeCrearSeriesDeFactura(user: SessionUser?): Boolean =
        user != null && puedeFacturar(user) && (user.isSuperAdmin || rol(user) != RoleKeys.ADMINISTRATIVO)

    /** Lo que dice cada renglón de «Más»: lo que esa persona hace ahí, no lo que hacen otros. */
    fun resumen(modulo: CoreExtraModule, user: SessionUser?): String {
        if (user == null) return modulo.summary
        val direccion = esDireccion(user)
        return when (modulo) {
            CoreExtraModule.COTIZACIONES ->
                if (direccion) "Revisa propuestas, apruébalas y abre su PDF."
                else "Propuestas: folio, PDF y marcar como enviada."
            CoreExtraModule.ALMACEN -> when {
                operaAlmacen(user) -> "Escanea, da de alta y registra entradas y salidas."
                direccion -> "Existencias, bajo mínimo y quién movió qué."
                else -> "Consulta qué hay y qué está por acabarse."
            }
            CoreExtraModule.HERRAMIENTAS -> when {
                administraHerramientas(user) -> "Aprueba préstamos, entrega, recibe y da de alta."
                direccion -> "Préstamos de toda la empresa e inventario."
                consultaHerramientas(user) -> "Quién trae cada herramienta, pide préstamo y revisa tu kit."
                else -> "Pide préstamo, revisa tu kit y reporta daños."
            }
            CoreExtraModule.VEHICULOS -> when {
                direccion -> "Tu flotilla, lo que cuesta y solicitudes por aprobar."
                daDeAltaUnidades(user) -> "Saca, regresa, carga gasolina y da de alta unidades."
                else -> "Saca un vehículo libre, regrésalo y carga gasolina."
            }
            CoreExtraModule.GASTOS ->
                if (direccion) "Lo que falta aprobar y lo que falta pagar." else modulo.summary
            CoreExtraModule.VIATICOS ->
                if (direccion) "Aprueba y asigna viáticos, con la foto del ticket."
                else "Pide y comprueba tus viáticos, con la foto del ticket."
            CoreExtraModule.PAGOS_EMPLEADOS -> "Registra pagos al personal y márcalos pagados."
            CoreExtraModule.PROYECTOS, CoreExtraModule.KPIS_EQUIPO, CoreExtraModule.APROBACIONES, CoreExtraModule.CONTROL, CoreExtraModule.REUNIONES, CoreExtraModule.USUARIOS, CoreExtraModule.SERVICIOS, CoreExtraModule.OPERATIVO, CoreExtraModule.VENTAS, CoreExtraModule.DOCUMENTOS, CoreExtraModule.SUPERVISION, CoreExtraModule.FACTURAS -> modulo.summary
        }
    }
}
