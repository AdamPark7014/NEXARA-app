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
    @State private var rechazadas = 0
    @State private var revisando = false
    @State private var syncing = false
    @State private var guardado = false

    private static let ambar = NxColors.warningText
    private static let azul = NxColors.infoText

    var body: some View {
        Group {
            if DemoMode.isActive {
                // Modo demostración: nada sale del teléfono, no hay banda de conexión.
                EmptyView()
            } else if !network.isOnline || pending > 0 || rechazadas > 0 || guardado {
                banda(
                    lineas(online: network.isOnline, pending: pending),
                    online: network.isOnline,
                    reintentar: network.isOnline && pending > 0
                )
            }
        }
        // Mientras quede algo por enviar y haya señal, se vuelve a intentar: antes solo salía al cambiar la conexión, y con señal
        // débil (o al abrir la app con pendientes) un cambio se quedaba en el teléfono hasta que alguien tocara «Reintentar».
        .task(id: "\(network.isOnline)-\(pending > 0)-\(DuenoDeCola.clave(session.currentUser) ?? "")") {
            contar()
            while !Task.isCancelled, network.isOnline, pending > 0 {
                // Suelta de esta tarea: si la vista cambia a media cola, el envío que va en camino no se corta.
                await Task { await OfflineSyncCoordinator.shared.replay() }.value
                contar()
                try? await Task.sleep(nanoseconds: ReglasDeCola.revisarCadaSeg * 1_000_000_000)
            }
        }
        // Con señal que va y viene, el aviso se queda un momento: si no, la pantalla brincaría con cada respuesta.
        .task(id: network.viendoGuardado) {
            if !network.viendoGuardado {
                do { try await Task.sleep(nanoseconds: 4_000_000_000) } catch { return }
            }
            guardado = network.viendoGuardado
        }
        .sheet(isPresented: $revisando) {
            NavigationStack {
                OfflineQueueView()
                    .navigationTitle("Cambios por enviar")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Cerrar") { revisando = false }
                        }
                    }
            }
        }
        // La cola avisa desde donde la toque el reenvío (fuera del hilo principal): se recibe en el principal.
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            contar()
        }
        // `pendingCount` cuenta lo de la cuenta en sesión. Al entrar otra cuenta (o al salir) ese número
        // cambia aunque la cola no se haya movido, y la banda no se entera por el aviso de la cola.
        .onChange(of: DuenoDeCola.clave(session.currentUser)) { _, _ in
            contar()
        }
    }

    private func contar() {
        pending = OfflineMutationQueue.shared.pendingCount
        rechazadas = OfflineMutationQueue.shared.rechazadas
    }

    private func lineas(online: Bool, pending: Int) -> [String] {
        if !online && pending > 0 {
            return ["Sin conexión", "\(pending) por enviar (con fotos)"]
        }
        if !online {
            return ["Sin conexión", "Tus cambios y fotos se enviarán al volver la señal"]
        }
        // Lo que el servidor negó va antes que lo que está por salir: eso no se arregla solo.
        if rechazadas > 0 {
            return [
                rechazadas == 1 ? "Un cambio no se pudo enviar" : "\(rechazadas) cambios no se pudieron enviar",
                "Siguen guardados en tu teléfono"
            ]
        }
        if guardado {
            return [
                "El servidor no contesta",
                pending > 0 ? "Ves lo último guardado · \(pending) por enviar" : "Ves lo último guardado; puede haber cambiado"
            ]
        }
        if pending > 0 {
            return ["Pendientes de enviar: \(pending)"]
        }
        return []
    }

    @ViewBuilder
    private func banda(_ lineas: [String], online: Bool, reintentar: Bool) -> some View {
        let revisar = online && rechazadas > 0
        let suave = online && !revisar && !guardado
        let tono = suave ? Self.azul : Self.ambar
        let contenido = VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 10) {
                Image(systemName: suave ? "icloud.and.arrow.up" : "icloud.slash")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(tono)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    ForEach(Array(lineas.enumerated()), id: \.offset) { i, linea in
                        Text(linea)
                            .font(NxFont.fijo(size: i == 0 ? 13 : 12, weight: i == 0 ? .semibold : .regular))
                            .foregroundStyle(i == 0 ? tono : NxColors.fg2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if revisar {
                    Text("Revisar")
                        .font(NxFont.fijo(size: 13, weight: .semibold))
                        .foregroundStyle(tono)
                        .fixedSize()
                } else if reintentar {
                    Text(syncing ? "Enviando…" : "Reintentar")
                        .font(NxFont.fijo(size: 13, weight: .semibold))
                        .foregroundStyle(tono)
                        .fixedSize()
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            Rectangle().fill(NxColors.border).frame(height: 0.5)
        }
        .background((suave ? NxColors.infoSoft : NxColors.warningSoft).ignoresSafeArea(edges: .top))
        if revisar {
            Button { revisando = true } label: {
                contenido.contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("Abre los cambios que no se pudieron enviar")
        } else if reintentar {
            // Toda la banda es el botón, como antes: el área táctil no se encoge al renglón «Reintentar».
            Button {
                guard !syncing else { return }
                Task {
                    syncing = true
                    await OfflineSyncCoordinator.shared.replay(forzar: true)
                    contar()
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
