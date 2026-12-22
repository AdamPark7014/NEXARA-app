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

    // Los tickets ya estaban subidos, y hasta aprobados, y la lista seguía en «Falta comprobar» (22-12-2026).
    func testLaComprobacionLaDicenLosTickets() throws {
        let todos = try lista("""
        [
         {"id":1,"estatus":"Pagado","montoSolicitado":640,"liquidacion":{"estado":"SIN_COMPROBAR","comprobacion":"EN_REVISION","faltaComprobar":0,"ticketsEnRevision":1}},
         {"id":2,"estatus":"Pagado","montoSolicitado":640,"liquidacion":{"estado":"CUADRADO","comprobacion":"COMPLETA","faltaComprobar":0}},
         {"id":3,"estatus":"Pagado","montoSolicitado":640,"liquidacion":{"estado":"SIN_COMPROBAR","comprobacion":"FALTA","faltaComprobar":140,"ticketsEnRevision":1}},
         {"id":4,"estatus":"Pagado","montoSolicitado":640,"ticketEvidenciaUrl":"/uploads/viatics/a.jpg","liquidacion":{"estado":"SIN_COMPROBAR","comprobacion":"EN_REVISION","faltaComprobar":640}}
        ]
        """)
        func de(_ f: ViaticosBandeja.Filtro) -> [Int] { todos.filter { ViaticosBandeja.pasa($0, f, puedeAprobar: true) }.map(\.id) }
        XCTAssertEqual(de(.porRevisar), [1, 3, 4])
        XCTAssertEqual(de(.faltaComprobar), [3])
        XCTAssertEqual(de(.comprobadas), [2])
        XCTAssertEqual(ViaticosBandeja.cifras(todos, puedeAprobar: true, ahora: ahora).porComprobar, 14_000)
        XCTAssertEqual(ViaticoCadena.pasos(todos[1]).last?.estado, .hecho)
        XCTAssertEqual(ViaticoCadena.estadoEnBandeja(todos[0], puedeAutorizar: true).texto, "Por revisar")
        XCTAssertEqual(ViaticoTextos.estado(todos[3]).texto, "Pagado · en revisión")
    }

    func testChipsConSuCuenta() throws {
        let chips = ViaticosBandeja.chips(try datos(), puedeAprobar: true)
        XCTAssertEqual(chips.map(\.filtro), [.todas, .teTocan, .faltaComprobar, .comprobadas])
        XCTAssertEqual(chips.map(\.cuenta), [6, 1, 2, 2])
    }
}
