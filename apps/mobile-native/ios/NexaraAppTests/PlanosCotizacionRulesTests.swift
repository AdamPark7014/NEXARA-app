import XCTest
@testable import NexaraApp

final class PlanosCotizacionRulesTests: XCTestCase {
    private typealias R = PlanosCotizacionRules
    private let a = PlanoCotizacion(url: "/uploads/a.pdf", nombre: "Planta baja", tipo: "pdf", origen: "cotizacion")
    private let b = PlanoCotizacion(url: "/uploads/b.png", nombre: "Azotea", tipo: "imagen", origen: "cotizacion")
    private let del = PlanoCotizacion(url: "/uploads/c.jpg", nombre: "Levantamiento 1", tipo: "imagen", origen: "actividad")

    private func detalle(_ json: String) throws -> CotizacionDetalle {
        try JSONDecoder().decode(CotizacionDetalle.self, from: Data(json.utf8))
    }

    func testSoloUnBorradorSeCambiaYLosPaquetesSonEnPesos() throws {
        let borrador = try detalle(#"{"id":1,"estado":"BORRADOR","bloqueada":false,"items":[],"planos":[{"url":"/uploads/a.pdf","tipo":"pdf"}]}"#)
        XCTAssertTrue(R.editable(borrador))
        XCTAssertTrue(R.admitePaquetes(borrador))
        XCTAssertEqual(borrador.planos?.count, 1)
        XCTAssertFalse(R.admitePaquetes(try detalle(#"{"id":1,"estado":"BORRADOR","bloqueada":false,"items":[],"currency":"USD"}"#)))
        XCTAssertFalse(R.editable(try detalle(#"{"id":1,"estado":"ENVIADA","bloqueada":true}"#)))
        XCTAssertFalse(R.editable(try detalle(#"{"id":1}"#)))
    }

    func testLosPropiosVanPrimeroYLosDelLevantamientoSoloSeVen() {
        XCTAssertEqual(R.lista([del, a, b]), [a, b, del])
        XCTAssertEqual(R.propios([del, a, b]), [a, b])
        XCTAssertEqual(R.detalle(a), "PDF")
        XCTAssertEqual(R.detalle(del), "Imagen · Del levantamiento")
        XCTAssertEqual(R.lista([a, PlanoCotizacion(nombre: "Sin archivo")]).count, 1)
    }

    func testElArchivoLlevaSuExtension() {
        XCTAssertEqual(R.nombreDeArchivo(a), "Planta baja.pdf")
        XCTAssertEqual(R.nombreDeArchivo(b), "Azotea.png")
        XCTAssertEqual(R.nombreDeArchivo(PlanoCotizacion(url: "/uploads/a.pdf", nombre: "plano.pdf", tipo: "pdf")), "plano.pdf")
        XCTAssertEqual(R.nombreDeArchivo(PlanoCotizacion(url: "/uploads/x", nombre: " ", tipo: "imagen")), "Anexo.jpg")
    }

    func testElNombreAlSubir() {
        XCTAssertEqual(R.nombreAlSubir("  Planta   alta ", archivo: "x.pdf", yaHay: 0), "Planta alta")
        XCTAssertEqual(R.nombreAlSubir("", archivo: "plano-cad.pdf", yaHay: 0), "plano-cad")
        XCTAssertEqual(R.nombreAlSubir(" ", archivo: "comprobante.jpg", yaHay: 2), "Anexo 3")
    }

    func testRenombrarYMoverMandanLaListaCompleta() {
        let lista = [a, b]
        XCTAssertNil(R.ordenados(lista, url: "/uploads/a.pdf", nombre: "Planta baja", pasos: 0))
        XCTAssertNil(R.ordenados(lista, url: "/uploads/z.pdf", nombre: "X", pasos: 1))
        XCTAssertEqual(R.ordenados(lista, url: "/uploads/a.pdf", nombre: " Planta 1 ", pasos: 0)?.map(\.nombre), ["Planta 1", "Azotea"])
        XCTAssertEqual(R.ordenados(lista, url: "/uploads/a.pdf", nombre: "Planta baja", pasos: 1)?.map(\.url), ["/uploads/b.png", "/uploads/a.pdf"])
        XCTAssertNil(R.ordenados(lista, url: "/uploads/a.pdf", nombre: "", pasos: -1))
    }

    func testCantidadYPaqueteRepetido() {
        XCTAssertEqual(R.cantidad(" 12 "), 12)
        XCTAssertNil(R.cantidad("0"))
        XCTAssertNil(R.cantidad("1.5"))
        XCTAssertNil(R.cantidad("10000"))
        XCTAssertTrue(R.yaTiene([nil, "bala"], "bala"))
        XCTAssertFalse(R.yaTiene(["bala"], "domo"))
        XCTAssertFalse(R.yaTiene([nil], nil))
    }
}
