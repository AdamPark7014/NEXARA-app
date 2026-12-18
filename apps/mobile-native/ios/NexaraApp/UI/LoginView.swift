import LocalAuthentication
import SwiftUI

/// Inicio de sesión: UNA tarjeta con el logo (la marca, una sola vez), «Iniciar sesión», acceso
/// rápido, correo y contraseña, «Recordarme», «Entrar» (el único botón primario), la huella o Face ID
/// para elegir el perfil guardado y UNA «Política de privacidad»; fuera de la tarjeta, el modo
/// demostración y, al pie, la versión.
///
/// Como Android, no se pregunta «Usuario / Cliente / Sucursal»: se prueba
/// primero la cuenta de personal y, si el servidor dice que ahí no existe
/// (401 o 404), el portal de clientes y sucursales.
///
/// Lo único que Android no tiene: «Explorar con datos de muestra»
/// (`demo-mode-button`). La revisión de Apple entra por ahí.
///
/// Todo sale de los tokens (`NxColors`) y de los componentes únicos: campos de radio 8 con borde
/// `borderStrong`, `NxPrimaryButton` (deshabilitado legible, no gris sobre gris) y
/// `NxSecondaryButton`. Sin degradados ni franjas de colores.
struct LoginView: View {
    let onLoggedIn: () -> Void

    @State private var email = RememberMe.isEnabled ? RememberMe.lastEmail : ""
    @State private var rememberMe = RememberMe.isEnabled
    @State private var password = ""
    @State private var isLoading = false
    @State private var isBiometricLoading = false
    @State private var errorMessage: String?
    @State private var infoMessage: String?
    @State private var showPassword = false
    @State private var quickProfiles = QuickProfileStore.load()
    @FocusState private var focus: Campo?
    @Environment(\.openURL) private var openURL

    /// El iPhone usa Face ID (el tipo solo se sabe después de preguntar si se puede).
    private let usaFaceID: Bool = {
        let ctx = LAContext()
        var err: NSError?
        _ = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
        return ctx.biometryType == .faceID
    }()

    private enum Campo { case correo, contrasena }

    private var trabajando: Bool { isLoading || isBiometricLoading }

    /// Correo y contraseña con algo escrito (sin contar espacios ni saltos de línea).
    private var canSubmit: Bool {
        !email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !password.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !trabajando
    }

