import XCTest
@testable import NexaraApp

/// Primero el project manager y después dirección; administración no aprueba (21-12-2026), como la API.
final class ViaticoFirmaRulesTests: XCTestCase {
    func testPrimeroElProjectManagerYDespuesDireccion() {
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: nil, monto: 20_000))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 0, monto: 900))
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 0, monto: 900))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 1, monto: 20_000))
        // Super admin (rol nil), como siempre.
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: nil, paso: 0, monto: 900))
    }

    func testElArquitectoFirmaLosDeSusProyectosPeroNoAsigna() {
        XCTAssertFalse(ViaticoFirmaRules.puedeAsignar(administra: true, rol: " Arquitecto "))
        XCTAssertTrue(ViaticoFirmaRules.puedeAsignar(administra: true, rol: "coord_operaciones"))
        XCTAssertTrue(ViaticoFirmaRules.puedeAsignar(administra: true, rol: nil))
        XCTAssertFalse(ViaticoFirmaRules.puedeAsignar(administra: false, rol: "ing_campo"))
        // Sin el dato de la API no se sabe si el proyecto es suyo: no se le ofrece firmar.
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "arquitecto", paso: 0, monto: 900))
    }

    func testAdministracionNoApruebaNinguno() {
        for paso in [nil, 0, 1, 2] as [Int?] {
            XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_admin", paso: paso, monto: 900))
            XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_admin", paso: paso, monto: 900, origen: "ASIGNACION", asignadoPorId: 7, miId: 8))
        }
    }

    func testLosQueYaVenianEnCaminoSiguenConSuTope() {
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 1, monto: 5_000))
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 1, monto: 5_000.01))
    }

    func testQuienAsignoNoAprueba() {
        XCTAssertFalse(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 0, monto: 900, origen: "ASIGNACION", asignadoPorId: 7, miId: 7))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "coord_operaciones", paso: 0, monto: 20_000, origen: "ASIGNACION", asignadoPorId: 7, miId: 4))
        XCTAssertTrue(ViaticoFirmaRules.loAsigneYo(rol: "coord_admin", origen: "ASIGNACION", asignadoPorId: 7, miId: 7))
        XCTAssertFalse(ViaticoFirmaRules.loAsigneYo(rol: "ceo", origen: "ASIGNACION", asignadoPorId: 3, miId: 3))
        XCTAssertTrue(ViaticoFirmaRules.lePuedeTocar(rol: "ceo", paso: 1, monto: 20_000, origen: "ASIGNACION", asignadoPorId: 3, miId: 3))
    }
}
