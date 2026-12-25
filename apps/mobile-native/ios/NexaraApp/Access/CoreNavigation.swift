import Foundation

/// Módulos de NEXARA Core — espejo de `CORE_OLA1_MODULE_IDS`
/// (`apps/web/lib/core-surface.ts`). «Mis actividades» y «Pizarra» son una
/// sola entrada: Actividades, la casa de todos (`/erp/pizarra`).
enum CoreModule: String, CaseIterable, Identifiable, Hashable {
    case actividades, asistencias, chat, clientes, perfil

    var id: String { rawValue }

    var title: String {
        switch self {
        case .actividades: return "Actividades"
        case .asistencias: return "Asistencias"
        case .chat: return "Chat"
        case .clientes: return "Clientes"
        case .perfil: return "Mi perfil"
        }
    }

    var systemImage: String {
        switch self {
        case .actividades: return "checklist"
        case .asistencias: return "calendar.badge.clock"
        case .chat: return "bubble.left.and.bubble.right"
        case .clientes: return "person.2"
        case .perfil: return "person.crop.circle"
        }
    }

    /// Claves de `GET me/navigation` (`moduleKeys` / `webModuleIds`) de este módulo.
    var navigationKeys: Set<String> {
        switch self {
        case .actividades: return ["pizarra", "mis-actividades"]
        case .asistencias: return ["asistencias", "attendance"]
        case .chat: return ["chat"]
        case .clientes: return ["erp-clients"]
        case .perfil: return ["my-profile"]
        }
    }

    /// Páginas web del módulo: se comparan con las rutas permitidas (`navPaths`), igual que
    /// `CoreModule.webPaths` de Android.
    var webPaths: [String] {
        switch self {
        case .actividades: return ["/erp/pizarra", "/erp/mis-actividades"]
        case .asistencias: return ["/erp/asistencias"]
        case .chat: return ["/erp/chat"]
        case .clientes: return ["/erp/clientes"]
        case .perfil: return ["/erp/my-profile"]
        }
    }
}

/// Módulos de Core que no son pestaña: viven en el hub «Más» del shell.
/// `rawValue` = clave de `GET me/navigation` (`moduleKeys` / `webModuleIds`),
/// las mismas que la web registra en `apps/web/lib/core-surface.ts`. Mismo
/// orden, textos y grupos que el hub «Más» de Android.
///
/// Ejecutivo (`executive`) ya no está: solo mandaba a la web. Documentos (`erp-documentos`) volvió el 18-12-2026
/// con pantalla propia (reestructura 12.3).
enum CoreExtraModule: String, CaseIterable, Identifiable, Hashable {
    case cotizaciones = "erp-cotizaciones"
    case proyectos = "erp-proyectos"
    /// Servicios (`/erp/servicios`, reestructura 14-12): tickets de los clientes de servicio para quien va al sitio.
    case servicios = "erp-servicios"
    /// Operativo (`/erp/operativo`, reestructura 14-12): tareas de la oficina, comercial y clientes finales.
    case operativo = "erp-operativo"
    case kpisEquipo = "kpis-equipo"
    case almacen = "erp-almacen"
    case herramientas = "erp-herramientas"
    case vehiculos = "erp-vehiculos"
    /// Reuniones (`/erp/reuniones`): clave `reuniones` de `navigation-module-map.ts`.
    case reuniones = "reuniones"
    case gastos = "erp-gastos"
    case aprobaciones = "erp-aprobaciones"
    case pagosEmpleados = "erp-pagos-empleados"
    /// Viáticos. La clave NO sale de `CORE_EXTRA_MODULES` —ahí no está—, sino de
    /// la que `me/navigation` ya emite para cualquier ruta que contenga
    /// `viatic` (`navigation-module-map.ts`: `viatics`, `my-viatics`).
    case viaticos = "viatics"
    /// Facturación (`/erp/invoicing`): administración, contabilidad y dirección (Adam, 24-12-2026).
    case facturas = "invoicing"
    /// Usuarios y roles (`/erp/users`), solo consulta (Adam, 13-12-2026). Los mismos roles que la web (`ADMIN_PLUS`).
    case usuarios = "users"
    /// Centro de control de Nexara Piloto. Solo la plataforma (super admin): rige para todas las empresas.
    case control = "erp-control"
    /// Documentos (`/erp/documentos`, reestructura 12.3): cartas, oficios, informes y constancias con su PDF.
    case documentos = "erp-documentos"
    /// Ventas (`/erp/ventas`, 9.1 y 9.2): prospectos y embudo. La API lo suma al menú de quien vende.
    case ventas = "erp-ventas"
    /// Supervisión (`/erp/supervision`): el plan de mañana y el cierre del día.
    case supervision

