@testable import NexaraApp
import XCTest

/// Reestructura 7.3: «Tu saldo de viáticos» de `viatics/panel/mio`.
final class SaldoViaticosTests: XCTestCase {
    func testDecodificaElSaldoDelPanel() throws {
        let json = """
        {"paraGastar": 1850.5, "porComprobar": 2, "porRecibir": 600, "porRecibirCuantos": 1, "porAprobar": 0, "porAprobarCuantos": 0}
        """.data(using: .utf8)!
        let saldo = try JSONDecoder().decode(SaldoViaticos.self, from: json)
        XCTAssertEqual(saldo.paraGastar, 1850.5)
        XCTAssertEqual(saldo.porComprobar, 2)
        XCTAssertEqual(saldo.porRecibirCuantos, 1)
    }

    func testCampoFaltanteEsCero() throws {
        let saldo = try JSONDecoder().decode(SaldoViaticos.self, from: "{}".data(using: .utf8)!)
        XCTAssertEqual(saldo, SaldoViaticos())
    }

    func testTresCifrasConSuDetalle() {
        let cifras = SaldoViaticosRules.cifras(SaldoViaticos(paraGastar: 1850, porComprobar: 1, porRecibir: 600,
                                                             porRecibirCuantos: 2, porAprobar: 0, porAprobarCuantos: 0))
        XCTAssertEqual(cifras.map(\.titulo), ["Tienes para gastar", "Por recibir", "Por aprobar"])
        XCTAssertEqual(cifras[0].detalle, "1 por comprobar")
        XCTAssertEqual(cifras[1].detalle, "2 aprobados")
        XCTAssertNil(cifras[2].detalle)
        XCTAssertEqual(cifras[0].monto, Dinero.pesos(185_000))
    }
}

/// Reestructura 7.5: la ficha del vehículo dice en pesos lo gastado contra lo que habría gastado.
final class GasolinaContraOficialTests: XCTestCase {
    func testFraseDeMas() {
        let g = GasolinaContraOficial(tanques: 3, km: 1290, gastoReal: 3675, gastoEsperado: 2654, diferencia: 1021)
        let texto = FlotillaRules.gasolinaContraOficial(g)
        XCTAssertTrue(texto.hasPrefix("En los últimos 3 tanques (1,290 km) gastó"), texto)
        XCTAssertTrue(texto.hasSuffix("de más."), texto)
    }

    func testFraseDeMenosYUnTanque() {
        let g = GasolinaContraOficial(tanques: 1, km: 400, gastoReal: 900, gastoEsperado: 1000, diferencia: -100)
        let texto = FlotillaRules.gasolinaContraOficial(g)
        XCTAssertTrue(texto.hasPrefix("En el último tanque"), texto)
        XCTAssertTrue(texto.hasSuffix("de menos."), texto)
    }

    func testFichaSinGasolinaEsNil() throws {
        let ficha = try JSONDecoder().decode(FichaDireccion.self, from: #"{"gasolina": null}"#.data(using: .utf8)!)
        XCTAssertNil(ficha.gasolina)
    }
}
