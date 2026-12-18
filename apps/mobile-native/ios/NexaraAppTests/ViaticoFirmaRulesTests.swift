import XCTest
@testable import NexaraApp

/// Tras la revisión de Liz firman dirección (cualquier monto) y David (hasta $5,000), como la API (18-12-2026).
final class ViaticoFirmaRulesTests: XCTestCase {
    func testDireccionYDavidFirmanDespuesDeLaRevision() {
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 0, monto: 900))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 1, monto: 20_000))
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: nil, monto: 900))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 1, monto: 5_000))
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 1, monto: 5_000.01))
        // Liz (paso 0) y super admin (rol nil) como siempre.
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_admin", paso: 0, monto: 900))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: nil, paso: 0, monto: 900))
    }

    func testQuienAsignoNoApruebaYLoFirmanDavidYDireccion() {
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_admin", paso: 0, monto: 900, origen: "ASIGNACION", asignadoPorId: 7, miId: 7))
        XCTAssertTrue(ViaticoFirmaRules.loAsigneYo(rol: "coord_admin", origen: "ASIGNACION", asignadoPorId: 7, miId: 7))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_admin", paso: 0, monto: 900, origen: "ASIGNACION", asignadoPorId: 7, miId: 8))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 0, monto: 20_000, origen: "ASIGNACION", asignadoPorId: 7, miId: 4))
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 0, monto: 20_000, origen: "ASIGNACION", asignadoPorId: 7, miId: 3))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 1, monto: 20_000, origen: "ASIGNACION", asignadoPorId: 7, miId: 3))
        XCTAssertFalse(ViaticoFirmaRules.loAsigneYo(rol: "ceo", origen: "ASIGNACION", asignadoPorId: 3, miId: 3))
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 0, monto: 900, origen: "SOLICITUD", asignadoPorId: nil, miId: 3))
    }
}
