import Foundation
import LiveKit

/// Un cuadro del mosaico: una persona, con su video si lo tiene prendido.
struct CuadroLlamada: Identifiable {
    let id: String
    let nombre: String
    let video: VideoTrack?
    let local: Bool
    let hablando: Bool
    var foto: String?
}

struct EstadoSala {
    var conectado = false
    var reconectando = false
    var microfono = true
    var camara = false
    var cuadros: [CuadroLlamada] = []
}

/// La sala de audio y video de una llamada: conectar, micrófono, cámara y a quién se ve. La usan por igual la llamada
/// del equipo (`LlamadasCentro`) y la del cliente en su portal (`LlamadaClienteCentro`). Gemela de `SalaVideo.kt`.
@MainActor
final class LlamadaSala {
    private(set) var estado = EstadoSala() { didSet { alCambiar(estado) } }
    private let room = Room()
    /// La foto de quien está en la sala, por como lo identifica el servidor («u:12» el personal).
    private let foto: (String) -> String?
    private let alCambiar: (EstadoSala) -> Void
    private var refresco: Task<Void, Never>?

    init(foto: @escaping (String) -> String? = { _ in nil }, alCambiar: @escaping (EstadoSala) -> Void) {
        self.foto = foto
        self.alCambiar = alCambiar
    }

    /// Conecta y prende el micrófono (y la cámara si es videollamada). Si no se puede, lanza el error de LiveKit.
    func conectar(_ pase: LlamadaPaseDto, microfono: Bool, camara: Bool) async throws {
        estado.microfono = microfono
        estado.camara = camara
        try await room.connect(url: pase.url ?? "", token: pase.token ?? "")
        if microfono { try await room.localParticipant.setMicrophone(enabled: true) }
        if camara { await ponerCamara(true) }
        estado.conectado = true
        refrescarSeguido()
    }

    /// El mosaico se arma del estado de la sala cada segundo (quién está, quién habla, quién prendió cámara).
    private func refrescarSeguido() {
        refresco = Task { [weak self] in
            while !Task.isCancelled {
                self?.refrescar()
                try? await Task.sleep(nanoseconds: 1_000_000_000)
            }
        }
    }

    func refrescar() {
        var nuevo = estado
        nuevo.reconectando = room.connectionState == .reconnecting
        nuevo.cuadros = [cuadro(room.localParticipant, nombre: "Tú", local: true)]
            + room.remoteParticipants.values
            .sorted { ($0.identity?.stringValue ?? "") < ($1.identity?.stringValue ?? "") }
            .map { cuadro($0, nombre: $0.name ?? "Invitado", local: false) }
        estado = nuevo
    }

    private func cuadro(_ p: Participant, nombre: String, local: Bool) -> CuadroLlamada {
        let identidad = p.identity?.stringValue
        return CuadroLlamada(
            id: identidad ?? nombre,
            nombre: nombre,
            // Con la cámara apagada queda el último cuadro congelado: se ven las iniciales.
            video: p.isCameraEnabled() ? p.firstCameraVideoTrack : nil,
            local: local,
            hablando: p.isSpeaking,
            foto: identidad.flatMap(foto)
        )
    }

    func ponerMicrofono(_ prendido: Bool) {
        guard estado.microfono != prendido else { return }
        estado.microfono = prendido
        Task {
            // Sin permiso de micrófono: el botón no se queda diciendo que se oye.
            do { try await room.localParticipant.setMicrophone(enabled: prendido) } catch { estado.microfono = !prendido }
        }
    }

    func alternarCamara() {
        let nuevo = !estado.camara
        estado.camara = nuevo
        Task { await ponerCamara(nuevo) }
    }

    /// Otra app la tiene ocupada o falta el permiso: el botón no se queda diciendo que está prendida.
    private func ponerCamara(_ prendida: Bool) async {
        do { try await room.localParticipant.setCamera(enabled: prendida) } catch { estado.camara = !prendida }
        if estado.conectado { refrescar() }
    }

    func voltearCamara() {
        guard let track = room.localParticipant.firstCameraVideoTrack as? LocalVideoTrack,
              let camara = track.capturer as? CameraCapturer else { return }
        Task { _ = try? await camara.switchCameraPosition() }
    }

    func cerrar() async {
        refresco?.cancel()
        refresco = nil
        await room.disconnect()
    }
}
