import XCTest
@testable import NexaraApp

final class ProyectoEtiquetaRulesTests: XCTestCase {
    func testElProyectoDiceDeQueClienteEs() {
        XCTAssertEqual(ProyectoEtiquetaRules.etiqueta(titulo: "Gestión de vigilancia", cliente: "IBERO PUEBLA"), "Gestión de vigilancia · IBERO PUEBLA")
        XCTAssertEqual(ProyectoEtiquetaRules.etiqueta(titulo: "Biblioteca Tlaxcala", cliente: "Biblioteca Tlaxcala"), "Biblioteca Tlaxcala")
        XCTAssertEqual(ProyectoEtiquetaRules.etiqueta(titulo: "Suministro de equipos", cliente: ""), "Suministro de equipos")
    }
}
