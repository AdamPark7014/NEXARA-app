import XCTest
@testable import NexaraApp

/// «Cotizar con IA» en el iPhone (espejo de `CotizarConIaTest.kt`): lo que devuelve `POST cotizaciones/interpretar`
/// se vuelve partidas del borrador sin inventar nada.
final class CotizarConIaTests: XCTestCase {
    func testLeeLaRespuestaDeLaApi() throws {
        let json = """
        {"via":"codigo","cliente":{"salesClientId":7,"nombre":"Bodega Norte","seguridad":"alta","parecidos":[]},
         "proyecto":"CCTV bodega","partidas":[{"pedido":"8 cámaras domo","cantidad":8,"unidad":"PZA","seguridad":"alta",
         "name":"Cámara domo 4 MP","description":null,"brand":"Hikvision","model":"DS-2CD","unitCost":800.5,"unitPrice":1200,
         "alternativas":[]}],"complementos":[],"avisos":[]}
        """
        let r = try JSONDecoder().decode(PropuestaCotizarDto.self, from: Data(json.utf8))
        XCTAssertEqual(r.cliente?.salesClientId, 7)
        let p = try XCTUnwrap(NuevaCotizacionRules.partidaDePropuesta(r.partidas[0], clave: 1))
        XCTAssertEqual(p.nombre, "Cámara domo 4 MP")
        XCTAssertEqual(p.cantidad, 8)
        XCTAssertEqual(p.precioCentavos, 120_000)
        XCTAssertEqual(p.costoCentavos, 80_050)
        XCTAssertFalse(p.revisar)
    }

    func testLoDudosoOSinPrecioQuedaParaRevisar() throws {
        let media = try XCTUnwrap(NuevaCotizacionRules.partidaDePropuesta(
            PartidaPropuestaDto(pedido: "cable", cantidad: 2.4, seguridad: "media", name: "Bobina UTP", unitPrice: 3000), clave: 1))
        XCTAssertTrue(media.revisar)
        XCTAssertEqual(media.cantidad, 3)
        let libre = try XCTUnwrap(NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(pedido: "mano de obra", seguridad: "ninguna"), clave: 2))
        XCTAssertEqual(libre.nombre, "mano de obra")
        XCTAssertEqual(libre.precioCentavos, 0)
        XCTAssertTrue(libre.revisar)
        XCTAssertNil(NuevaCotizacionRules.partidaDePropuesta(PartidaPropuestaDto(), clave: 3))
    }

    func testElResumenDiceCuantasRevisar() {
        XCTAssertEqual(NuevaCotizacionRules.resumenDeIa(agregadas: 3, porRevisar: 1), "Agregué 3 partidas; 1 está marcada para revisar.")
        XCTAssertTrue(NuevaCotizacionRules.resumenDeIa(agregadas: 0, porRevisar: 0).hasPrefix("No encontré"))
    }
}
