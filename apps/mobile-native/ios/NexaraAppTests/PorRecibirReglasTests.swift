import XCTest
@testable import NexaraApp

/// Gemela de `PorRecibirRulesTest.kt`.
final class PorRecibirReglasTests: XCTestCase {
    private var orden: OrdenPorRecibir {
        OrdenPorRecibir(
            id: 5,
            folio: "PO-000005",
            proveedor: "Syscom",
            enParte: true,
            partidas: [
                PartidaPorRecibir(id: 1, descripcion: "Cámara domo", unidad: "pz", pedido: 1000, falta: 1000),
                PartidaPorRecibir(id: 2, descripcion: "Cable", pedido: 2.5, falta: 0.3),
            ]
        )
    }

    func testEmpiezaCompletaYSinSeparadorDeMiles() {
        let captura = PorRecibirReglas.inicial(orden)
        XCTAssertEqual(captura, [1: "1000", 2: "0.3"])
        XCTAssertNil(PorRecibirReglas.problema(orden, captura))
        XCTAssertEqual(PorRecibirReglas.loQueFaltara(orden, captura), "Con esto la orden queda completa.")
    }

    func testLoRecibidoHacePocoCabeEnUnRenglon() {
        let uno = RecepcionReciente.Articulo(descripcion: "Cámara domo", cantidad: 4)
        let otro = RecepcionReciente.Articulo(descripcion: " ", cantidad: 0.5)
        XCTAssertEqual(PorRecibirReglas.resumen(RecepcionReciente(id: 1, orden: "PO-1", articulos: [uno])), "PO-1 · 4 × Cámara domo")
        XCTAssertEqual(PorRecibirReglas.resumen(RecepcionReciente(id: 1, articulos: [uno, otro])), "4 × Cámara domo y 1 más")
        XCTAssertEqual(PorRecibirReglas.articulos(RecepcionReciente(id: 1, articulos: [otro])), ["0.5 × Artículo"])
        XCTAssertEqual(PorRecibirReglas.cuenta([]), "Nada en camino. Ve lo recibido hace poco")
    }

    func testDiceLoQueImpideRegistrar() {
        XCTAssertEqual(PorRecibirReglas.problema(orden, [1: "", 2: "0"]), "Indica al menos una cantidad que haya llegado")
        XCTAssertEqual(PorRecibirReglas.problema(orden, [1: "-1"]), "Revisa la cantidad de «Cámara domo»")
        XCTAssertEqual(PorRecibirReglas.problema(orden, [1: "diez"]), "Revisa la cantidad de «Cámara domo»")
        XCTAssertEqual(
            PorRecibirReglas.problema(orden, [1: "1", 2: "0,4"]),
            "De «Cable» solo faltan 0.3. Si llegó de más, regístralo como entrada."
        )
    }

    func testMandaSoloLoQueLlegoYAvisaLoQueFalta() {
        let captura = [1: "996", 2: ""]
        let cuerpo = PorRecibirReglas.cuerpo(orden, captura, almacenId: 3, nota: "  Una caja golpeada ")
        XCTAssertEqual(cuerpo.partidas, [RecibirOrdenCuerpo.Partida(id: 1, cantidad: 996)])
        XCTAssertEqual(cuerpo.nota, "Una caja golpeada")
        XCTAssertEqual(cuerpo.almacenId, 3)
        XCTAssertEqual(PorRecibirReglas.loQueFaltara(orden, captura), "Quedan por llegar: 4 × Cámara domo, 0.3 × Cable.")
        XCTAssertNil(PorRecibirReglas.cuerpo(orden, captura, almacenId: nil, nota: " ").nota)
    }

    func testLoQueSeLeeEnLaLista() {
        XCTAssertEqual(PorRecibirReglas.resumen(orden), "Syscom · 2 artículos · llegó una parte")
        XCTAssertEqual(PorRecibirReglas.avance(orden.partidas![0]), "Faltan 1000 de 1000 pz")
        XCTAssertEqual(PorRecibirReglas.cuenta([orden]), "1 orden espera mercancía")
        var tarde = orden
        tarde.atrasada = true
        XCTAssertEqual(PorRecibirReglas.cuenta([orden, tarde]), "2 órdenes esperan mercancía, 1 atrasada")
    }
}
