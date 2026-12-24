import XCTest
@testable import NexaraApp

final class TerminosCotizacionRulesTests: XCTestCase {
    private typealias R = TerminosCotizacionRules

    // «noIncluye» se vació y «alcance» se reescribió.
    private func detalle(anticipo: String = "0", segmento: String = "COMERCIAL", secciones: String = "{}") throws -> CotizacionDetalle {
        let json = """
        {"id":1,"updatedAt":"v1","depositPercent":"\(anticipo)","segmento":"\(segmento)","issueDate":"2026-12-01T00:00:00.000Z",
         "validUntil":"2026-12-16T00:00:00.000Z",
         "terminos":{"partes":[{"clave":"pago","titulo":"T","texto":"Contra entrega."},{"clave":"alcance","titulo":"T","texto":"Solo el equipo."},
           {"clave":"garantia","titulo":"T","texto":"Un año."}]},
         "terminosBase":{"partes":[{"clave":"pago","titulo":"T","texto":"Contra entrega."},{"clave":"alcance","titulo":"T","texto":"Suministro."},
           {"clave":"noIncluye","titulo":"T","texto":"Obra civil."},{"clave":"vigencia","titulo":"T","texto":"15 días"}]},
         "opciones":{"moneda":"MXN","secciones":\(secciones),"condiciones":{"garantia":"Un año.","formaPago":""}}}
        """
        return try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8))
    }

    private func con(_ d: CotizacionDetalle, _ clave: String, _ texto: String) -> [TerminosCotizacionRules.Termino] {
        R.terminos(d).map { t in
            var t = t
            if t.clave == clave { t.texto = texto }
            return t
        }
    }

    private func dentro(_ c: EditarCotizacionCuerpo?, _ grupo: String) -> [String: AsistenteJson] {
        guard case .object(let o)? = c?.opciones, case .object(let g)? = o[grupo] else { return [:] }
        return g
    }

    func testJuntaLosDelSegmentoLosReescritosLosVaciadosYLasCondiciones() throws {
        let t = R.terminos(try detalle())
        XCTAssertEqual(t.map(\.clave), ["pago", "alcance", "noIncluye", "disponibilidad", "otras", "entrega", "garantia", "vigencia"])
        XCTAssertEqual(t.filter(\.editado).map(\.clave), ["alcance", "noIncluye", "garantia"])
        XCTAssertEqual(t.first { $0.clave == "noIncluye" }?.texto, "")
        XCTAssertEqual(t.last?.texto, "15 días naturales (vence el 16/12/2026)")
        XCTAssertEqual(R.vigencia(nil, nil), "La de la fecha de validez.")
    }

    func testSinCambiosNoMandaNadaYUnoCambiadoConservaLosDemas() throws {
        let d = try detalle()
        XCTAssertNil(R.cuerpo(d, R.terminos(d), incluidos: true))
        let c = R.cuerpo(d, con(d, "pago", " De contado. "), incluidos: true)
        XCTAssertEqual(c?.note, "Forma de pago:\nDe contado.\n\nAlcance de la cotización:\nSolo el equipo.\n\nNo incluye:")
        XCTAssertEqual(c?.versionEsperada, "v1")
        XCTAssertNil(c?.opciones)
    }

    func testLasCondicionesVanEnOpcionesSinPerderElResto() throws {
        let d = try detalle()
        let c = R.cuerpo(d, con(d, "garantia", ""), incluidos: true)
        XCTAssertNil(c?.note)
        guard case .object(let o)? = c?.opciones else { return XCTFail("sin opciones") }
        XCTAssertEqual(o["moneda"], .string("MXN"))
        XCTAssertEqual(dentro(c, "condiciones"), ["garantia": .string(""), "formaPago": .string("")])
        XCTAssertEqual(dentro(R.cuerpo(d, con(d, "garantia", R.garantia), incluidos: true), "condiciones")["garantia"], .string(""))
        XCTAssertEqual(dentro(R.cuerpo(d, con(d, "entrega", "30 días"), incluidos: true), "condiciones")["tiempoEntrega"], .string("30 días"))
    }

    func testApagarLosTerminosDejaLaFormaDePagoYLasCondiciones() throws {
        let d = try detalle()
        XCTAssertTrue(R.incluidos(d))
        XCTAssertEqual(dentro(R.cuerpo(d, R.terminos(d), incluidos: false), "secciones"), ["terminos": .bool(false)])
        XCTAssertFalse(R.incluidos(try detalle(secciones: #"{"terminos":false}"#)))
        XCTAssertEqual(R.visibles(R.terminos(d), incluidos: false).map(\.clave), ["pago", "entrega", "garantia", "vigencia"])
    }

    func testAvisaSiQuedaUnAnticipoQueYaNoSePide() throws {
        let d = try detalle()
        let t = con(d, "pago", "Con Anticipo del 50 %")[0]
        XCTAssertTrue(R.mencionaAnticipo(d, t))
        XCTAssertFalse(R.mencionaAnticipo(try detalle(anticipo: "50"), t))
        XCTAssertFalse(R.mencionaAnticipo(try detalle(segmento: "LICITACION"), t))
    }

    func testLosCostosDeHoy() {
        XCTAssertNil(R.avisoDeCostos([]))
        XCTAssertEqual(R.avisoDeCostos([0.12])?.titulo, "1 partida cuesta distinto hoy en CT")
        XCTAssertEqual(R.avisoDeCostos([0.12])?.detalle, "La mayor diferencia: +12 %")
        XCTAssertEqual(R.avisoDeCostos([0.05, -0.2])?.titulo, "2 partidas cuestan distinto hoy en CT")
        XCTAssertEqual(R.avisoDeCostos([0.05, -0.2])?.detalle, "La mayor diferencia: −20 %")
    }
}
