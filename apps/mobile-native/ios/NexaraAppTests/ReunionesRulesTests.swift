import XCTest
@testable import NexaraApp

/// Reuniones en el iPhone (12-12-2026): mismo contrato que `ReunionesRulesTest.kt` en Android.
final class ReunionesRulesTests: XCTestCase {
    func testElDiaEsElDeMexicoAunqueLaHoraVengaEnUTC() {
        // 02:00 UTC del 12 = 20:00 del 11 en México.
        let d = ReunionesRules.dia("2026-12-12T02:00:00.000Z")
        XCTAssertEqual(d?.day, 11)
        XCTAssertEqual(d?.month, 12)
    }

    func testSinTituloSeLlamaComoSuTipo() {
        XCTAssertEqual(ReunionesRules.titulo(tipo: "CIERRE_SEMANAL", titulo: "  "), "Junta de cierre")
        XCTAssertEqual(ReunionesRules.titulo(tipo: "DIARIA", titulo: " Arranque "), "Arranque")
        XCTAssertEqual(ReunionesRules.titulo(tipo: nil, titulo: nil), "Reunión")
    }

    func testDeQueEsSoloCuandoNoEsInterna() {
        let proyecto = DeQueEsReunion(destino: "PROYECTO", id: 3, nombre: "IPADE Santa Fe", etiqueta: "Proyecto · IPADE Santa Fe")
        XCTAssertEqual(ReunionesRules.deQueEs(proyecto), "Proyecto · IPADE Santa Fe")
        XCTAssertNil(ReunionesRules.deQueEs(DeQueEsReunion(destino: "INTERNA", id: nil, nombre: nil, etiqueta: "Interna")))
        XCTAssertNil(ReunionesRules.deQueEs(nil))
        XCTAssertEqual(ReunionesRules.deQueEsDetalle(nil), "Interna")
    }
}
