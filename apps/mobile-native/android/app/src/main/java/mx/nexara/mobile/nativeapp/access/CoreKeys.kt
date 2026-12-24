package mx.nexara.mobile.nativeapp.access

/**
 * Claves de módulo de NEXARA Core — espejo de `CORE_OLA1_MODULE_IDS`
 * (`apps/web/lib/core-surface.ts`). En el teléfono `mis-actividades` y `pizarra`
 * son una sola entrada, «Actividades».
 */
object CoreKeys {
    /** Actividades (`/erp/pizarra`) — la casa de Core. */
    const val ACTIVITIES = "activities"

    /** Actividades en la vista «Mis actividades» (`/erp/mis-actividades`). */
    const val MY_ACTIVITIES = "my-activities"

    /** Asistencias (`/erp/asistencias`). */
    const val ATTENDANCE = "attendance"

    const val CHAT = "chat"

    /** Mi perfil (`/erp/my-profile`). */
    const val MY_PROFILE = "my-profile"

    /** Clientes (`/erp/clientes`) — `erp-clients` en access-matrix y en `me/navigation`. */
    const val CLIENTS = "erp-clients"

    // ── «Más»: el resto de Core. Mismas claves que `me/navigation` (`moduleKeys`). ──

    /** Cotizaciones (`/erp/cotizaciones`). */
    const val COTIZACIONES = "erp-cotizaciones"

    /** Proyectos (`/erp/proyectos`). */
    const val PROYECTOS = "erp-proyectos"

    /** KPIs del equipo (`/erp/asistencias/indicadores`). */
    const val KPIS_EQUIPO = "kpis-equipo"

    /** Almacén (`/erp/almacen`). */
    const val ALMACEN = "erp-almacen"

    /** Reuniones y acuerdos (`/erp/reuniones`). Clave de `me/navigation` (navigation-module-map.ts). */
    const val REUNIONES = "reuniones"

    /** Usuarios y roles (`/erp/users`), solo consulta en el teléfono. Clave de `me/navigation` (navigation-module-map.ts). */
    const val USUARIOS = "users"

    /** Servicios (`/erp/servicios`): tickets de los clientes de servicio. Clave de `me/navigation`. */
    const val SERVICIOS = "erp-servicios"

    /** Operativo (`/erp/operativo`): tareas de la oficina, actividades comerciales y clientes finales. */
    const val OPERATIVO = "erp-operativo"

    /**
     * Ventas (`/erp/ventas`, 9.1 y 9.2): prospectos y embudo. Lo abre el puesto de ventas o «También vende»
     * (`ventas.vender`); la API lo suma a `me/navigation` (`reglasDeVentasPara`).
     */
    const val VENTAS = "erp-ventas"

    /** Documentos (`/erp/documentos`): cartas, oficios e informes con la portada de las cotizaciones. */
    const val DOCUMENTOS = "erp-documentos"

    /** Herramientas (`/erp/almacen/herramientas`). */
    const val HERRAMIENTAS = "erp-herramientas"

    /** Vehículos (`/erp/vehiculos`). */
    const val VEHICULOS = "erp-vehiculos"

    /** Gastos (`/erp/finance/expenses`). */
    const val GASTOS = "erp-gastos"

    /** Aprobaciones (`/erp/approvals`). */
    const val APROBACIONES = "erp-aprobaciones"

    /** Centro de control de Nexara Piloto (`/erp/control`). Solo la plataforma (super admin). */
    const val CONTROL = "erp-control"

    /** Pagos a empleados (`/erp/finance/employee-payments`). */
    const val PAGOS_EMPLEADOS = "erp-pagos-empleados"

    /**
     * Viáticos (`/erp/finance/viatics`).
     *
     * A diferencia de los otros módulos de «Más», la clave no es la del
     * `CORE_EXTRA_MODULES` del API —ahí no está—, sino la que `me/navigation`
     * ya emite para cualquier ruta que contenga `viatic`
     * (`navigation-module-map.ts`: `android: ['viatics', 'my-viatics']`).
     */
    const val VIATICOS = "viatics"

    /** La otra clave que manda `me/navigation` para lo mismo. */
    const val MIS_VIATICOS = "my-viatics"

    /**
     * Recibos de nómina (`/erp/recibos-nomina[/:id]`). Lo tiene todo el personal desde Perfil («Mis recibos de nómina»), no es un
     * módulo de «Más»: la clave solo sirve para que un aviso o una liga del chat abra el recibo.
     */
    const val RECIBOS_NOMINA = "recibos-nomina"

    /** Vacaciones y permisos (`/erp/ausencias`): todo el personal, desde Perfil y Horarios; tampoco es un módulo de «Más». */
    const val AUSENCIAS = "ausencias"

    /** Incidencias por decidir (`/erp/hr/incidencias`, dentro de Usuarios) y las propias (`/erp/mis-incidencias`, desde Perfil). */
    const val INCIDENCIAS_RH = "incidencias-rh"
    const val MIS_INCIDENCIAS = "mis-incidencias"

    /** Supervisión (`/erp/supervision`): el plan de mañana y el cierre del día. */
    const val SUPERVISION = "supervision"

    /** Facturación (`/erp/invoicing`): facturas, notas de crédito, pagos y complementos. */
    const val FACTURAS = "invoicing"
}
