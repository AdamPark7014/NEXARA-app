import XCTest
@testable import NexaraApp

final class TerminarJornadaTextoTests: XCTestCase {
    func testDiceLoQueSeCierraAntesDeCerrarlo() throws {
        let entrada = try XCTUnwrap(AttendanceClock.parse("2026-12-30T14:52:00Z"))
        let ahora = try XCTUnwrap(AttendanceClock.parse("2026-12-30T21:04:00Z"))
        let hora = AttendanceClock.shortTime(entrada)
        XCTAssertEqual(TerminarJornadaRules.textoDelDia(entrada, ahora: ahora), "Entraste \(hora) · llevas 6 h 12 min")
        XCTAssertNil(TerminarJornadaRules.textoDelDia(nil, ahora: ahora))
    }
}
