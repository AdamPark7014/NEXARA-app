import XCTest
@testable import NexaraApp

// MARK: - Editar una cotización y mandarla por correo (los mismos casos de `EditarCotizacionRulesTest.kt` de Android)

final class EditarCotizacionRulesTests: XCTestCase {
    typealias E = EditarCotizacionRules

    private func guardada(estado: String = "BORRADOR", moneda: String = "MXN", bloqueada: Bool = false) throws -> CotizacionDetalle {
        let json = """
        {"id":7,"folio":"COT-7","estado":"\(estado)","bloqueada":\(bloqueada),"salesClientId":3,"clientName":"Ana",
         "clientEmail":"ana@example.com","projectName":"Cámaras","issueDate":"2026-12-20T00:00:00.000Z",
         "validUntil":"2027-01-19T00:00:00.000Z","currency":"\(moneda)","conIva":true,"depositPercent":50,
         "updatedAt":"2026-12-20T10:00:00.000Z","items":[
          {"id":11,"name":"Cámara","unit":"PZA","qty":2,"unitPrice":"1000.50","tax":8,"discount":10},
          {"id":12,"name":"Instalación","qty":1,"unitPrice":0,"tax":8,"laborHours":"4","laborRate":"250"}]}
        """
        return try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8))
    }

    func testAbreConLoGuardadoYSusCondiciones() throws {
        let d = try guardada()
        let b = E.borrador(d)
        let v = E.valores(d)
        XCTAssertEqual(v.vigenciaDias, 30)
        XCTAssertEqual(v.anticipoPct, 50)
        XCTAssertEqual(v.ivaPct, 8)
        XCTAssertEqual(b.partidas[0].precioCentavos, 100_050)
        XCTAssertEqual(b.partidas[1].importeCentavos, 100_000)
        var conRevisor = b
        conRevisor.revisorId = 9
        XCTAssertFalse(E.hayCambios(b, conRevisor))
    }

    func testSoloViajaLoQueCambio() throws {
        let d = try guardada()
        let antes = E.borrador(d)
        var b = antes
        b.proyecto = "Cámaras fase 2"
        let c = E.cuerpo(d, original: antes, b)
        XCTAssertEqual(c, EditarCotizacionCuerpo(versionEsperada: "2026-12-20T10:00:00.000Z", projectName: "Cámaras fase 2"))
    }

    func testLasPartidasLlevanSuIdDescuentoEImpuesto() throws {
        let d = try guardada()
        let antes = E.borrador(d)
        var b = antes
        b.partidas[0].cantidad = 3
        let items = try XCTUnwrap(E.cuerpo(d, original: antes, b).items)
        XCTAssertEqual(items.map(\.id), [11, 12])
        XCTAssertEqual(items[0].qty, 3)
        XCTAssertEqual(items[0].discount, 10)
        XCTAssertEqual(items[0].tax, 8)
        XCTAssertEqual(items[1].laborHours, 4)
    }

    func testClienteSinAltaQuitaLaLigaYLaVigenciaSaleDeLaEmision() throws {
        let d = try guardada()
        let antes = E.borrador(d)
        var b = antes
        b.cliente = NuevaCotizacionRules.Cliente(id: nil, nombre: "Beto")
        b.vigenciaDias = 10
        let c = E.cuerpo(d, original: antes, b)
        XCTAssertEqual(c.salesClientId, 0)
        XCTAssertEqual(c.clientName, "Beto")
        XCTAssertEqual(c.validUntil, "2026-12-30")
    }

    func testUnaGanadaNoSeEditaUnaEnDolaresSiYUnaEnviadaAvisa() throws {
        XCTAssertTrue(E.puede(try guardada()))
        XCTAssertFalse(E.puede(try guardada(estado: "APROBADA")))
        XCTAssertFalse(E.puede(try guardada(moneda: "EUR")))
        let usd = try guardada(moneda: "USD")
        XCTAssertTrue(E.puede(usd))
        XCTAssertEqual(E.valores(usd).moneda, "USD")
        let original = E.borrador(usd)
        XCTAssertNil(E.cuerpo(usd, original: original, original).currency, "Sin tocarla no viaja")
        XCTAssertEqual(E.cuerpo(usd, original: original, NuevaCotizacionRules.conDolares(original, false, E.valores(usd))).currency, "MXN")
        XCTAssertNil(E.avisoDeVersion(try guardada()))
        XCTAssertNotNil(E.avisoDeVersion(try guardada(estado: "ENVIADA", bloqueada: true)))
    }

    func testCorreoCopiasYMensaje() throws {
        XCTAssertNotNil(E.problemaDeCorreo(para: "", copias: ""))
        XCTAssertNotNil(E.problemaDeCorreo(para: "ana@example.com", copias: "beto"))
        XCTAssertNil(E.problemaDeCorreo(para: "ana@example.com", copias: "b@example.com; c@example.com"))
        XCTAssertEqual(E.copias("b@example.com, c@example.com").validas.count, 2)
        XCTAssertTrue(E.mensajeInicial(try guardada()).hasPrefix("Estimado(a) Ana:"))
    }
}
