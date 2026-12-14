import XCTest
@testable import NexaraApp

final class DestinoGastoRulesTests: XCTestCase {
    func testHospedajeYCasetasSoloFueraDeLaCiudad() {
        XCTAssertEqual(DestinoGastoRules.rubros(foraneo: false).map(\.clave), ["ALIMENTACION", "COMBUSTIBLE", "HERRAMIENTA", "TRANSPORTE", "OTROS"])
        XCTAssertEqual(
            DestinoGastoRules.rubros(foraneo: true).map(\.clave),
            ["ALIMENTACION", "COMBUSTIBLE", "HERRAMIENTA", "TRANSPORTE", "HOSPEDAJE", "CASETA", "OTROS"]
        )
        XCTAssertEqual(DestinoGastoRules.rubroVigente("HOSPEDAJE", en: DestinoGastoRules.rubros(foraneo: false)), "ALIMENTACION")
        XCTAssertEqual(DestinoGastoRules.rubroVigente("CASETA", en: DestinoGastoRules.rubros(foraneo: true)), "CASETA")
    }

    func testCadaDestinoPideSuLigaConElTextoDeLaApi() {
        XCTAssertEqual(DestinoGastoRules.falta(nil, proyectoId: nil, clienteId: nil), "Di si el gasto es de un proyecto, de un servicio u operativo.")
        XCTAssertEqual(DestinoGastoRules.falta(.proyecto, proyectoId: nil, clienteId: nil), "Elige el proyecto")
        XCTAssertEqual(DestinoGastoRules.falta(.servicio, proyectoId: 4, clienteId: nil), "Elige el cliente de servicio")
        XCTAssertNil(DestinoGastoRules.falta(.operativo, proyectoId: nil, clienteId: nil))
    }

    func testSoloMandaLaLigaDelDestinoElegido() {
        let d = DestinoGastoRules.elegido(.servicio, proyectoId: 9, clienteId: 3, foraneo: true)
        XCTAssertEqual(d, DestinoElegido(destino: .servicio, proyectoId: nil, servicioClienteId: 3, foraneo: true))
        XCTAssertEqual(d?.campos, ["destino": "SERVICIO", "foraneo": "true", "servicioClienteId": "3"])
        XCTAssertNil(DestinoGastoRules.elegido(.proyecto, proyectoId: nil, clienteId: 3, foraneo: false))
    }

    func testAsignarPideDestino() {
        let op = DestinoElegido(destino: .operativo)
        XCTAssertTrue(AsignarViaticoRules.completo(personaId: 1, destino: op, centavos: 100, motivo: "Gasolina"))
        XCTAssertFalse(AsignarViaticoRules.completo(personaId: 1, destino: nil, centavos: 100, motivo: "Gasolina"))
    }

    func testGasolinaDelPrestamoPideFotoDelTicketODeLaBomba() {
        XCTAssertEqual(GasolinaRules.faltaFotoDelPrestamo(pideFoto: true, hayFoto: false), "Sube la foto del ticket o, si no hay, la de la bomba")
        XCTAssertNil(GasolinaRules.faltaFotoDelPrestamo(pideFoto: true, hayFoto: true))
        XCTAssertNil(GasolinaRules.faltaFotoDelPrestamo(pideFoto: false, hayFoto: false))
        XCTAssertEqual(GasolinaRules.evidencia(bomba: true), "BOMBA")
        XCTAssertEqual(GasolinaRules.evidencia(bomba: false), "TICKET")
    }
}
