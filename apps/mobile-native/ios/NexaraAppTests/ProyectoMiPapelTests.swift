import XCTest
@testable import NexaraApp

/// «Que un proyecto solo vea lo que tiene que ver» (Adam 18-12, API 438f101): `miPapel { gestiona, veDinero }`.
final class ProyectoMiPapelTests: XCTestCase {
    private func proyecto(_ json: String) throws -> ProyectoDetalle {
        try JSONDecoder().decode(ProyectoDetalle.self, from: Data(json.utf8))
    }

    func testSinMiPapelEsComoAntes() throws {
        let p = try proyecto(#"{"id":1,"title":"IPADE"}"#)
        XCTAssertTrue(ProyectoDetalleRules.gestiona(p))
        XCTAssertTrue(ProyectoDetalleRules.veDinero(p))
    }

    func testSoloLecturaYSinDinero() throws {
        let p = try proyecto(#"{"id":1,"title":"IPADE","miPapel":{"gestiona":false,"veDinero":false}}"#)
        XCTAssertFalse(ProyectoDetalleRules.gestiona(p))
        XCTAssertFalse(ProyectoDetalleRules.veDinero(p))
    }

    func testPasoVisibleSegunPapel() {
        let actividad = ProyectoDetalleRules.SiguientePaso(titulo: "t", texto: "x", accion: .actividad)
        let facturar = ProyectoDetalleRules.SiguientePaso(titulo: "t", texto: "x", accion: .facturar)
        XCTAssertNil(ProyectoDetalleRules.pasoVisible(actividad, gestiona: false, veDinero: true))
        XCTAssertNotNil(ProyectoDetalleRules.pasoVisible(actividad, gestiona: true, veDinero: false))
        XCTAssertNil(ProyectoDetalleRules.pasoVisible(facturar, gestiona: true, veDinero: false))
        XCTAssertNotNil(ProyectoDetalleRules.pasoVisible(facturar, gestiona: false, veDinero: true))
    }
}
