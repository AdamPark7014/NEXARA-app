import LocalAuthentication
import SwiftUI

/// Bloqueo biométrico / passcode al volver a primer plano.
enum AppLock {
    private static let defaultsKey = "nexara_app_lock_enabled"
    private static let ofrecidoKey = "nexara_app_lock_offered"

    /// Preferencia de usuario (default: true).
    static var isEnabled: Bool {
        get {
            if UserDefaults.standard.object(forKey: defaultsKey) == nil { return true }
            return UserDefaults.standard.bool(forKey: defaultsKey)
        }
        set { UserDefaults.standard.set(newValue, forKey: defaultsKey) }
    }

    /// ¿La persona ya tocó el interruptor «Bloqueo de app» (o eligió en «Activa Face ID»)? Sin valor guardado, `isEnabled`
    /// solo devuelve el valor por omisión y no hay nada que respetar.
    static var hayEleccionGuardada: Bool {
        UserDefaults.standard.object(forKey: defaultsKey) != nil
    }

    /// ¿Ya se le enseñó «Activa Face ID» en este equipo? Se anota al elegir «Activar» o «Ahora no».
    static var yaSeOfrecio: Bool {
        get { UserDefaults.standard.bool(forKey: ofrecidoKey) }
        set { UserDefaults.standard.set(newValue, forKey: ofrecidoKey) }
    }

    /// Face ID o Touch ID dados de alta y listos (un código solo no cuenta: «Activa Face ID» habla de biometría).
    static var hayBiometria: Bool {
        let ctx = LAContext()
        var err: NSError?
        return ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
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

    /// El método del teléfono (Face ID, Touch ID, Optic ID) o `.ninguno` si no tiene biometría.
    static var metodo: MetodoBiometrico {
        let ctx = LAContext()
        var err: NSError?
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
        switch ctx.biometryType {
        case .faceID: return .faceID
        case .touchID: return .touchID
        case .opticID: return .opticID
        default: return .ninguno
        }
    }

    /// «Face ID», «Touch ID» u «Optic ID» para el botón; «tu código» si el teléfono no tiene biometría.
    static var nombreDelMetodo: String { metodo.nombre }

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
                AppLockPantalla(
                    bloqueada: locked,
                    verificando: unlocking,
                    nombre: session.currentUser?.nombre,
                    correo: session.currentUser?.email,
                    fotoUrl: session.currentUser?.avatarUrl,
                    onDesbloquear: { Task { await unlock() } },
                    onUsarCodigo: { Task { await unlock(motivo: BiometriaOfertaReglas.motivoCodigo) } },
                    onCerrarSesion: { AuthRepository.shared.logout() }
                )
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

    private func unlock(espera: Double = 0, motivo: String = BiometriaOfertaReglas.motivoDesbloquear) async {
        guard !unlocking else { return }
        unlocking = true
        defer { unlocking = false }
        if espera > 0 { try? await Task.sleep(nanoseconds: UInt64(espera * 1_000_000_000)) }
        var resultado = await AppLock.authenticate(reason: motivo)
        if resultado == .reintentar {
            try? await Task.sleep(nanoseconds: 600_000_000)
            resultado = await AppLock.authenticate(reason: motivo)
        }
        if resultado == .ok {
            NxHaptics.exito()
            locked = false
            cubierto = false
        }
    }
}

/// La pantalla de bloqueo y la cubierta (maqueta `login.html`, 20-12-2026).
///
/// - Cubierta (`bloqueada == false`): solo la marca sobre el fondo de la app, nunca un blanco vacío; es lo que ve el selector
///   de apps de iOS.
/// - Bloqueada: la marca arriba, la cara de quien usa la app (foto o iniciales), «Hola de nuevo, Diego», el glifo de Face ID con
///   su línea de escaneo y los botones: «Desbloquear con Face ID», «Usar código del teléfono» y «Cerrar sesión» (con
///   confirmación). Se desplaza si la letra de accesibilidad no cabe; los toques miden ≥ 52 pt.
///
/// iOS no tiene una llamada pública que salte Face ID y pida directo el código: «Usar código del teléfono» abre el aviso
/// del sistema con otro motivo, y el propio aviso ofrece «Introducir código» (siempre, tras un intento fallido).
private struct AppLockPantalla: View {
    let bloqueada: Bool
    let verificando: Bool
    var nombre: String? = nil
    var correo: String? = nil
    var fotoUrl: String? = nil
    let onDesbloquear: () -> Void
    var onUsarCodigo: (() -> Void)? = nil
    var onCerrarSesion: (() -> Void)? = nil

