import LocalAuthentication
import SwiftUI

/// Bloqueo biométrico / passcode al volver a primer plano.
enum AppLock {
    private static let defaultsKey = "nexara_app_lock_enabled"

    /// Preferencia de usuario (default: true).
    static var isEnabled: Bool {
        get {
            if UserDefaults.standard.object(forKey: defaultsKey) == nil { return true }
            return UserDefaults.standard.bool(forKey: defaultsKey)
        }
        set { UserDefaults.standard.set(newValue, forKey: defaultsKey) }
    }

    static var isAvailable: Bool {
        let ctx = LAContext()
        var err: NSError?
        return ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err)
    }

    /// Nunca en el modo demostración: no hay nada que proteger y el revisor no debe toparse
    /// con una pantalla de biometría.
    static var shouldLock: Bool { !DemoMode.isActive && isEnabled && isAvailable }

    /// Como Android (`AppLock.Timeout.FIVE_MIN`, su valor por omisión): solo se pide la identidad si la app pasó al
    /// menos 5 min en segundo plano. Apagar la pantalla y desbloquear el teléfono enseguida ya prueba quién es; volver
    /// a pedir Face ID ahí dejaba la app en la pantalla de bloqueo o trabada (Adam, 07-12).
    static let gracia: TimeInterval = 5 * 60

    static func debeBloquear(enFondoDesde: Date?, ahora: Date = Date()) -> Bool {
        guard let enFondoDesde else { return false }
        return ahora.timeIntervalSince(enFondoDesde) >= gracia
    }

    /// Cómo terminó la verificación.
    enum Resultado: Equatable { case ok, cancelado, reintentar }

    /// «Face ID», «Touch ID» u «Optic ID» para el botón; «código» si el teléfono no tiene biometría.
    static var nombreDelMetodo: String {
        let ctx = LAContext()
        var err: NSError?
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
        switch ctx.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "tu código"
        }
    }

    /// Errores que no son de la persona sino del momento: la app aún no estaba al frente del todo (iOS contesta
    /// `notInteractive` o `systemCancel` si se pide justo al volver). Con esos se reintenta solo, en vez de dejar la
    /// pantalla de bloqueo esperando un toque (Adam 18-12: «funciona pero se queda en blanco… pasmada»).
    static func esPasajero(_ codigo: Int?) -> Bool {
        guard let codigo, let e = LAError.Code(rawValue: codigo) else { return false }
        return e == .systemCancel || e == .appCancel || e == .notInteractive
    }

    @MainActor
    static func authenticate(
        reason: String = "Desbloquea NEXARA para continuar"
    ) async -> Resultado {
        let ctx = LAContext()
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else {
            return .ok // sin candado en el teléfono: se deja pasar
        }
        return await withCheckedContinuation { cont in
            ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, error in
                if ok {
                    cont.resume(returning: .ok)
                } else {
                    cont.resume(returning: esPasajero((error as NSError?)?.code) ? .reintentar : .cancelado)
                }
            }
        }
    }
}

/// Bloqueo al volver de segundo plano con sesión activa.
///
/// - Al irse a segundo plano se pone una **cubierta** con la marca: la foto que iOS guarda para el selector de apps ya
///   no es la pantalla de trabajo, y al volver no se ve una imagen vieja «pasmada» antes del bloqueo.
/// - Al volver: antes de 5 min se quita la cubierta y sigue todo; después, queda el bloqueo y se pide Face ID
///   cuando la app ya está al frente (un instante después de `active`), reintentando solo si iOS lo canceló.
struct AppLockGate<Content: View>: View {
    @Environment(\.scenePhase) private var scenePhase
    @EnvironmentObject var session: SessionStore
    @State private var locked = false
    @State private var cubierto = false
    @State private var unlocking = false
    /// Cuándo pasó la app a segundo plano (solo con sesión y bloqueo activo); nil = está al frente.
    @State private var enFondoDesde: Date?
    /// Se sube tras una ausencia larga (≥ 5 min) y rehace la pantalla de trabajo desde cero. En el iPhone de Adam
    /// (1.5.4, 20-12) la app quedaba toda en negro después de Face ID: solo el fondo de la ventana, sin la vista de
    /// SwiftUI encima. Rehacerla al volver garantiza que se vuelva a pintar.
    @State private var generacion = 0
    let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    private var conSesion: Bool { session.currentUser != nil }

    var body: some View {
        ZStack {
            content
                .id(generacion)
            if conSesion && (locked || cubierto) {
                AppLockPantalla(bloqueada: locked, verificando: unlocking) {
                    Task { await unlock() }
                }
                .transition(.opacity)
                .zIndex(10)
            }
        }
        .animation(.easeOut(duration: 0.2), value: locked || cubierto)
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background:
                if conSesion, AppLock.shouldLock {
                    if enFondoDesde == nil { enFondoDesde = Date() }
                    cubierto = true
                }
            case .inactive, .active:
                // Al volver (pasa por `inactive` antes de `active`) se decide una sola vez con el tiempo en fondo.
                if let desde = enFondoDesde {
                    enFondoDesde = nil
                    if conSesion, AppLock.shouldLock, AppLock.debeBloquear(enFondoDesde: desde) {
                        locked = true
                        generacion &+= 1
                    }
                    cubierto = false
                }
                // Face ID pone la app en `inactive` y la regresa a `active`: no se vuelve a pedir mientras ya se pide.
                if phase == .active, locked, !unlocking {
                    Task { await unlock(espera: 0.35) }
                }
            @unknown default:
                break
            }
        }
        .onChange(of: session.currentUser == nil) { _, sinSesion in
            if sinSesion {
                locked = false
                cubierto = false
            }
        }
    }

    private func unlock(espera: Double = 0) async {
        guard !unlocking else { return }
        unlocking = true
        defer { unlocking = false }
        if espera > 0 { try? await Task.sleep(nanoseconds: UInt64(espera * 1_000_000_000)) }
        var resultado = await AppLock.authenticate()
        if resultado == .reintentar {
            try? await Task.sleep(nanoseconds: 600_000_000)
            resultado = await AppLock.authenticate()
        }
        if resultado == .ok {
            NxHaptics.exito()
            locked = false
            cubierto = false
        }
    }
}

/// La pantalla de bloqueo y la cubierta: fondo de la app con la marca, nunca un blanco vacío. Bloqueada, un botón
/// con el método del teléfono por si la persona canceló.
private struct AppLockPantalla: View {
    let bloqueada: Bool
    let verificando: Bool
    let onDesbloquear: () -> Void

    var body: some View {
        ZStack {
            NxColors.surface.ignoresSafeArea()
            VStack(spacing: 18) {
                Image("LogoNexara")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 64, height: 64)
                    .accessibilityHidden(true)
                if bloqueada {
                    Text("NEXARA está bloqueada")
                        .font(NxV2Type.titulo)
                        .foregroundStyle(NxColors.fg)
                    Text("Confirma que eres tú para seguir donde ibas.")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .multilineTextAlignment(.center)
                    NxPrimaryButton("Desbloquear con \(AppLock.nombreDelMetodo)", systemImage: "faceid",
                                    loading: verificando, enabled: !verificando, action: onDesbloquear)
                        .frame(maxWidth: 320)
                        .padding(.top, 6)
                        .accessibilityIdentifier("applock-desbloquear")
                }
            }
            .padding(32)
        }
    }
}
