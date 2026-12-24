import XCTest
@testable import NexaraApp

/// Gemela de lo mismo en `ProyectoDetalleRulesTest.kt`.
final class PasarAComercialTests: XCTestCase {
    func testDiceQueSeMovioYAQuien() {
        let r = PasadoAComercial(clienteFinal: .init(nombre: "IPADE"), movidas: .init(actividades: 3, cotizaciones: 1, documentos: 0))
        XCTAssertEqual(ProyectoDetalleRules.avisoDeComercial(r), "Quedó con «IPADE»: 3 actividades y 1 cotización.")
        XCTAssertEqual(
            ProyectoDetalleRules.avisoDeComercial(PasadoAComercial()), "Quedó con su cliente comercial. No tenía nada más que mover."
        )
        XCTAssertTrue(ProyectoDetalleRules.preguntaComercial(" ").contains("comercial de su cliente, con"))
    }
}
