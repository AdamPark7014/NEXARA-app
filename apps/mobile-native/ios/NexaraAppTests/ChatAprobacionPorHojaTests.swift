import XCTest
@testable import NexaraApp

/// La tarjeta de cotización del chat ya no aprueba dinero grande con un toque (igual que Android): de $5,000 en adelante,
/// o sin importe en pesos, «Aprobar» abre la ficha.
final class ChatAprobacionPorHojaTests: XCTestCase {
    func testBajoElUmbralSeApruebaEnLaTarjeta() {
        XCTAssertFalse(ChatV2Rules.aprobacionPorHoja(monto: ChatLigaMonto(total: 4_999.99, moneda: "MXN")))
        XCTAssertFalse(ChatV2Rules.aprobacionPorHoja(monto: ChatLigaMonto(total: 120, moneda: "mxn")))
    }

    func testDesdeCincoMilSeAbreLaFicha() {
        XCTAssertTrue(ChatV2Rules.aprobacionPorHoja(monto: ChatLigaMonto(total: 5_000, moneda: "MXN")))
        XCTAssertTrue(ChatV2Rules.aprobacionPorHoja(monto: ChatLigaMonto(total: 142_540.80, moneda: "MXN")))
    }

    func testSinImporteEnPesosSiempreVaPorLaFicha() {
        XCTAssertTrue(ChatV2Rules.aprobacionPorHoja(monto: nil))
        XCTAssertTrue(ChatV2Rules.aprobacionPorHoja(monto: ChatLigaMonto(total: 100, moneda: "USD")))
        XCTAssertTrue(ChatV2Rules.aprobacionPorHoja(monto: ChatLigaMonto(total: .nan, moneda: "MXN")))
    }
}
