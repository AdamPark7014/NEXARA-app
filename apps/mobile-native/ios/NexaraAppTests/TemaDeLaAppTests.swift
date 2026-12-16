import XCTest
import UIKit
@testable import NexaraApp

// Tema de la app (16-12-2026): por omisión sigue al teléfono; «Mi perfil» fija claro u oscuro.
final class TemaDeLaAppTests: XCTestCase {
    override func tearDown() {
        UserDefaults.standard.removeObject(forKey: TemaDeLaApp.clave)
        super.tearDown()
    }

    func testSinEleccionSigueAlTelefono() {
        UserDefaults.standard.removeObject(forKey: TemaDeLaApp.clave)
        XCTAssertEqual(TemaDeLaApp.guardado, .automatico)
        XCTAssertEqual(TemaDeLaApp.automatico.estilo, .unspecified)
    }

    func testEleccionGuardada() {
        UserDefaults.standard.set("oscuro", forKey: TemaDeLaApp.clave)
        XCTAssertEqual(TemaDeLaApp.guardado, .oscuro)
        XCTAssertEqual(TemaDeLaApp.oscuro.estilo, .dark)
        XCTAssertEqual(TemaDeLaApp.claro.estilo, .light)
    }

    func testValorDesconocidoVuelveAAutomatico() {
        UserDefaults.standard.set("sepia", forKey: TemaDeLaApp.clave)
        XCTAssertEqual(TemaDeLaApp.guardado, .automatico)
    }

    func testEtiquetasEnEspanol() {
        XCTAssertEqual(TemaDeLaApp.allCases.map(\.etiqueta), ["Automático", "Claro", "Oscuro"])
    }
}