    private var showBiometricOption: Bool { AppLock.isAvailable && !quickProfiles.isEmpty }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 0) {
                    Spacer().frame(height: NxSpacing.xxl)
                    tarjeta
                    demo
                        .padding(.top, NxSpacing.sectionGap)
                    // La versión, sin repetir la marca ni el aviso de privacidad (ya están arriba).
                    Text(NxAppMeta.versionLabel)
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                        .padding(.top, NxSpacing.m)
                    Spacer().frame(height: NxSpacing.xl)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(NxColors.surface.ignoresSafeArea())
        .onChange(of: email) { _, _ in
            errorMessage = nil
            infoMessage = nil
        }
        .onChange(of: password) { _, _ in
            errorMessage = nil
            infoMessage = nil
        }
    }

    // MARK: Tarjeta

    private var tarjeta: some View {
        VStack(spacing: 0) {
            // La marca, UNA vez: el logo ya lleva «NEXARA» en blanco, y sobre un fondo claro no se
            // lee, así que va en su baldosa oscura. Nada de repetir el nombre en texto.
            Image("LogoNexara")
                .resizable()
                .scaledToFit()
                .frame(width: 64, height: 64)
                .frame(width: 80, height: 80)
                .background(NxTokens.Dark.bg, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .accessibilityLabel("NEXARA")

            Text("Iniciar sesión")
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
                .padding(.top, NxSpacing.m)
            Text("Entra con tu correo de empresa")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .padding(.top, NxSpacing.xs)

            if !quickProfiles.isEmpty {
                accesoRapido
                    .padding(.top, NxSpacing.l)
            }

            etiquetaCampo("Correo de empresa")
                .padding(.top, NxSpacing.xl)
            campoCorreo
                .padding(.top, 6)

            etiquetaCampo("Contraseña")
                .padding(.top, NxSpacing.m)
            campoContrasena
                .padding(.top, 6)
            // No hay autoservicio para restablecerla (el API solo la restablece un administrador):
            // se dice cómo salir del paso en vez de ofrecer un enlace que no existe.
            Text("¿Olvidaste tu contraseña? Pídele a tu administrador que la restablezca.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, NxSpacing.s)

            recordarme
                .padding(.top, NxSpacing.s)

            botonEntrar
                .padding(.top, NxSpacing.m)

            if showBiometricOption {
                botonHuella
                    .padding(.top, NxSpacing.s)
            }

            if let infoMessage {
                Text(infoMessage)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.infoText)
                    .multilineTextAlignment(.center)
                    .padding(.top, NxSpacing.m)
            }

            if let errorMessage, !errorMessage.isEmpty {
                Text(errorMessage)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.dangerText)
                    .multilineTextAlignment(.center)
                    .padding(.top, NxSpacing.m)
            }

            // La única «Política de privacidad» de la pantalla.
            avisoPrivacidad
                .multilineTextAlignment(.center)
                .padding(.top, NxSpacing.l)
        }
        .padding(.horizontal, NxSpacing.xl)
        .padding(.vertical, NxSpacing.xl)
        .frame(maxWidth: .infinity)
        .nxCardSurface(radius: NxRadius.l, elevation: 1, fill: NxColors.card)
    }

    private func etiquetaCampo(_ texto: String) -> some View {
        Text(texto)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(NxColors.fg2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var accesoRapido: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Acceso rápido")
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(quickProfiles) { profile in
                        Button {
                            email = profile.email
                            errorMessage = nil
                            infoMessage = nil
                        } label: {
                            VStack(alignment: .leading, spacing: 0) {
                                Text(profile.displayName)
                                    .font(NxType.titleSmall)
                                    .foregroundStyle(NxColors.fg)
                                Text(profile.email)
                                    .font(NxType.bodySmall)
                                    .foregroundStyle(NxColors.muted)
                            }
                            .padding(.horizontal, NxSpacing.m)
                            .padding(.vertical, NxSpacing.s)
                            .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                        }
                        .buttonStyle(NxPressableStyle())
                    }
                }
            }
        }
    }

    /// Campo: radio 8, superficie de tarjeta, contorno `borderStrong` (de marca y de 2 con foco),
    /// 52 de alto y texto 15.
    private func caja<Content: View>(enfocado: Bool, @ViewBuilder _ content: () -> Content) -> some View {
        content()
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                    .strokeBorder(enfocado ? NxColors.brand : NxColors.borderStrong, lineWidth: enfocado ? 2 : 1)
            )
    }

    private var campoCorreo: some View {
        caja(enfocado: focus == .correo) {
            TextField("", text: $email, prompt: Text("nombre@nexara.com.mx").foregroundColor(NxColors.muted))
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
                .textContentType(.username)
                .autocorrectionDisabled()
                .submitLabel(.next)
                .focused($focus, equals: .correo)
                .onSubmit { focus = .contrasena }
                .disabled(trabajando)
                .padding(.horizontal, NxSpacing.screenH)
                .accessibilityLabel("Correo de empresa")
                .accessibilityIdentifier("login_email")
        }
    }

    private var campoContrasena: some View {
        caja(enfocado: focus == .contrasena) {
            HStack(spacing: 0) {
                Group {
                    if showPassword {
                        TextField("", text: $password, prompt: Text("••••••••••••").foregroundColor(NxColors.muted))
                    } else {
                        SecureField("", text: $password, prompt: Text("••••••••••••").foregroundColor(NxColors.muted))
                    }
                }
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textContentType(.password)
                .submitLabel(.go)
                .focused($focus, equals: .contrasena)
                .onSubmit {
                    guard canSubmit else { return }
                    Task { await doLogin() }
                }
                .disabled(trabajando)
                .padding(.leading, NxSpacing.screenH)
                .accessibilityLabel("Contraseña")
                .accessibilityIdentifier("login_password")
                Button { showPassword.toggle() } label: {
                    Image(systemName: showPassword ? "eye.slash" : "eye")
                        .font(.system(size: 17))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 48, height: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(showPassword ? "Ocultar contraseña" : "Mostrar contraseña")
            }
        }
    }

    /// «Recordarme»: la sesión se queda abierta en este teléfono y la app entra directo. Un
    /// interruptor, igual que «Bloqueo de app» en Mi perfil.
    private var recordarme: some View {
        HStack(alignment: .center, spacing: NxSpacing.m) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Recordarme")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(rememberMe
                     ? "Entrarás directo sin volver a escribir tu contraseña"
                     : "Se cerrará la sesión al cerrar la app")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Toggle("Recordarme", isOn: $rememberMe)
                .labelsHidden()
                .tint(NxColors.brand)
                .accessibilityIdentifier("login_remember")
        }
        .frame(minHeight: NxMetrics.minTap)
    }

    /// El único primario. Sin correo y contraseña se ve apagado pero legible (`NxPrimaryButton`);
    /// mientras entra dice «Entrando…».
    private var botonEntrar: some View {
        NxPrimaryButton(isLoading ? "Entrando…" : "Entrar", enabled: canSubmit) {
            Task { await doLogin() }
        }
        .accessibilityIdentifier("login_submit")
    }

    /// Android: «Usar huella o PIN». En un iPhone con Face ID se dice Face ID.
    private var botonHuella: some View {
        let faceId = usaFaceID
        return NxSecondaryButton(
            isBiometricLoading ? "Verificando…" : (faceId ? "Usar Face ID o código" : "Usar huella o código"),
            systemImage: faceId ? "faceid" : "touchid",
            loading: isBiometricLoading,
            enabled: !trabajando,
            fullWidth: true
        ) {
            Task { await unlockWithBiometric() }
        }
    }

    /// «Al entrar, aceptas la Política de privacidad» (el enlace subrayado y en verde de texto).
    /// Toda la línea abre el aviso: en un iPhone chico se parte en dos.
    private var avisoPrivacidad: some View {
        (Text("Al entrar, aceptas la ")
            .font(NxType.bodySmall)
            .foregroundColor(NxColors.muted)
            + Text("Política de privacidad")
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(NxColors.brandText)
            .underline())
            .onTapGesture { openURL(NxAppMeta.privacidadURL) }
            .accessibilityAddTraits(.isLink)
    }

    // MARK: Modo demostración

    /// Recorre la app sin cuenta ni conexión, con datos ficticios que viven solo en
    /// el teléfono. La revisión de Apple depende de este botón.
    private var demo: some View {
        VStack(spacing: 6) {
            NxSecondaryButton(
                "Explorar con datos de muestra",
                systemImage: "play.rectangle",
                enabled: !trabajando,
                fullWidth: true
            ) {
                DemoMode.activate()
                onLoggedIn()
            }
            .accessibilityIdentifier("demo-mode-button")

            Text("Sin cuenta ni conexión. Los datos son ficticios.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
        }
    }

    // MARK: Acciones

    private func doLogin() async {
        guard canSubmit else { return }
        isLoading = true
        errorMessage = nil
        infoMessage = nil
        defer { isLoading = false }
        // Se recortan aquí también, no solo en `AuthRepository`: lo que se guarda como
        // «último correo» y lo que viaja al servidor tiene que ser lo mismo.
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPassword = password.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            try await loginEnCadena(email: cleanEmail, password: cleanPassword)
            RememberMe.isEnabled = rememberMe
            RememberMe.lastEmail = rememberMe ? cleanEmail : ""
            quickProfiles = QuickProfileStore.load()
            await MainActor.run { onLoggedIn() }
        } catch {
            // Mensaje propio del acceso: un 401 aquí NO es «sesión expirada».
            errorMessage = AuthErrorMapper.loginMessage(error)
        }
    }

    /// Como `AuthRepository.login` de Android: personal primero y, si el servidor dice que la cuenta no vive ahí (401 o
    /// 404), el portal de servicio del cliente (`servicios/portal/entrar`, 18-12-2026) y, si tampoco, el portal de
    /// clientes y sucursales de tickets. Un 429, un 5xx o un corte de red se reportan tal cual (seguir probando solo gasta
    /// intentos del límite de `/auth`). Si todos fallan, se reporta el PRIMER error: al empleado no se le enseña el del
    /// portal.
    private func loginEnCadena(email: String, password: String) async throws {
        let auth = AuthRepository.shared
        do {
            _ = try await auth.login(email: email, password: password, kind: .user)
        } catch let primero {
            guard Self.esOtroTipoDeCuenta(primero) else { throw primero }
            do {
                _ = try await auth.login(email: email, password: password, kind: .servicio)
            } catch let segundo {
                guard Self.esOtroTipoDeCuenta(segundo) else { throw segundo }
                do {
                    _ = try await auth.login(email: email, password: password, kind: .client)
                } catch let tercero {
                    guard Self.esOtroTipoDeCuenta(tercero) else { throw tercero }
                    throw primero
                }
            }
        }
    }

    private static func esOtroTipoDeCuenta(_ error: Error) -> Bool {
        if case ApiError.http(let code, _) = error { return code == 401 || code == 404 }
        return false
    }

    /// La huella no inicia sesión: confirma que eres tú y deja escrito el correo
    /// del perfil guardado (como Android).
    private func unlockWithBiometric() async {
        guard showBiometricOption, !trabajando, let profile = quickProfiles.first else { return }
        isBiometricLoading = true
        errorMessage = nil
        infoMessage = nil
        let ok = await AppLock.authenticate(reason: "Confirma tu identidad para continuar") == .ok
        isBiometricLoading = false
        if ok {
            email = profile.email
            // `onChange(of: email)` borra los avisos: este va después.
            DispatchQueue.main.async {
                infoMessage = "Perfil seleccionado. Ingresa tu contraseña para continuar."
                errorMessage = nil
            }
        } else {
            errorMessage = "No se pudo verificar tu identidad. Intenta de nuevo."
        }
    }
}
