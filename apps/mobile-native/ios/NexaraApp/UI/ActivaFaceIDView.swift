import SwiftUI

/// «Activa Face ID» (20-12-2026, maqueta `pantallas-premium/login.html`): el paso 2 de 2 que aparece UNA sola vez, justo después
/// del primer inicio de sesión con éxito, si el teléfono tiene Face ID o Touch ID dados de alta (quien decide es
/// `AppState.rutaTrasEntrar` con `BiometriaOfertaReglas.debeOfrecer`).
///
/// - «Activar» pide Face ID al sistema para comprobar que funciona y deja encendido el «Bloqueo de app».
/// - «Ahora no» lo deja apagado. Las dos elecciones se anotan y no se vuelve a preguntar.
/// - Se cambia después en Mi perfil › «Bloqueo de app»: es el MISMO interruptor (`AppLock.isEnabled`).
///
/// Textos en español sencillo; claro y oscuro; se desplaza con letra de accesibilidad; los botones miden ≥ 52 pt.
struct ActivaFaceIDView: View {
    let onTerminar: () -> Void

    @State private var verificando = false
    @State private var aviso: String?
    private let metodo: MetodoBiometrico = AppLock.metodo

    var body: some View {
        ZStack {
            NxFondoProfundo().ignoresSafeArea()
            GeometryReader { geo in
                let glifo = NxAcceso.tamanoGlifo(alto: geo.size.height, base: 260)
                ScrollView {
                    VStack(spacing: 0) {
                        NxPasosAcceso()
                            .padding(.top, 20)

                        Spacer(minLength: 12)

                        VStack(spacing: 0) {
                            NxGlifoBiometrico(simbolo: metodo.simbolo, tamano: glifo)
                            Text(metodo.titulo)
                                .font(NxFont.titulo(32, relativeTo: .largeTitle))
                                .tracking(-0.8)
                                .foregroundStyle(NxColors.fg)
                                .multilineTextAlignment(.center)
                                .minimumScaleFactor(0.7)
                                .padding(.top, 8)
                                .accessibilityAddTraits(.isHeader)
                            Text(metodo.explicacion)
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(NxColors.fg2)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 8)
                                .padding(.top, 10)
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Image(systemName: "checkmark.shield.fill")
                                    .font(NxV2Type.nota)
                                    .foregroundStyle(NxColors.successText)
                                    .accessibilityHidden(true)
                                Text(metodo.privacidad(dispositivo: Self.dispositivo))
                                    .font(NxV2Type.nota)
                                    .foregroundStyle(NxColors.fg2)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .padding(.top, 16)
                            .accessibilityElement(children: .combine)
                        }

                        Spacer(minLength: 12)

                        VStack(spacing: 6) {
                            if let aviso {
                                Text(aviso)
                                    .font(NxV2Type.secundario)
                                    .foregroundStyle(NxColors.dangerText)
                                    .multilineTextAlignment(.center)
                                    .padding(.bottom, 4)
                                    .accessibilityIdentifier("activa-faceid-aviso")
                            }
                            NxBotonMarca(
                                metodo.botonActivar,
                                systemImage: metodo.simbolo,
                                loading: verificando,
                                enabled: !verificando
                            ) {
                                Task { await activar() }
                            }
                            .accessibilityIdentifier("activa-faceid-activar")
                            NxEnlaceAcceso(
                                texto: "Ahora no",
                                enabled: !verificando,
                                identificador: "activa-faceid-ahora-no"
                            ) {
                                terminar(activar: false)
                            }
                            Text("Puedes cambiarlo en Mi perfil › Bloqueo de app.")
                                .font(NxV2Type.nota)
                                .foregroundStyle(NxColors.fg2)
                                .multilineTextAlignment(.center)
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

    /// «iPhone» o «iPad», para «Tu rostro nunca sale de tu iPhone.».
    private static var dispositivo: String {
        UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
    }

    /// Anota la elección (para no volver a preguntar) y deja el interruptor «Bloqueo de app» como se eligió.
    private func terminar(activar: Bool) {
        AppLock.isEnabled = BiometriaOfertaReglas.bloqueoTrasElegir(activar: activar)
        AppLock.yaSeOfrecio = true
        onTerminar()
    }

    /// Pide Face ID (o Touch ID) al sistema. Si se cancela o falla, la persona se queda aquí sin perder nada.
    @MainActor
    private func activar() async {
        guard !verificando else { return }
        verificando = true
        aviso = nil
        defer { verificando = false }
        var resultado = await AppLock.authenticate(reason: BiometriaOfertaReglas.motivoActivar)
        if resultado == .reintentar {
            try? await Task.sleep(nanoseconds: 600_000_000)
            resultado = await AppLock.authenticate(reason: BiometriaOfertaReglas.motivoActivar)
        }
        if resultado == .ok {
            NxHaptics.exito()
            terminar(activar: true)
        } else {
            aviso = BiometriaOfertaReglas.avisoNoConfirmado
        }
    }
}
