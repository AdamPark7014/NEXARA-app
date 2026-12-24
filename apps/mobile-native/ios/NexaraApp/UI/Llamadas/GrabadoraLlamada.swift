import AVFoundation
import LiveKit
import UIKit

/// Graba la llamada para su minuta, igual que la web: mezcla tu voz y la de los demás y sube una parte por minuto; al
/// colgar, el servidor escribe la minuta. Solo la usa el aparato al que le toca (`LlamadaMinuta.meTocaGrabar`). Gemela de
/// `GrabadoraLlamada.kt`.
@MainActor
final class GrabadoraLlamada {
    private static let parteMs: Int64 = 60_000

    private let contestadaMs: Int64
    private let subir: @Sendable (ParteLlamada) async throws -> Void
    private var inicioParteMs: Int64
    private let mezcla: MezcladorLlamada
    /// LiveKit no los retiene: viven aquí mientras se graba.
    private let miVoz: OidoLlamada
    private let losDemas: OidoLlamada
    private var trabajo: Task<Void, Never>?

    init(contestada: Date, microfono: Bool, subir: @escaping @Sendable (ParteLlamada) async throws -> Void) {
        contestadaMs = Int64(contestada.timeIntervalSince1970 * 1000)
        self.subir = subir
        let ahora = Self.ahoraMs()
        inicioParteMs = ahora
        let mezcla = MezcladorLlamada(inicioMs: ahora)
        self.mezcla = mezcla
        miVoz = OidoLlamada("yo", mezcla)
        losDemas = OidoLlamada("ellos", mezcla)
        miVoz.oye = microfono
    }

    /// Con el micrófono en silencio tu voz no entra: LiveKit deja de mandarla, pero el teléfono la puede seguir captando.
    func microfono(_ prendido: Bool) { miVoz.oye = prendido }

    func iniciar() {
        AudioManager.shared.add(localAudioRenderer: miVoz)
        AudioManager.shared.add(remoteAudioRenderer: losDemas)
        trabajo = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                guard let self, !Task.isCancelled else { return }
                if Self.ahoraMs() - self.inicioParteMs >= Self.parteMs { self.entregar() }
            }
        }
    }

    /// Suelta los micrófonos y entrega lo que faltaba. Se llama antes de cerrar la sala; sube aunque ya se haya colgado.
    func terminar() {
        trabajo?.cancel()
        AudioManager.shared.remove(localAudioRenderer: miVoz)
        AudioManager.shared.remove(remoteAudioRenderer: losDemas)
        entregar()
    }

    /// Corta lo mezclado hasta ahora y lo sube aparte, con unos segundos extra si la app se va al fondo.
    private func entregar() {
        let inicio = inicioParteMs, fin = Self.ahoraMs(), contestadaMs = contestadaMs, subir = subir
        let pcm = mezcla.cortar(fin)
        inicioParteMs = fin
        // Menos de un segundo no es audio que sirva.
        guard fin - inicio >= 1_000 else { return }
        let permiso = PermisoDeFondo("nexara-minuta-llamada")
        Task.detached(priority: .utility) {
            if let audio = try? CodificadorM4a.codificar(pcm) {
                await Self.insistir(ParteLlamada(
                    numero: LlamadaMinuta.numeroDeParte(ahoraMs: inicio, contestadaMs: contestadaMs),
                    inicioMs: max(inicio - contestadaMs, 0),
                    duracionMs: fin - inicio,
                    audio: audio
                ), subir)
            }
            await permiso.soltar()
        }
    }

    /// Con mala señal insiste tres veces; si no pasa, esa parte se pierde y la llamada sigue.
    private nonisolated static func insistir(_ parte: ParteLlamada, _ subir: @Sendable (ParteLlamada) async throws -> Void) async {
        for intento in 1...3 {
            do { return try await subir(parte) } catch {
                print("Minuta: parte \(parte.numero), intento \(intento): \(error.localizedDescription)")
                try? await Task.sleep(nanoseconds: UInt64(intento) * 2_000_000_000)
            }
        }
    }

    private nonisolated static func ahoraMs() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }
}

/// Lo que oye un lado de la llamada. LiveKit lo llama desde su hilo de audio, cada 10 ms.
private final class OidoLlamada: NSObject, AudioRenderer, @unchecked Sendable {
    private let clave: String
    private let mezcla: MezcladorLlamada
    private let candado = NSLock()
    private var abierto = true

    init(_ clave: String, _ mezcla: MezcladorLlamada) {
        self.clave = clave
        self.mezcla = mezcla
    }

    var oye: Bool {
        get { candado.withLock { abierto } }
        set { candado.withLock { abierto = newValue } }
    }

    func render(pcmBuffer: AVAudioPCMBuffer) {
        guard oye else { return }
        mezcla.agregar(clave, CodificadorM4a.unaPista(pcmBuffer), hz: Int(pcmBuffer.format.sampleRate), ahoraMs: Int64(Date().timeIntervalSince1970 * 1000))
    }
}

/// Unos segundos más para terminar de subir si la persona se va a otra app justo al colgar.
@MainActor
private final class PermisoDeFondo {
    private var id = UIBackgroundTaskIdentifier.invalid

    init(_ nombre: String) {
        id = UIApplication.shared.beginBackgroundTask(withName: nombre) { [weak self] in
            MainActor.assumeIsolated { self?.soltar() }
        }
    }

    func soltar() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
