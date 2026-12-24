import XCTest
@testable import NexaraApp

/// Espejo de `HorasExtraRulesTest.kt`.
final class HorasExtraRulesTests: XCTestCase {
    private func filas(_ json: String) throws -> [KpiPersonaFila] {
        try JSONDecoder().decode([KpiPersonaFila].self, from: Data(json.utf8))
    }

    func testSoloSaleQuienTieneDiasPorDecidirYLoDecididoSeQuita() throws {
        let f = try filas("""
        [{"persona":{"id":2,"nombre":"Beto"},"extraPorDecidir":[{"fecha":"2026-12-22","minutos":135},{"fecha":"2026-12-21","minutos":40}]},
         {"persona":{"id":1,"nombre":"Ana"},"extraPorDecidir":[{"fecha":"2026-12-22","minutos":60}]},
         {"persona":{"id":3,"nombre":"Carla"},"extraPorDecidir":[]},
         {"persona":{"id":4,"nombre":"API vieja"}}]
        """)
        XCTAssertEqual(HorasExtraRules.pendientes(f).map(\.nombre), ["Ana", "Beto"])
        XCTAssertEqual(HorasExtraRules.cuantos(HorasExtraRules.pendientes(f)), 3)
        XCTAssertEqual(HorasExtraRules.cuantos(HorasExtraRules.pendientes(f, decididos: ["2:2026-12-22"], solo: 2)), 1)
        XCTAssertEqual(HorasExtraRules.boton(1), "Aprobar horas extra · 1 día")
        XCTAssertEqual(HorasExtraRules.boton(3), "Aprobar horas extra · 3 días")
    }

    func testSeAutorizaPorCuartosDeHoraSinPasarDeLoQueSalioNiBajarACero() {
        XCTAssertEqual(HorasExtraRules.menos(135), 120)
        XCTAssertEqual(HorasExtraRules.menos(128), 120)
        XCTAssertEqual(HorasExtraRules.menos(15), 15)
        XCTAssertEqual(HorasExtraRules.menos(8), 8)
        XCTAssertEqual(HorasExtraRules.mas(120, calculado: 140), 135)
        XCTAssertEqual(HorasExtraRules.mas(135, calculado: 140), 140)
        XCTAssertEqual(HorasExtraRules.mas(140, calculado: 140), 140)
        XCTAssertEqual(HorasExtraRules.porOmision(800), 720)
        XCTAssertNotNil(HorasExtraRules.aviso(721))
        XCTAssertNil(HorasExtraRules.aviso(720))
    }

    func testSeLeeEnPalabrasYEnHoraDeMexico() {
        let d = KpiExtraPorDecidir(fecha: "2026-12-22", minutos: 135, entrada: "2026-12-22T16:02:00.000Z", salida: "2026-12-23T02:15:00.000Z")
        XCTAssertEqual(HorasExtraRules.dia(d.fecha), "Martes 22 dic")
        XCTAssertEqual(HorasExtraRules.detalle(d), "De 10:02 a 20:15 · salieron 2 h 15 min")
        XCTAssertEqual(HorasExtraRules.detalle(KpiExtraPorDecidir(fecha: "2026-12-22", minutos: 45)), "Salieron 45 min")
        XCTAssertEqual(HorasExtraRules.hecho("Ana", d.fecha, minutos: 120, aprobar: true), "Aprobaste 2 h a Ana, martes 22 dic.")
        XCTAssertEqual(HorasExtraRules.hecho("Ana", d.fecha, minutos: 135, aprobar: false), "Rechazaste el extra de Ana, martes 22 dic.")
    }
}
