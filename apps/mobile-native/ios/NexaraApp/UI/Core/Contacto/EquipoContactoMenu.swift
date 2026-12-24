import SwiftUI

/// Pulsación larga en la fila de una persona de «Mi equipo»: «Escribir» y «Llamar» (tanda 2 de «funciones que faltan»,
/// 20-12-2026). Es hermano de `EscribirMenuContextual` (`UI/Chat/ChatAtajos.swift`, que no se toca): mismas reglas de
/// «Escribir» y la misma alerta si no se pudo abrir el chat; suma «Llamar» con el `telefono` que ya trae el tablero
/// (`TeamBoardUser.telefono`). Cada acción se esconde sola: sin Chat no hay «Escribir»; sin un número marcable
/// (`ContactoRules.urlLlamar`) o si la persona soy yo, no hay «Llamar».
struct EquipoContactoMenu: ViewModifier {
    let userId: Int?
    let telefono: String?

    @ObservedObject private var sesion = SessionStore.shared
    @Environment(\.openURL) private var openURL
    @State private var error: String?

    private var miId: Int? { sesion.currentUser.flatMap { Int($0.id) } }

    private var puedeEscribir: Bool {
        ChatAtajos.puedeEscribir(a: userId, miId: miId, tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser))
    }

    /// «Llamar» solo a otra persona y con un número que se pueda marcar.
    private var urlLlamar: URL? {
        guard let userId, userId > 0, userId != miId else { return nil }
        return ContactoRules.urlLlamar(telefono)
    }

    func body(content: Content) -> some View {
        content
            .contextMenu {
                if let userId, puedeEscribir {
                    Button {
                        Task { @MainActor in error = await ChatAtajos.escribir(a: userId) }
                    } label: {
                        Label("Escribir", systemImage: "bubble.left")
                    }
                }
                if let url = urlLlamar {
                    Button {
                        NxHaptics.tick()
                        openURL(url)
                    } label: {
                        Label("Llamar", systemImage: "phone")
                    }
                }
            }
            .alert(
                "No se pudo abrir el chat",
                isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })
            ) {
                Button("Aceptar", role: .cancel) { error = nil }
            } message: {
                Text(error ?? "")
            }
    }
}

/// «Escribir» como ícono de 44 pt en la fila de una persona del equipo (Android `NxEscribirIcono`). Sin Chat en la cuenta o
/// siendo uno mismo, no se pinta.
struct EquipoEscribirIcono: View {
    let userId: Int?
    let nombre: String

    @ObservedObject private var sesion = SessionStore.shared
    @State private var abriendo = false
    @State private var error: String?

    private var miId: Int? { sesion.currentUser.flatMap { Int($0.id) } }

    var body: some View {
        if let userId, ChatAtajos.puedeEscribir(a: userId, miId: miId, tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser)) {
            Button {
                NxHaptics.tick()
                abriendo = true
                Task { @MainActor in
                    error = await ChatAtajos.escribir(a: userId)
                    abriendo = false
                }
            } label: {
                Image(systemName: "bubble.left.fill")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(width: 36, height: 36)
                    .background(NxColors.brandSoft, in: Circle())
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(abriendo)
            .accessibilityLabel("Escribir a \(nombre.isEmpty ? "esta persona" : nombre)")
            .alert(
                "No se pudo abrir el chat",
                isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })
            ) {
                Button("Aceptar", role: .cancel) { error = nil }
            } message: {
                Text(error ?? "")
            }
        }
    }
}

extension View {
    /// Agrega «Escribir» y «Llamar» al menú de pulsación larga de una fila de persona del equipo.
    func equipoContactoMenu(userId: Int?, telefono: String?) -> some View {
        modifier(EquipoContactoMenu(userId: userId, telefono: telefono))
    }
}
