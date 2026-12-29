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

/// Barrido por perfil del 18-12 (API 7adeb41, c1102bb): Tere sin viáticos propios; Nómina sin lista para RH.
final class TereMenuYNominaTests: XCTestCase {
    func testTereSinViaticosPropios() {
        XCTAssertFalse(CoreNavigation.permitePorRol(.viaticos, esDireccion: false, esRh: true))
        XCTAssertTrue(CoreNavigation.permitePorRol(.viaticos, esDireccion: false, esRh: false))
        XCTAssertTrue(CoreNavigation.permitePorRol(.pagosEmpleados, esDireccion: false, esRh: true))
    }

    /// «CEO y Tere todos, cada quien lo suyo» (Adam, 21-12-2026): ubicación y recorrido del equipo.
    func testTereVeElRecorridoDelEquipo() {
        // Las pruebas corren en modo demo, y ahí cualquier correo cuenta como dirección.
        let eraDemo = DemoMode.isActive
        DemoMode.isActive = false
        defer { DemoMode.isActive = eraDemo }
        func persona(_ rol: String, _ correo: String) -> SessionUser {
            SessionUser(
                id: "23", nombre: "Tere", email: correo, role: nil, department: nil, token: "t", permissions: [],
                isSuperAdmin: false, isClient: false, isBranchUser: false, clientId: nil, branchId: nil, roleKey: rol
            )
        }
        let tere = persona("rh", "tere.garcia@nexara.com.mx")
        XCTAssertTrue(AsistenciasAccess.canSeeTrajectory(tere))
        XCTAssertFalse(AsistenciasAccess.canSeeOwnTrajectory(tere, checa: false))
        // Luis y David, a su gente; Liz no.
        XCTAssertTrue(AsistenciasAccess.canSeeTrajectory(persona("dir_operaciones", "luis@nexara.com.mx")))
        XCTAssertTrue(AsistenciasAccess.canSeeTrajectory(persona("coord_operaciones", "david@nexara.com.mx")))
        XCTAssertFalse(AsistenciasAccess.canSeeTrajectory(persona("coord_admin", "liz@nexara.com.mx")))
        // El arquitecto, «Solo la suya» (Adam, 29-12-2026).
        XCTAssertFalse(AsistenciasAccess.mode(for: persona("arquitecto", "obra@ejemplo.test")).canManageTeam)
        XCTAssertTrue(AsistenciasAccess.mode(for: persona("arquitecto", "obra@ejemplo.test")).canRegisterSelf)
        XCTAssertTrue(AsistenciasAccess.mode(for: persona("coord_operaciones", "david@nexara.com.mx")).canManageTeam)
        // El arquitecto, «Solo la suya» (Adam, 29-12-2026).
        XCTAssertFalse(AsistenciasAccess.mode(for: persona("arquitecto", "obra@ejemplo.test")).canManageTeam)
        XCTAssertTrue(AsistenciasAccess.mode(for: persona("arquitecto", "obra@ejemplo.test")).canRegisterSelf)
        XCTAssertTrue(AsistenciasAccess.mode(for: persona("coord_operaciones", "david@nexara.com.mx")).canManageTeam)
    }

    func testNominaSinContabilidadSoloControlSemanal() {
        XCTAssertFalse(NominaRules.vePagos(permisos: ["hr.manage"], isSuperAdmin: false, demo: false))
        XCTAssertTrue(NominaRules.vePagos(permisos: ["contabilidad.view"], isSuperAdmin: false, demo: false))
        XCTAssertTrue(NominaRules.vePagos(permisos: [], isSuperAdmin: true, demo: false))
    }
}

/// Lo que dirección o RH le quitó a una persona de su perfil (25-12-2026): sale del menú aunque su puesto lo enseñe.
final class PartesQuitadasMenuTests: XCTestCase {
    private func persona(claves: [String]?, quitados: [String]?) -> SessionUser {
        var u = SessionUser(
            id: "31", nombre: "Arquitecto", email: "obra@nexara.com.mx", role: nil, department: nil, token: "t", permissions: [],
            isSuperAdmin: false, isClient: false, isBranchUser: false, clientId: nil, branchId: nil, roleKey: "arquitecto"
        )
        u.navModules = claves
        u.navQuitados = quitados
        return u
    }

    func testLoQuitadoSaleDelMenu() {
        let eraDemo = DemoMode.isActive
        DemoMode.isActive = false
        defer { DemoMode.isActive = eraDemo }
        let claves = ["activities", "erp-proyectos", "erp-vehiculos", "viatics"]
        XCTAssertTrue(CoreNavigation.extraModules(for: persona(claves: claves, quitados: nil)).contains(.viaticos))
        let recortado = CoreNavigation.extraModules(for: persona(claves: claves, quitados: ["viatics", "my-viatics"]))
        XCTAssertFalse(recortado.contains(.viaticos))
        XCTAssertTrue(recortado.contains(.vehiculos))
    }

    func testSinRedTampocoReapareceLoQuitado() {
        let eraDemo = DemoMode.isActive
        DemoMode.isActive = false
        defer { DemoMode.isActive = eraDemo }
        let modulos = CoreNavigation.extraModules(for: persona(claves: nil, quitados: ["erp-vehiculos"]))
        XCTAssertFalse(modulos.contains(.vehiculos))
        XCTAssertTrue(modulos.contains(.herramientas))
    }
}
