import XCTest
@testable import NexaraApp

final class QuienMueveProyectosTests: XCTestCase {
    private typealias R = QuienMueveProyectosReglas

    func testQuienVeAlClienteLeAbreSuProyecto() {
        XCTAssertTrue(R.abreNuevos(esSuperAdmin: false, permisos: ["clients.view"], rol: "administrativo"))
        XCTAssertTrue(R.abreNuevos(esSuperAdmin: false, permisos: ["sales.view"], rol: "coord_ventas"))
        XCTAssertTrue(R.abreNuevos(esSuperAdmin: false, permisos: ["activities.manage"], rol: "enc_soporte"))
        XCTAssertFalse(R.abreNuevos(esSuperAdmin: false, permisos: ["clients.view"], rol: "enc_soporte"))
        XCTAssertFalse(R.abreNuevos(esSuperAdmin: false, permisos: [], rol: "ing_campo"))
    }

    func testQuienLoLlevaLoCambiaAunqueNoAdministreActividades() {
        XCTAssertTrue(R.loCambia(esSuperAdmin: false, permisos: [], gestiona: true))
        XCTAssertFalse(R.loCambia(esSuperAdmin: false, permisos: ["activities.manage"], gestiona: false))
        XCTAssertTrue(R.loCambia(esSuperAdmin: false, permisos: ["activities.manage"], gestiona: nil))
        XCTAssertFalse(R.loCambia(esSuperAdmin: false, permisos: [], gestiona: nil))
    }
}
