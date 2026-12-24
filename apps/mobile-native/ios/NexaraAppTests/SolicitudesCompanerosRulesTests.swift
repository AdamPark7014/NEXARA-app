import XCTest
@testable import NexaraApp

/// Los mismos casos que `SolicitudesCompanerosRulesTest.kt`.
final class SolicitudesCompanerosRulesTests: XCTestCase {
    private func s(_ estado: String) -> SolicitudCompanero { SolicitudCompanero(id: 1, status: estado) }

    func testElResumenDiceLoQueMeTocaYLoQueEspero() {
        XCTAssertEqual(
            SolicitudesCompanerosRules.resumen(recibidas: [s("PENDING"), s("ACCEPTED")], enviadas: [s("PENDING"), s("PENDING")]),
            "1 por contestar · 2 enviadas esperando"
        )
        XCTAssertEqual(SolicitudesCompanerosRules.resumen(recibidas: [], enviadas: [s("PENDING")]), "1 enviada esperando")
        XCTAssertEqual(SolicitudesCompanerosRules.resumen(recibidas: [s("REJECTED")], enviadas: [s("ACCEPTED")]), "Todas contestadas")
    }

    func testUnaPendienteSoloLlamaLaAtencionSiMeToca() {
        XCTAssertEqual(SolicitudesCompanerosRules.tono(s("PENDING"), recibida: true), .warning)
        XCTAssertEqual(SolicitudesCompanerosRules.tono(s("PENDING"), recibida: false), .neutral)
        XCTAssertEqual(SolicitudesCompanerosRules.estado(s("REJECTED")), "Rechazada")
    }

    func testQueFaltaParaPedirYParaRechazar() {
        let ana = CompaneroDeSolicitud(id: 2, nombre: "Ana Ruíz", puesto: "Técnica")
        XCTAssertEqual(SolicitudesCompanerosRules.faltaPedir(para: nil, titulo: "Apoyo"), "Elige a quién se la pides")
        XCTAssertEqual(SolicitudesCompanerosRules.faltaPedir(para: ana, titulo: " a "), "Escribe qué le pides")
        XCTAssertNil(SolicitudesCompanerosRules.faltaPedir(para: ana, titulo: "Apoyo"))
        XCTAssertEqual(SolicitudesCompanerosRules.faltaRechazar("no"), "Escribe por qué no puedes")
        XCTAssertNil(SolicitudesCompanerosRules.faltaRechazar("Estoy en sitio"))
    }

    func testSeBuscaPorNombreOPuestoSinAcentos() {
        let lista = [CompaneroDeSolicitud(id: 2, nombre: "Ana Ruíz", puesto: "Técnica"), CompaneroDeSolicitud(id: 3, nombre: "Beto Luna", puesto: nil)]
        XCTAssertEqual(SolicitudesCompanerosRules.buscar(lista, "ruiz").map(\.id), [2])
        XCTAssertEqual(SolicitudesCompanerosRules.buscar(lista, "TECNICA").map(\.id), [2])
        XCTAssertEqual(SolicitudesCompanerosRules.buscar(lista, " ").count, 2)
    }
}
