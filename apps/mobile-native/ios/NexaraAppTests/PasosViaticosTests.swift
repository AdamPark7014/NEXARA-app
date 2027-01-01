import XCTest
@testable import NexaraApp

/// Los mismos casos que `apps/web/lib/viaticos-pasos.spec.ts`: el orden tiene que ser igual en web, Android e iOS.
final class PasosViaticosTests: XCTestCase {
    private typealias Rules = PasosViaticosRules

    private let gestora = Rules.Quien(id: 2, puedeDepositar: true, revisaTickets: true)
    private let tecnico = Rules.Quien(id: 9)

    private func v(_ extra: String = "", id: Int = 1, estatus: String = "Pendiente") throws -> Viatico {
        let json = """
        {"id":\(id),"estatus":"\(estatus)","montoSolicitado":1000,"usuario":{"id":9,"nombre":"Persona de prueba"}\(extra.isEmpty ? "" : "," + extra)}
        """
        return try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    private func pagado(_ liquidacion: String) throws -> Viatico {
        try v("\"liquidacion\":\(liquidacion)", estatus: "Pagado")
    }

    func testSigueElOrden() throws {
        XCTAssertEqual(Rules.Paso.allCases.map(\.titulo), ["Por aprobar", "Por depositar", "Por comprobar", "Tickets por revisar", "Cerrados"])
        XCTAssertEqual(Rules.de(try v()), [.autorizar])
        XCTAssertEqual(Rules.de(try v(estatus: "Aprobado_Coordinador")), [.autorizar])
        XCTAssertEqual(Rules.de(try v(estatus: "Aprobado")), [.depositar])
        XCTAssertEqual(Rules.de(try v(estatus: "Pagado")), [.comprobar])
        XCTAssertEqual(Rules.de(try pagado(#"{"comprobacion":"EN_REVISION"}"#)), [.revisar])
        XCTAssertEqual(Rules.de(try pagado(#"{"comprobacion":"COMPLETA"}"#)), [.cerrado])
        XCTAssertEqual(Rules.de(try v(estatus: "Rechazado")), [.cerrado])
        XCTAssertEqual(Rules.enQueVa(try v(estatus: "Aprobado")), "Por depositar")
    }

    func testQuienAtiendeAbreEnSolicitudes() throws {
        let porDepositar = [try v(estatus: "Aprobado")]
        let propio = [try v(id: 5, estatus: "Rechazado")]
        XCTAssertTrue(Rules.abreEnSolicitudes(mios: propio, delEquipo: porDepositar, gestora))
        // Nada le toca y tiene lo suyo: abre en lo suyo.
        XCTAssertFalse(Rules.abreEnSolicitudes(mios: propio, delEquipo: porDepositar, tecnico))
        // Nada le toca pero lo suyo está vacío.
        XCTAssertTrue(Rules.abreEnSolicitudes(mios: [], delEquipo: porDepositar, tecnico))
        XCTAssertFalse(Rules.abreEnSolicitudes(mios: [], delEquipo: [], gestora))
        XCTAssertTrue(Rules.abreEnReporte(mios: [], delEquipo: [], ticketsPorRevisar: 0))
        XCTAssertFalse(Rules.abreEnReporte(mios: [], delEquipo: [], ticketsPorRevisar: 1))
        XCTAssertFalse(Rules.abreEnReporte(mios: propio, delEquipo: [], ticketsPorRevisar: 0))
    }

    func testSiFaltanTicketsYOtrosEsperanSaleEnLosDos() throws {
        let x = try pagado(#"{"comprobacion":"FALTA","faltaComprobar":400,"ticketsEnRevision":1,"enRevision":200}"#)
        XCTAssertEqual(Rules.de(x), [.comprobar, .revisar])
        XCTAssertTrue(Rules.teTocaEn(x, .comprobar, tecnico))
        XCTAssertFalse(Rules.teTocaEn(x, .revisar, tecnico))
        XCTAssertFalse(Rules.teTocaEn(x, .comprobar, gestora))
        XCTAssertTrue(Rules.teTocaEn(x, .revisar, gestora))
        // Nadie revisa sus propios tickets.
        XCTAssertFalse(Rules.teTocaEn(x, .revisar, Rules.Quien(id: 9, revisaTickets: true)))
        XCTAssertEqual(Rules.montoEn(x, .comprobar), 40_000)
        XCTAssertEqual(Rules.montoEn(x, .revisar), 20_000)
    }

    func testAbreEnElPrimerPasoQueEsperaAQuienMira() throws {
        let lista = [
            try v(),
            try v(#""montoAprobado":800"#, id: 2, estatus: "Aprobado"),
            try v(#""montoAprobado":900,"porDepositar":100"#, id: 3, estatus: "Aprobado"),
        ]
        let pasos = Rules.resumen(lista, gestora)
        // Los pasos en cero no se pintan, salvo el que se está viendo.
        XCTAssertEqual(Rules.visibles(pasos, elegido: nil), pasos.filter { $0.cuantos > 0 })
        let enCero = Rules.visibles(Rules.resumen([], Rules.Quien()), elegido: nil, deposita: true)
        XCTAssertEqual(enCero.map(\.paso), [.depositar])
        XCTAssertEqual(enCero.first?.detalle, "Nada por ahora")
        XCTAssertEqual(Rules.visibles(Rules.resumen([], gestora), elegido: .cerrado).map(\.paso), [.cerrado])
        XCTAssertEqual(pasos[1].cuantos, 2)
        XCTAssertEqual(pasos[1].centavos, 90_000)
        XCTAssertEqual(pasos[1].detalle, "Te tocan 2")
        XCTAssertEqual(pasos[0].detalle, "Encargado de proyectos y luego Dirección")
        XCTAssertEqual(Rules.inicial(pasos), .depositar)
        XCTAssertNil(Rules.inicial(Rules.resumen(lista, tecnico)))
        XCTAssertEqual(Rules.enPaso(lista, .depositar, gestora).map(\.id), [2, 3])
        XCTAssertEqual(Rules.enPaso(lista, nil, gestora).count, 3)
    }

    func testFirmarLoDiceLaApi() throws {
        let x = try v(#""puedeDecidir":{"aprobar":true,"rechazar":true}"#)
        XCTAssertTrue(Rules.teTocaEn(x, .autorizar, tecnico))
        XCTAssertTrue(Rules.teTocaEn(try v(), .autorizar, Rules.Quien(id: 3, puedeAutorizar: true)))
        XCTAssertFalse(Rules.teTocaEn(try v(), .autorizar, tecnico))
    }

    func testAQueSeCarga() throws {
        XCTAssertEqual(Rules.cargo(try v()), "Operativo")
        XCTAssertEqual(Rules.cargo(try v(#""cargo":{"destino":"SERVICIO","nombre":"Tekserve"}"#)), "Tekserve")
        XCTAssertNil(Rules.pie([try v()]))
    }
}
