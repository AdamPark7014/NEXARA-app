import XCTest
@testable import NexaraApp

/// «¿De qué es?» (Adam 17-12-2026; API 0f4d2ef `activities/:id/ligar`).
final class LigarRulesTests: XCTestCase {
    private func opciones(_ json: String) throws -> LigarOpciones {
        try JSONDecoder().decode(LigarOpciones.self, from: Data(json.utf8))
    }

    func testDecodificaLasOpciones() throws {
        let o = try opciones(#"""
        {"actual": {"destino": "PROYECTO", "projectId": 7, "clientId": 3, "clienteFinalId": null, "clase": "campo"},
         "soloAdministrativa": false,
         "proyectos": [{"id": 7, "nombre": "Renovación CCTV", "cliente": "IPADE", "estado": "IN_PROGRESS"}],
         "clientesServicio": [{"id": 3, "nombre": "IPADE"}],
         "clientesComerciales": [{"id": 71, "nombre": "Ferretería Juárez"}]}
        """#)
        XCTAssertEqual(o.actual.projectId, 7)
        XCTAssertEqual(o.proyectos.first?.cliente, "IPADE")
        XCTAssertEqual(LigarRules.resumen(o), "Proyecto Renovación CCTV · de campo")
    }

    func testToleraCamposQueFaltan() throws {
        let o = try opciones(#"{"proyectos": [{"id": 9, "nombre": null}]}"#)
        XCTAssertEqual(o.actual.destino, "INTERNO")
        XCTAssertFalse(o.soloAdministrativa)
        XCTAssertEqual(o.proyectos.first?.nombre, "Proyecto 9")
        XCTAssertEqual(LigarRules.resumen(o), "Interna (oficina) · administrativa")
    }

    func testNingunoEsInterna() {
        XCTAssertEqual(LigarRules.Destino.de("NINGUNO"), .interno)
        XCTAssertEqual(LigarRules.Destino.de("servicio"), .servicio)
        XCTAssertEqual(LigarRules.Destino.interno.etiqueta, "Interna")
    }

    func testCampoSoloConProyectoOServicio() {
        XCTAssertTrue(LigarRules.campoPermitido(.proyecto, soloAdministrativa: false))
        XCTAssertTrue(LigarRules.campoPermitido(.servicio, soloAdministrativa: false))
        XCTAssertFalse(LigarRules.campoPermitido(.comercial, soloAdministrativa: false))
        XCTAssertFalse(LigarRules.campoPermitido(.interno, soloAdministrativa: false))
        XCTAssertFalse(LigarRules.campoPermitido(.proyecto, soloAdministrativa: true))
        XCTAssertEqual(LigarRules.claseFinal(.campo, destino: .comercial, soloAdministrativa: false), .administrativa)
    }

    func testFaltaHastaElegir() {
        XCTAssertEqual(LigarRules.falta(.proyecto, proyecto: nil, servicio: 3, comercial: nil), "Elige el proyecto.")
        XCTAssertNil(LigarRules.falta(.servicio, proyecto: nil, servicio: 3, comercial: nil))
        XCTAssertEqual(LigarRules.falta(.comercial, proyecto: nil, servicio: nil, comercial: nil), "Elige el cliente comercial.")
        XCTAssertNil(LigarRules.falta(.interno, proyecto: nil, servicio: nil, comercial: nil))
    }

    func testPorQueNoEsDeCampo() {
        XCTAssertNil(LigarRules.notaDeCampo(.proyecto, soloAdministrativa: false))
        XCTAssertEqual(LigarRules.notaDeCampo(.proyecto, soloAdministrativa: true), "Es una cotización o un plano: es administrativa.")
        XCTAssertEqual(LigarRules.notaDeCampo(.interno, soloAdministrativa: false), "El trabajo de campo es para un cliente.")
        XCTAssertNotNil(LigarRules.notaDeCampo(.comercial, soloAdministrativa: false))
    }

    func testElPedidoSoloLlevaElIdDeSuDestino() {
        let p = LigarRules.pedido(.servicio, proyecto: 7, servicio: 3, comercial: 71, clase: .campo, soloAdministrativa: false)
        XCTAssertEqual(p, LigarPedido(destino: "SERVICIO", projectId: nil, clientId: 3, clienteFinalId: nil, clase: "campo"))
        let interna = LigarRules.pedido(.interno, proyecto: 7, servicio: 3, comercial: 71, clase: .campo, soloAdministrativa: false)
        XCTAssertEqual(interna, LigarPedido(destino: "INTERNO", projectId: nil, clientId: nil, clienteFinalId: nil, clase: "administrativa"))
    }

    func testBuscaSinAcentos() {
        XCTAssertTrue(LigarRules.coincide("Clínica Santa Elena", "clinica"))
        XCTAssertFalse(LigarRules.coincide("IPADE", "hotel"))
    }

    func testElTableroCuentaComercialEInterna() throws {
        let a = try JSONDecoder().decode(TeamBoardOpenActivity.self, from: Data(#"""
        {"id": 1, "deQueEs": "COMERCIAL", "clase": "ADMINISTRATIVA", "proyecto": null, "clienteClave": "cf:71", "cliente": "Ferretería Juárez"}
        """#.utf8))
        XCTAssertEqual(ClaseDeActividad.deQueEs(a), .comercial)
        XCTAssertEqual(a.cliente, "Ferretería Juárez")
        XCTAssertEqual(ClaseDeActividad.tarea.etiqueta, "Interna")
    }

    /// API 4207f56: comerciales del padrón y quien solo liga a sus proyectos.
    func testComercialDelPadronVaConSalesClientId() throws {
        let o = try opciones(#"""
        {"clientesComerciales": [{"id": 71, "nombre": "Ferretería Juárez"}],
         "clientesDelPadron": [{"salesClientId": 501, "nombre": "Colegio Angelópolis"}]}
        """#)
        let filas = LigarRules.filasComerciales(o)
        XCTAssertEqual(filas.map(\.titulo), ["Ferretería Juárez", "Colegio Angelópolis"])
        XCTAssertEqual(filas.last?.id, -501)
        let p = LigarRules.pedido(.comercial, proyecto: nil, servicio: nil, comercial: -501, clase: .campo, soloAdministrativa: false)
        XCTAssertEqual(p, LigarPedido(destino: "COMERCIAL", projectId: nil, clientId: nil, clienteFinalId: nil,
                                      salesClientId: 501, clase: "administrativa"))
        let final = LigarRules.pedido(.comercial, proyecto: nil, servicio: nil, comercial: 71, clase: .administrativa, soloAdministrativa: false)
        XCTAssertEqual(final.clienteFinalId, 71)
        XCTAssertNil(final.salesClientId)
    }

    func testElPmSoloVeProyectoEInterna() throws {
        let o = try opciones(#"{"soloProyectosPropios": true}"#)
        XCTAssertEqual(LigarRules.destinos(o), [.proyecto, .interno])
        XCTAssertEqual(LigarRules.destinos(LigarOpciones()), LigarRules.Destino.allCases)
    }

    func testTrasladoDeOficina() throws {
        let r = try JSONDecoder().decode(PropuestaDeTrasladoApi.self, from: Data(#"{"esTraslado": true, "exigir": true}"#.utf8))
        XCTAssertEqual(TrasladoDestinoRules.nota(r, elegido: nil, tocado: true, deOficina: true),
                       "De oficina: su pasaje queda en Operativo, sin proyecto ni cliente.")
        XCTAssertLessThan(TrasladoDestinoRules.oficina, 0)
    }

    func testDeQuienEsNoRepiteElNombreYEsNilSinLigar() {
        XCTAssertEqual(LigarRules.deQuien(cliente: "IPADE", proyecto: "Renovación CCTV"), "IPADE · Renovación CCTV")
        XCTAssertEqual(LigarRules.deQuien(cliente: "IPADE", proyecto: "IPADE"), "IPADE")
        XCTAssertEqual(LigarRules.deQuien(cliente: nil, proyecto: " Obra "), "Obra")
        XCTAssertNil(LigarRules.deQuien(cliente: " ", proyecto: nil))
    }
}
