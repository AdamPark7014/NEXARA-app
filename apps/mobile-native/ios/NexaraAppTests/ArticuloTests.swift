import XCTest
@testable import NexaraApp

final class ArticuloTests: XCTestCase {
    private typealias R = ArticuloReglas
    private let bote = ArticuloReglas.Formulario(
        tipo: .consumible, nombre: "Cincho negro", sku: "", categoria: "Fijación", empaque: "Bote", trae: "100"
    )

    private func con(_ cambio: (inout ArticuloReglas.Formulario) -> Void) -> ArticuloReglas.Formulario {
        var f = bote
        cambio(&f)
        return f
    }

    func testElAltaMandaTipoUnidadYEmpaque() {
        XCTAssertNil(R.falta(bote, antes: nil))
        XCTAssertEqual(R.previa(bote), "1 bote = 100 pz")
        XCTAssertEqual(
            R.cuerpo(bote, alta: true),
            ArticuloCuerpo(
                name: "Cincho negro", tipoArticulo: "CONSUMIBLE", sku: nil, category: "Fijación", unitName: "pz",
                empaque: .init(nombre: "Bote", capacidad: 100)
            )
        )
    }

    func testAlCorregirNoMandaLaClaveNiLaUnidad() throws {
        let json = """
        {"id":4,"sku":"SKU-0004","name":"Cable","category":"Cableado","tipoArticulo":"MEDIDA",
         "packagings":[{"nombre":"Bobina","piezasPorUnidad":"305"},{"nombre":"Rollo","piezasPorUnidad":"50"}]}
        """
        var f = R.desde(try JSONDecoder().decode(ArticuloDeAlmacen.self, from: Data(json.utf8)))
        XCTAssertEqual(f, .init(tipo: .medida, nombre: "Cable", sku: "SKU-0004", categoria: "Cableado", empaque: "Bobina", trae: "305"))
        f.trae = "152,5"
        XCTAssertEqual(
            R.cuerpo(f, alta: false),
            ArticuloCuerpo(
                name: "Cable", tipoArticulo: "MEDIDA", sku: nil, category: "Cableado", unitName: nil,
                empaque: .init(nombre: "Bobina", capacidad: 152.5)
            )
        )
    }

    func testElEquipoNoLlevaEmpaqueAunqueHayaQuedadoEscrito() {
        let equipo = con { $0.tipo = .equipo; $0.trae = "" }
        XCTAssertNil(R.falta(equipo, antes: bote))
        XCTAssertNil(R.previa(equipo))
        XCTAssertNil(R.cuerpo(equipo, alta: true)?.empaque)
    }

    func testDiceLoQueFalta() {
        XCTAssertEqual(R.falta(.init(), antes: nil), "Elige qué es: de eso depende cómo se cuenta")
        XCTAssertEqual(R.falta(con { $0.nombre = " " }, antes: nil), "Escribe el nombre del artículo")
        XCTAssertEqual(R.falta(con { $0.trae = "0" }, antes: nil), "Escribe cuántas piezas trae")
        XCTAssertEqual(R.falta(con { $0.tipo = .medida; $0.empaque = "" }, antes: nil), "Escribe en qué viene: bobina, rollo, tramo")
        XCTAssertNil(R.falta(con { $0.empaque = ""; $0.trae = "" }, antes: nil))
    }

    func testVaciarCategoriaOEmpaqueAlCorregirAvisaQueNoSeQuitan() {
        XCTAssertEqual(R.falta(con { $0.categoria = "" }, antes: bote), "La categoría se cambia, no se quita: escribe otra")
        XCTAssertEqual(R.falta(con { $0.empaque = ""; $0.trae = "" }, antes: bote), "El empaque se cambia, no se quita: escribe otro")
    }

    func testProponeLasCategoriasQueYaExisten() {
        let hay = ["Cableado", "CCTV", "Fijación"]
        XCTAssertEqual(R.sugerencias(hay, escrito: "cab"), ["Cableado"])
        XCTAssertEqual(R.sugerencias(hay, escrito: "cctv"), [])
        XCTAssertEqual(R.sugerencias(hay, escrito: ""), hay)
    }
}
