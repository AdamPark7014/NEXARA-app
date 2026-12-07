import SwiftUI

/// Banda de conexión de arriba (Android `OfflineBanner`, ronda 8): fondo suave ámbar con nube tachada sin red,
/// suave azul con nube de subida si hay pendientes; primer renglón seminegrita en el color del tono, el segundo
/// en fg2, línea fina abajo. El fondo llega hasta la barra de estado, como `statusBarsPadding` en Android.
/// Un dato por renglón. Con red y pendientes, toda la banda es el botón «Reintentar»
/// (el mismo `replay`); sin red no se ofrece, porque el envío no sale.
struct OfflineBanner: View {
    @ObservedObject private var network = NetworkMonitor.shared
    /// La banda vive en `RootView` y no se recrea al cambiar de cuenta: se mira la sesión para recontar.
    @ObservedObject private var session = SessionStore.shared
    @State private var pending = 0
    @State private var syncing = false

    private static let ambar = NxColors.warningText
    private static let azul = NxColors.infoText

    var body: some View {
        Group {
            if DemoMode.isActive {
                // Modo demostración: nada sale del teléfono, no hay banda de conexión.
                EmptyView()
            } else if !network.isOnline || pending > 0 {
                banda(
                    lineas(online: network.isOnline, pending: pending),
                    online: network.isOnline,
                    reintentar: network.isOnline && pending > 0
                )
            }
        }
        .task {
            pending = OfflineMutationQueue.shared.pendingCount
        }
        // La cola avisa desde donde la toque el reenvío (fuera del hilo principal): se recibe en el principal.
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            pending = OfflineMutationQueue.shared.pendingCount
        }
        // `pendingCount` cuenta lo de la cuenta en sesión. Al entrar otra cuenta (o al salir) ese número
        // cambia aunque la cola no se haya movido, y la banda no se entera por el aviso de la cola.
        .onChange(of: DuenoDeCola.clave(session.currentUser)) { _, _ in
            pending = OfflineMutationQueue.shared.pendingCount
        }
    }

    private func lineas(online: Bool, pending: Int) -> [String] {
        if !online && pending > 0 {
            return ["Sin conexión", "\(pending) en cola (incl. fotos)"]
        }
        if !online {
            return ["Sin conexión", "cambios y fotos se encolan localmente"]
        }
        if pending > 0 {
            return ["Pendientes de sync: \(pending)"]
        }
        return []
    }

    @ViewBuilder
    private func banda(_ lineas: [String], online: Bool, reintentar: Bool) -> some View {
        let tono = online ? Self.azul : Self.ambar
        let contenido = VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 10) {
                Image(systemName: online ? "icloud.and.arrow.up" : "icloud.slash")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(tono)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    ForEach(Array(lineas.enumerated()), id: \.offset) { i, linea in
                        Text(linea)
                            .font(.system(size: i == 0 ? 13 : 12, weight: i == 0 ? .semibold : .regular))
                            .foregroundStyle(i == 0 ? tono : NxColors.fg2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if reintentar {
                    Text(syncing ? "Enviando…" : "Reintentar")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(tono)
                        .fixedSize()
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            Rectangle().fill(NxColors.border).frame(height: 0.5)
        }
        .background((online ? NxColors.infoSoft : NxColors.warningSoft).ignoresSafeArea(edges: .top))
        if reintentar {
            // Toda la banda es el botón, como antes: el área táctil no se encoge al renglón «Reintentar».
            Button {
                guard !syncing else { return }
                Task {
                    syncing = true
                    await OfflineSyncCoordinator.shared.replay()
                    pending = OfflineMutationQueue.shared.pendingCount
                    syncing = false
                }
            } label: {
                contenido.contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("Reintenta enviar los cambios pendientes")
        } else {
            contenido
                .accessibilityAddTraits(.isStaticText)
        }
    }
}

extension Notification.Name {
    static let nexaraOfflineQueueChanged = Notification.Name("nexara.offline.queue.changed")
    /// El teléfono dejó de intentar mandar una mutación guardada (el servidor la rechazó o se agotaron
    /// los intentos). `userInfo["id"]` es el id de la cola. Se avisa antes de sacarla de la cola.
    static let nexaraOfflineMutationDiscarded = Notification.Name("nexara.offline.mutation.discarded")
}
