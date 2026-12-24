import XCTest
@testable import NexaraApp

final class CotizacionAbiertaTests: XCTestCase {
    private typealias R = CotizacionAbiertaReglas
    private let servidor = [CotizacionAbierta.Partida(id: 7, name: "Cámara", unit: "pieza", qty: 2, unitPrice: 1500.5)]

    func testSinTocarNadaMandaLoMismoQueLlego() {
        let l = R.desde(servidor)
        XCTAssertNil(R.falta(l))
        XCTAssertEqual(R.cuerpo(version: "v1", l).partidas, [.init(id: 7, name: "Cámara", unit: "pieza", qty: 2, unitPrice: 1500.5)])
        XCTAssertEqual(R.suma(l), 3001, accuracy: 0.001)
    }

    func testUnaPartidaNuevaEnBlancoNoViajaYAMediasSeSenala() {
        let l = R.conOtro(R.desde(servidor))
        XCTAssertEqual(R.cuerpo(version: "v1", l).partidas.count, 1)
        func con(concepto: String = "", precio: String = "", cantidad: String = "1") -> String? {
            var copia = l
            copia[1].concepto = concepto
            copia[1].precio = precio
            copia[1].cantidad = cantidad
            return R.falta(copia)
        }
        XCTAssertEqual(con(concepto: "Cable"), "Revisa el precio de «Cable»")
        XCTAssertEqual(con(precio: "10"), "Escribe el concepto de cada partida")
        XCTAssertEqual(con(concepto: "Cable", precio: "10", cantidad: "1.5"), "La cantidad de «Cable» va en enteros")
        XCTAssertNil(con(concepto: "Cortesía", precio: "0"))
    }

    func testBorrarElConceptoDeUnaExistenteNoLaQuitaEnSilencio() {
        var l = R.desde(servidor)
        l[0].concepto = ""
        l[0].precio = ""
        XCTAssertEqual(R.falta(l), "Escribe el concepto de cada partida")
    }

    func testDiceACadaQuienLoSuyo() {
        var a = CotizacionAbierta(estado: "abierto", folio: "C-12", para: "Oscar", otorgadoPor: "Luis", cambios: 1, soyQuienLaTrabaja: true)
        XCTAssertEqual(R.encabezado(a), "Te abrieron la cotización C-12")
        XCTAssertEqual(R.detalle(a), "Solo esta, hasta que termines la actividad. Te la abrió Luis. 1 cambio guardado.")
        a.soyQuienLaTrabaja = false
        a.estado = "revocado"
        a.cambios = 0
        XCTAssertEqual(R.encabezado(a), "Cotización C-12 abierta a Oscar")
        XCTAssertEqual(R.detalle(a), "El acceso se cerró antes de terminar. Sin cambios todavía.")
    }
}
