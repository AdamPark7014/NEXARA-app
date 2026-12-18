import XCTest
@testable import NexaraApp

/// Como la web (`DetalleViatico.tsx`): el tope de la política junto al monto pedido.
final class ViaticoTopeTests: XCTestCase {
    private func viatico(_ json: String) throws -> Viatico {
        try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    func testHospedajePorNocheComidaPorDiaYSinTopeNada() throws {
        XCTAssertEqual(try viatico(#"{"id":1,"categoria":"HOSPEDAJE","topePorUnidad":600}"#).textoTope, "Tope · $600.00 por noche")
        XCTAssertEqual(try viatico(#"{"id":2,"categoria":"ALIMENTOS","topePorUnidad":80}"#).textoTope, "Tope · $80.00 por día")
        XCTAssertNil(try viatico(#"{"id":3,"categoria":"CASETAS","topePorUnidad":null}"#).textoTope)
        XCTAssertNil(try viatico(#"{"id":4,"categoria":"ALIMENTOS"}"#).textoTope)
    }
}