    var id: String { rawValue }

    var title: String {
        switch self {
        case .cotizaciones: return "Cotizaciones"
        case .proyectos: return "Proyectos"
        case .servicios: return "Servicios"
        case .operativo: return "Operativo"
        case .kpisEquipo: return "Desempeño"
        case .almacen: return "Almacén"
        case .herramientas: return "Herramientas"
        case .vehiculos: return "Vehículos"
        case .reuniones: return "Reuniones"
        case .gastos: return "Gastos"
        case .aprobaciones: return "Aprobaciones"
        case .pagosEmpleados: return "Nómina"
        case .viaticos: return "Viáticos"
        case .facturas: return "Facturación"
        case .usuarios: return "Usuarios"
        case .control: return "Centro de control"
        case .documentos: return "Documentos"
        case .ventas: return "Ventas"
        case .supervision: return "Supervisión"
        }
    }

    /// SF Symbol equivalente al icono relleno de Android (`CoreExtraModule.icon()`
    /// en `MoreHubScreen.kt`).
    var systemImage: String {
        switch self {
        case .cotizaciones: return "doc.text.fill"                     // RequestQuote
        case .proyectos: return "folder.fill"                          // Folder
        case .servicios: return "headset"                              // SupportAgent
        case .operativo: return "checklist"                            // TaskAlt
        case .kpisEquipo: return "chart.line.uptrend.xyaxis"           // Insights
        case .almacen: return "archivebox.fill"                        // Inventory2
        case .herramientas: return "wrench.and.screwdriver.fill"       // Build
        case .vehiculos: return "car.fill"                             // DirectionsCar
        case .reuniones: return "person.3.fill"                        // Groups
        case .gastos: return "doc.plaintext.fill"                      // ReceiptLong
        case .aprobaciones: return "list.bullet.clipboard.fill"        // FactCheck
        case .pagosEmpleados: return "wallet.pass.fill"                // AccountBalanceWallet
        case .viaticos: return "banknote.fill"                         // Payments
        case .facturas: return "doc.plaintext"                         // Receipt
        case .usuarios: return "person.crop.circle.badge.checkmark"    // ManageAccounts
        case .control: return "slider.horizontal.3"                    // Tune
        case .documentos: return "doc.richtext.fill"                   // Description
        case .ventas: return "target"                                  // TrendingUp
        case .supervision: return "calendar.badge.checkmark"           // EventAvailable
        }
    }

    /// Ruta del módulo en la web de Core (la misma que reconocen los enlaces).
    var webPath: String {
        switch self {
        case .cotizaciones: return "/erp/cotizaciones"
        case .proyectos: return "/erp/proyectos"
        case .servicios: return "/erp/servicios"
        case .operativo: return "/erp/operativo"
        case .kpisEquipo: return "/erp/desempeno"
        case .almacen: return "/erp/almacen"
        case .herramientas: return "/erp/almacen/herramientas"
        case .vehiculos: return "/erp/vehiculos"
        case .reuniones: return "/erp/reuniones"
        case .gastos: return "/erp/finance/expenses"
        case .aprobaciones: return "/erp/approvals"
        case .pagosEmpleados: return "/erp/finance/employee-payments"
        case .viaticos: return "/erp/finance/viatics"
        case .facturas: return "/erp/invoicing"
        case .usuarios: return "/erp/users"
        case .control: return "/erp/control"
        case .documentos: return "/erp/documentos"
        case .ventas: return "/erp/ventas"
        case .supervision: return "/erp/supervision"
        }
    }

    /// Una línea para la lista del hub «Más» (mismos textos que `CoreMenu.kt`).
    var summary: String {
        switch self {
        case .cotizaciones: return "Propuestas técnicas: folio, envío y seguimiento."
        case .proyectos: return "Fechas, cronograma, alcance, equipo, presupuesto y documentos."
        case .servicios: return "Tickets de los clientes de servicio: entrada, salida y fotos."
        case .operativo: return "Tareas de la oficina, actividades comerciales y clientes finales."
        case .kpisEquipo: return "Ranking del equipo contra lo planeado."
        case .almacen: return "Inventario, entradas y salidas, y reabastecimiento."
        case .herramientas: return "Pide herramienta, revisa tu kit y tus préstamos."
        case .vehiculos: return "Pide un vehículo; entrega y recepción con fotos."
        case .reuniones: return "Tu agenda, las minutas, las llamadas y los acuerdos que siguen abiertos."
        case .gastos: return "Captura y autorización de gastos."
        case .aprobaciones: return "Flujo de aprobaciones jerárquicas."
        case .pagosEmpleados: return "Control semanal, sugerencia de nómina y pagos al personal (no CFDI)."
        case .viaticos: return "Lo que pides o autorizas, con la foto del ticket."
        case .facturas: return "Factura, timbra, cobra y manda el PDF y el XML."
        case .usuarios: return "Quién tiene cuenta, su puesto y su último acceso."
        case .control: return "Lo que Nexara encontró, hizo sola y espera tu decisión."
        case .documentos: return "Cartas, oficios, informes y constancias con su PDF."
        case .ventas: return "Tus prospectos y lo que estás por cerrar."
        case .supervision: return "El plan de mañana y el cierre del día."
        }
    }

