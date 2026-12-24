import XCTest
@testable import NexaraApp

final class PrenominaTests: XCTestCase {
    private typealias Reglas = PrenominaReglas

    private let ana = PrenominaFila(
        userId: 1, nombre: "Ana", totalMinutes: 2430, daysWithAttendance: 5, approvedOvertimeMinutes: 120, openDays: ["2026-12-15"],
        sueldoSemanal: 2000, suggestedAmount: 2150.55
    )
    private let beto = PrenominaFila(userId: 2, nombre: "Beto")
    private let caro = PrenominaFila(userId: 3, nombre: "Caro", sueldoSemanal: 1800, suggestedAmount: 0)

    func testSoloSeEligeAQuienTieneMonto() {
        XCTAssertTrue(Reglas.seElige(ana))
        XCTAssertFalse(Reglas.seElige(beto))
        XCTAssertFalse(Reglas.seElige(caro))
        XCTAssertEqual([ana, beto, caro].map(Reglas.monto), ["$2,150.55", "Sin sueldo", "Sin horas"])
    }

    func testElDetalleDiceDiasHorasExtrasYLoQueFalta() {
        XCTAssertEqual(Reglas.detalle(ana), "5 días · 40 h 30 min · 2 h extra · 1 día sin salida")
        XCTAssertEqual(Reglas.detalle(beto), "0 días · 0 h")
    }

    func testSumaSoloALasElegidas() {
        XCTAssertEqual(Reglas.total([ana, beto, caro], elegidas: [1]), 215_055)
        XCTAssertEqual(Reglas.total([ana], elegidas: []), 0)
    }

    func testAvisaAntesDeCrear() {
        XCTAssertEqual(
            Reglas.aviso([ana, beto, caro]), "1 persona no tiene sueldo registrado. Hay 1 jornada con entrada y sin salida."
        )
        XCTAssertNil(Reglas.aviso([caro]))
    }

    func testRevisaElPeriodo() {
        XCTAssertEqual(Reglas.faltaPeriodo(desde: "", hasta: "2026-12-20"), "Elige el periodo: desde y hasta.")
        XCTAssertEqual(Reglas.faltaPeriodo(desde: "2026-12-20", hasta: "2026-12-14"), "El periodo no puede terminar antes de empezar.")
        XCTAssertNil(Reglas.faltaPeriodo(desde: "2026-12-14", hasta: "2026-12-14"))
    }

    func testElResultadoNombraAQuienNo() {
        let r = BorradoresCreados(created: 1, skipped: [
            .init(userId: 3, reason: "ya tiene un pago del 2026-12-14 al 2026-12-20"), .init(userId: 2, reason: "sin monto sugerido"),
        ])
        XCTAssertEqual(
            Reglas.resultado(r, filas: [ana, beto, caro]),
            "Se creó 1 borrador. Dirección lo revisa antes de pagar.\nCaro ya tiene un pago en esas fechas.\nBeto no tiene monto sugerido."
        )
    }
}
