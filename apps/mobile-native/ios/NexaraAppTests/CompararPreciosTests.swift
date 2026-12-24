import XCTest
@testable import NexaraApp

final class CompararPreciosTests: XCTestCase {
    private typealias R = CompararPreciosReglas

    private func leer<T: Decodable>(_ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    private func detalle() throws -> ComparacionDetalle {
        try leer("""
        {"rfq":{"id":5,"status":"QUOTED"},"suppliers":[{"supplierId":10,"supplierName":"Syscom","totalPrice":2501,"quotedLines":1,
        "totalLines":2,"lines":[{"id":1,"description":"Cable","quantity":"2","unitPrice":"1250.50","leadTimeDays":3,"notes":"con envío"},
        {"id":2,"description":"Cámara","quantity":"1","unitPrice":null,"leadTimeDays":null}]}]}
        """)
    }

    func testSoloSeMandaLoQueCambioYSeConservaLaNota() throws {
        let d = try detalle()
        XCTAssertFalse(R.hayCambios(d, [:]))
        XCTAssertFalse(R.hayCambios(d, [1: .init(precio: "1250.5", dias: "3")]))
        let escrito: [Int: R.Captura] = [1: .init(precio: "1,300")]
        XCTAssertNil(R.problema(d, escrito))
        XCTAssertEqual(
            R.porGuardar(d, escrito),
            [R.Precio(linea: 1, cuerpo: PrecioCuerpo(unitPrice: 1300, leadTimeDays: nil, notes: "con envío"))]
        )
    }

    func testDiceQueRenglonYDeQueProveedorEstaMal() throws {
        let d = try detalle()
        XCTAssertEqual(R.problema(d, [1: .init(dias: "3")]), "El precio de «Cable» con Syscom se corrige, no se deja vacío")
        XCTAssertEqual(R.problema(d, [2: .init(dias: "4")]), "Falta el precio de «Cámara» con Syscom")
        XCTAssertEqual(R.problema(d, [2: .init(precio: "abc")]), "Revisa el precio de «Cámara» con Syscom")
        XCTAssertEqual(
            R.problema(d, [2: .init(precio: "10", dias: "1.5")]),
            "Los días de entrega de «Cámara» con Syscom van en número entero"
        )
    }

    func testSoloCompraQuienApruebaConTodoGuardadoYCompleto() {
        let completo = PreciosDeProveedor(supplierId: 10, quotedLines: 2, totalLines: 2)
        let aMedias = PreciosDeProveedor(supplierId: 10, quotedLines: 1, totalLines: 2)
        XCTAssertNil(R.motivoParaNoComprar(completo, conCambios: false, aprueba: true))
        XCTAssertEqual(R.motivoParaNoComprar(completo, conCambios: false, aprueba: false), "Lo elige quien aprueba las compras")
        XCTAssertEqual(R.motivoParaNoComprar(completo, conCambios: true, aprueba: true), "Guarda los precios antes de elegir")
        XCTAssertEqual(R.motivoParaNoComprar(aMedias, conCambios: false, aprueba: true), "Faltan precios de este proveedor")
    }

    func testLasVentajasPidenConQuienCompararYDiasEscritos() {
        let a = PreciosDeProveedor(supplierId: 10, lines: [RenglonDePrecio(id: 1, leadTimeDays: 3)], quotedLines: 1, totalLines: 1)
        let b = PreciosDeProveedor(supplierId: 11, lines: [RenglonDePrecio(id: 9)], quotedLines: 1, totalLines: 1)
        let solo = ComparacionDetalle(suppliers: [a], bestPriceSupplierId: 10, bestLeadTimeSupplierId: 10)
        XCTAssertEqual(R.ventajas(solo, a), [])
        let dos = ComparacionDetalle(suppliers: [a, b], bestPriceSupplierId: 10, bestLeadTimeSupplierId: 11)
        XCTAssertEqual(R.ventajas(dos, a), ["Mejor precio"])
        XCTAssertEqual(R.ventajas(dos, b), [])
    }

    func testParaEmpezarHaceFaltaQueYAQuien() {
        XCTAssertEqual(R.falta(.init()), "Elige qué se va a comprar")
        var f = R.Formulario(requisicion: 4, nota: "  ")
        XCTAssertEqual(R.falta(f), "Elige al menos un proveedor")
        f.alternar(10)
        f.alternar(11)
        f.alternar(10)
        XCTAssertNil(R.falta(f))
        XCTAssertEqual(R.cuerpo(f), CrearComparacionCuerpo(requisitionId: 4, supplierIds: [11], dueDate: nil, notes: nil))
    }

    func testNoOfreceLoRechazadoNiLoVacioYLasAbiertasVanPrimero() {
        let con = [OrdenCompra.Partida(description: "Cable")]
        let lista = [
            RequisicionCompra(id: 1, status: "APPROVED", items: con),
            RequisicionCompra(id: 2, status: "REJECTED", items: con),
            RequisicionCompra(id: 3, status: "APPROVED", items: []),
        ]
        XCTAssertEqual(R.cotizables(lista).map(\.id), [1])
        let todas = [ComparacionPrecios(id: 1, status: "AWARDED"), ComparacionPrecios(id: 2, status: "SENT")]
        XCTAssertEqual(R.ordenadas(todas).map(\.id), [2, 1])
        XCTAssertEqual(R.resumen(todas), "1 abierta")
        XCTAssertTrue(R.resumen([]).hasPrefix("Pide precio"))
    }
}
