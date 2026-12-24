import AVFoundation
import XCTest
@testable import NexaraApp

/// El audio de la llamada que se sube para su minuta: un m4a de verdad, de una pista a 16 kHz.
final class CodificadorM4aTests: XCTestCase {
    private func tono(segundos: Int) -> [Int16] {
        let vuelta: Double = 2 * Double.pi * 440 / Double(MezcladorLlamada.hz)
        return (0..<(MezcladorLlamada.hz * segundos)).map { (i: Int) -> Int16 in Int16(12_000 * sin(vuelta * Double(i))) }
    }

    func testElM4aSeVuelveAAbrirConLoQueSeGrabo() throws {
        let datos = try CodificadorM4a.codificar(tono(segundos: 2))
        let archivo = FileManager.default.temporaryDirectory.appendingPathComponent("prueba-\(UUID().uuidString).m4a")
        defer { try? FileManager.default.removeItem(at: archivo) }
        try datos.write(to: archivo)

        let leido = try AVAudioFile(forReading: archivo)
        XCTAssertEqual(leido.fileFormat.sampleRate, 16_000)
        XCTAssertEqual(leido.fileFormat.channelCount, 1)
        XCTAssertEqual(Double(leido.length) / leido.fileFormat.sampleRate, 2, accuracy: 0.25)

        let trozo = try XCTUnwrap(AVAudioPCMBuffer(pcmFormat: leido.processingFormat, frameCapacity: AVAudioFrameCount(leido.length)))
        try leido.read(into: trozo)
        let pico = CodificadorM4a.unaPista(trozo).map { abs(Int($0)) }.max() ?? 0
        XCTAssertGreaterThan(pico, 6_000, "no puede quedar en silencio")
    }

    func testUnaPistaDeEnterosYDeDosPistasDecimales() throws {
        let enteros = try XCTUnwrap(AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 48_000, channels: 1, interleaved: true))
        let uno = try XCTUnwrap(AVAudioPCMBuffer(pcmFormat: enteros, frameCapacity: 3))
        uno.frameLength = 3
        for (i, v) in [Int16(100), -200, 300].enumerated() { uno.int16ChannelData?[0][i] = v }
        XCTAssertEqual(CodificadorM4a.unaPista(uno), [100, -200, 300])

        // Dos pistas en decimales: se promedian.
        let decimales = try XCTUnwrap(AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 2))
        let dos = try XCTUnwrap(AVAudioPCMBuffer(pcmFormat: decimales, frameCapacity: 2))
        dos.frameLength = 2
        for (i, v) in [Float(1), 0].enumerated() { dos.floatChannelData?[0][i] = v }
        for (i, v) in [Float(0), -1].enumerated() { dos.floatChannelData?[1][i] = v }
        XCTAssertEqual(CodificadorM4a.unaPista(dos), [16_383, -16_383])
    }
}
