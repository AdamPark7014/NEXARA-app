import XCTest
@testable import NexaraApp

/// Paso del proyecto hecho actividad (18-12-2026): mismo criterio que la web y Android.
final class PasoAsignableRulesTests: XCTestCase {
    func testSoloLosPasosQueSeAsignan() {
        XCTAssertEqual(PasoAsignableRules.pasoActual(FlujoProyectoApi(pasos: [], actual: "planos")), "planos")
        XCTAssertNil(PasoAsignableRules.pasoActual(FlujoProyectoApi(pasos: [], actual: "cotizacion")))
        XCTAssertNil(PasoAsignableRules.pasoActual(nil))
    }

    func testIndicacionesUnaPorRenglon() {
        XCTAssertEqual(PasoAsignableRules.indicacionesComoTexto("- Fotos\n\n  Medidas "), "• Fotos\n• Medidas")
        XCTAssertNil(PasoAsignableRules.indicacionesComoTexto("  \n "))
        XCTAssertEqual(PasoAsignableRules.tituloInicial("cronologia", proyecto: "IPADE"), "Instalación: IPADE")
    }
}
