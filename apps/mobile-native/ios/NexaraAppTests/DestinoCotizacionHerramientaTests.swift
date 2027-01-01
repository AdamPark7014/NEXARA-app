@testable import NexaraApp
import XCTest

/// Reestructura 8.2 (cotización: para qué es antes de salir) y 10.5 (herramienta con propósito).
final class DestinoCotizacionHerramientaTests: XCTestCase {
    func testCotizacionPideDestinoYLiga() {
        XCTAssertEqual(DestinoGastoRules.faltaCotizacion(nil, ligaId: nil),
                       "Di para qué es: un proyecto, un cliente de servicio o un cliente final.")
        XCTAssertEqual(DestinoGastoRules.faltaCotizacion(.proyecto, ligaId: nil), "Elige el proyecto.")
        XCTAssertEqual(DestinoGastoRules.faltaCotizacion(.servicio, ligaId: nil), "Elige el cliente de servicio.")
        // A diferencia de viáticos, el operativo de una cotización es un cliente final y hay que elegirlo.
        XCTAssertEqual(DestinoGastoRules.faltaCotizacion(.operativo, ligaId: nil), "Elige el cliente final.")
        XCTAssertNil(DestinoGastoRules.faltaCotizacion(.operativo, ligaId: 7))
    }

    func testEmpiezaElegidoLoQueDiceSuSegmento() {
        XCTAssertEqual(DestinoGastoRules.sugerido(segmento: "OBRA"), .proyecto)
        XCTAssertEqual(DestinoGastoRules.sugerido(segmento: "LICITACION"), .proyecto)
        XCTAssertEqual(DestinoGastoRules.sugerido(segmento: "SERVICIO"), .servicio)
        XCTAssertNil(DestinoGastoRules.sugerido(segmento: "COMERCIAL"))
        XCTAssertNil(DestinoGastoRules.sugerido(segmento: nil))
        // Su sección manda sobre el segmento.
        XCTAssertEqual(DestinoGastoRules.sugerido(segmento: "COMERCIAL", seccion: "OPERATIVO"), .operativo)
        XCTAssertEqual(DestinoGastoRules.sugerido(segmento: "OBRA", seccion: "SERVICIO"), .servicio)
        XCTAssertEqual(DestinoGastoRules.sugerido(segmento: "OBRA", seccion: "SIN_DESTINO"), .proyecto)
    }

    func testHerramientaOperativoNoLlevaLiga() {
        XCTAssertNil(DestinoGastoRules.falta(.operativo, proyectoId: nil, clienteId: nil))
        let elegido = DestinoGastoRules.elegido(.proyecto, proyectoId: 31, clienteId: 31, foraneo: false)
        XCTAssertEqual(elegido?.proyectoId, 31)
        XCTAssertNil(elegido?.servicioClienteId)
    }

    func testDetalleLeeFaltaDestino() throws {
        let json = #"{"id": 5, "faltaDestino": true}"#.data(using: .utf8)!
        let detalle = try JSONDecoder().decode(CotizacionDetalle.self, from: json)
        XCTAssertEqual(detalle.faltaDestino, true)
    }
}
