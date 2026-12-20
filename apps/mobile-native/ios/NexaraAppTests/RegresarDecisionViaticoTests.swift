import XCTest
@testable import NexaraApp

/// «Regresar la decisión» de un viático: el botón sale solo cuando la API manda `puedeRegresar.regresar` (espejo de
/// Android `RegresarDecisionRulesTest`).
final class RegresarDecisionViaticoTests: XCTestCase {
    private func viatico(_ json: String) throws -> Viatico {
        try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    func testSinElDatoDeLaApiNoSeEnsena() throws {
        XCTAssertFalse(RegresarDecisionRules.puede(try viatico(#"{"id":1,"estatus":"Aprobado"}"#)))
        XCTAssertFalse(RegresarDecisionRules.puede(try viatico(#"{"id":1,"estatus":"Aprobado","puedeRegresar":{"regresar":false,"motivo":"No"}}"#)))
        XCTAssertFalse(RegresarDecisionRules.puede(nil))
    }

    func testConElSiDeLaApiDiceQueHace() throws {
        let regresar = try viatico(#"{"id":1,"estatus":"Aprobado","puedeRegresar":{"regresar":true,"reabrirPago":false}}"#)
        XCTAssertTrue(RegresarDecisionRules.puede(regresar))
        XCTAssertFalse(RegresarDecisionRules.esReabrirPago(regresar))
        XCTAssertEqual(RegresarDecisionRules.boton(reabrirPago: false), "Regresar la decisión")

        let pagado = try viatico(#"{"id":1,"estatus":"Pagado","puedeRegresar":{"regresar":true,"reabrirPago":true}}"#)
        XCTAssertTrue(RegresarDecisionRules.esReabrirPago(pagado))
        XCTAssertEqual(RegresarDecisionRules.boton(reabrirPago: true), "Reabrir el pago")
        XCTAssertEqual(RegresarDecisionRules.aviso(reabrirPago: true), "Pago reabierto")
    }

    func testElMotivoPideDiezLetrasSinContarEspacios() {
        XCTAssertFalse(RegresarDecisionRules.motivoValido("   corto   "))
        XCTAssertEqual(RegresarDecisionRules.faltan("corto"), 5)
        XCTAssertTrue(RegresarDecisionRules.motivoValido("Se autorizó con el monto equivocado"))
    }
}