    /// Lo mismo, dicho según lo que esa persona hace en el módulo: a dirección, Herramientas
    /// no le dice «Solicita herramienta». Lo que no cambia con el rol usa `summary`.
    func resumen(para rol: RolDelMenu) -> String {
        switch self {
        case .herramientas:
            switch rol {
            case .direccion: return "Préstamos de toda la empresa e inventario, con quién trae cada pieza."
            case .administra: return "Aprueba préstamos, entrega y recibe, y da de alta herramientas."
            case .personal: return "Pide herramienta prestada, revisa tu kit y reporta daños."
            }
        case .almacen:
            switch rol {
            case .direccion: return "Existencias, lo que está bajo mínimo y quién movió qué."
            case .administra: return "Escanea, da de alta y registra entradas y salidas."
            case .personal: return "Consulta qué hay en existencia y en qué almacén."
            }
        case .vehiculos:
            switch rol {
            case .direccion: return "Tu flotilla: quién trae cada unidad, lo que cuesta y qué falta aprobar."
            case .administra: return "Saca y regresa unidades con fotos, y da de alta las nuevas."
            case .personal: return "Saca un vehículo libre, regrésalo y carga gasolina."
            }
        case .gastos:
            return rol == .direccion ? "Lo que falta autorizar o pagar, con su comprobante." : summary
        case .cotizaciones:
            return rol == .direccion
                ? "Propuestas del equipo: en qué van, su PDF y aprobarlas."
                : "Propuestas técnicas: su PDF, marcarlas como enviadas y seguimiento."
        case .pagosEmpleados:
            return "Registra pagos al personal y márcalos como pagados."
        case .viaticos:
            return rol == .direccion ? "Autoriza y asigna viáticos, con la foto de cada ticket." : summary
        case .proyectos, .kpisEquipo, .aprobaciones, .control, .reuniones, .usuarios, .servicios, .operativo, .documentos,
             .ventas, .supervision, .facturas:
            return summary
        }
    }

    /// Claves con las que `me/navigation` puede nombrar el módulo. Casi siempre
    /// una; Viáticos llega como `viatics` o como `my-viatics` según la ruta que
    /// tenga el rol en url-matrix.
    var claves: Set<String> {
        switch self {
        case .viaticos: return ["viatics", "my-viatics"]
        default: return [rawValue]
        }
    }

    /// Lo ve todo el personal, tenga o no su clave en `me/navigation`.
    ///
    /// Solo Viáticos. Los demás módulos de «Más» se conceden por rol, pero el
    /// gasto de bolsillo lo hace cualquiera y lo autoriza la dirección: las
    /// reglas del CEO son comodines de panel y no producen la clave `viatics`,
    /// así que filtrar por navegación se lo escondería justo a quien tiene que
    /// aprobar desde la calle. Quien no tenga el permiso ve el mensaje del 403
    /// del API, que es quien de verdad decide.
    var paraTodoElPersonal: Bool { self == .viaticos }

    enum Group: String {
        case hoy = "Hoy"
        case recursos = "Recursos"
        case finanzas = "Finanzas"
        /// Sin módulos desde que salió Documentos; se conserva por paridad con Android.
        case gobierno = "Gobierno"
    }

    var group: Group {
        switch self {
        case .cotizaciones, .proyectos, .servicios, .operativo, .ventas, .kpisEquipo, .aprobaciones, .supervision: return .hoy
        case .almacen, .herramientas, .vehiculos, .reuniones: return .recursos
        case .gastos, .pagosEmpleados, .viaticos, .facturas: return .finanzas
        case .control, .usuarios, .documentos: return .gobierno
        }
    }
}

/// Cómo se le habla a cada quien en el menú «Más»: dirección consulta y autoriza, quien
/// administra da de alta y entrega, y el personal pide y usa.
enum RolDelMenu: Hashable {
    case direccion, administra, personal

