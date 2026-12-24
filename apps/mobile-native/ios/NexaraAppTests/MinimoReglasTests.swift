import XCTest
@testable import NexaraApp

/// Los mismos casos que `MinimoRulesTest.kt`.
final class MinimoReglasTests: XCTestCase {
    func testLeeCantidadesDeCeroOMas() {
        XCTAssertEqual(MinimoReglas.leer(" 12 "), 12)
        XCTAssertEqual(MinimoReglas.leer("2,5"), 2.5)
        XCTAssertEqual(MinimoReglas.leer("0"), 0)
        XCTAssertNil(MinimoReglas.leer(""))
        XCTAssertNil(MinimoReglas.leer("-1"))
        XCTAssertNil(MinimoReglas.leer("doce"))
    }

    func testEmpiezaEnLoQueYaTiene() {
        XCTAssertEqual(MinimoReglas.inicial(5), "5")
        XCTAssertEqual(MinimoReglas.inicial(2.5), "2.5")
        XCTAssertEqual(MinimoReglas.inicial(0), "")
        XCTAssertEqual(MinimoReglas.inicial(nil), "")
    }

    func testElAvisoDiceQueQuedo() {
        XCTAssertEqual(MinimoReglas.aviso("Cable", 5), "«Cable» avisa cuando queden 5 o menos.")
        XCTAssertEqual(MinimoReglas.aviso("Cable", 0), "«Cable» ya no avisa por mínimo.")
    }

    func testSoloOfreceReemplazarCuandoElProductoYaTeniaOtroCodigo() {
        XCTAssertTrue(MinimoReglas.pideReemplazo(409, "El producto ya tiene el código 1: si cambió de empaque, confirma que quieres reemplazarlo."))
        XCTAssertFalse(MinimoReglas.pideReemplazo(409, "El código 1 ya es de «Cable» (clave C-1)"))
        XCTAssertFalse(MinimoReglas.pideReemplazo(400, "reemplazarlo"))
        XCTAssertFalse(MinimoReglas.pideReemplazo(nil, nil))
    }
}
