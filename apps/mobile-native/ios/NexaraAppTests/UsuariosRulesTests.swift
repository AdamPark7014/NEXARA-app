import XCTest
@testable import NexaraApp

/// Usuarios en el teléfono (Adam, 13-12-2026, solo consulta): los cuatro focos de `/erp/users`, la búsqueda sin
/// acentos, el último acceso en palabras y quién abre el módulo. Mismos casos que Android `UsuariosRulesTest`.
final class UsuariosRulesTests: XCTestCase {
    // 13-12-2026 18:00 en México.
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-14T00:00:00Z")!

    private func cuenta(
        _ id: Int,
        nombre: String? = nil,
        activa: Bool = true,
        ultimo: String? = nil,
        bloqueo: String? = nil,
        riesgo: String? = "low",
        puesto: String? = nil,
        area: String? = nil
    ) -> UsuarioCuenta {
        UsuarioCuenta(
            id: id,
            nombre: nombre ?? "Persona \(id)",
            email: "p\(id)@ejemplo.test",
            isActive: activa,
            employeeNumber: nil,
            role: puesto.map { UsuarioRef(id: 1, nombre: $0) },
            department: area.map { UsuarioRef(id: 2, nombre: $0) },
            manager: nil,
            lastLoginAt: ultimo,
            lastLoginDevice: nil,
            lockedUntil: bloqueo,
            mfaEnabled: nil,
            riskLevel: riesgo,
            activeSessions: nil
        )
    }

    func testLosFocosFiltranComoLaWeb() {
        let todas = [
            cuenta(1),
            cuenta(2, activa: false),
            cuenta(3, ultimo: "2026-10-01T15:00:00Z"),
            cuenta(4, ultimo: "2026-12-12T15:00:00Z"),
            cuenta(5, ultimo: "2026-12-13T15:00:00Z", bloqueo: "2026-12-14T01:00:00Z"),
            cuenta(6, ultimo: "2026-12-13T15:00:00Z", bloqueo: "2026-12-13T01:00:00Z"),
            cuenta(7, ultimo: "2026-12-13T15:00:00.000Z", riesgo: "high"),
        ]
        let c = UsuariosRules.conteos(todas, ahora: ahora)
        XCTAssertEqual(c[.todas], 7)
        XCTAssertEqual(c[.nunca], 1)
        XCTAssertEqual(c[.sin30], 1)
        XCTAssertEqual(c[.bloqueadas], 1)
        XCTAssertEqual(c[.riesgoAlto], 1)
        XCTAssertEqual(UsuariosRules.estado(todas[4], ahora: ahora), .bloqueada)
        XCTAssertEqual(UsuariosRules.estado(todas[5], ahora: ahora), .activa)
        XCTAssertEqual(UsuariosRules.estado(todas[1], ahora: ahora), .inactiva)
    }

    func testLaBusquedaVaSinAcentosYElOrdenPorNombre() {
        let lista = [
            cuenta(1, nombre: "Teresa Ruiz", puesto: "Recursos humanos", area: "Administración"),
            cuenta(2, nombre: "Álvaro Pérez", puesto: "Ingeniero de campo", area: "Operación"),
            cuenta(3, nombre: "Luis Gómez", puesto: "Coordinador", area: "Operación"),
        ]
        XCTAssertEqual(UsuariosRules.aplicar(lista, foco: .todas, consulta: "", ahora: ahora).map(\.id), [2, 3, 1])
        XCTAssertEqual(UsuariosRules.aplicar(lista, foco: .todas, consulta: "alvaro", ahora: ahora).map(\.id), [2])
        XCTAssertEqual(UsuariosRules.aplicar(lista, foco: .todas, consulta: "administracion", ahora: ahora).map(\.id), [1])
        XCTAssertEqual(UsuariosRules.aplicar(lista, foco: .todas, consulta: "OPERACIÓN", ahora: ahora).map(\.id), [2, 3])
        XCTAssertEqual(UsuariosRules.subtitulo(lista[0]), "Recursos humanos · Administración")
    }

    func testElUltimoAccesoSeDiceEnPalabras() {
        XCTAssertEqual(UsuariosRules.ultimoAcceso(cuenta(1), ahora: ahora), "Nunca ha entrado")
        XCTAssertEqual(UsuariosRules.ultimoAcceso(cuenta(1, ultimo: "2026-12-13T15:00:00Z"), ahora: ahora), "Entró hoy")
        XCTAssertEqual(UsuariosRules.ultimoAcceso(cuenta(1, ultimo: "2026-12-12T15:00:00Z"), ahora: ahora), "Entró ayer")
        XCTAssertEqual(UsuariosRules.ultimoAcceso(cuenta(1, ultimo: "2026-12-10T15:00:00Z"), ahora: ahora), "Entró hace 3 días")
        XCTAssertTrue(UsuariosRules.ultimoAcceso(cuenta(1, ultimo: "2026-11-03T15:00:00Z"), ahora: ahora).hasPrefix("Entró el 3 "))
        XCTAssertTrue(UsuariosRules.ultimoAcceso(cuenta(1, ultimo: "2025-11-03T15:00:00Z"), ahora: ahora).hasSuffix("2025"))
        XCTAssertEqual(UsuariosRules.bloqueadaHasta(cuenta(1, bloqueo: "2026-12-14T01:00:00Z"), ahora: ahora), "Bloqueada hasta las 19:00")
        XCTAssertNil(UsuariosRules.bloqueadaHasta(cuenta(1, bloqueo: "2026-12-13T01:00:00Z"), ahora: ahora))
        XCTAssertEqual(UsuarioFichaView.sesiones(2), "2 sesiones abiertas")
    }

    func testUsuariosLeSaleALosRolesDeLaWeb() {
        func sesion(_ rol: String, nav: [String]) -> SessionUser {
            var s = SessionUser(
                id: "1", nombre: "Prueba", email: "prueba@nexara.test", role: nil, department: nil,
                token: "t", permissions: [], isSuperAdmin: false, isClient: false, isBranchUser: false,
                clientId: nil, branchId: nil
            )
            s.roleKey = rol
            s.navModules = nav
            return s
        }
        // Por rol, no por la navegación (las pruebas corren en modo demostración, donde todos son dirección).
        XCTAssertTrue(CoreNavigation.venUsuarios(sesion("ceo", nav: ["activities"])))
        XCTAssertTrue(CoreNavigation.venUsuarios(sesion("rh", nav: ["activities"])))
        XCTAssertFalse(CoreNavigation.venUsuarios(sesion("ing_campo", nav: ["users"])))
        XCTAssertEqual(CoreNavigation.extraModule(forKey: "users"), .usuarios)
        XCTAssertTrue(CoreExtraDestination.tienePantallaNativa(.usuarios))
    }
}
