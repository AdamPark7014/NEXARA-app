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

    @MainActor
    static func authenticate(
        reason: String = "Desbloquea NEXARA para continuar"
    ) async -> Bool {
        let ctx = LAContext()
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else {
            return true // no lock hardware — allow
        }
        return await withCheckedContinuation { cont in
            ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, _ in
                cont.resume(returning: ok)
            }
        }
    }
}

/// Overlay de bloqueo al pasar a background con sesión activa.
struct AppLockGate<Content: View>: View {
    @Environment(\.scenePhase) private var scenePhase
    @EnvironmentObject var session: SessionStore
    @State private var locked = false
    @State private var unlocking = false
    /// Cuándo pasó la app a segundo plano (solo con sesión y bloqueo activo); nil = está al frente.
    @State private var enFondoDesde: Date?
    let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        ZStack {
            content
            if locked && session.currentUser != nil {
                Color(.systemBackground).ignoresSafeArea()
                VStack(spacing: 16) {
                    Image(systemName: "lock.fill").font(.largeTitle).foregroundColor(NxBrand.primary)
                    Text("NEXARA bloqueado").font(.headline)
                    Text("Confirma tu identidad para continuar")
                        .font(.caption).foregroundColor(.secondary)
                    Button(unlocking ? "Verificando…" : "Desbloquear") {
                        Task { await unlock() }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(NxBrand.primary)
                    .disabled(unlocking)
                }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background:
                if session.currentUser != nil, AppLock.shouldLock, enFondoDesde == nil { enFondoDesde = Date() }
            case .inactive, .active:
                // Al volver (pasa por `inactive` antes de `active`) se decide una sola vez con el tiempo en fondo.
                if let desde = enFondoDesde {
                    enFondoDesde = nil
                    if session.currentUser != nil, AppLock.shouldLock, AppLock.debeBloquear(enFondoDesde: desde) {
                        locked = true
                    }
                }
                // Face ID pone la app en `inactive` y la regresa a `active`: no se vuelve a pedir mientras ya se pide.
                if phase == .active, locked, !unlocking {
                    Task { await unlock() }
                }
            @unknown default:
                break
            }
        }
    }

    private func unlock() async {
        guard !unlocking else { return }
        unlocking = true
        let ok = await AppLock.authenticate()
        unlocking = false
        if ok { locked = false }
    }
}
