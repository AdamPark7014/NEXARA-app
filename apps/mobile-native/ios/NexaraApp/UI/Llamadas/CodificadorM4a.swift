import AVFoundation

/// De la mezcla (16 kHz, una pista) a un m4a chico para subirlo: AAC a 32 kbps, unos 240 KB por minuto. Gemelo de
/// `CodificadorAac.kt`. El archivo es temporal y se borra al leerlo: el audio no se queda en el teléfono.
enum CodificadorM4a {
    struct NoSePudo: Error {}

    static func codificar(_ pcm: [Int16]) throws -> Data {
        let archivo = FileManager.default.temporaryDirectory.appendingPathComponent("llamada-\(UUID().uuidString).m4a")
        defer { try? FileManager.default.removeItem(at: archivo) }
        try escribir(pcm, en: archivo)
        return try Data(contentsOf: archivo)
    }

    /// Aparte para que el archivo se cierre (y quede completo) antes de leerlo.
    private static func escribir(_ pcm: [Int16], en destino: URL) throws {
        let ajustes: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: Double(MezcladorLlamada.hz),
            AVNumberOfChannelsKey: 1,
            AVEncoderBitRateKey: 32_000,
        ]
        let archivo = try AVAudioFile(forWriting: destino, settings: ajustes, commonFormat: .pcmFormatInt16, interleaved: true)
        var desde = 0
        while desde < pcm.count {
            let n = min(MezcladorLlamada.hz, pcm.count - desde)
            guard let trozo = AVAudioPCMBuffer(pcmFormat: archivo.processingFormat, frameCapacity: AVAudioFrameCount(n)),
                  let canal = trozo.int16ChannelData?[0] else { throw NoSePudo() }
            for i in 0..<n { canal[i] = pcm[desde + i] }
            trozo.frameLength = AVAudioFrameCount(n)
            try archivo.write(from: trozo)
            desde += n
        }
    }

    /// El trozo que entrega LiveKit, en una sola pista de 16 bits (llega en enteros o en decimales según el aparato).
    static func unaPista(_ b: AVAudioPCMBuffer) -> [Int16] {
        let canales = Int(b.format.channelCount), paso = b.stride
        guard canales > 0 else { return [] }
        if let datos = b.int16ChannelData {
            return (0..<Int(b.frameLength)).map { i in
                Int16(clamping: (0..<canales).reduce(0) { $0 + Int(datos[$1][i * paso]) } / canales)
            }
        }
        if let datos = b.floatChannelData {
            return (0..<Int(b.frameLength)).map { i in
                let media = (0..<canales).reduce(Float(0)) { $0 + datos[$1][i * paso] } / Float(canales)
                return Int16(max(-1, min(1, media)) * Float(Int16.max))
            }
        }
        return []
    }
}
