import XCTest
@testable import NexaraApp

/// En el iPad la barra de arriba no repite la flecha cuando la pantalla ya trae la suya.
final class NxShellChromeTests: XCTestCase {
    func testUnModuloTraeSuFlechaSinEsconderLaBarraInferior() {
        let chrome = NxShellChrome()
        let modulo = UUID()
        XCTAssertFalse(chrome.traeSuFlecha)
        chrome.moduloConFlecha(modulo, visible: true)
        XCTAssertTrue(chrome.traeSuFlecha)
        XCTAssertFalse(chrome.barraInferiorOculta)
        chrome.moduloConFlecha(modulo, visible: false)
        XCTAssertFalse(chrome.traeSuFlecha)
    }

    func testUnDetalleTambienTraeSuFlecha() {
        let chrome = NxShellChrome()
        let detalle = UUID()
        chrome.ocultarBarraInferior(detalle)
        XCTAssertTrue(chrome.traeSuFlecha)
        chrome.mostrarBarraInferior(detalle)
        XCTAssertFalse(chrome.traeSuFlecha)
    }
}
