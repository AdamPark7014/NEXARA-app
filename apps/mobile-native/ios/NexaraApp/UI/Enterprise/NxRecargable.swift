import Combine
import SwiftUI

extension View {
    /// `refreshable` y, además, relee sola la lista cuando vuelve la señal y sale lo que esperaba en el teléfono:
    /// lo pedido sin red aparece sin salir y volver a entrar. Gemelo de `NxAlSalirLaCola` en Android.
    func nxRecargable(_ accion: @escaping @Sendable () async -> Void) -> some View {
        refreshable(action: accion).modifier(NxAlSalirLaCola { _ in await accion() })
    }

    /// Lo que se hizo sin señal ya salió; recibe cuántos envíos siguen esperando.
    func nxAlSalirLaCola(_ accion: @escaping @Sendable (Int) async -> Void) -> some View {
        modifier(NxAlSalirLaCola(accion: accion))
    }
}

private struct NxAlSalirLaCola: ViewModifier {
    let accion: @Sendable (Int) async -> Void
    @State private var pendientes = 0

    func body(content: Content) -> some View {
        content
            .onAppear { pendientes = OfflineMutationQueue.shared.loadDeLaSesion().count }
            // Salen varios seguidos: se relee una vez, al terminar.
            .onReceive(
                NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                    .debounce(for: .milliseconds(800), scheduler: RunLoop.main)
            ) { _ in
                let quedan = OfflineMutationQueue.shared.loadDeLaSesion().count
                let salieron = quedan < pendientes
                pendientes = quedan
                if salieron { Task { await accion(quedan) } }
            }
    }
}
