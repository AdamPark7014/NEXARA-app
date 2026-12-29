import SwiftUI

@main
struct NexaraApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @StateObject private var session = SessionStore.shared
    @StateObject private var appState = AppState()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            AppLockGate {
                RootView()
                    // La letra de quien no pide un tamaño (campos, botones, textos sueltos): IBM Plex Sans, no la del sistema.
                    .font(NxFont.texto(17, relativeTo: .body))
                    .environmentObject(session)
                    .environmentObject(appState)
            }
            .environmentObject(session)
            // Llamadas y videollamadas: la pantalla de llamada encima de todo.
            .llamadasCapa()
            // Tamaño de letra propio («Mi perfil»): se suma al del sistema para todo el texto que sigue Dynamic Type.
            .nxTamanoDeLetra()
            // Solo el demo de las capturas puede forzar el tema (`NEXARA_DEMO_TEMA`); fuera de él es `nil` y manda el sistema.
            .preferredColorScheme(DemoMode.temaForzado)
            .onAppear {
                DemoMode.aplicarTemaALasVentanas()
                TemaDeLaApp.aplicar()
                NxVentana.pintarFondo()
            }
            .onOpenURL { url in
                DeepLinkCoordinator.shared.ingest(url)
            }
            .task {
                // Jornada abierta con consentimiento: vuelve a armar el rastreo al abrir la app
                // (si no, tras un relanzamiento por ubicación el GPS de la jornada no se re-arma).
                // El portal de servicio del cliente no tiene jornada ni GPS: su token solo vale en `servicios/portal/*`.
                guard session.currentUser != nil, !ServicioPortalRules.esSesion(session.currentUser) else { return }
                await ShiftGpsTracker.shared.resumeIfNeeded()
                await EstadoUbicacionMonitor.shared.revisar()
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active {
                    DemoMode.aplicarTemaALasVentanas()
                    NxVentana.pintarFondo()
                }
                guard phase == .active, session.currentUser != nil, !ServicioPortalRules.esSesion(session.currentUser) else { return }
                Task { await AuthRepository.shared.maybeExtendSession() }
                Task { await ShiftGpsTracker.shared.resumeIfNeeded() }
                // Ubicación apagada o sin permiso durante la jornada: se avisa al volver a la app
                // (iOS no deja mirarlo en segundo plano).
                Task { await EstadoUbicacionMonitor.shared.revisar() }
            }
        }
    }
}

/// Ruta raíz. Solo existe ERP (Core): el personal entra directo a Actividades y
/// las cuentas de cliente o sucursal, directo al portal externo. No hay menú de paneles.
final class AppState: ObservableObject {
    enum Route: Equatable { case login, activaBiometria, onboarding, core, portal }
    @Published var route: Route

    init() {
        // «Recordarme» apagado: la sesión no sobrevive a cerrar la app.
        RememberMe.endSessionOnLaunchIfNeeded()
        self.route = AppState.landing(for: SessionStore.shared.currentUser)
    }

    static func landing(for user: SessionUser?) -> Route {
        guard let user else { return .login }
        // La bienvenida va entre el acceso y la casa, como en Android: con sesión ya
        // iniciada, porque habla de «tus actividades» y «tu jornada». Se ve una sola
        // vez por teléfono (ver `OnboardingStore`).
        //
        // A las cuentas de portal NO se les enseña, aunque Android sí lo haga: sus
        // tres láminas hablan de checar jornada, subir evidencias y del chat del
        // equipo, y un cliente o una sucursal no hacen nada de eso. Es la única
        // diferencia deliberada con Android en este flujo.
        //
        // En el modo demostración tampoco: quien pulsó «Explorar con datos de muestra»
        // quiere ver la app, no tres láminas (y la demo no debe dejar la bienvenida
        // «vista» para quien luego entre con su cuenta).
        if !CoreNavigation.isExternal(user), !OnboardingStore.isCompleted, !DemoMode.isActive { return .onboarding }
        return home(for: user)
    }