    @State private var confirmarSalida = false
    @Environment(\.colorScheme) private var esquema

    private var persona: String? {
        if let nombre, !nombre.trimmingCharacters(in: .whitespaces).isEmpty { return nombre }
        if let correo, !correo.isEmpty { return correo }
        return nil
    }

    var body: some View {
        ZStack {
            NxFondoProfundo().ignoresSafeArea()
            if bloqueada {
                contenidoBloqueado
            } else {
                NxBaldosaLogo(lado: 72, marino: true)
            }
        }
        .alert("¿Cerrar sesión?", isPresented: $confirmarSalida) {
            Button("Cancelar", role: .cancel) {}
            Button("Cerrar sesión", role: .destructive) { onCerrarSesion?() }
        } message: {
            Text("Tendrás que volver a entrar con tu correo y contraseña.")
        }
    }

    private var contenidoBloqueado: some View {
        let metodo = AppLock.metodo
        return GeometryReader { geo in
            let glifo = NxAcceso.tamanoGlifo(alto: geo.size.height, base: 224)
            ScrollView {
                VStack(spacing: 0) {
                    HStack(spacing: 10) {
                        NxBaldosaLogo(lado: 36, marino: true)
                        Text("NEXARA")
                            .font(NxFont.titulo(18, relativeTo: .headline))
                            .tracking(3.6)
                            .foregroundStyle(NxColors.fg)
                    }
                    .padding(.top, 18)
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("NEXARA")

                    Spacer(minLength: 12)

                    VStack(spacing: 0) {
                        if let persona {
                            NxAvatar(nombre: persona, url: fotoUrl, size: 70, estilo: .persona)
                                .padding(5)
                                .overlay(
                                    Circle().strokeBorder(
                                        NxColors.rgb(NxAcceso.g1(oscuro: esquema == .dark)).opacity(0.6),
                                        lineWidth: 2
                                    )
                                )
                                .padding(.bottom, 12)
                                .accessibilityHidden(true)
                        }
                        Text(BiometriaOfertaReglas.saludoDeDesbloqueo(nombre: nombre, correo: correo))
                            .font(NxFont.titulo(32, relativeTo: .largeTitle))
                            .tracking(-0.8)
                            .foregroundStyle(NxColors.fg)
                            .multilineTextAlignment(.center)
                            .minimumScaleFactor(0.7)
                            .accessibilityAddTraits(.isHeader)
                        Text("NEXARA está bloqueada. Confirma que eres tú para seguir donde ibas.")
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg2)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 8)
                            .padding(.top, 10)
                        NxGlifoBiometrico(simbolo: metodo.simbolo, tamano: glifo, escaneo: true)
                            .padding(.top, 8)
                    }

                    Spacer(minLength: 12)

                    VStack(spacing: 6) {
                        NxBotonMarca(
                            metodo.botonDesbloquear,
                            systemImage: metodo.simbolo,
                            loading: verificando,
                            enabled: !verificando,
                            action: onDesbloquear
                        )
                        .accessibilityIdentifier("applock-desbloquear")
                        if let onUsarCodigo {
                            NxSecundarioAcceso(
                                texto: "Usar código del teléfono",
                                enabled: !verificando,
                                identificador: "applock-codigo",
                                action: onUsarCodigo
                            )
                        }
                        if onCerrarSesion != nil {
                            NxEnlaceAcceso(
                                texto: "Cerrar sesión",
                                color: NxColors.dangerText,
                                enabled: !verificando,
                                identificador: "applock-cerrar-sesion"
                            ) { confirmarSalida = true }
                        }
                    }
                    .padding(.bottom, 16)
                }
                .padding(.horizontal, 24)
                .frame(maxWidth: 520)
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
        }
    }
}
