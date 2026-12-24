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

    private func ficha(_ json: String) throws -> DocumentoFila { try JSONDecoder().decode(DocumentoFila.self, from: Data(json.utf8)) }

    func testLosBotonesSalenDeLoQueDiceLaApi() throws {
        let si = try ficha(#"{"id": 1, "estado": "BORRADOR", "acceso": {"editar": true}}"#)
        let no = try ficha(#"{"id": 1, "estado": "BORRADOR", "acceso": {"editar": false}}"#)
        XCTAssertTrue(DocumentosRules.puedeEditar(si))
        XCTAssertFalse(DocumentosRules.puedeEditar(no))
        XCTAssertFalse(DocumentosRules.puedeEditar(try ficha(#"{"id": 1, "estado": "EMITIDO"}"#)))
        XCTAssertTrue(DocumentosRules.pista(no, fecha: "").hasPrefix("Es un borrador de otra persona"))
        XCTAssertTrue(DocumentosRules.pista(si, fecha: "").hasPrefix("Mientras es borrador"))
    }

    func testLeeElCuerpoComoElPdf() {
        let b = DocumentosRules.bloques("## Alcance\nSe revisaron\nlas cámaras.\n\n- Una\n• Dos\nFin")
        XCTAssertEqual(
            b.map { "\($0.tipo.rawValue):\($0.texto)" },
            ["titulo:Alcance", "parrafo:Se revisaron las cámaras.", "vineta:Una", "vineta:Dos", "parrafo:Fin"]
        )
        XCTAssertEqual(DocumentosRules.bloques("-5 grados").map(\.tipo), [.parrafo])
        XCTAssertTrue(DocumentosRules.bloques(nil).isEmpty)
    }

    func testCadaPestanaDiceCuantosHay() {
        let r = ResumenDocumentos(todos: 5, mios: 2, destinos: ["PROYECTO": 3])
        XCTAssertEqual([.todos, .mios, .proyecto, .interno].map { DocumentosRules.conteo($0, r) }, [5, 2, 3, nil])
        XCTAssertNil(DocumentosRules.conteo(.todos, nil))
        XCTAssertEqual(DocumentosRules.encabezado(.todos, r), "5 documentos")
        XCTAssertNil(DocumentosRules.encabezado(.interno, r))
    }

    func testOtroIgualConservaASuLiga() throws {
        let f = try ficha(#"{"id": 5, "tipo": "OFICIO", "titulo": "Oficio", "destino": "OPERATIVO", "clienteFinal": {"id": 3, "nombre": "BUAP"}}"#)
        let d = DocumentosRules.desde(f)
        XCTAssertEqual(d.tipo, "OFICIO")
        XCTAssertEqual(d.clienteFinalId, 3)
        XCTAssertNil(d.proyectoId)
    }
}
