import XCTest
@testable import NexaraApp

final class InicioRankingReglasTests: XCTestCase {
    private func ranking(_ lugares: [Int?]) throws -> DesempenoRanking {
        let filas = lugares.enumerated().map { i, lugar -> String in
            let l = lugar.map(String.init) ?? "null"
            return #"{"persona":{"id":\#(i + 1),"nombre":"P\#(i + 1)"},"lugar":\#(l),"soyYo":false,"resumen":{"indice":\#(120 - i * 5),"medidas":10,"alto":3,"enTiempo":5,"noCumplidas":\#(i == lugares.count - 1 ? 2 : 0)}}"#
        }
        let json = #"{"desde":"2026-12-21","hasta":"2026-12-27","grupo":"campo","grupos":[{"id":"campo","titulo":"Campo y soporte"},{"id":"mandos","titulo":"Administración y mandos"}],"filas":[\#(filas.joined(separator: ","))]}"#
        return try JSONDecoder().decode(DesempenoRanking.self, from: Data(json.utf8))
    }

    func testLosLugaresVanSeguidosYCompletoSalenTodos() throws {
        let r = try ranking([1, 2, 3, 4, 5, 6, nil])
        XCTAssertEqual(InicioRankingReglas.filas(r, completo: false).map(\.lugar), [1, 2, 3, 4, 5])
        XCTAssertEqual(InicioRankingReglas.filas(r, completo: true).map(\.lugar), [1, 2, 3, 4, 5, 6, nil])
        XCTAssertEqual(InicioRankingReglas.botonCompleto(r, completo: false), "Ver completo · 7 personas")
        XCTAssertEqual(InicioRankingReglas.botonCompleto(r, completo: true), "Ver menos")
    }

    func testSiYaSeVenTodosNoHayBotonYSinLugarSeOfreceVerlos() throws {
        XCTAssertNil(InicioRankingReglas.botonCompleto(try ranking([1, 2, 3]), completo: false))
        let nadie = try ranking([nil])
        XCTAssertTrue(InicioRankingReglas.filas(nadie, completo: false).isEmpty)
        XCTAssertEqual(InicioRankingReglas.botonCompleto(nadie, completo: false), "Ver completo · 1 persona")
    }

    func testAQuienNoTieneLugarSeLeDiceCuantasLeFaltan() throws {
        var fila = try ranking([nil]).filas[0]
        fila.resumen.medidas = 0
        fila.resumen.noCumplidas = 0
        XCTAssertEqual(InicioRankingReglas.faltan(fila, minimo: 3), "faltan 3")
        XCTAssertEqual(InicioRankingReglas.detalle(fila.resumen), "Sin actividades medidas esta semana")
        fila.resumen.medidas = 2
        XCTAssertEqual(InicioRankingReglas.faltan(fila, minimo: 3), "falta 1")
        fila.lugar = 1
        XCTAssertNil(InicioRankingReglas.faltan(fila, minimo: 3))
    }

    func testDetalleCuentaATiempoYNoCumplidas() throws {
        let r = try ranking([1, 2])
        XCTAssertEqual(InicioRankingReglas.detalle(r.filas[0].resumen), "8 de 10 a tiempo")
        XCTAssertEqual(InicioRankingReglas.detalle(r.filas[1].resumen), "8 de 10 a tiempo · 2 no cumplidas")
    }

    func testChipDelMapa() {
        XCTAssertEqual(InicioMapaReglas.chipMapa(0, alcance: "todos"), "Nadie en jornada ahora")
        XCTAssertEqual(InicioMapaReglas.chipMapa(13, alcance: "todos"), "13 en jornada · todos")
        XCTAssertEqual(InicioMapaReglas.chipMapa(2, alcance: nil), "2 en jornada")
    }
}
