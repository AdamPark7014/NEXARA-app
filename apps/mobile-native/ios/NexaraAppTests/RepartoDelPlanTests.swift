import XCTest
@testable import NexaraApp

/// Reestructura 3.5: lo que le toca a cada quien del plan, por día.
final class RepartoDelPlanTests: XCTestCase {

    private func reparto(_ json: String) throws -> RepartoDelPlan {
        try JSONDecoder().decode(RepartoDelPlan.self, from: Data(json.utf8))
    }

    func testCadaQuienVeSusHorasYSusPartidasPorDia() throws {
        let r = try reparto(#"""
        {"origen": "PAREJO", "dias": 4, "completo": false, "personas": [
          {"userId": 1, "nombre": "Ana", "horas": 30, "horasPorDia": 7.5, "pasaLaJornada": false,
           "partidas": [{"concepto": "Cámaras", "cantidad": 8, "horas": 16, "porDia": 2},
                        {"concepto": "Cableado", "cantidad": 0, "horas": 0, "porDia": 0}]},
          {"userId": 2, "nombre": "Beto", "horas": 38, "horasPorDia": 9.5, "pasaLaJornada": true,
           "partidas": [{"concepto": "Cámaras", "cantidad": 12.5, "horas": 25, "porDia": null}]},
          {"userId": 3, "nombre": "Sin nada", "horas": 0, "partidas": []}
        ]}
        """#)
        let visibles = ProyectoDetalleRules.repartoVisible(r, yo: 2)
        XCTAssertEqual(visibles.map(\.userId), [2, 1])
        XCTAssertEqual(ProyectoDetalleRules.horasDe(visibles[1]), "30 h en total · 7,5 h por día")
        XCTAssertEqual(ProyectoDetalleRules.partidasDe(visibles[1]), "Cámaras: 8 (2 por día)")
        XCTAssertEqual(ProyectoDetalleRules.partidasDe(visibles[0]), "Cámaras: 12,5")
        XCTAssertEqual(
            ProyectoDetalleRules.pieDelReparto(r),
            "Para acabar en 4 días de trabajo. Repartido parejo. Falta repartir parte del plan."
        )
    }

    func testSinDiasNoDiceCuantoPorDia() throws {
        let r = try reparto(#"{"origen": "AJUSTADO", "dias": 0, "completo": true, "personas": [{"userId": 1, "horas": 6}]}"#)
        XCTAssertEqual(ProyectoDetalleRules.horasDe(r.personas![0]), "6 h en total")
        XCTAssertEqual(ProyectoDetalleRules.pieDelReparto(r), "Ajustado por quien lleva el proyecto.")
    }
}
