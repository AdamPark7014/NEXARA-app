import SwiftUI
import UIKit

// MARK: - Perfil premium: las pantallas de Preferencias que no son Avisos ni Seguridad (20-12-2026)
//
//  · Apariencia: el tema (claro, oscuro, automático) y el tamaño de letra, las mismas piezas de siempre (`PerfilTemaView`,
//    `PerfilTamanoDeLetraView`), ahora en su propia pantalla.
//  · Privacidad y datos: «Cambios por enviar» (la cola sin conexión), el permiso de lectura de fotos con IA y la política.
//  · Ayuda y soporte: abre la página de contacto que ya usa la app y copia, a petición, los datos del equipo para pasarlos a
//    soporte. No se inventan teléfonos ni correos: solo lo que la app ya trae (`NxAppMeta`).

// MARK: Apariencia

struct PerfilAparienciaView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                PerfilTemaView()
                PerfilTamanoDeLetraView()
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxScreenBackground()
    }
}

// MARK: Privacidad y datos

struct PerfilPrivacidadView: View {
    // Sin leer disco al armar el destino del NavigationLink: valores fijos y la lectura real en `.onAppear`.
    @State private var pendientes = 0
    @State private var lecturaIaPermitida = false
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxAgrupada(titulo: "Tus datos") {
                    NavigationLink {
                        OfflineQueueView()
                            .nxBrandNavBar(title: "Cambios por enviar")
                    } label: {
                        NxFila(
                            titulo: "Cambios por enviar",
                            subtitulo: PerfilV2Rules.textoCola(pendientes: pendientes),
                            chevron: true,
                            leading: { PerfilIconoTinta(simbolo: "arrow.triangle.2.circlepath", tinta: PerfilTintas.datos, lado: 32) },
                            trailing: { EmptyView() }
                        )
                        .accessibilityElement(children: .combine)
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityIdentifier("perfil-cambios-por-enviar")
                    if lecturaIaPermitida {
                        NxAgrupadaDivisor()
                        NxFila(
                            titulo: "Lectura de fotos con IA",
                            subtitulo: "Está permitida en esta app",
                            leading: { PerfilIconoTinta(simbolo: "sparkles", tinta: PerfilTintas.apariencia, lado: 32) },
                            trailing: {
                                Button {
                                    PermisoLecturaIa.quitar()
                                    lecturaIaPermitida = false
                                    NxHaptics.tick()
                                } label: {
                                    Text("Quitar permiso")
                                        .font(NxV2Type.secundarioFuerte)
                                        .foregroundStyle(NxColors.brandText)
                                        .nxTapTarget()
                                }
                                .buttonStyle(.plain)
                                .accessibilityIdentifier("perfil-quitar-lectura-ia")
                            }
                        )
                    }
                }
                NxAgrupada(titulo: "Legal", pie: "Tu cuenta la crea tu organización. Para darla de baja usa «Eliminar mi cuenta» al final de Mi perfil.") {
                    Button {
                        openURL(NxAppMeta.privacidadURL)
                    } label: {
                        NxFila(
                            titulo: "Política de privacidad",
                            subtitulo: "Cómo cuidamos tus datos",
                            leading: { PerfilIconoTinta(simbolo: "hand.raised.fill", tinta: PerfilTintas.privacidad, lado: 32) },
                            trailing: {
                                Image(systemName: "arrow.up.right")
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                        )
                        .accessibilityElement(children: .combine)
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityHint("Abre la página en el navegador")
                    .accessibilityIdentifier("perfil-politica-privacidad")
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxScreenBackground()
        .onAppear {
            pendientes = OfflineMutationQueue.shared.pendingCount
            lecturaIaPermitida = PermisoLecturaIa.concedido
        }
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            pendientes = OfflineMutationQueue.shared.pendingCount
        }
    }
}

// MARK: Ayuda y soporte

struct PerfilAyudaView: View {
    @State private var copiado = false
    @Environment(\.openURL) private var openURL

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxAgrupada(
                    titulo: "Soporte",
                    pie: "Si algo falla, copia los datos del equipo y pégalos al escribirnos: así encontramos el problema más rápido."
                ) {
                    Button {
                        openURL(NxAppMeta.soporteURL)
                    } label: {
                        NxFila(
                            titulo: "Contactar a soporte",
                            subtitulo: "Abre la página de contacto de NEXARA",
                            leading: { PerfilIconoTinta(simbolo: "bubble.left.and.bubble.right.fill", tinta: PerfilTintas.ayuda, lado: 32) },
                            trailing: {
                                Image(systemName: "arrow.up.right")
                                    .font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(NxColors.muted)
                                    .accessibilityHidden(true)
                            }
                        )
                        .accessibilityElement(children: .combine)
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityHint("Abre la página en el navegador")
                    .accessibilityIdentifier("perfil-contactar-soporte")
                    NxAgrupadaDivisor()
                    Button {
                        copiarDatos()
                    } label: {
                        NxFila(
                            titulo: copiado ? "Datos copiados" : "Copiar datos del equipo",
                            subtitulo: "Versión de la app, tu equipo y tu cuenta",
                            leading: {
                                PerfilIconoTinta(
                                    simbolo: copiado ? "checkmark" : "doc.on.doc.fill",
                                    tinta: copiado ? PerfilTintas.nomina : PerfilTintas.datos,
                                    lado: 32
                                )
                            },
                            trailing: { EmptyView() }
                        )
                        .accessibilityElement(children: .combine)
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityIdentifier("perfil-copiar-datos-soporte")
                }
                NxAgrupada(titulo: "Sobre NEXARA") {
                    NxFila(
                        titulo: "Versión de la app",
                        leading: { PerfilIconoTinta(simbolo: "info.circle.fill", tinta: PerfilTintas.privacidad, lado: 32) },
                        trailing: {
                            Text(NxAppMeta.versionLabel)
                                .font(NxV2Type.cuerpo)
                                .monospacedDigit()
                                .foregroundStyle(NxColors.fg2)
                        }
                    )
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxScreenBackground()
    }

    private func copiarDatos() {
        let texto = PerfilPremiumRules.datosParaSoporte(
            version: NxAppMeta.versionLabel,
            modelo: DeviceIdentity.marketingName,
            sistema: UIDevice.current.systemVersion,
            correo: SessionStore.shared.currentUser?.email
        )
        UIPasteboard.general.string = texto
        NxHaptics.exito()
        copiado = true
        UIAccessibility.post(notification: .announcement, argument: "Datos copiados")
        Task {
            try? await Task.sleep(nanoseconds: 2_500_000_000)
            copiado = false
        }
    }
}
