import Foundation
import SwiftUI

/// Modo demostración: la app entera funciona SIN cuenta y SIN red, con datos ficticios.
///
/// Por qué existe: Apple no puede iniciar sesión con la cuenta de revisión (o no debe
/// depender de ella) y su guía 2.1 acepta expresamente un «modo demostración». Todo lo
/// que se ve aquí —personas, clientes, actividades, chat, viáticos— es inventado y vive
/// solo en memoria. No toca el llavero, no abre el socket, no pide permisos de avisos ni
/// de ubicación y no manda una sola petición al API.
///
/// Se activa de dos formas:
///  - botón «Explorar NEXARA con datos de muestra» del login (`DemoMode.activate()`);
///  - al arrancar con `-NEXARA_DEMO 1` (argumento de lanzamiento) o con la variable de
///    entorno `NEXARA_DEMO=1`: la app salta directo a la sesión demo y marca la
///    bienvenida como vista (para UITests y capturas de tienda).
///
/// Se sale con `DemoMode.exit()` (o con «Cerrar sesión» del perfil: `SessionStore.clear()`
/// también sale del demo).
///
/// Cómo se intercepta: `ApiClient.performOnce` y `refreshSessionToken` preguntan por
/// `DemoMode.isActive` ANTES de `NetworkMonitor`, de la caché sin conexión y de la cola de
/// mutaciones, y contestan `DemoBackend.handle(...)`.
///
/// Con quién se ve: por omisión, dirección. `NEXARA_DEMO_ROL=personal|ivan` lo cambia (ver `RolDemo`).
enum DemoMode {
    static let launchArgument = "-NEXARA_DEMO"
    static let environmentKey = "NEXARA_DEMO"

    /// Id de la persona en sesión: `Int(id) == 1` es «yo» en pizarra, chat y viáticos.
    static let meId = 1

    private static let lock = NSLock()
    private static var storedActive: Bool = DemoMode.launchRequested

    /// ¿La app está en modo demostración? Seguro de leer desde cualquier hilo.
    static var isActive: Bool {
        get {
            lock.lock()
            defer { lock.unlock() }
            return storedActive
        }
        set {
            lock.lock()
            storedActive = newValue
            lock.unlock()
        }
    }

