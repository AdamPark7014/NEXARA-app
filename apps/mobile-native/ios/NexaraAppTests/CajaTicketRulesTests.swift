import XCTest
@testable import NexaraApp

/// Misma regla que Android `CajaTicketRulesTest`.
final class CajaTicketRulesTests: XCTestCase {
    private let vista = CajaVista(
        puedeAbrir: true,
        llaveLista: true,
        cliente: CajaCliente(id: 7, nombre: "Farmacias Aurora", secretos: [CajaSecreto(id: 1, tipo: "PORTAL", etiqueta: "Portal")]),
        sucursales: [
            CajaSucursal(id: 101, clave: "101", nombre: "Centro", secretos: [CajaSecreto(id: 2, etiqueta: "DVR")]),
            CajaSucursal(id: 102, clave: "102", nombre: "Angelópolis", secretos: [CajaSecreto(id: 3, etiqueta: "NVR")]),
        ]
    )

    func testPrimeroLaSucursalDelTicket() {
        let g = CajaTicketRules.grupos(vista, sucursalId: 102)
        XCTAssertEqual(g.map(\.titulo), ["102 · Angelópolis", "Generales de Farmacias Aurora"])
        XCTAssertEqual(g.first?.secretos.first?.id, 3)
    }

    func testSinSucursalNiSecretos() {
        XCTAssertEqual(CajaTicketRules.grupos(vista, sucursalId: nil).map(\.titulo), ["Generales de Farmacias Aurora"])
        XCTAssertTrue(CajaTicketRules.grupos(CajaVista(), sucursalId: 1).isEmpty)
        XCTAssertTrue(CajaTicketRules.grupos(nil, sucursalId: 1).isEmpty)
    }

    func testVenceYReloj() {
        let base = Date(timeIntervalSince1970: 1000)
        XCTAssertTrue(CajaTicketRules.abierta(hasta: base.addingTimeInterval(1), ahora: base))
        XCTAssertFalse(CajaTicketRules.abierta(hasta: base, ahora: base))
        XCTAssertFalse(CajaTicketRules.abierta(hasta: nil, ahora: base))
        XCTAssertEqual(CajaTicketRules.restante(hasta: base.addingTimeInterval(245), ahora: base), "4:05")
        XCTAssertEqual(CajaTicketRules.restante(hasta: base, ahora: base.addingTimeInterval(5)), "0:00")
    }

    func testCodigoSoloDigitos() {
        XCTAssertTrue(CajaTicketRules.codigoValido(" 482913 "))
        XCTAssertFalse(CajaTicketRules.codigoValido("48a913"))
        XCTAssertFalse(CajaTicketRules.codigoValido("12"))
    }
}
