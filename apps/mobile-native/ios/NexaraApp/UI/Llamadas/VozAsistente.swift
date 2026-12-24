import AVFoundation

/// La voz del asistente que contesta las llamadas del cliente: la que ya trae el iPhone, en español. Sin internet ni
/// costo. Si el teléfono no tiene voz en español, el texto en pantalla dice lo mismo. Gemela de `VozAsistente.kt`.
@MainActor
final class VozAsistente: NSObject, AVSpeechSynthesizerDelegate {
    private let sintetizador = AVSpeechSynthesizer()
    private let voz = AVSpeechSynthesisVoice(language: "es-MX")
        ?? AVSpeechSynthesisVoice.speechVoices().first { $0.language.hasPrefix("es") }
    /// El teléfono no trae voz en español.
    var sinVoz: Bool { voz == nil }
    private var actual: ObjectIdentifier?
    private var alTerminar: (() -> Void)?

    override init() {
        super.init()
        sintetizador.delegate = self
    }

    func decir(_ texto: String, alTerminar: @escaping () -> Void) {
        callar()
        guard let voz else { return alTerminar() }
        let sesion = AVAudioSession.sharedInstance()
        // Con la sala abierta el audio lo lleva LiveKit; si no, que se oiga aunque el teléfono esté en silencio.
        if sesion.category != .playAndRecord { try? sesion.setCategory(.playback, mode: .spokenAudio) }
        try? sesion.setActive(true)
        let frase = AVSpeechUtterance(string: texto)
        frase.voice = voz
        actual = ObjectIdentifier(frase)
        self.alTerminar = alTerminar
        sintetizador.speak(frase)
    }

    func callar() {
        guard actual != nil else { return }
        sintetizador.stopSpeaking(at: .immediate)
        terminar()
    }

    private func terminar() {
        actual = nil
        let aviso = alTerminar
        alTerminar = nil
        aviso?()
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        let cual = ObjectIdentifier(utterance)
        // Si ya empezó otra frase, el aviso de la anterior no la da por terminada.
        Task { @MainActor in if self.actual == cual { self.terminar() } }
    }
}
