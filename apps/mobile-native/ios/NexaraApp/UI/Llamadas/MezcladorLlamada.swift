import Foundation

/// Junta en una sola pista lo que se oye en la llamada (tu micrófono y la gente con quien hablas) para su minuta: lo que
/// en la web hace el navegador con su mezclador de audio. LiveKit entrega cada lado en trozos de 10 ms con su propia
/// frecuencia; aquí se pasan a 16 kHz en una pista (voz) y se suman en el momento en que sonaron. Gemelo de
/// `MezcladorLlamada.kt`.
///
/// Los trozos llegan de los hilos de audio: por eso cada paso va con candado.
final class MezcladorLlamada: @unchecked Sendable {
    /// Voz: la misma frecuencia del dictado y de las juntas.
    static let hz = 16_000
    /// 200 ms: menos que eso es retraso del sistema, no silencio.
    private static let tolerancia = Int64(hz / 5)

    private let inicioMs: Int64
    private let candado = NSLock()
    /// Hasta dónde va escrita cada voz, en muestras desde `inicioMs`.
    private var cursores: [String: Int64] = [:]
    private var base: Int64 = 0
    private var suma = [Int32](repeating: 0, count: MezcladorLlamada.hz * 65)

    init(inicioMs: Int64) { self.inicioMs = inicioMs }

    /// Un trozo de voz de una sola pista que terminó de sonar en `ahoraMs`.
    func agregar(_ fuente: String, _ pcm: [Int16], hz: Int, ahoraMs: Int64) {
        guard !pcm.isEmpty, hz > 0 else { return }
        let voz = Self.a16k(pcm, hz: hz)
        candado.lock()
        defer { candado.unlock() }
        let fin = muestra(de: ahoraMs)
        let esperado = fin - Int64(voz.count)
        var desde = cursores[fuente] ?? max(esperado, 0)
        // Se calló o hubo un corte: lo siguiente cae en su momento. Un retraso chico no abre un hueco en la voz.
        if esperado - desde > Self.tolerancia { desde = esperado }
        // El sistema entregó de golpe más audio del que cabe en el tiempo que pasó: ese sobrante no se inventa.
        if desde - fin > Self.tolerancia { return }
        desde = max(desde, base)
        let pos = Int(desde - base)
        crecer(hasta: pos + voz.count)
        for i in voz.indices { suma[pos + i] += Int32(voz[i]) }
        cursores[fuente] = desde + Int64(voz.count)
    }

    /// Lo mezclado desde el corte anterior hasta `ahoraMs`; el silencio también cuenta, para que el tiempo cuadre.
    func cortar(_ ahoraMs: Int64) -> [Int16] {
        candado.lock()
        defer { candado.unlock() }
        let hasta = max(muestra(de: ahoraMs), base)
        let n = Int(hasta - base)
        crecer(hasta: n)
        let salida = suma.prefix(n).map { Int16(clamping: $0) }
        // Lo que un trozo dejó escrito más allá del corte pasa al siguiente.
        suma.removeFirst(n)
        suma.append(contentsOf: repeatElement(0, count: n))
        base = hasta
        return salida
    }

    private func muestra(de ms: Int64) -> Int64 { max(0, ms - inicioMs) * Int64(Self.hz) / 1000 }

    private func crecer(hasta: Int) {
        if hasta > suma.count { suma.append(contentsOf: repeatElement(0, count: max(hasta, suma.count * 2) - suma.count)) }
    }

    /// De la frecuencia del teléfono (44.1 o 48 kHz) a 16 kHz, promediando lo que cabe en cada muestra.
    private static func a16k(_ pcm: [Int16], hz origen: Int) -> [Int16] {
        guard origen != hz else { return pcm }
        let n = pcm.count * hz / origen
        return (0..<n).map { i in
            let desde = i * origen / hz
            let hasta = min(pcm.count, max(desde + 1, (i + 1) * origen / hz))
            var total = 0
            for k in desde..<hasta { total += Int(pcm[k]) }
            return Int16(total / (hasta - desde))
        }
    }
}
