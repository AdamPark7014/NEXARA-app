import XCTest
@testable import NexaraApp

/// Gemelo de `NxCuandoRulesTest.kt`.
final class NxCuandoReglasTests: XCTestCase {
    private let hoy = "2026-12-25"

    func testLeeElDiaYNoInventaUno() {
        XCTAssertEqual(NxCuandoReglas.dia("2026-12-25"), hoy)
        XCTAssertEqual(NxCuandoReglas.dia("2026-12-25T10:30"), hoy)
        XCTAssertNil(NxCuandoReglas.dia(""))
        XCTAssertNil(NxCuandoReglas.dia("25/12/2026"))
        XCTAssertNil(NxCuandoReglas.dia(nil))
    }

    func testElDiaQuedaDentroDeLoQueSePuedeElegir() {
        XCTAssertEqual(NxCuandoReglas.acotar("2027-01-03", desde: nil, hasta: hoy), hoy)
        XCTAssertEqual(NxCuandoReglas.acotar("2026-01-03", desde: hoy, hasta: nil), hoy)
    }

    func testLaHoraSeAcotaYSinEllaAbreALasNueve() {
        XCTAssertTrue(NxCuandoReglas.partes("7:05") == (7, 5))
        XCTAssertTrue(NxCuandoReglas.partes("40:90") == (23, 59))
        XCTAssertTrue(NxCuandoReglas.partes("") == (9, 0))
    }

    func testLosAniosRespetanLosTopes() {
        XCTAssertEqual(NxCuandoReglas.anios(hoy: hoy, desde: nil, hasta: hoy).last, 2026)
        XCTAssertEqual(NxCuandoReglas.anios(hoy: hoy, desde: nil, hasta: hoy).first, 1926)
        XCTAssertEqual(NxCuandoReglas.anios(hoy: hoy, desde: hoy, hasta: nil).last, 2036)
    }

    func testElInstanteEsDeMexicoYVuelveIgual() throws {
        let d = try XCTUnwrap(NxCuandoReglas.instante(dia: hoy, hora: "18:30"))
        XCTAssertEqual(NxHoraMexico.dia(d), hoy)
        XCTAssertEqual(NxHoraMexico.hora(d), "18:30")
    }
}
