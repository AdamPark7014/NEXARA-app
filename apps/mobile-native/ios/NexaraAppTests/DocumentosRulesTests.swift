import XCTest
@testable import NexaraApp

/// Documentos (12.3; web `lib/documentos-api.ts`).
final class DocumentosRulesTests: XCTestCase {
    func testLoQueFaltaParaGuardar() {
        var d = DocumentoDatos()
        XCTAssertEqual(DocumentosRules.falta(d), "Escribe el asunto")
        d.titulo = "Entrega de equipo"
        d.destino = "PROYECTO"
        XCTAssertEqual(DocumentosRules.falta(d), "Elige el proyecto")
        d.proyectoId = 7
        XCTAssertEqual(DocumentosRules.falta(d), "Escribe el contenido")
        d.cuerpo = "Se entregan las 8 cámaras instaladas."
        XCTAssertNil(DocumentosRules.falta(d))
    }

    func testSoloViajaLaLigaDeSuDestino() {
        var d = DocumentoDatos()
        d.destino = "INTERNO"
        d.proyectoId = 7
        d.clienteFinalId = 3
        let x = DocumentosRules.limpio(d)
        XCTAssertNil(x.proyectoId)
        XCTAssertNil(x.clienteFinalId)
    }

    func testDecodificaLaFilaYSuLiga() throws {
        let json = #"""
        {"id": 5, "folio": "DOC-0001", "tipo": "OFICIO", "titulo": "Oficio", "estado": "EMITIDO", "destino": "PROYECTO",
         "proyecto": {"id": 7, "title": "Renovación CCTV"}, "autor": {"id": 1, "nombre": "Mariana López Herrera"}}
        """#
        let f = try JSONDecoder().decode(DocumentoFila.self, from: Data(json.utf8))
        XCTAssertTrue(f.emitido)
        XCTAssertEqual(DocumentosRules.liga(f), "Renovación CCTV")
        XCTAssertEqual(f.autor, "Mariana López Herrera")
        XCTAssertEqual(DocumentosRules.nombreTipo("INFORME"), "Informe técnico")
    }
}
