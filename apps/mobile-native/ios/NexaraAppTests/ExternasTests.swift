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

/// Tere ve las comidas de todos pero no decide lo de otros jefes (API 4b42583, `decide`).
final class ComidasDecideTests: XCTestCase {
    private func equipo(_ json: String) throws -> LunchTeamResponse {
        try JSONDecoder().decode(LunchTeamResponse.self, from: Data(json.utf8))
    }

    func testSinDecidirLaRevisaSuJefe() throws {
        let t = try equipo(#"{"alcance": "todo", "filas": [], "decide": false}"#)
        XCTAssertTrue(t.toda)
        XCTAssertTrue(t.subtitulo.hasPrefix("Toda la empresa. "))
        XCTAssertTrue(t.subtitulo.hasSuffix("la revisa su jefe."))
    }

    func testConUnaApiAnteriorDecide() throws {
        let t = try equipo(#"{"alcance": "equipo", "filas": []}"#)
        XCTAssertNil(t.decide)
        XCTAssertTrue(t.subtitulo.hasSuffix("Aprueba o rechaza las que fueron fuera de su horario."))
    }
}