    /// Demo como si no trajera nada corriendo (`NEXARA_DEMO_QUE_SIGUE=1`): solo para capturar «¿Qué sigue?».
    static var verQueSigue: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_QUE_SIGUE"] == "1"
    }

    /// Demo con el inicio de dirección general (`NEXARA_DEMO_CEO=1`): solo para la captura de paridad
    /// del tablero del CEO. Sin la variable, el demo conserva «Mi día» con su cola (capturas de tienda).
    static var inicioDireccion: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_CEO"] == "1"
    }

    /// Con qué rol se ve el demo (`NEXARA_DEMO_ROL=personal|ivan`); `nil` = dirección, lo de siempre.
    /// Solo para ver y capturar las pantallas por rol: `CoreOrg.isCeo` da falso y la sesión
    /// trae los permisos de ese rol.
    static var rol: RolDemo? {
        let valor = ProcessInfo.processInfo.environment["NEXARA_DEMO_ROL"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        return valor.flatMap { RolDemo(rawValue: $0) }
    }

    /// Demo como la cuenta de un cliente en su portal de servicio (`NEXARA_DEMO_ROL=cliente`): solo para ver y capturar esas
    /// pantallas. No es un `RolDemo`: su sesión no lleva permisos de personal ni pasa por Core.
    static var comoCliente: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_ROL"]?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "cliente"
    }

    /// Festivo de hoy en el demo (`NEXARA_DEMO_FESTIVO=descansa|labora`): solo para las capturas de
    /// paridad de los festivos de «Mi día». Sin la variable (o con otro valor), `festivos/mio`
    /// contesta `null` y «Mi día» se ve normal.
    static var festivoHoy: String? {
        let valor = ProcessInfo.processInfo.environment["NEXARA_DEMO_FESTIVO"]?
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        return valor == "descansa" || valor == "labora" ? valor : nil
    }

    /// Demo con las listas vacías (`NEXARA_DEMO_VACIO=1`): solo para capturar los estados vacíos. Las lecturas de
    /// actividades, notificaciones, aprobaciones y clientes contestan «nada» (ver `DemoBackend.cuerpoVacio`).
    static var vacio: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_VACIO"] == "1"
    }

    /// Sin la franja «Modo demostración» (`NEXARA_DEMO_SIN_BANNER=1`): solo para las capturas de la ficha de App Store,
    /// que no deben llevar el aviso del demo. El demo de siempre (login, revisión de Apple) la sigue mostrando.
    static var sinBanner: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_SIN_BANNER"] == "1"
    }

    /// Tema forzado en el demo (`NEXARA_DEMO_TEMA=oscuro` o `claro`): solo para capturar las pantallas en oscuro con un
    /// resultado fijo (el argumento `-AppleInterfaceStyle` no siempre llega al simulador). Fuera del demo no hace nada:
    /// la app sigue el tema del sistema.
    static var temaForzado: ColorScheme? {
        guard isActive else { return nil }
        switch ProcessInfo.processInfo.environment["NEXARA_DEMO_TEMA"]?.lowercased() {
        case "oscuro": return .dark
        case "claro": return .light
        default: return nil
        }
    }

    /// `preferredColorScheme` solo cambia lo que SwiftUI pinta; la barra de estado y las barras del sistema leen el
    /// rasgo de la VENTANA. Con el tema forzado también se le pone a las ventanas, para que el demo oscuro se vea como un
    /// teléfono en oscuro de verdad (revisión del 05-12: reloj negro sobre fondo oscuro y barra clara). Sin tema forzado
    /// no hace nada.
    @MainActor
    static func aplicarTemaALasVentanas() {
        guard let tema = temaForzado else { return }
        let estilo: UIUserInterfaceStyle = tema == .dark ? .dark : .light
        for escena in UIApplication.shared.connectedScenes {
            guard let ventanas = (escena as? UIWindowScene)?.windows else { continue }
            for ventana in ventanas where ventana.overrideUserInterfaceStyle != estilo {
                ventana.overrideUserInterfaceStyle = estilo
            }
        }
    }

    /// Demo lento (`NEXARA_DEMO_LENTO=1`): las lecturas de esas mismas listas tardan 40 s, así el esqueleto de
    /// carga se queda en pantalla para la captura de «cargando».
    static var lento: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_LENTO"] == "1"
    }

    /// El proceso se lanzó pidiendo el demo (`-NEXARA_DEMO 1` o `NEXARA_DEMO=1`).
    static var launchRequested: Bool {
        let args = ProcessInfo.processInfo.arguments
        if let index = args.firstIndex(of: launchArgument) {
            let next = args.indices.contains(index + 1) ? args[index + 1].lowercased() : "1"
            return !["0", "false", "no", "off"].contains(next)
        }
        if let raw = ProcessInfo.processInfo.environment[environmentKey]?.lowercased() {
            return ["1", "true", "yes", "on"].contains(raw)
        }
        return false
    }

    // MARK: Entrar y salir

    /// Entra al demo desde el botón del login: sesión solo en memoria y datos frescos.
    static func activate() {
        isActive = true
        DemoStore.shared.reset()
        SessionStore.shared.enterDemo()
    }

    /// Lo que hace `SessionStore.init` cuando el proceso arrancó con el demo pedido:
    /// datos frescos y bienvenida marcada como vista (no se le enseña a quien solo
    /// quiere ver la app).
    static func prepareForLaunch() {
        isActive = true
        DemoStore.shared.reset()
        OnboardingStore.isCompleted = true
    }

    /// Sale del modo demostración y devuelve a la pantalla de acceso.
    static func exit() {
        guard isActive else { return }
        SessionStore.shared.clear()
    }

    /// Apaga la bandera y borra el estado en memoria. Lo llama `SessionStore.clear()`.
    static func deactivate() {
        isActive = false
        DemoStore.shared.reset()
    }

    // MARK: Sesión ficticia

    /// La persona en sesión: directora de una constructora ficticia, con permisos plenos; o,
    /// con `NEXARA_DEMO_ROL`, alguien de campo con los permisos de ese rol.
    static func sessionUser() -> SessionUser {
        if comoCliente { return DemoData.sesionPortalServicio }
        let rol = DemoMode.rol
        return SessionUser(
            id: String(meId),
            nombre: DemoData.me.nombre,
            email: DemoData.me.email,
            role: rol?.puesto ?? DemoData.me.puesto,
            department: DemoData.me.departamento,
            token: "demo-token",
            permissions: rol?.permisos ?? DemoData.permissions,
            isSuperAdmin: rol == nil,
            isClient: false,
            isBranchUser: false,
            clientId: nil,
            branchId: nil,
            roleKey: rol?.roleKey ?? "ceo",
            orgRoleKey: rol?.roleKey ?? "ceo",
            navPanels: ["erp"],
            navModules: DemoData.navModules,
            companyId: 1,
            // Lejos en el futuro: `needsRefresh` nunca es verdadero y nadie intenta renovar.
            expiresAt: "2099-01-01T00:00:00Z"
        )
    }
}

/// El rol con que se ve el demo cuando no es dirección. Los permisos son los que el servidor
/// le da a cada quien (`auth.service.ts`): Iván es `ing_campo` con el almacén y las
/// herramientas concedidos por persona.
enum RolDemo: String {
    case personal
    case ivan

    var roleKey: String { "ing_campo" }

    var puesto: String {
        switch self {
        case .personal: return "Ingeniería de campo"
        case .ivan: return "Almacén y herramientas"
        }
    }

    var permisos: [String] {
        let comunes = [
            "activities.view", "activities.create", "evidences.view",
            "attendance.view", "lunch_breaks.view", "chat.view",
            "tools.view", "tools.request", "vehicles.view", "vehicles.request",
        ]
        switch self {
        case .personal:
            return comunes
        case .ivan:
            return comunes + [
                "tools.manage", "tools.inventory", "stock.view", "stock.manage",
                "warehouse.view", "warehouse.manage", "catalog.view", "catalog.manage",
                "vehicles.inventory", "vehicles.create",
            ]
        }
    }
}
