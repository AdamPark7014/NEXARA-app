import XCTest
@testable import NexaraApp

final class OrdenCompraTests: XCTestCase {
    private typealias R = OrdenCompraReglas

    private func proveedor(_ id: Int, _ nombre: String) -> ProveedorCompra { ProveedorCompra(id: id, name: nombre) }

    func testLosMilesConComaNoSonDecimales() {
        XCTAssertEqual(R.numeroDe("1,250"), 1250)
        XCTAssertEqual(R.numeroDe("$ 1,250.50"), 1250.5)
        XCTAssertEqual(R.numeroDe("12,5"), 12.5)
        for malo in ["", "0", "-3", "abc", "1,25,0"] { XCTAssertNil(R.numeroDe(malo), malo) }
    }

    func testDiceQueFaltaYNoPierdeUnRenglonAMedias() {
        func con(_ r: R.Renglon) -> R.Formulario { R.Formulario(proveedor: "Syscom", renglones: [r]) }
        XCTAssertEqual(R.falta(.init()), "Escribe el proveedor")
        XCTAssertEqual(R.falta(con(.init(clave: 1))), "Agrega al menos un artículo con su precio")
        XCTAssertEqual(R.falta(con(.init(clave: 1, articulo: "Cable"))), "Escribe el precio de «Cable»")
        XCTAssertEqual(R.falta(con(.init(clave: 1, precio: "10"))), "Falta decir qué artículo es")
        XCTAssertEqual(R.falta(con(.init(clave: 1, articulo: "Cable", cantidad: "0", precio: "10"))), "Revisa la cantidad de «Cable»")
    }

    func testMandaLoEscritoSinLosRenglonesEnBlanco() {
        var f = R.Formulario(proveedor: " Syscom ", renglones: [.init(clave: 1, articulo: " Cable ", cantidad: "2.5", precio: "1,000")])
        f.agregarRenglon()
        XCTAssertNil(R.falta(f))
        XCTAssertEqual(R.subtotal(f), 2500)
        XCTAssertEqual(R.total(f), 2900)
        XCTAssertEqual(
            R.cuerpo(f, hoy: "2026-12-24"),
            CrearOrdenCompraCuerpo(
                supplierName: "Syscom", orderDate: "2026-12-24", expectedDate: nil, notes: nil,
                items: [.init(description: "Cable", quantity: 2.5, unitPrice: 1000, taxRate: 16)]
            )
        )
        f.conIva = false
        f.paraQue = " Bodega Norte "
        XCTAssertEqual(R.total(f), 2500)
        XCTAssertEqual(R.cuerpo(f, hoy: "2026-12-24").notes, "Para: Bodega Norte")
        XCTAssertEqual(R.cuerpo(f, hoy: "2026-12-24").items.first?.taxRate, 0)
    }

    func testSugiereProveedoresYAvisaCuandoEsNuevo() {
        let lista = [proveedor(1, "Syscom"), proveedor(2, "Tecnosinergia")]
        XCTAssertEqual(R.sugerencias(lista, "sys"), ["Syscom"])
        XCTAssertEqual(R.sugerencias(lista, "syscom"), [])
        XCTAssertEqual(R.sugerencias(lista, "").count, 2)
        XCTAssertTrue(R.esNuevo(lista, "Sys"))
        XCTAssertFalse(R.esNuevo(lista, "Syscom "))
        XCTAssertFalse(R.esNuevo(lista, " "))
    }

    func testElRfcEsOpcionalPeroConSuForma() {
        XCTAssertNil(R.faltaProveedor(nombre: "Syscom", rfc: ""))
        XCTAssertNil(R.faltaProveedor(nombre: "Syscom", rfc: "abc010203xy9"))
        XCTAssertEqual(R.faltaProveedor(nombre: "Syscom", rfc: "ABC"), "El RFC lleva 12 caracteres (empresa) o 13 (persona)")
        XCTAssertEqual(R.faltaProveedor(nombre: " ", rfc: ""), "Ponle el nombre o razón social")
        XCTAssertNotNil(R.faltaProveedor(nombre: "Syscom", rfc: "", rfcAntes: "ABC010203XY9"))
        XCTAssertEqual(R.cuerpoProveedor(nombre: "Syscom", rfc: "abc010203xy9", nota: "").rfc, "ABC010203XY9")
    }

    func testLeeLasOrdenesDelServidor() throws {
        let json = #"[{"id":1,"status":"DRAFT","totalAmount":"26.25","items":[{"description":"Cable","quantity":"2.5"}]},{"id":2,"status":"RECEIVED"}]"#
        let ordenes = try JSONDecoder().decode([OrdenCompra].self, from: Data(json.utf8))
        XCTAssertEqual(ordenes[0].totalAmount?.value, 26.25)
        XCTAssertEqual(ordenes[0].items?.first?.quantity?.value, 2.5)
        XCTAssertEqual(R.estado("DRAFT"), "Por aprobar")
        XCTAssertEqual(R.resumen(ordenes), "1 por aprobar")
    }
}
