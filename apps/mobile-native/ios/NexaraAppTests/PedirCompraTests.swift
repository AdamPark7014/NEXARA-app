import XCTest
@testable import NexaraApp

/// Gemela de `PedirCompraRulesTest.kt`.
final class PedirCompraTests: XCTestCase {
    private var lleno: PedirCompraReglas.Formulario {
        var f = PedirCompraReglas.Formulario()
        f.para = " Cámaras IPADE "
        f.renglones = [
            PedirCompraReglas.Renglon(clave: 1, material: " Bobina UTP ", cantidad: "2,5"),
            PedirCompraReglas.Renglon(clave: 2),
        ]
        return f
    }

    func testDiceLoQueFaltaYNoCuentaRenglonesEnBlanco() {
        XCTAssertEqual(PedirCompraReglas.falta(PedirCompraReglas.Formulario()), "Escribe para qué es la compra")
        var soloPara = PedirCompraReglas.Formulario()
        soloPara.para = "Taller"
        XCTAssertEqual(PedirCompraReglas.falta(soloPara), "Agrega al menos un material")
        var enCero = lleno
        enCero.renglones[0].cantidad = "0"
        XCTAssertEqual(PedirCompraReglas.falta(enCero), "Revisa la cantidad de «Bobina UTP»")
        XCTAssertNil(PedirCompraReglas.falta(lleno))
    }

    func testElCuerpoVaLimpioYSoloConLoEscrito() {
        var f = lleno
        f.urgente = true
        XCTAssertEqual(
            PedirCompraReglas.cuerpo(f),
            PedirCompraCuerpo(
                title: "Cámaras IPADE",
                priority: "URGENTE",
                description: nil,
                requiredDate: nil,
                items: [PedirCompraCuerpo.Material(description: "Bobina UTP", quantity: 2.5)]
            )
        )
    }

    func testAgregarYQuitarRenglonesNoRepiteClaves() {
        var f = lleno
        f.quitarRenglon(1)
        f.agregarRenglon()
        XCTAssertEqual(f.renglones.map(\.clave), [2, 3])
        XCTAssertFalse(PedirCompraReglas.Formulario().sucio)
        XCTAssertTrue(lleno.sucio)
    }

    func testLeeLoQueMandaElServidor() throws {
        let json = """
        {"puedePedir":true,"pedidos":[{"id":8,"folio":"REQ-000008","titulo":"Cable","detalle":null,"urgente":false,
        "estado":"SUBMITTED","estadoTexto":"Por aprobar","paraCuando":null,"pedidoAt":"2026-12-24T06:40:00.000Z","decididoAt":null,
        "decidio":null,"motivoRechazo":null,"puedeCancelar":true,
        "materiales":[{"id":1,"descripcion":"Bobina UTP","cantidad":2,"notas":null}]}]}
        """
        let r = try JSONDecoder().decode(MisPedidosCompra.self, from: Data(json.utf8))
        let p = try XCTUnwrap(r.pedidos?.first)
        XCTAssertEqual(r.puedePedir, true)
        XCTAssertEqual(PedirCompraReglas.materiales(p), "2 × Bobina UTP")
        XCTAssertEqual(PedirCompraReglas.resumen([p]), "1 por aprobar")
        XCTAssertEqual(PedirCompraReglas.tono("REJECTED"), .mal)
        XCTAssertEqual(PedirCompraReglas.resumen([]), "Ninguno por aprobar")
    }
}
