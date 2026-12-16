import XCTest
@testable import NexaraApp

/// 3.1: el flujo del proyecto, del lead a proyectos anteriores, como la web (`flujo-proyecto.ts`).
final class FlujoProyectoTests: XCTestCase {
    private func leer(_ json: String) throws -> FlujoProyectoApi? {
        try JSONDecoder().decode(ExpedienteFlujoLeido.self, from: Data(json.utf8)).flujo
    }

    func testOchoPasosConSusPistas() throws {
        let flujo = try leer(#"""
        {"proyectoId": 7, "cotizaciones": {}, "flujo": {"actual": "planos", "anterior": false, "cancelado": false, "pasos": [
          {"clave": "prospecto", "titulo": "Prospecto", "estado": "no_aplica", "detalle": "", "pestana": "resumen"},
          {"clave": "levantamiento", "titulo": "Levantamiento", "estado": "saltado", "detalle": "", "pestana": "resumen"},
          {"clave": "cotizacion", "titulo": "Cotización", "estado": "hecho", "detalle": "COT-0101", "pestana": "cotizaciones"},
          {"clave": "aprobacion", "titulo": "Aprobación", "estado": "hecho", "detalle": "Aprobada el 3 dic", "pestana": "cotizaciones"},
          {"clave": "planos", "titulo": "Planos", "estado": "actual", "detalle": "Falta el plano", "pestana": "planos"},
          {"clave": "cronologia", "titulo": "Cronología", "estado": "pendiente", "detalle": "", "pestana": "cronologia"},
          {"clave": "cierre", "titulo": "Cierre", "estado": "pendiente", "detalle": "", "pestana": "resumen"}
        ]}}
        """#)
        let etapas = try XCTUnwrap(FlujoProyectoRules.etapas(flujo))
        XCTAssertEqual(etapas.map(\.titulo), ["Lead", "Levantamiento", "Cotización", "Aprobación", "Planos", "Cronología", "Cierre", "Anteriores"])
        XCTAssertEqual(etapas[0].estado, .hecha)
        XCTAssertEqual(etapas[0].detalle, "Directo, sin lead")
        XCTAssertEqual(etapas[1].estado, .pendiente)
        XCTAssertEqual(etapas[1].detalle, "Sin registro")
        XCTAssertEqual(etapas[4].estado, .actual)
        XCTAssertNil(etapas[5].detalle)
        XCTAssertEqual(etapas[7].detalle, "Al cerrar")
    }

    func testAnteriorYaEstaAquiYCanceladoNoSePinta() throws {
        let anterior = try leer(#"{"flujo": {"actual": null, "anterior": true, "cancelado": false, "pasos": [{"clave": "cierre", "estado": "hecho"}]}}"#)
        let etapas = try XCTUnwrap(FlujoProyectoRules.etapas(anterior))
        XCTAssertEqual(etapas.last?.estado, .hecha)
        XCTAssertEqual(etapas.last?.detalle, "Ya está aquí")
        let cancelado = try leer(#"{"flujo": {"actual": null, "anterior": true, "cancelado": true, "pasos": [{"clave": "cierre", "estado": "hecho"}]}}"#)
        XCTAssertNil(FlujoProyectoRules.etapas(cancelado))
        XCTAssertNil(FlujoProyectoRules.etapas(try leer(#"{"proyectoId": 1}"#)))
    }
}
