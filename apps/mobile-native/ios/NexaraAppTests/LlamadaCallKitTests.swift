import XCTest
@testable import NexaraApp

/// CallKit (18-12-2026): cuándo deja de sonar una llamada y qué trae el aviso VoIP del servidor.
final class LlamadaCallKitTests: XCTestCase {
    private func activas(_ json: String) throws -> [LlamadaDto] {
        try JSONDecoder().decode([LlamadaDto].self, from: Data(json.utf8))
    }

    func testSigueSonandoSoloSiMeSuenaAMi() throws {
        let lista = try activas(#"""
        [
          {"id": 7, "estado": "SONANDO", "yo": {"estado": "SONANDO"}},
          {"id": 8, "estado": "EN_CURSO", "yo": {"estado": "SALIO"}},
          {"id": 9, "estado": "SONANDO"},
          {"id": 10, "estado": "TERMINADA", "yo": {"estado": "SONANDO"}}
        ]
        """#)
        XCTAssertTrue(CallKitReglas.sigueSonando(7, en: lista))
        XCTAssertFalse(CallKitReglas.sigueSonando(8, en: lista), "contestó otro o me pasaron de tanda")
        XCTAssertTrue(CallKitReglas.sigueSonando(9, en: lista), "API anterior sin «yo»")
        XCTAssertFalse(CallKitReglas.sigueSonando(10, en: lista))
        XCTAssertFalse(CallKitReglas.sigueSonando(11, en: lista), "ya no está entre las activas")
    }

    func testLeeElAvisoVoip() {
        let a = CallKitReglas.aviso(["llamadaId": "42", "de": "Ana López", "nota": "Cámaras sin imagen", "video": true])
        XCTAssertEqual(a, CallKitReglas.Aviso(id: 42, de: "Ana López", nota: "Cámaras sin imagen", video: true))
        let b = CallKitReglas.aviso(["llamadaId": NSNumber(value: 5), "video": "false"])
        XCTAssertEqual(b, CallKitReglas.Aviso(id: 5, de: "Llamada", nota: nil, video: false))
        XCTAssertNil(CallKitReglas.aviso(["de": "Sin id"]))
        XCTAssertNil(CallKitReglas.aviso(["llamadaId": "0"]))
    }
}
