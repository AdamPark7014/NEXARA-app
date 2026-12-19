import XCTest
@testable import NexaraApp

/// Mismos textos que `cargaDelDia` de la web y Android `CargaDelDiaRulesTest`.
final class CargaDelDiaTests: XCTestCase {
    // 18-12-2026 12:00 en México = 18:00 UTC.
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-18T18:00:00Z")!

    private func carga(entrada: String? = "2026-12-18T15:00:00Z", salida: String? = nil, idle: String? = nil,
                       abiertas: [CargaDelDiaRules.Abierta] = [], trae: Bool = true) -> String? {
        CargaDelDiaRules.carga(traeJornada: trae, entradaHoyAt: entrada, salidaHoyAt: salida, status: nil,
                               idleSinceAt: idle, abiertas: abiertas, ahora: ahora)?.texto
    }

    func testTextosDeLaCarga() {
        XCTAssertEqual(carga(salida: "2026-12-18T17:00:00Z"), "Ya salió")
        XCTAssertEqual(carga(entrada: nil), "Sin checar hoy")
        XCTAssertEqual(carga(idle: "2026-12-18T16:40:00Z"), "Libre desde 10:40")
        XCTAssertEqual(
            carga(abiertas: [.init(fechaInicio: nil, minutosPlan: 120, enCurso: true), .init(fechaInicio: nil, minutosPlan: 60, enCurso: false)]),
            "2 abiertas · 3 h planeadas · trabajando"
        )
        XCTAssertNil(carga(trae: false))
    }
}
