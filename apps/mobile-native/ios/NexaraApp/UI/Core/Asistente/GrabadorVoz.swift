import AVFoundation
import UIKit

// Dictado de «Asignar con IA y por voz» (dirección v2, punto 4). Graba con `AVAudioRecorder` (AAC en m4a, mono,
// 16 kHz: voz, no música) y entrega un archivo temporal que se sube a `POST ai/voz/transcribir`. El archivo vive
// en la carpeta temporal y se borra al subirlo o al cancelar: el audio no se guarda en el teléfono ni en el
// servidor. Es el gemelo de `GrabadorVoz.kt` de Android.
//
// Elegido sobre `SFSpeechRecognizer`: el transcriptor propio conoce los nombres de la empresa (clientes, sucursales,
// personas) y no depende del dictado de Apple (ni pide otro permiso).
//
// No toca `ChatNotaGrabador` (la nota de voz del chat): son dos usos distintos con topes distintos.

enum AsistentePermisoMicrofono: Equatable {
    case noPreguntado, concedido, negado
}

@MainActor
final class GrabadorVoz {
    private var grabadora: AVAudioRecorder?
    private var inicio: Date?

    /// Hay una grabación abierta (aunque el sistema ya la haya cortado).
    var grabando: Bool { grabadora != nil }

    /// La grabadora sigue captando. Falso cuando llegó al tope de dos minutos o el sistema la cortó (una llamada).
    var sigueGrabando: Bool { grabadora?.isRecording ?? false }

    // MARK: Permiso

    static func permiso() -> AsistentePermisoMicrofono {
        switch AVAudioApplication.shared.recordPermission {
        case .granted: return .concedido
        case .denied: return .negado
        default: return .noPreguntado
        }
    }

    /// Sale el aviso del sistema. Devuelve si la persona lo concedió.
    static func pedirPermiso() async -> Bool {
        await withCheckedContinuation { (continuacion: CheckedContinuation<Bool, Never>) in
            AVAudioApplication.requestRecordPermission { otorgado in
                continuacion.resume(returning: otorgado)
            }
        }
    }

    static func abrirAjustes() {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return }
        UIApplication.shared.open(url)
    }

    // MARK: Grabar

    /// Empieza a grabar. Falso si no se pudo abrir el micrófono (ya está en uso, llamada en curso…).
    func iniciar() -> Bool {
        guard grabadora == nil else { return false }
        do {
            let sesion = AVAudioSession.sharedInstance()
            try sesion.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try sesion.setActive(true)
            let destino = FileManager.default.temporaryDirectory
                .appendingPathComponent("dictado-\(UUID().uuidString).m4a")
            let ajustes: [String: Any] = [
                AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                AVSampleRateKey: 16_000,
                AVNumberOfChannelsKey: 1,
                AVEncoderBitRateKey: 48_000,
                AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
            ]
            let nueva = try AVAudioRecorder(url: destino, settings: ajustes)
            nueva.isMeteringEnabled = true
            let tope = Double(AsistenteIaRules.maxGrabacionMs) / 1000
            guard nueva.prepareToRecord(), nueva.record(forDuration: tope) else {
                liberarSesion()
                return false
            }
            grabadora = nueva
            inicio = Date()
            return true
        } catch {
            liberarSesion()
            return false
        }
    }

    /// Milisegundos desde que empezó (con el reloj real, nunca el del demo); 0 si no graba.
    func transcurridoMs() -> Int {
        guard let inicio else { return 0 }
        let ms = Int(Date().timeIntervalSince(inicio) * 1000)
        return min(max(ms, 0), AsistenteIaRules.maxGrabacionMs)
    }

    /// Altura de la onda (0.06 a 1) con lo que capta el micrófono ahora.
    func nivel() -> Double {
        guard let grabadora, grabadora.isRecording else { return 0.06 }
        grabadora.updateMeters()
        return AsistenteIaRules.nivelDeOnda(decibeles: Double(grabadora.averagePower(forChannel: 0)))
    }

    /// Termina y entrega el archivo; nil si no había nada.
    func detener() -> URL? {
        guard let grabadora else { return nil }
        grabadora.stop()
        let archivo = grabadora.url
        self.grabadora = nil
        inicio = nil
        liberarSesion()
        return archivo
    }

    /// Tira la grabación sin subir nada.
    func cancelar() {
        if let archivo = detener() {
            try? FileManager.default.removeItem(at: archivo)
        }
    }

    private func liberarSesion() {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
