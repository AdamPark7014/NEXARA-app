import XCTest
@testable import NexaraApp

/// Tere (rol rh) y Liz son externas (Adam 17-12-2026; API `esExterna()`, 2f23b3c): no checan ni llevan actividades.
final class ExternasTests: XCTestCase {
    func testRhYLizSonExternas() {
        XCTAssertTrue(CoreOrg.esExterna(email: "alguien@nexara.com.mx", roleKey: "rh"))
        XCTAssertTrue(CoreOrg.esExterna(email: " Lizeth.Antonio@nexara.com.mx ", roleKey: "coord_admin"))
    }

    func testOtroCoordinadorAdministrativoSiChecaYNadieMasEsExterno() {
        XCTAssertFalse(CoreOrg.esExterna(email: "otra.coordinadora@nexara.com.mx", roleKey: "coord_admin"))
        XCTAssertFalse(CoreOrg.esExterna(email: "tecnico@nexara.com.mx", roleKey: "tecnico"))
        XCTAssertFalse(CoreOrg.esExterna(email: nil, roleKey: nil))
    }
}
