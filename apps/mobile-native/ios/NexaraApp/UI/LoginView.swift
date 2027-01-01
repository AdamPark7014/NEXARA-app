import LocalAuthentication
import SwiftUI

/// Inicio de sesión premium (20-12-2026, maqueta `pantallas-premium/login.html`, dirección A «Jornada»): el panel de marca
/// marino arriba (baldosa del logo, «NEXARA», el lema) y, metida sobre él, la hoja del formulario con «Iniciar sesión», el
/// acceso rápido (cada perfil guardado con su cara, más «Otra»), correo, contraseña, «Recordarme», «Entrar» (el único primario),
/// «Usar Face ID o código» y la política de privacidad; fuera de la hoja, «Explorar con datos de muestra» y la versión.
///
/// Como Android, no se pregunta «Usuario / Cliente / Sucursal»: se prueba primero la cuenta de personal y, si el servidor dice
/// que ahí no existe (401 o 404), el portal de clientes y sucursales.
///
/// Lo único que Android no tiene: «Explorar con datos de muestra» (`demo-mode-button`). La revisión de Apple entra por ahí.
///
/// Todo sale de los tokens (`NxColors`) y de los componentes del sistema (`NxBotonMarca`, `NxAvatar`, `NxBaldosaLogo`). Con
/// letra de accesibilidad la pantalla se desplaza; el panel se reduce acostado. Los identificadores de pruebas de interfaz
/// (`login_email`, `login_password`, `login_remember`, `login_submit`, `demo-mode-button`) no cambian.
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
    @Environment(\.colorScheme) private var esquema

    /// El método del teléfono (el tipo solo se sabe después de preguntar si se puede).
    private let metodo: MetodoBiometrico = AppLock.metodo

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
            // En el iPad con el teclado arriba la marca se achica y «Entrar» queda a la vista (igual que Android).
            let corto = geo.size.height < NxAcceso.altoCorto || (geo.size.width >= 540 && focus != nil)
            let inset = geo.safeAreaInsets.top
            let columna = min(NxColumna.anchoEntrar, geo.size.width)
            ScrollView {
                VStack(spacing: 0) {
                    NxPanelMarca(insetSuperior: inset, corto: corto, margen: (geo.size.width - columna) / 2)
                    VStack(spacing: 0) {
                        hoja
                        demo
                            .padding(.top, NxSpacing.sectionGap)
                        // La versión, sin repetir la marca ni el aviso de privacidad (ya están arriba).
                        Text(NxAppMeta.versionLabel)
                            .font(NxType.labelSmall)
                            .foregroundStyle(NxColors.muted)
                            .padding(.top, NxSpacing.m)
                    }
                    .padding(.horizontal, NxSpacing.screenH)
                    .frame(maxWidth: columna)
                    .padding(.bottom, NxSpacing.xl)
                    .padding(.top, -NxAcceso.solapeHoja)
                }
                .frame(maxWidth: .infinity, minHeight: geo.size.height + inset, alignment: .top)
            }
            .ignoresSafeArea(edges: .top)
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

    // MARK: Hoja del formulario

    private var hoja: some View {
        let forma = RoundedRectangle(cornerRadius: NxAcceso.radioHoja, style: .continuous)
        return VStack(spacing: 0) {
            Text("Iniciar sesión")
                .font(NxFont.titulo(30, relativeTo: .largeTitle))
                .tracking(-0.6)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
            Text("Entra con tu correo de empresa")
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg2)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.top, NxSpacing.xs)

            if !quickProfiles.isEmpty {
                accesoRapido
                    .padding(.top, NxSpacing.l)
            }

            etiquetaCampo("Correo de empresa")
                .padding(.top, NxSpacing.l)
            campoCorreo
                .padding(.top, 6)

            etiquetaCampo("Contraseña")
                .padding(.top, NxSpacing.m)
            campoContrasena
                .padding(.top, 6)
            // No hay autoservicio para restablecerla (el API solo la restablece un administrador):
            // se dice cómo salir del paso en vez de ofrecer un enlace que no existe.
            Text("¿Olvidaste tu contraseña? Pide una nueva a tu administrador.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.fg2)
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
        .padding(.horizontal, 22)
        .padding(.vertical, 24)
        .frame(maxWidth: .infinity)
        .background(NxColors.card, in: forma)
        .overlay(forma.strokeBorder(NxColors.bordeDeTarjeta, lineWidth: 1))
        .shadow(color: Color.black.opacity(esquema == .dark ? 0.35 : 0.10), radius: 18, x: 0, y: -4)
    }

    private func etiquetaCampo(_ texto: String) -> some View {
        Text(texto)
            .font(NxV2Type.notaFuerte)
            .foregroundStyle(NxColors.fg2)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Un perfil guardado = una cara y su primer nombre; toca para escribir su correo. «Otra» deja el formulario vacío.
    private var accesoRapido: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("ACCESO RÁPIDO")
                .font(NxV2Type.notaFuerte)
                .tracking(0.6)
                .foregroundStyle(NxColors.fg2)
                .frame(maxWidth: .infinity, alignment: .leading)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(quickProfiles) { profile in
                        let elegido = email.trimmingCharacters(in: .whitespaces).lowercased() == profile.email.lowercased()
                        Button {
                            email = profile.email
                            errorMessage = nil
                            infoMessage = nil
                            NxHaptics.tick()
                        } label: {
                            fichaPerfil(
                                nombre: profile.displayName,
                                texto: BiometriaOfertaReglas.primerNombre(profile.nombre, correo: profile.email),
                                elegido: elegido
                            )
                        }
                        .buttonStyle(NxPressableStyle())
                        .accessibilityLabel("Entrar como \(profile.displayName)")
                        .accessibilityAddTraits(elegido ? .isSelected : [])
                    }
                    Button {
                        email = ""
                        password = ""
                        errorMessage = nil
                        infoMessage = nil
                        focus = .correo
                    } label: {
                        fichaOtra
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityLabel("Entrar con otra cuenta")
                }
            }
        }
    }

    /// Píldora de 48 pt: la cara (34) y el primer nombre.
    private func fichaPerfil(nombre: String, texto: String, elegido: Bool) -> some View {
        HStack(spacing: 8) {
            NxAvatar(nombre: nombre, url: nil, size: 34, estilo: .persona)
            Text(texto)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
        }
        .padding(.leading, 7)
        .padding(.trailing, 14)
        .frame(minHeight: 48)
        .background(elegido ? NxColors.brandSoft : NxColors.sunken, in: Capsule())
        .overlay(Capsule().strokeBorder(elegido ? NxColors.brand : NxColors.border, lineWidth: elegido ? 2 : 1))
        .contentShape(Capsule())
    }

    private var fichaOtra: some View {
        HStack(spacing: 6) {
            Image(systemName: "plus")
                .font(.system(.subheadline, weight: .semibold))
                .accessibilityHidden(true)
            Text("Otra")
                .font(NxV2Type.secundarioFuerte)
        }
        .foregroundStyle(NxColors.fg2)
        .padding(.horizontal, 16)
        .frame(minHeight: 48)
        .overlay(Capsule().strokeBorder(NxColors.borderStrong, lineWidth: 1))
        .contentShape(Capsule())
    }

    /// Campo: 60 pt, radio 18, superficie de tarjeta, contorno `borderStrong` (de marca y de 2 con foco).
    private func caja<Content: View>(enfocado: Bool, @ViewBuilder _ content: () -> Content) -> some View {
        content()
            .frame(maxWidth: .infinity, minHeight: 60, alignment: .leading)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(enfocado ? NxColors.brand : NxColors.borderStrong, lineWidth: enfocado ? 2 : 1)
            )
    }

    /// Solo el recorrido de capturas lo pide: sin esto, iOS tapa la app con «¿Guardar contraseña?».
    private static let sinGuardarClave = ProcessInfo.processInfo.environment["NEXARA_SIN_GUARDAR_CLAVE"] == "1"

    private var campoCorreo: some View {
        caja(enfocado: focus == .correo) {
            TextField("", text: $email, prompt: Text(verbatim: "nombre@nexara.com.mx").foregroundColor(NxColors.muted))
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .textInputAutocapitalization(.never)
                .keyboardType(.emailAddress)
                .textContentType(Self.sinGuardarClave ? .oneTimeCode : .username)
                .autocorrectionDisabled()
                .submitLabel(.next)
                .focused($focus, equals: .correo)
                .onSubmit { focus = .contrasena }
                .disabled(trabajando)
                .padding(.horizontal, 18)
                .accessibilityLabel("Correo de empresa")
                .accessibilityIdentifier("login_email")
        }
    }

    private var campoContrasena: some View {
        caja(enfocado: focus == .contrasena) {
            HStack(spacing: 0) {
                Group {
                    if showPassword {
                        TextField("", text: $password, prompt: Text("Tu contraseña").foregroundColor(NxColors.muted))
                    } else {
                        SecureField("", text: $password, prompt: Text("Tu contraseña").foregroundColor(NxColors.muted))
                    }
                }
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textContentType(Self.sinGuardarClave ? .oneTimeCode : .password)
                .submitLabel(.go)
                .focused($focus, equals: .contrasena)
                .onSubmit {
                    guard canSubmit else { return }
                    Task { await doLogin() }
                }
                .disabled(trabajando)
                .padding(.leading, 18)
                .accessibilityLabel("Contraseña")
                .accessibilityIdentifier("login_password")
                Button { showPassword.toggle() } label: {
                    Image(systemName: showPassword ? "eye.slash" : "eye")
                        .font(.system(.body))
                        .foregroundStyle(NxColors.fg2)
                        .frame(width: 52, height: 52)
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
                    .foregroundStyle(NxColors.fg2)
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

    /// El único primario. Sin correo y contraseña se ve apagado pero legible (`NxBotonMarca`); mientras entra dice «Entrando…».
    private var botonEntrar: some View {
        NxBotonMarca(isLoading ? "Entrando…" : "Entrar", loading: isLoading, enabled: canSubmit) {
            Task { await doLogin() }
        }
        .accessibilityIdentifier("login_submit")
    }

    /// Android: «Usar huella o código». En un iPhone con Face ID se dice Face ID.
    private var botonHuella: some View {
        let faceId = metodo == .faceID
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
            .foregroundColor(NxColors.fg2)
            + Text("Política de privacidad")
            .font(NxFont.texto(13, weight: .semibold, relativeTo: .footnote))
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
                .foregroundStyle(NxColors.fg2)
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
