import XCTest
@testable import NexaraApp

/// Traspaso, devolución y ajustes desde el teléfono. Espejo de `EscaneoRulesTest.kt`.
final class MovimientoAlmacenTests: XCTestCase {
    private func decodificar<T: Decodable>(_ tipo: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(tipo, from: Data(json.utf8))
    }

    private func datos() throws -> (existencias: [ExistenciaCodigo], almacenes: [StockAlmacenRef]) {
        (
            try decodificar([ExistenciaCodigo].self, """
            [{"warehouseId":1,"almacen":"Matriz","cantidad":5,"reservado":2},{"warehouseId":2,"almacen":"Obra","cantidad":0}]
            """),
            try decodificar([StockAlmacenRef].self, #"[{"id":1,"name":"Matriz","code":"M"},{"id":3,"name":"Bodega","code":"B"}]"#)
        )
    }

    func testTraspasoPideDosAlmacenesDistintos() throws {
        let d = try datos()
        XCTAssertEqual(EscaneoReglas.almacenesPara(.traspaso, existencias: d.existencias, almacenes: d.almacenes).map(\.id), [1])
        XCTAssertEqual(
            EscaneoReglas.destinosDeTraspaso(origenId: 1, existencias: d.existencias, almacenes: d.almacenes).map(\.id), [3]
        )
        XCTAssertEqual(error(1, nil, nil, .traspaso), "Elige de qué almacén sale.")
        XCTAssertEqual(error(1, 1, 3, .traspaso), "Elige a qué almacén llega.")
        XCTAssertEqual(error(1, 1, 3, .traspaso, 1), "El almacén de origen y el de destino deben ser distintos.")
        XCTAssertEqual(error(4, 1, 3, .traspaso, 3), "No alcanza: en ese almacén hay 3.")
        XCTAssertNil(error(3, 1, 3, .traspaso, 3))
    }

    func testAjustesYDevolucionComoEnLaWeb() throws {
        let d = try datos()
        XCTAssertEqual(EscaneoReglas.Movimiento.ajusteAlta.api, "ADJUSTMENT")
        XCTAssertEqual(EscaneoReglas.Movimiento.ajusteBaja.api, "ADJUSTMENT")
        XCTAssertEqual(EscaneoReglas.Movimiento.devolucion.api, "RETURN")
        XCTAssertEqual(EscaneoReglas.almacenesPara(.ajusteBaja, existencias: d.existencias, almacenes: nil).count, 1)
        XCTAssertEqual(EscaneoReglas.almacenesPara(.ajusteAlta, existencias: d.existencias, almacenes: nil).count, 2)
        XCTAssertEqual(EscaneoReglas.almacenesPara(.devolucion, existencias: d.existencias, almacenes: nil).count, 2)
        XCTAssertEqual(error(1, nil, nil, .devolucion), "Elige a qué almacén entra.")
        XCTAssertEqual(error(4, 1, 3, .ajusteBaja), "No alcanza: en ese almacén hay 3.")
        XCTAssertEqual(EscaneoReglas.etiquetaNota(.ajusteBaja, conActividad: false), "Motivo del ajuste (opcional)")
        XCTAssertEqual(EscaneoReglas.etiquetaNota(.salida, conActividad: false), "¿Para qué es?")
        XCTAssertEqual(EscaneoReglas.etiquetaNota(.salida, conActividad: true), "Nota (opcional)")
    }

    private func error(
        _ cantidad: Double?, _ almacen: Int?, _ hay: Double?, _ m: EscaneoReglas.Movimiento, _ destino: Int? = nil
    ) -> String? {
        EscaneoReglas.errorMovimiento(
            cantidad: cantidad, almacenId: almacen, disponibleEnOrigen: hay, movimiento: m, destinoId: destino
        )
    }
}
