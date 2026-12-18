import XCTest
@testable import NexaraApp

final class ReporteViaticosReglasTests: XCTestCase {
    func testMeses() {
        XCTAssertEqual(ReporteViaticosReglas.nombreMes("2026-12"), "dic 2026")
        XCTAssertEqual(ReporteViaticosReglas.moverMes("2026-01", -1), "2025-12")
        XCTAssertEqual(ReporteViaticosReglas.moverMes("2026-12", 1), "2027-01")
    }

    func testQueryYDecodificacion() throws {
        XCTAssertEqual(ReporteViaticosReglas.query(mes: "2026-12", desde: nil, hasta: nil, usuarioId: 7), ["mes": "2026-12", "usuarioId": "7"])
        let json = #"{"desde":"2026-12-01","hasta":"2026-12-31","totales":{"viaticos":2,"solicitado":1470,"aprobado":1470,"noAprobado":0,"enTramite":0,"comprobado":680,"enRevision":0,"porComprobar":790,"excedente":0,"porcentaje":46},"personas":[{"usuarioId":7,"nombre":"Antonio","viaticos":2,"solicitado":1470,"aprobado":1470,"noAprobado":0,"enTramite":0,"comprobado":680,"enRevision":0,"porComprobar":790,"excedente":0,"porcentaje":46}],"meses":[]}"#
        let r = try JSONDecoder().decode(ReporteViaticos.self, from: Data(json.utf8))
        XCTAssertEqual(r.totales.porComprobar, 790)
        XCTAssertEqual(r.personas.first?.nombre, "Antonio")
        XCTAssertEqual(ReporteViaticosReglas.viaticos(1), "1 viático")
    }
}
