import XCTest
@testable import NexaraApp

/// «Desde las 08:52 · 4 h 12 min» de la franja de Asistencia (maqueta 21-12).
final class AsistenciaFranjaTextoTests: XCTestCase {
    func testDesdeConHorasYMinutos() {
        let inicio = "2026-12-21T14:52:00Z"
        let ahora = ISO8601DateFormatter().date(from: "2026-12-21T19:04:00Z")!
        let texto = AsistenciaFranjaTexto.desde(inicioIso: inicio, ahora: ahora)
        XCTAssertTrue(texto.hasSuffix("· 4 h 12 min"), texto)
        XCTAssertTrue(texto.hasPrefix("Desde las "), texto)
    }

    func testSinHoraNoInventaLapso() {
        XCTAssertFalse(AsistenciaFranjaTexto.desde(inicioIso: nil, ahora: Date()).contains("·"))
    }
}
