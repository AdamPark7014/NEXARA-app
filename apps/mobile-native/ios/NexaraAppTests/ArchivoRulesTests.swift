import XCTest
@testable import NexaraApp

/// Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar… que los puedas ver».
final class ArchivoRulesTests: XCTestCase {
    func testFechaYProblemaDeFecha() {
        XCTAssertEqual(ArchivoRules.fecha("2026-12-01T00:00:00.000Z"), "1 dic 2026")
        XCTAssertNil(ArchivoRules.fecha(nil))
        XCTAssertEqual(ArchivoRules.problemaDeFecha("2026-12-10", hoy: "2026-12-18"), "Esa fecha ya pasó: elige una de hoy en adelante.")
        XCTAssertNil(ArchivoRules.problemaDeFecha("2027-01-31", hoy: "2026-12-18"))
        XCTAssertEqual(ArchivoRules.problemaDeFecha("31/01/27", hoy: "2026-12-18"), "Escribe la fecha como 2027-01-31.")
    }

    func testProyectoConFinPasadoPideFecha() throws {
        let json = #"{"id":7,"title":"CCTV Tox","status":"PLANNED","endDate":"2026-12-01","client":{"id":1,"name":"Tox"}}"#
        let p = try JSONDecoder().decode(ProyectoResumenFila.self, from: Data(json.utf8))
        let f = try XCTUnwrap(ArchivoRules.deProyecto(p, hoy: "2026-12-18"))
        XCTAssertEqual(f.titulo, "CCTV Tox · Tox")
        XCTAssertEqual(f.detalle, "Planeado · su fin era el 1 dic 2026")
        XCTAssertTrue(f.vencioFin)
    }
}
