import Foundation

/// Sube las partes de una grabación EN ORDEN: si no hay señal reintenta (3 s, 6 s… hasta 30 s) y despierta en cuanto vuelve la
/// red. Un rechazo que no se arregla reintentando (409, 413…) tira esa parte con un aviso. Lo que no alcanzó a subir queda en
/// disco. La usan la grabación en curso y la reunión que encontró audio de antes en el teléfono.
@MainActor
final class ColaDePartes: ObservableObject {
    struct Parte: Equatable {
        let datos: GrabacionReglas.DatosDeParte
        let archivo: URL
    }

    @Published private(set) var porSubir = 0
    @Published private(set) var sinRed = false
    /// Por qué el servidor no aceptó una parte.
    @Published private(set) var aviso: String?

    private let subir: (Parte, Data) async throws -> Void
    private let hayRed: () -> Bool
    private let esperarUnSegundo: () async -> Void
    private var pendientes: [Parte] = [] { didSet { porSubir = pendientes.count } }
    private var tarea: Task<Void, Never>?

    init(
        subir: @escaping (Parte, Data) async throws -> Void,
        hayRed: @escaping () -> Bool,
        esperarUnSegundo: @escaping () async -> Void = { try? await Task.sleep(nanoseconds: 1_000_000_000) }
    ) {
        self.subir = subir
        self.hayRed = hayRed
        self.esperarUnSegundo = esperarUnSegundo
    }

    convenience init(reunionId: Int) {
        self.init(
            subir: { parte, audio in
                try await ReunionesRepository.shared.subirParte(
                    reunionId: reunionId, parte: parte.datos.numero, inicioMs: parte.datos.inicioMs, duracionMs: parte.datos.duracionMs, audio: audio
                )
            },
            hayRed: { NetworkMonitor.shared.isOnline }
        )
    }

    func agregar(_ partes: [Parte]) {
        let ya = Set(pendientes.map(\.datos.numero))
        pendientes = (pendientes + partes.filter { !ya.contains($0.datos.numero) }).sorted { $0.datos.numero < $1.datos.numero }
        arrancar()
    }

    /// Espera a que suba todo; termina antes si se detiene.
    func esperar() async {
        arrancar()
        while let actual = tarea { await actual.value }
    }

    /// Deja de insistir: lo que falta sigue en el teléfono.
    func detener() {
        tarea?.cancel()
        tarea = nil
        pendientes = []
        sinRed = false
    }

    private func arrancar() {
        guard tarea == nil, !pendientes.isEmpty else { return }
        tarea = Task { [weak self] in
            await self?.vaciar()
            if !Task.isCancelled { self?.tarea = nil }
        }
    }

    private func vaciar() async {
        var espera = GrabacionReglas.esperaInicialSegundos
        while !Task.isCancelled, let parte = pendientes.first {
            guard let audio = try? Data(contentsOf: parte.archivo), !audio.isEmpty else {
                quitar(parte)
                continue
            }
            do {
                try await subir(parte, audio)
                if Task.isCancelled { return }
                quitar(parte)
                sinRed = false
                espera = GrabacionReglas.esperaInicialSegundos
            } catch {
                if Task.isCancelled { return }
                if let api = error as? ApiError, case .http(let codigo, _) = api, GrabacionReglas.esRechazoDefinitivo(codigo: codigo) {
                    quitar(parte)
                    aviso = codigo == 409
                        ? "La grabación ya estaba cerrada: una parte del audio no se pudo agregar."
                        : api.toUserMessage(fallback: "El servidor no aceptó una parte del audio.")
                    continue
                }
                sinRed = true
                await esperarAReintentar(segundos: espera)
                espera = GrabacionReglas.esperaSiguiente(espera)
            }
        }
    }

    private func quitar(_ parte: Parte) {
        pendientes.removeAll { $0.datos.numero == parte.datos.numero }
        try? FileManager.default.removeItem(at: parte.archivo)
    }

    /// Entre reintentos; se corta si vuelve la señal.
    private func esperarAReintentar(segundos: Int) async {
        var estabaSinRed = !hayRed()
        for _ in 0..<segundos {
            await esperarUnSegundo()
            if Task.isCancelled { return }
            let enLinea = hayRed()
            if estabaSinRed, enLinea { return }
            estabaSinRed = !enLinea
        }
    }
}
