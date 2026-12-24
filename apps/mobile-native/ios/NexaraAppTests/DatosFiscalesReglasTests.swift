import XCTest
@testable import NexaraApp

/// Datos fiscales del cliente desde el teléfono. Espejo Android: `DatosFiscalesRulesTest`.
final class DatosFiscalesReglasTests: XCTestCase {
    private let antes = DatosFiscales(nombre: "Clínica Prueba", rfc: "XX1", regimen: "601")

    func testSoloViajaLoFiscalQueCambio() {
        XCTAssertTrue(DatosFiscalesReglas.sumar(ClienteContactoCambios(), original: antes, antes).estaVacio)
        var d = antes
        d.rfc = "aaa-010101 aaa"
        d.codigoPostal = "72000"
        let c = DatosFiscalesReglas.sumar(ClienteContactoCambios(), original: antes, d)
        XCTAssertEqual(c.taxId, "AAA010101AAA")
        XCTAssertEqual(c.fiscalZipCode, "72000")
        XCTAssertNil(c.fiscalRegime)
        XCTAssertNil(c.name)
        XCTAssertNil(c.billingPhone)
    }

    func testUnDatoViejoMalEscritoNoImpideCorregirOtro() {
        XCTAssertNil(DatosFiscalesReglas.primerError(original: antes, antes))
        var d = antes
        d.rfc = "XX2"
        XCTAssertNotNil(DatosFiscalesReglas.primerError(original: antes, d))
        d = antes
        d.codigoPostal = "720"
        XCTAssertNotNil(DatosFiscalesReglas.primerError(original: antes, d))
        d = antes
        d.nombre = ""
        XCTAssertNotNil(DatosFiscalesReglas.primerError(original: antes, d))
    }

    func testElRegimenDependeDelRfc() {
        let empresa = DatosFiscalesReglas.regimenesPara("AAA010101AAA")
        XCTAssertTrue(empresa.contains("601"))
        XCTAssertFalse(empresa.contains("612"))
        let persona = DatosFiscalesReglas.regimenesPara("AAAA010101AAA")
        XCTAssertTrue(persona.contains("612"))
        XCTAssertFalse(persona.contains("601"))
        XCTAssertEqual(DatosFiscalesReglas.regimenesPara("").count, 19)
        XCTAssertEqual(DatosFiscalesReglas.etiqueta("R601"), "601 · General de Ley Personas Morales")
        XCTAssertEqual(DatosFiscalesReglas.etiqueta("999"), "999")
        XCTAssertNil(DatosFiscalesReglas.etiqueta(" "))
    }

    func testDiceLoQueFaltaParaFacturar() {
        XCTAssertEqual(
            DatosFiscalesReglas.faltaParaFacturar(DatosFiscales(rfc: "AAA010101AAA")),
            "Para facturarle falta: razón social, código postal y régimen."
        )
        XCTAssertNil(DatosFiscalesReglas.faltaParaFacturar(
            DatosFiscales(nombre: "a", razonSocial: "b", rfc: "AAA010101AAA", codigoPostal: "72000", regimen: "601")
        ))
    }
}
