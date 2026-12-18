import XCTest
@testable import NexaraApp

/// Traslados con su proyecto (16-12-2026): el título propone el proyecto y se puede cambiar, como la web.
final class TrasladoDestinoTests: XCTestCase {
    private let proyectos = [
        CoreProjectOption(id: 1, title: "Renovación CCTV", status: "ACTIVE", clientId: 10, clientName: "IPADE"),
        CoreProjectOption(id: 2, title: "Centro de monitoreo", status: "ACTIVE", clientId: 10, clientName: "IPADE"),
        CoreProjectOption(id: 3, title: "Bodega Tlaxcala", status: "ACTIVE", clientId: 20, clientName: "Bodegas Demo"),
    ]

    private func respuesta(_ json: String) throws -> PropuestaDeTrasladoApi {
        try JSONDecoder().decode(PropuestaDeTrasladoApi.self, from: Data(json.utf8))
    }

    func testReconoceLaPalabraTrasladoConOSinAcento() {
        XCTAssertTrue(TrasladoDestinoRules.pareceTraslado("Traslado Tlaxcala"))
        XCTAssertTrue(TrasladoDestinoRules.pareceTraslado("TRASLADOS a obra"))
        XCTAssertTrue(TrasladoDestinoRules.pareceTraslado("Trasládo IPADE"))
        XCTAssertFalse(TrasladoDestinoRules.pareceTraslado("Revisar NVR"))
        XCTAssertFalse(TrasladoDestinoRules.pareceTraslado("Contratraslado"))
    }

    func testProponeElProyectoYDiceDeDondeSalio() throws {
        let r = try respuesta(#"{"esTraslado": true, "exigir": true, "propuesta": {"proyectoId": 3, "clienteId": 20, "cliente": "Bodegas Demo", "porque": "LUGAR", "texto": "Tlaxcala es de Bodega Tlaxcala"}}"#)
        XCTAssertEqual(TrasladoDestinoRules.preelegido(r, proyectos: proyectos), 3)
        XCTAssertEqual(TrasladoDestinoRules.lista(proyectos, respuesta: r, verTodos: false).count, 3)
        XCTAssertEqual(TrasladoDestinoRules.nota(r, elegido: proyectos[2], tocado: false),
                       "Lo propuso el título: Tlaxcala es de Bodega Tlaxcala. Cámbialo si no es.")
        XCTAssertEqual(TrasladoDestinoRules.nota(r, elegido: proyectos[0], tocado: true),
                       "Su pasaje y sus gastos entran a «Renovación CCTV».")
    }

    func testSoloClienteEnseñaSusProyectosYOtroCliente() throws {
        let r = try respuesta(#"{"esTraslado": true, "exigir": true, "propuesta": {"proyectoId": null, "clienteId": 10, "cliente": "IPADE", "porque": "CLIENTE", "texto": "IPADE"}}"#)
        XCTAssertNil(TrasladoDestinoRules.preelegido(r, proyectos: proyectos))
        XCTAssertTrue(TrasladoDestinoRules.soloCliente(r, verTodos: false))
        XCTAssertEqual(TrasladoDestinoRules.lista(proyectos, respuesta: r, verTodos: false).map(\.id), [1, 2])
        XCTAssertEqual(TrasladoDestinoRules.lista(proyectos, respuesta: r, verTodos: true).count, 3)
        XCTAssertEqual(TrasladoDestinoRules.nota(r, elegido: nil, tocado: false), "Parece de IPADE: elige cuál de sus proyectos.")
    }

    func testSinPistaPideElProyectoSiSeExige() throws {
        let exige = try respuesta(#"{"esTraslado": true, "exigir": true, "propuesta": null}"#)
        XCTAssertTrue(TrasladoDestinoRules.nota(exige, elegido: nil, tocado: false).contains("«Traslado Tlaxcala»"))
        let libre = try respuesta(#"{"esTraslado": true, "exigir": false}"#)
        XCTAssertEqual(TrasladoDestinoRules.nota(libre, elegido: nil, tocado: false), "Sin proyecto, su pasaje queda en Operativo.")
        XCTAssertFalse(TrasladoDestinoRules.soloCliente(libre, verTodos: false))
    }

    func testClienteDeServicioEnElMismoSelector() throws {
        let tag = TrasladoDestinoRules.tagServicio(42)
        XCTAssertLessThan(tag, TrasladoDestinoRules.oficina)
        XCTAssertEqual(TrasladoDestinoRules.servicioDe(tag), 42)
        XCTAssertEqual(TrasladoDestinoRules.servicioDe(TrasladoDestinoRules.tagServicio(1)), 1)
        XCTAssertNil(TrasladoDestinoRules.servicioDe(TrasladoDestinoRules.oficina))
        XCTAssertNil(TrasladoDestinoRules.servicioDe(3))
        XCTAssertNil(TrasladoDestinoRules.servicioDe(nil))
        XCTAssertEqual(TrasladoDestinoRules.etiquetaServicio("IPADE"), "IPADE · cliente de servicio")

        let libre = try respuesta(#"{"esTraslado": true, "exigir": true, "propuesta": null}"#)
        XCTAssertTrue(TrasladoDestinoRules.ofreceServicios(libre, verTodos: false))
        XCTAssertEqual(TrasladoDestinoRules.nota(libre, elegido: nil, tocado: true, servicio: "IPADE"),
                       "Su pasaje y sus gastos entran al cliente de servicio IPADE.")
        let soloCliente = try respuesta(#"{"esTraslado": true, "exigir": true, "propuesta": {"proyectoId": null, "clienteId": 10, "cliente": "IPADE"}}"#)
        XCTAssertFalse(TrasladoDestinoRules.ofreceServicios(soloCliente, verTodos: false))
        XCTAssertTrue(TrasladoDestinoRules.ofreceServicios(soloCliente, verTodos: true))
    }
}
