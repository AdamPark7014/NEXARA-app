import XCTest
@testable import NexaraApp

/// Paso «Formulario» por tipo de actividad (API `formulario-por-tipo.ts`, 19-12-2026).
final class FormularioPorTipoTests: XCTestCase {
    private let compra = [
        CampoFormularioTipo(clave: "proveedor", etiqueta: "Proveedor", obligatorio: true, ejemplo: "CT Internacional"),
        CampoFormularioTipo(clave: "notas", etiqueta: "Notas", obligatorio: false, largo: true),
    ]

    func testConFormularioDelTipoSalenSusCampos() {
        let campos = CoreEvidence.formFields(for: "tarea", formulario: compra)
        XCTAssertEqual(campos.map(\.key), ["proveedor", "notas"])
        XCTAssertTrue(campos[0].required)
        XCTAssertFalse(campos[1].required)
        XCTAssertEqual(campos[1].largo, true)
        XCTAssertEqual(campos[0].ejemplo, "CT Internacional")
    }

    func testSinFormularioQuedaElDeAntes() {
        XCTAssertEqual(CoreEvidence.formFields(for: "tarea", formulario: nil).map(\.key), ["queHiciste"])
    }

    func testElCuerpoDelTipoLlevaMarcaYEtiquetas() throws {
        let cuerpo = FormularioPayload(valores: ["proveedor": "CT"], etiquetas: ["proveedor": "Proveedor"])
        let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(cuerpo)) as? [String: Any]
        XCTAssertEqual(json?["proveedor"] as? String, "CT")
        XCTAssertEqual(json?["_formulario"] as? String, "tipo")
        XCTAssertEqual((json?["_etiquetas"] as? [String: String])?["proveedor"], "Proveedor")
        let viejo = try JSONSerialization.jsonObject(with: JSONEncoder().encode(FormularioPayload(valores: ["queHiciste": "x"]))) as? [String: Any]
        XCTAssertNil(viejo?["_formulario"])
    }

    func testAlVerLaEvidenciaUsaSusEtiquetasSinLlavesOcultas() {
        let guardado: JSONValue = .object([
            "proveedor": .string("CT"),
            "_formulario": .string("tipo"),
            "_etiquetas": .object(["proveedor": .string("Proveedor")]),
        ])
        let filas = ActividadesTexto.formEntries(guardado, coreKind: "tarea")
        XCTAssertEqual(filas.map(\.label), ["Proveedor"])
        XCTAssertEqual(filas.map(\.value), ["CT"])
    }
}
