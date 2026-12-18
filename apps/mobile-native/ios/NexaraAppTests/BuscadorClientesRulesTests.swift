import XCTest
@testable import NexaraApp

/// Adam, 18-12-2026: el buscador de cliente de «Asignar actividad» no enseñaba nada hasta escribir dos letras.
final class BuscadorClientesRulesTests: XCTestCase {
    private func clientes() throws -> [CoreSalesClient] {
        let json = #"""
        [{"id":1,"name":"Restaurante Ánimas","sectors":[{"sector":"COMERCIAL"}]},
         {"id":2,"name":"Plaza Sur","legalName":"Inmobiliaria del Sur","sectors":[{"sector":"PROYECTO"},{"sector":"CORPORATIVO"}]},
         {"id":3,"name":"Viejo","status":"Inactivo"}]
        """#
        return try JSONDecoder().decode([CoreSalesClient].self, from: Data(json.utf8))
    }

    func testSinEscribirSalenLosRecientesYConTextoFiltraSinAcentos() throws {
        let c = try clientes()
        XCTAssertEqual(BuscadorClientesRules.opciones(c, texto: "").map(\.id), [1, 2])
        XCTAssertEqual(BuscadorClientesRules.opciones(c, texto: "animas").map(\.id), [1])
        XCTAssertEqual(BuscadorClientesRules.opciones(c, texto: "inmobiliaria").map(\.id), [2])
    }

    func testCadaUnoConSuEtiquetaYElVacioDiceQuePasa() throws {
        let c = try clientes()
        XCTAssertEqual(BuscadorClientesRules.etiqueta(c[0]), "Comercial")
        XCTAssertEqual(BuscadorClientesRules.etiqueta(c[1]), "Proyecto · Servicio")
        XCTAssertNil(BuscadorClientesRules.vacio(c, texto: ""))
        XCTAssertEqual(BuscadorClientesRules.vacio(c, texto: "zzz"), "Ningún cliente coincide con «zzz».")
        XCTAssertNotNil(BuscadorClientesRules.vacio([], texto: ""))
    }
}