    static func de(_ user: SessionUser?) -> RolDelMenu {
        // Nivel alto: opera Almacén y Herramientas (Adam, 20-12-2026).
        if CoreOrg.puedeBorrarDefinitivo(user?.email) { return .administra }
        return de(
            esDireccion: CoreOrg.esDireccion(email: user?.email, roleKey: user?.roleKey),
            permisos: user?.permissions ?? []
        )
    }

    static func de(esDireccion: Bool, permisos: [String]) -> RolDelMenu {
        if esDireccion { return .direccion }
        let administra = permisos.contains("tools.manage") || permisos.contains("stock.manage")
        return administra ? .administra : .personal
    }
}

/// Qué ve cada quien en la app: solo ERP (Core) para el personal y el portal
/// externo para cuentas de cliente o sucursal.
enum CoreNavigation {
    /// Módulos del hub «Más». Salen de `GET me/navigation` (`navModules`), con
    /// las mismas claves que la web registra en `core-surface.ts`:
    /// - cliente / sucursal o sin sesión: ninguno;
    /// - super admin: todos;
    /// - con navegación: los que ésta concede;
    /// - sin navegación todavía (primer arranque u offline): Herramientas,
    ///   Vehículos y Viáticos, los tres que tiene todo el personal. (El
    ///   organigrama no es un módulo: está en el Perfil y en Usuarios.)
    ///
    /// Pagos a empleados: dirección o RH (Tere / prenómina).
    static func extraModules(for user: SessionUser?) -> [CoreExtraModule] {
        guard let user, !isExternal(user) else { return [] }
        let esDireccion = CoreOrg.esDireccion(email: user.email, roleKey: user.roleKey) || user.isSuperAdmin
        let esRh = (user.roleKey ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "rh"
        // Modo demostración: solo los módulos con pantalla propia y datos de muestra.
        // Los demás todavía no tienen pantalla y harían parecer la app incompleta.
        if DemoMode.isActive {
            return CoreExtraModule.allCases.filter {
                CoreExtraDestination.tienePantallaNativa($0) && permitePorRol($0, esDireccion: esDireccion, esRh: esRh)
                    && ($0 != .usuarios || esDireccion || venUsuarios(user))
            }
        }
        if user.isSuperAdmin { return CoreExtraModule.allCases }
        let nav = Set((user.navModules ?? []).map { $0.lowercased() })
        // Lo que se le quitó a la persona gana sobre todo lo que su puesto enseña (Viáticos, Usuarios, Aprobaciones).
        let quitados = Set((user.navQuitados ?? []).map { $0.lowercased() })
        guard !nav.isEmpty else { return [.herramientas, .vehiculos, .viaticos].filter { $0.claves.isDisjoint(with: quitados) } }
        return CoreExtraModule.allCases.filter { modulo in
            if !modulo.claves.isDisjoint(with: quitados) { return false }
            // Usuarios va por rol, como en la web (`ADMIN_PLUS`): el CEO solo trae comodines de panel. El 403 del API manda.
            if modulo == .usuarios { return venUsuarios(user) }
            let concedido = modulo.paraTodoElPersonal || !modulo.claves.isDisjoint(with: nav)
                || (modulo == .aprobaciones && revisanEvidencias.contains((user.roleKey ?? "").lowercased()))
            return concedido && permitePorRol(modulo, esDireccion: esDireccion, esRh: esRh)
        }
    }

    /// Lo que el rol le quita aunque la navegación se lo conceda. Pagos: dirección o RH.
    /// El Centro de control nunca pasa por aquí para la plataforma (super admin ve todo antes); a los demás,
    /// y al modo demostración, nunca se les enseña.
    static func permitePorRol(_ modulo: CoreExtraModule, esDireccion: Bool, esRh: Bool = false) -> Bool {
        if modulo == .control { return false }
        // Tere (rh) no hace salidas propias: sin Viáticos aunque sea «para todo el personal» (API 7adeb41).
        if modulo == .viaticos, esRh, !esDireccion { return false }
        return modulo != .pagosEmpleados || esDireccion || esRh
    }

    /// `ADMIN_PLUS` de la web (`access-matrix.ts`): CEO, dirección administrativa y RH abren Usuarios.
    static func venUsuarios(_ user: SessionUser) -> Bool {
        let rol = RolePanelMatrix.canonicalRoleKey(roleKey: user.roleKey, orgRoleKey: user.orgRoleKey, roleDisplayName: user.role)
        return [RolePanelMatrix.ceo, RolePanelMatrix.dirAdmin, RolePanelMatrix.rh].contains(rol ?? "")
    }

    /// Revisan a su gente aunque `me/navigation` no les dé la bandeja de firmas.
    private static let revisanEvidencias: Set<String> = ["arquitecto", "enc_soporte"]

    /// El módulo de «Más» que nombra esta clave de `me/navigation`.
    static func extraModule(forKey key: String) -> CoreExtraModule? {
        let buscada = key.trimmingCharacters(in: .whitespaces).lowercased()
        return CoreExtraModule.allCases.first { $0.claves.contains(buscada) }
    }

    /// ¿Puede abrir este módulo de «Más»? Espejo de `CoreMenu.canOpenExtra` en Android
    /// (p. ej. el escáner de Herramientas solo busca artículos si abre Almacén).
    static func canOpenExtra(_ user: SessionUser?, _ module: CoreExtraModule) -> Bool {
        extraModules(for: user).contains(module)
    }

    /// Cliente / sucursal: solo el portal de tickets, nunca Core.
    static func isExternal(_ user: SessionUser?) -> Bool {
        guard let user else { return false }
        if user.isClient || user.isBranchUser { return true }
        let canonical = RolePanelMatrix.canonicalRoleKey(
            roleKey: user.roleKey,
            orgRoleKey: user.orgRoleKey,
            roleDisplayName: user.role
        )
        return RolePanelMatrix.isExternalRole(canonical)
    }

    /// Menú del shell = Core ∩ `GET me/navigation`. Clientes ya no sale en el menú de nadie (reestructura 2.1, 16-12,
    /// como `shouldShowModuleInSidebar` de la web): los clientes viven en Servicios y en Operativo. Sus pantallas siguen
    /// abriendo por liga (avisos y ligas viejas).
    /// Actividades y Mi perfil nunca faltan; sin respuesta de navegación se
    /// usan los módulos de Core que la web da a todo el personal.
    static func modules(for user: SessionUser?) -> [CoreModule] {
        guard let user, !isExternal(user) else { return [] }
        // Con rutas de `me/navigation` manda la ruta, como en Android: a dirección (CEO,
        // dir_admin) le llegan comodines (`/erp/**`) y sus `moduleKeys` no traen `chat` ni
        // `asistencias`, así que filtrar por claves le escondía Chat y Asistencia.
        if user.isSuperAdmin {
            return CoreModule.allCases.filter { $0 != .clientes }
        }
        // Liz no checa ni supervisa asistencia (Adam, 18-12-2026), aunque su puesto abra la ruta. Tere sí la supervisa.
        let esLiz = CoreOrg.esLiz(email: user.email)
        if let paths = user.navPaths, !paths.isEmpty {
            return CoreModule.allCases.filter { module in
                switch module {
                case .actividades, .perfil:
                    return true
                case .clientes:
                    return false
                case .asistencias where esLiz:
                    return false
                case .asistencias, .chat:
                    return routeAllows(paths, module)
                }
            }
        }
        let nav = Set((user.navModules ?? []).map { $0.lowercased() })
        let navHasCore = CoreModule.allCases.contains { !$0.navigationKeys.isDisjoint(with: nav) }
        func allowedByNavigation(_ module: CoreModule) -> Bool {
            !navHasCore || !module.navigationKeys.isDisjoint(with: nav)
        }
        return CoreModule.allCases.filter { module in
            switch module {
            case .actividades, .perfil:
                return true
            case .clientes:
                return false
            case .asistencias where esLiz:
                return false
            case .asistencias, .chat:
                return allowedByNavigation(module)
            }
        }
    }

    /// ¿Alguna ruta permitida abre una página del módulo?
    static func routeAllows(_ paths: [String], _ module: CoreModule) -> Bool {
        module.webPaths.contains { path in paths.contains { ruleMatches($0, path) } }
    }

    /// `checkUrlAccess` de url-matrix (espejo de `CoreMenu.ruleMatches` en Android):
    /// `/**` = prefijo, `/*` = un solo nivel, sin comodín = igualdad exacta.
    static func ruleMatches(_ rule: String, _ path: String) -> Bool {
        var clean = rule.trimmingCharacters(in: .whitespaces)
        while clean.count > 1 && clean.hasSuffix("/") { clean.removeLast() }
        if clean.isEmpty || clean == "/**" { return true }
        if clean.hasSuffix("/**") {
            let base = String(clean.dropLast(3))
            return path == base || path.hasPrefix(base + "/")
        }
        if clean.hasSuffix("/*") {
            let base = String(clean.dropLast(2))
            guard path.hasPrefix(base + "/") else { return false }
            return !path.dropFirst(base.count + 1).contains("/")
        }
        return path == clean
    }
}
