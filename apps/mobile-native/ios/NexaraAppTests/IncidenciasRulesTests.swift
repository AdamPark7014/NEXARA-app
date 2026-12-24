import XCTest
@testable import NexaraApp

/// Los mismos casos que `IncidenciasRulesTest.kt`.
final class IncidenciasRulesTests: XCTestCase {
    private func incidencia(_ extra: String = "") throws -> IncidenciaActividad {
        try JSONDecoder().decode(IncidenciaActividad.self, from: Data("""
        {"id":1,"activityId":5,"tipo":"FALTA_MATERIAL","severidad":"ALTA","descripcion":"Faltó cable","accionTomada":null,
         "reportadoPor":{"id":8,"nombre":"David"}\(extra)}
        """.utf8))
    }

    private func recomendacion(estado: String = "ABIERTA", _ extra: String) throws -> RecomendacionActividad {
        try JSONDecoder().decode(RecomendacionActividad.self, from: Data("""
        {"id":2,"activityId":5,"tipo":"MEJORA","prioridad":"ALTA","estado":"\(estado)","descripcion":"Cambiar switch"\(extra)}
        """.utf8))
    }

    func testIncidenciaAbiertaYResuelta() throws {
        let abierta = try incidencia(#","horasPerdidas":"1.5","resueltoAt":null,"resueltoPor":null"#)
        XCTAssertEqual(IncidenciasRules.marca(abierta).texto, "Alta")
        XCTAssertEqual(IncidenciasRules.pie(abierta), "Reportó David · 1.5 h perdidas")
        let resuelta = try incidencia(#","horasPerdidas":2,"resueltoAt":"2026-12-24T12:00:00Z","resueltoPor":{"id":7,"nombre":"Luis"}"#)
        XCTAssertEqual(IncidenciasRules.marca(resuelta).texto, "Resuelta")
        XCTAssertEqual(IncidenciasRules.pie(resuelta), "Reportó David · 2 h perdidas · resuelta por Luis")
    }

    func testRecomendacionDiceSoloLoQueLlega() throws {
        let con = try recomendacion(#","costoEstimado":"4500","creadoPor":{"id":7,"nombre":"Luis"},"cotizacion":null"#)
        XCTAssertEqual(IncidenciasRules.pie(con), "Propuso Luis · prioridad alta · estimado $4,500")
        let sin = try recomendacion(#","costoEstimado":null,"montosOcultos":true,"cotizacion":{"id":3,"quoteNumber":"C-12","total":null}"#)
        XCTAssertEqual(IncidenciasRules.pie(sin), "Sin autor · prioridad alta · cotización C-12")
    }

    func testSeDescartaYSeReabre() throws {
        XCTAssertEqual(IncidenciasRules.siguienteEstado(try recomendacion("")), "DESCARTADA")
        XCTAssertEqual(IncidenciasRules.siguienteEstado(try recomendacion(estado: "DESCARTADA", "")), "ABIERTA")
        XCTAssertNil(IncidenciasRules.siguienteEstado(try recomendacion(estado: "COTIZADA", "")))
    }

    func testNumerosAMano() {
        XCTAssertEqual(IncidenciasRules.numero("1,5"), 1.5)
        XCTAssertEqual(IncidenciasRules.numero("$4,500"), 4500)
        XCTAssertEqual(IncidenciasRules.numero("1,234,567.50"), 1_234_567.5)
        XCTAssertNil(IncidenciasRules.numero("-2"))
        XCTAssertNil(IncidenciasRules.numero("dos"))
    }

    func testQueFalta() {
        XCTAssertEqual(IncidenciasRules.falta(descripcion: " ", numero: "", que: .horas), "Escribe qué pasó")
        XCTAssertEqual(IncidenciasRules.falta(descripcion: "", numero: "", que: .costo), "Escribe qué se recomienda")
        XCTAssertEqual(IncidenciasRules.falta(descripcion: "x", numero: "dos", que: .horas), "Revisa las horas perdidas: solo números")
        XCTAssertNil(IncidenciasRules.falta(descripcion: "x", numero: "", que: .horas))
        XCTAssertEqual(IncidenciasRules.nombre(IncidenciasRules.tiposIncidencia, "OTRA_COSA"), "Otra cosa")
    }
}
