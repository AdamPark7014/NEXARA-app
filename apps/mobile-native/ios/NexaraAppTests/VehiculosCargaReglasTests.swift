import XCTest
@testable import NexaraApp

/// Los mismos casos que `VehiculosCargaRulesTest.kt`.
final class VehiculosCargaReglasTests: XCTestCase {
    typealias R = VehiculosCargaReglas

    func testAQuienNoRevisaLeBastaLaLista() {
        XCTAssertFalse(R.pintaTodo(listaLeida: false, revisa: false, loDemasLeido: false, esperaVencida: false))
        XCTAssertTrue(R.pintaTodo(listaLeida: true, revisa: false, loDemasLeido: false, esperaVencida: false))
    }

    func testQuienRevisaEsperaCadaLectura() {
        XCTAssertFalse(R.pintaTodo(listaLeida: true, revisa: true, loDemasLeido: false, esperaVencida: false))
        XCTAssertFalse(R.pintaTodo(listaLeida: false, revisa: true, loDemasLeido: true, esperaVencida: false))
        XCTAssertTrue(R.pintaTodo(listaLeida: true, revisa: true, loDemasLeido: true, esperaVencida: false))
    }

    func testLaEsperaTieneTopePeroNuncaSePintaSinLaLista() {
        XCTAssertTrue(R.pintaTodo(listaLeida: true, revisa: true, loDemasLeido: false, esperaVencida: true))
        XCTAssertFalse(R.pintaTodo(listaLeida: false, revisa: true, loDemasLeido: false, esperaVencida: true))
    }
}
