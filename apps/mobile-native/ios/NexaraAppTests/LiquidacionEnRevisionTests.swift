@testable import NexaraApp
import XCTest

/// Antonio (21-12-2026): los tickets subidos que esperan a la gestora no son adeudo. Espejo de `LiquidacionEnRevisionTest.kt`.
final class LiquidacionEnRevisionTests: XCTestCase {
    private func liq(_ json: String) throws -> ViaticoLiquidacion {
        try JSONDecoder().decode(ViaticoLiquidacion.self, from: Data(json.utf8))
    }

    func testLoEnRevisionQueCubreElSaldoNoSeVeComoAdeudo() throws {
        let l = try liq(#"{"entregado": 1000, "comprobado": 500, "saldo": 500, "estado": "POR_DEVOLVER", "enRevision": "500.00", "ticketsEnRevision": 2}"#)
        XCTAssertEqual(l.resumenCorto, "Tickets en revisión")
        XCTAssertTrue(l.explicacion?.hasPrefix("2 tickets por $500.00 esperan la revisión") ?? false)
    }

    func testSiNoAlcanzaDiceCuantoFalta() throws {
        let l = try liq(#"{"entregado": 1000, "comprobado": 500, "saldo": 500, "estado": "POR_DEVOLVER", "enRevision": 200, "ticketsEnRevision": 1}"#)
        XCTAssertEqual(l.resumenCorto, "Falta comprobar $300.00")
    }

    func testConApiViejaSinCampoSigueIgual() throws {
        let l = try liq(#"{"entregado": 1000, "comprobado": 500, "saldo": 500, "estado": "POR_DEVOLVER"}"#)
        XCTAssertEqual(l.enRevision, 0)
        XCTAssertEqual(l.resumenCorto, "Falta comprobar $500.00")
    }
}
