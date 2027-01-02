import XCTest
@testable import NexaraApp

/// Los mismos casos que `ApartadoRulesTest.kt` y `EvidenciaSalidaRulesTest.kt`.
final class ApartadoReglasTests: XCTestCase {
    private let matriz = ApartadoReglas.Opcion(id: 1, nombre: "Matriz", disponible: 3)

    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(tipo, from: Data(json.utf8))
    }

    func testSoloSeOfreceDondeQuedaAlgoSinApartar() throws {
        let existencias = try decodificar([ExistenciaCodigo].self, """
        [{"warehouseId":1,"almacen":"Matriz","cantidad":5,"reservado":2},{"warehouseId":2,"almacen":"Obra","cantidad":4,"reservado":4}]
        """)
        XCTAssertEqual(ApartadoReglas.opciones(existencias), [matriz])
        XCTAssertEqual(ApartadoReglas.opciones(nil), [])
    }

    func testDiceQueFaltaAntesDeMandar() {
        XCTAssertEqual(ApartadoReglas.error(cantidad: 1, almacen: nil, motivo: "COT-1"), "Elige de qué almacén.")
        XCTAssertEqual(ApartadoReglas.error(cantidad: nil, almacen: matriz, motivo: "COT-1"), "Escribe una cantidad mayor a cero.")
        XCTAssertEqual(ApartadoReglas.error(cantidad: 4, almacen: matriz, motivo: "COT-1"), "No alcanza: ahí quedan 3 sin apartar.")
        XCTAssertEqual(ApartadoReglas.error(cantidad: 3, almacen: matriz, motivo: "  "), "Escribe para qué se aparta.")
        XCTAssertNil(ApartadoReglas.error(cantidad: 3, almacen: matriz, motivo: "COT-1"))
    }

    func testLoApartadoSeLeeCompleto() throws {
        let apartado = try decodificar(ApartadoDeAlmacen.self, """
        {"id":1,"quantity":"3.0000","reason":"COT-12","warehouse":{"id":1,"name":"Matriz"},"createdBy":{"id":2,"nombre":"Iván"}}
        """)
        XCTAssertEqual(ApartadoReglas.titulo(apartado), "3 en Matriz")
        XCTAssertEqual(ApartadoReglas.detalle(apartado, vence: "30 dic"), "COT-12 · vence 30 dic · Iván")
        XCTAssertEqual(ApartadoReglas.detalle(apartado, vence: nil), "COT-12 · Iván")
    }

    func testEnLaFichaSeLeeParaQueYQuienLoAparto() throws {
        let lista = try decodificar([ApartadoDeAlmacen].self, """
        [{"id":1,"quantity":"80.0000","reason":"Material para Marco Ruiz","warehouse":{"id":1,"name":"Matriz"},"createdBy":{"id":2,"nombre":"Iván"}},
         {"id":2,"quantity":5,"reason":"  ","warehouse":{"id":2,"name":"Obra"}},
         {"id":3,"quantity":1,"reason":"COT-9"}]
        """)
        let deMatriz: [Int] = ApartadoReglas.deEsteAlmacen(lista, almacenId: 1).map(\.id)
        XCTAssertEqual(deMatriz, [1, 3])
        let todos: [Int] = ApartadoReglas.deEsteAlmacen(lista, almacenId: nil).map(\.id)
        XCTAssertEqual(todos, [1, 2, 3])
        XCTAssertEqual(ApartadoReglas.paraQue(lista[0]), "Material para Marco Ruiz")
        XCTAssertEqual(ApartadoReglas.paraQue(lista[1]), "Sin motivo escrito")
        XCTAssertEqual(ApartadoReglas.quienYHasta(lista[0], vence: "30 dic"), "Lo apartó Iván · vence 30 dic")
        XCTAssertEqual(ApartadoReglas.quienYHasta(lista[0], vence: nil), "Lo apartó Iván")
        XCTAssertNil(ApartadoReglas.quienYHasta(lista[1], vence: nil))
    }

    func testAUnaSalidaSeLeDiceLoQueLeFalta() throws {
        let vacia = try decodificar(MovimientoDeAlmacen.self, #"{"id":4,"type":"DISPATCH","fotos":null,"series":null}"#)
        XCTAssertEqual(EvidenciaSalidaReglas.pendientes(vacia), ["Sin foto", "Sin responsable", "Sin actividad"])
        let entrada = try decodificar(MovimientoDeAlmacen.self, #"{"id":4,"type":"RECEIPT"}"#)
        XCTAssertEqual(EvidenciaSalidaReglas.pendientes(entrada), [])
        XCTAssertNil(EvidenciaSalidaReglas.resumen(entrada))
        let completa = try decodificar(MovimientoDeAlmacen.self, """
        {"id":5,"type":"DISPATCH","projectId":2,"recibidoPor":{"id":3,"nombre":"Antonio"},"fotos":[{"url":"/uploads/almacen/a"}],"series":["A1","A2"]}
        """)
        XCTAssertEqual(EvidenciaSalidaReglas.pendientes(completa), [])
        XCTAssertEqual(EvidenciaSalidaReglas.resumen(completa), "Se lo llevó Antonio · 1 foto · 2 series")
        XCTAssertTrue(EvidenciaSalidaReglas.agregaFotos(completa, opera: true))
        XCTAssertFalse(EvidenciaSalidaReglas.agregaFotos(completa, opera: false))
        XCTAssertFalse(EvidenciaSalidaReglas.agregaFotos(entrada, opera: true))
    }
}
