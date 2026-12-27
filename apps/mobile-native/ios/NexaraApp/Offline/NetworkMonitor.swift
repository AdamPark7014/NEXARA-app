import Foundation
import Network

/// Con mala señal el teléfono dice que hay red, la lectura falla y se enseña lo último guardado: aquí se anota, para decirlo.
/// Se quita cuando el servidor contesta algo que se pidió después; una respuesta que ya venía en camino no cuenta.
struct LecturaGuardada {
    private(set) var viendo = false
    private var marca: TimeInterval = -1

    mutating func guardada(ahora: TimeInterval) {
        marca = max(marca, ahora)
        viendo = true
    }

    mutating func contesto(pedidaEn: TimeInterval) {
        if pedidaEn >= marca { viendo = false }
    }
}

/// Paridad con Android `NetworkMonitor`.
@MainActor
final class NetworkMonitor: ObservableObject {
    static let shared = NetworkMonitor()

    @Published private(set) var isOnline = true
    @Published private(set) var viendoGuardado = false
    private var lectura = LecturaGuardada()

    private let monitor = NWPathMonitor()
    private var started = false

    private init() {}

    func leyoGuardado(ahora: TimeInterval) {
        lectura.guardada(ahora: ahora)
        if !viendoGuardado { viendoGuardado = true }
    }

    func contesto(pedidaEn: TimeInterval) {
        lectura.contesto(pedidaEn: pedidaEn)
        if viendoGuardado != lectura.viendo { viendoGuardado = lectura.viendo }
    }

    func start() {
        guard !started else { return }
        started = true
        monitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in
                let online = path.status == .satisfied
                let wasOffline = self?.isOnline == false
                self?.isOnline = online
                if online && wasOffline {
                    await OfflineSyncCoordinator.shared.replay()
                    NxReintento.pedir()
                }
            }
        }
        monitor.start(queue: DispatchQueue(label: "mx.nexara.network"))
    }
}
