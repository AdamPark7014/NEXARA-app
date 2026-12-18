import XCTest
@testable import NexaraApp

/// 18-12-2026: la API mandó los montos como texto («1000.00») y el iPhone enseñó $0.00. Ahora se leen los dos, y la
/// hoja de Aprobar ya trae puesto lo asignado.
final class ViaticoMontoTextoTests: XCTestCase {
    private func viatico(_ json: String) throws -> Viatico {
        try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    func testMontosComoTextoOComoNumero() throws {
        let texto = try viatico(#"{"id":1,"montoSolicitado":"1000.00","montoAprobado":"800.50","montoComprobado":null}"#)
        XCTAssertEqual(texto.montoSolicitado, 1000)
        XCTAssertEqual(texto.montoAprobado, 800.5)
        XCTAssertNil(texto.montoComprobado)
        XCTAssertEqual(try viatico(#"{"id":2,"montoSolicitado":1000}"#).montoSolicitado, 1000)
        XCTAssertEqual(try viatico(#"{"id":3,"montoSolicitado":"1,250.75"}"#).montoSolicitado, 1250.75)
    }

    func testLaHojaTraePuestoLoAsignado() throws {
        XCTAssertEqual(HojaDecisionViatico.montoInicial(try viatico(#"{"id":1,"montoSolicitado":"1000.00"}"#)), "1000.00")
        XCTAssertEqual(HojaDecisionViatico.montoInicial(try viatico(#"{"id":2,"montoSolicitado":12345.5}"#)), "12345.50")
        XCTAssertEqual(HojaDecisionViatico.montoInicial(try viatico(#"{"id":3}"#)), "")
    }
}
