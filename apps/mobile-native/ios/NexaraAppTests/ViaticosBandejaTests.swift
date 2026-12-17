import XCTest
@testable import NexaraApp

// Cifras y chips de los viáticos del equipo: mismas reglas que `apps/web/lib/viaticos-bandeja.ts` (e78ad93).
final class ViaticosBandejaTests: XCTestCase {
    private func lista(_ json: String) throws -> [Viatico] {
        try JSONDecoder().decode([Viatico].self, from: Data(json.utf8))
    }

    // 16-dic-2026 12:00 en México (18:00 UTC).
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-16T18:00:00Z")!

    private func datos() throws -> [Viatico] {
        try lista("""
        [
         {"id":1,"estatus":"Pendiente","categoria":"COMIDA","motivo":"Comida","montoSolicitado":300,"fechaSolicitud":"2026-12-16T15:00:00.000Z"},
         {"id":2,"estatus":"Aprobado","categoria":"HOSPEDAJE","motivo":"Hotel","montoSolicitado":1200,"fechaSolicitud":"2026-12-10T15:00:00.000Z"},
         {"id":3,"estatus":"Pagado","categoria":"COMIDA","motivo":"Comida","montoSolicitado":250,"montoComprobado":240,"ticketEvidenciaUrl":"t.jpg","fechaSolicitud":"2026-12-05T15:00:00.000Z"},
         {"id":4,"estatus":"Aprobado","categoria":"TRANSPORTE","motivo":"Pasaje de Puebla a CDMX","montoSolicitado":180.5,"fechaSolicitud":"2026-12-16T13:00:00.000Z"},
         {"id":5,"estatus":"Rechazado","categoria":"TRANSPORTE","motivo":"Pasaje de vuelta","montoSolicitado":90,"comprobante":"x.pdf","fechaSolicitud":"2026-12-16T13:00:00.000Z"},
         {"id":6,"estatus":"Aprobado","categoria":"COMIDA","motivo":"Comida","montoSolicitado":100,"comprobante":"c.pdf","fechaSolicitud":"2026-11-28T15:00:00.000Z"}
        ]
        """)
    }

    func testCifrasDelEquipo() throws {
        let c = ViaticosBandeja.cifras(try datos(), puedeAprobar: true, ahora: ahora)
        XCTAssertEqual(c.esperan, 1)
        XCTAssertEqual(c.porComprobar, 120_000 + 18_050)
        XCTAssertEqual(c.comprobadoMes, 24_000)
        XCTAssertEqual(c.mes, "diciembre")
        XCTAssertEqual(c.pasajesHoy, 18_050)
        XCTAssertEqual(c.trasladosHoy, 1)
    }

    func testQuienNoApruebaNoTieneTeTocan() throws {
        let c = ViaticosBandeja.cifras(try datos(), puedeAprobar: false, ahora: ahora)
        XCTAssertEqual(c.esperan, 0)
        let chips = ViaticosBandeja.chips(try datos(), puedeAprobar: false)
        XCTAssertEqual(chips.map(\.filtro), [.todas, .faltaComprobar, .comprobadas])
    }

    func testChipsConSuCuenta() throws {
        let chips = ViaticosBandeja.chips(try datos(), puedeAprobar: true)
        XCTAssertEqual(chips.map(\.filtro), [.todas, .teTocan, .faltaComprobar, .comprobadas])
        XCTAssertEqual(chips.map(\.cuenta), [6, 1, 2, 2])
    }
}
