import XCTest
@testable import NexaraApp

/// Gemela de `ConvenioRulesTest.kt`.
final class ConvenioReglasTests: XCTestCase {
    private let hoy = "2026-12-24"

    private func leer<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(tipo, from: Data(json.utf8))
    }

    func testLoGuardadoVuelveAlCampoSinMilesNiCerosDeMas() throws {
        let convenio = try leer(Convenio.self, #"{"esMayorista":true,"creditoDias":30,"limiteCredito":50000,"descuentoBase":12.5}"#)
        let c = ConvenioReglas.de(convenio)
        XCTAssertEqual(c, ConvenioReglas.Condiciones(convenio: true, credito: "30", limite: "50000", descuento: "12.5"))
        XCTAssertNil(ConvenioReglas.falta(c))
    }

    func testVacioSeMandaComoSinPactarYNoComoCero() throws {
        let c = ConvenioReglas.Condiciones(convenio: true, limite: "$50,000", descuento: "0")
        let codificador = JSONEncoder()
        codificador.outputFormatting = .sortedKeys
        XCTAssertEqual(
            String(decoding: try codificador.encode(ConvenioReglas.cuerpo(c)), as: UTF8.self),
            #"{"creditoDias":null,"descuentoBase":0,"esMayorista":true,"leadTimeDias":null,"limiteCredito":50000,"pedidoMinimo":null}"#
        )
    }

    func testUnaCondicionMalEscritaSeSenala() {
        XCTAssertEqual(ConvenioReglas.falta(.init(credito: "15.5")), "Los días de crédito van en número entero")
        XCTAssertEqual(ConvenioReglas.falta(.init(descuento: "100")), "El descuento va de 0 a 99.99 %")
        XCTAssertEqual(ConvenioReglas.falta(.init(minimo: "tres")), "Revisa el pedido mínimo")
    }

    func testElCreditoDiceLoQueSeDebeYLoQueQueda() {
        XCTAssertNil(ConvenioReglas.saldo(CreditoProveedor(saldo: 0)))
        XCTAssertEqual(ConvenioReglas.saldo(CreditoProveedor(limite: 100, saldo: 40, disponible: 60))?.contains("Quedan"), true)
        XCTAssertEqual(ConvenioReglas.saldo(CreditoProveedor(limite: 100, saldo: 140, disponible: -40))?.contains("Ya no queda"), true)
    }

    func testElPrecioValeSuUltimoDiaYLosQueYaNoCuentanVanAlFinal() throws {
        let vence = try leer(
            PrecioVolumen.self, #"{"id":1,"cantidadMinima":"5","unitPrice":"10","vigenteHasta":"2026-12-24T00:00:00.000Z"}"#
        )
        var vencido = vence
        vencido.id = 2
        vencido.vigenteHasta = "2026-12-23T00:00:00.000Z"
        var retirado = vence
        retirado.id = 3
        retirado.activo = false
        XCTAssertNil(ConvenioReglas.estado(vence, hoy: hoy))
        XCTAssertEqual(ConvenioReglas.estado(vencido, hoy: hoy)?.hasPrefix("Venció"), true)
        XCTAssertEqual(ConvenioReglas.estado(retirado, hoy: hoy), "Retirado")
        XCTAssertEqual(ConvenioReglas.ordenados([vencido, retirado, vence], hoy: hoy).map(\.id), [1, 2, 3])
    }

    func testCambiarLaCantidadRetiraElPrecioAnterior() {
        let antes = ConvenioReglas.Precio(id: 7, producto: 1, nombre: "UTP", desde: "10", precio: "20")
        var ahora = antes
        ahora.desde = "10.0"
        ahora.precio = "18"
        XCTAssertNil(ConvenioReglas.porRetirar(antes: antes, ahora: ahora))
        ahora.desde = "12"
        XCTAssertEqual(ConvenioReglas.porRetirar(antes: antes, ahora: ahora), 7)
        var retirado = antes
        retirado.retirado = true
        XCTAssertNil(ConvenioReglas.porRetirar(antes: retirado, ahora: ahora))
        XCTAssertEqual(ConvenioReglas.falta(ConvenioReglas.Precio()), "Elige el producto")
        ahora.precio = "0"
        XCTAssertEqual(ConvenioReglas.falta(ahora), "Escribe el precio por pieza")
    }

    func testCalcularPideCantidadesYDiceDeDondeSaleElPrecio() {
        XCTAssertEqual(ConvenioReglas.faltaCalcular([]), "Agrega al menos un producto")
        XCTAssertEqual(
            ConvenioReglas.faltaCalcular([.init(producto: 1, nombre: "UTP", cantidad: "0")]), "Revisa la cantidad de «UTP»"
        )
        XCTAssertNil(ConvenioReglas.cuerpo([.init(producto: 1, nombre: "UTP", cantidad: "3")]).items[0].listPrice)
        var linea = CompraCalculada.Partida(cantidad: 3, unitPrice: 10, origen: "ESCALON")
        XCTAssertTrue(ConvenioReglas.detalle(linea).hasSuffix("precio por volumen"))
        linea.unitPrice = 0
        XCTAssertTrue(ConvenioReglas.detalle(linea).hasPrefix("Sin precio registrado"))
    }

    func testLosPreciosDeUnProveedorNoEsperanEnLaCola() {
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "DELETE", soloEnLinea: false, path: "procurement/mayoristas/3/escalones/9"))
    }
}
