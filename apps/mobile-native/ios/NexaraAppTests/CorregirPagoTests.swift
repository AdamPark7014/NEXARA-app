import XCTest
@testable import NexaraApp

final class CorregirPagoTests: XCTestCase {
    private typealias Reglas = CorregirPagoReglas

    private func pago(_ status: String = "Borrador", nota: String = "null", id: String = "7") throws -> PagoEmpleado {
        let json = """
        {"id": \(id), "userId": 3, "status": "\(status)", "amount": "1000", "concepto": "Semana 51", "note": \(nota),
         "periodFrom": "2026-12-14T00:00:00.000Z", "periodTo": "2026-12-20T00:00:00.000Z"}
        """
        return try JSONDecoder().decode(PagoEmpleado.self, from: Data(json.utf8))
    }

    func testSoloSeAbreLoQueElServidorDejaCorregir() throws {
        XCTAssertTrue(Reglas.puedeAbrir(try pago()))
        XCTAssertTrue(Reglas.puedeAbrir(try pago("Pagado")))
        XCTAssertFalse(Reglas.puedeAbrir(try pago("Anulado")))
        XCTAssertFalse(Reglas.puedeAbrir(try pago("raro")))
        XCTAssertFalse(Reglas.puedeAbrir(try pago(id: "null")))
    }

    func testMandaSoloLoQueCambio() throws {
        let p = try pago()
        var b = Reglas.borrador(p)
        XCTAssertEqual(Reglas.cambios(p, b), [:])
        XCTAssertEqual(Reglas.falta(p, b, conComprobante: false), "Cambia algo para poder guardar.")
        XCTAssertNil(Reglas.falta(p, b, conComprobante: true))
        b.importe = "1200.5"
        b.nota = " con bono "
        b.hasta = "2026-12-21"
        XCTAssertEqual(Reglas.cambios(p, b), ["note": "con bono", "amount": "1200.50", "periodTo": "2026-12-21"])
    }

    func testBorrarLaNotaViajaVacia() throws {
        let p = try pago(nota: "\"vieja\"")
        var b = Reglas.borrador(p)
        b.nota = ""
        XCTAssertEqual(Reglas.cambios(p, b), ["note": ""])
    }

    func testUnPagoYaPagadoNoMueveImporteNiPeriodo() throws {
        let p = try pago("Pagado")
        var b = Reglas.borrador(p)
        b.importe = "9"
        b.hasta = "2026-12-25"
        b.concepto = "Semana 51 y bono"
        XCTAssertEqual(Reglas.cambios(p, b), ["concepto": "Semana 51 y bono"])
    }

    func testDiceLoQueFalta() throws {
        let p = try pago()
        var b = Reglas.borrador(p)
        b.importe = ""
        XCTAssertEqual(Reglas.falta(p, b, conComprobante: false), "Escribe el importe.")
        b = Reglas.borrador(p)
        b.concepto = " "
        XCTAssertEqual(Reglas.falta(p, b, conComprobante: false), "Escribe el concepto.")
        b = Reglas.borrador(p)
        b.hasta = "2026-12-01"
        XCTAssertEqual(Reglas.falta(p, b, conComprobante: false), "El periodo no puede terminar antes de empezar.")
    }

    func testAnularUnoPagadoAvisaDeContabilidad() throws {
        XCTAssertTrue(Reglas.mensajeAnular(try pago("Pagado")).contains("contabilidad"))
        XCTAssertFalse(Reglas.mensajeAnular(try pago()).contains("contabilidad"))
    }
}