    /// Dónde sigue la persona justo después de iniciar sesión con éxito: «Activa Face ID» (paso 2 de 2) UNA sola vez si el
    /// teléfono tiene biometría y aún no eligió; si no, a donde le toque (`landing`). Las condiciones son parámetros para
    /// poder probar la decisión sin un teléfono.
    static func rutaTrasEntrar(
        user: SessionUser?,
        biometriaDisponible: Bool = AppLock.hayBiometria,
        yaSeOfrecio: Bool = AppLock.yaSeOfrecio,
        yaEligio: Bool = AppLock.hayEleccionGuardada,
        esMuestra: Bool = DemoMode.isActive
    ) -> Route {
        let destino = landing(for: user)
        guard user != nil else { return destino }
        let ofrecer = BiometriaOfertaReglas.debeOfrecer(
            biometriaDisponible: biometriaDisponible,
            yaSeOfrecio: yaSeOfrecio,
            yaEligio: yaEligio,
            esMuestra: esMuestra
        )
        return ofrecer ? .activaBiometria : destino
    }

    /// Dónde vive esta cuenta una vez pasada la bienvenida.
    static func home(for user: SessionUser) -> Route {
        CoreNavigation.isExternal(user) ? .portal : .core
    }
}

struct RootView: View {
    @EnvironmentObject var session: SessionStore
    @EnvironmentObject var app: AppState

    var body: some View {
        VStack(spacing: 0) {
            OfflineBanner()
            Group {
                switch app.route {
                case .login:
                    LoginView(onLoggedIn: {
                        app.route = AppState.rutaTrasEntrar(user: session.currentUser)
                    })
                    // iPad y horizontal: el panel de marca va de orilla a orilla y `LoginView` centra su formulario.
                case .activaBiometria:
                    // Paso 2 de 2, una sola vez (20-12-2026): al terminar sigue la bienvenida o la casa.
                    ActivaFaceIDView(onTerminar: {
                        app.route = AppState.landing(for: session.currentUser)
                    })
                    .nxColumnaLegible(NxColumna.anchoEntrar, conLuz: true)
                case .onboarding:
                    OnboardingView(onFinish: {
                        OnboardingStore.markCompleted()
                        guard let user = session.currentUser else {
                            app.route = .login
                            return
                        }
                        app.route = AppState.home(for: user)
                    })
                    .nxColumnaLegible(NxColumna.anchoBienvenida)
                case .core:
                    // Core trae su propio acomodo ancho: riel y contenido con tope (`CoreShellView`).
                    CoreShellView()
                case .portal:
                    // Portal de servicio del cliente (18-12-2026): su propia pantalla de Tickets, Mensajes y Caja fuerte.
                    // Las cuentas del portal de tickets de siempre (`CLIENT_PORTAL`, `BRANCH_PORTAL`) siguen en el de antes.
                    if ServicioPortalRules.esSesion(session.currentUser) {
                        ServicioPortalView(onExit: { AuthRepository.shared.logout() })
                            .nxColumnaLegible()
                    } else {
                        PortalNavView(onExit: { AuthRepository.shared.logout() })
                            .nxColumnaLegible()
                    }
                }
            }
        }
        .background(NxColors.surface.ignoresSafeArea())
        // El aviso de sesión expirada envuelve la app entera, como el
        // `SessionExpiredHost` de Android: la expiración se confirma en cualquier
        // petición y hay que explicarla esté donde esté la persona.
        .sessionExpiredAlert()
        // «Deshacer» de 5 s tras asignar o pedir (`DeshacerCentro`): también sobre toda la app.
        .avisoDeshacer()
        // Sesión cerrada (botón, 401 o token vencido): de vuelta al login.
        .onChange(of: session.currentUser?.id) { _, newId in
            if newId == nil {
                app.route = .login
            } else if app.route != .login, app.route != .activaBiometria {
                app.route = AppState.landing(for: session.currentUser)
            }
        }
        // Login y bienvenida son claros (hora en negro); el portal lleva barra teal
        // (hora en blanco). Dentro del shell manda `CoreShellView`. Ver `NxStatusBar`.
        .onAppear { barraDeEstado(para: app.route) }
        .onChange(of: app.route) { _, ruta in barraDeEstado(para: ruta) }
        // Sesión leída del llavero tarde (arranque con el teléfono bloqueado):
        // la persona nunca cerró sesión, así que sale del login sola.
        .onReceive(NotificationCenter.default.publisher(for: SessionStore.didRestoreNotification)) { _ in
            app.route = AppState.landing(for: session.currentUser)
        }
    }

    private func barraDeEstado(para ruta: AppState.Route) {
        switch ruta {
        // El login lleva el panel de marca marino arriba: hora en blanco (en oscuro el sistema ya la pone clara).
        case .login: NxStatusBar.textoBlanco(true)
        case .activaBiometria, .onboarding: NxStatusBar.textoBlanco(false)
        case .portal: NxStatusBar.textoBlanco(true)
        case .core: break
        }
    }
}
