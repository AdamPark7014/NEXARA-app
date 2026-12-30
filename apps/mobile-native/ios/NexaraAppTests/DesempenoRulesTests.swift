import XCTest
@testable import NexaraApp

/// Desempeño por rango (12.3; web `lib/desempeno-ranking.ts`).
final class DesempenoRulesTests: XCTestCase {
    func testSemanaDeLunesADomingoYMes() {
        XCTAssertEqual(DesempenoRules.periodoDe(.semana, "2026-12-17"), .init(desde: "2026-12-14", hasta: "2026-12-20"))
        XCTAssertEqual(DesempenoRules.periodoDe(.semana, "2026-12-20"), .init(desde: "2026-12-14", hasta: "2026-12-20"))
        XCTAssertEqual(DesempenoRules.periodoDe(.mes, "2026-02-10"), .init(desde: "2026-02-01", hasta: "2026-02-28"))
        XCTAssertEqual(DesempenoRules.mover(.semana, "2026-12-14", -1), .init(desde: "2026-12-07", hasta: "2026-12-13"))
        XCTAssertEqual(DesempenoRules.mover(.mes, "2026-12-01", 1), .init(desde: "2027-01-01", hasta: "2027-01-31"))
    }

    func testEtiquetas() {
        XCTAssertEqual(DesempenoRules.etiqueta(.semana, .init(desde: "2026-12-07", hasta: "2026-12-13")), "7 – 13 dic")
        XCTAssertEqual(DesempenoRules.etiqueta(.semana, .init(desde: "2026-12-28", hasta: "2027-01-03")), "28 dic – 3 ene")
        XCTAssertEqual(DesempenoRules.etiqueta(.mes, .init(desde: "2026-12-01", hasta: "2026-12-31")), "diciembre 2026")
        XCTAssertEqual(DesempenoRules.minutos(150), "2 h 30 min")
        XCTAssertEqual(DesempenoRules.horasCortas(30), "1 d 6 h")
    }

    func testRankingSeParteEnConYSinLugar() throws {
        let json = #"""
        {"desde": "2026-12-14", "hasta": "2026-12-20", "grupo": "mandos", "minimoMedidas": 3,
         "grupos": [{"id": "campo", "titulo": "Campo y soporte"}, {"id": "mandos", "titulo": "Administración y mandos"}],
         "filas": [
           {"persona": {"id": 101, "nombre": "Mariana López Herrera"}, "lugar": 1, "resumen": {"indice": 112.4, "nivel": "ALTO", "medidas": 5}, "soyYo": false},
           {"persona": {"id": 108, "nombre": "Luis Fernando Torres"}, "lugar": null, "resumen": {"medidas": 1}, "soyYo": true}
         ]}
        """#
        let r = try JSONDecoder().decode(DesempenoRanking.self, from: Data(json.utf8))
        XCTAssertEqual(r.conLugar.map(\.id), [101])
        XCTAssertEqual(r.sinLugar.map(\.id), [108])
        XCTAssertEqual(r.conLugar.first?.resumen.indice, 112)
        XCTAssertEqual(r.tituloGrupo, "Administración y mandos")
        let yo = try XCTUnwrap(r.yo)
        XCTAssertEqual(DesempenoRules.tuLugar(yo, total: 1, minimo: 3), "Te faltan 2 actividades para entrar")
        XCTAssertEqual(DesempenoRules.faltanParaLugar(minimo: 3, medidas: 0), "0 de 3 que cuentan")
        var sinTiempo = DesempenoResumen()
        XCTAssertEqual(DesempenoRules.tuLugarDetalle(sinTiempo), "Cuentan las terminadas con horas planeadas y tiempo registrado.")
        sinTiempo.sinMedir = 1
        XCTAssertEqual(DesempenoRules.tuLugarDetalle(sinTiempo), "1 terminada no cuenta para el lugar: le faltan horas planeadas o tiempo registrado.")
        sinTiempo.sinPlan = 0
        XCTAssertEqual(DesempenoRules.noCuentan(sinTiempo), "1 terminada no cuenta para el lugar: le falta tiempo registrado.")
        XCTAssertEqual(DesempenoRules.lectura(r.conLugar[0].resumen), "5 actividades")
    }

    func testAtencionVaciaNoSePintaYElTono() throws {
        XCTAssertTrue(try JSONDecoder().decode([AtencionSolicitudes].self, from: Data("[]".utf8)).isEmpty)
        let a = try JSONDecoder().decode(AtencionSolicitudes.self, from: Data(#"{"userId": 7, "dentroDeMetaPct": 95, "pendientesFueraDeMeta": 1}"#.utf8))
        XCTAssertEqual(DesempenoRules.tonoAtencion(a), .danger)
    }
}
