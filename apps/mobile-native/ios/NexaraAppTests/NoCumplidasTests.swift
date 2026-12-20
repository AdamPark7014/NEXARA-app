import XCTest
@testable import NexaraApp

// «No cumplidas por reprogramar» (plan a 10, ola 2, 20-12-2026): el JSON de `GET activities/no-cumplidas/por-reprogramar`
// y de `POST activities/no-cumplidas/reprogramar-lote` se lee con los DTO de la app, y las reglas de `NoCumplidasRules`
// (textos, motivo mínimo, aviso del resultado, cuáles quedan elegidas). Espejo de `NoCumplidasRulesTest.kt`.

final class NoCumplidasTests: XCTestCase {

    private let jsonLista = """
    { "dias": 14, "total": 3, "items": [
      { "id": 7, "titulo": "  Revisar NVR IPADE ", "fecha": "2026-12-19T16:30:00.000Z",
        "responsable": { "id": 3, "nombre": "Oscar Muñoz", "avatarUrl": null },
        "causa": "SIN_MATERIAL", "causaEtiqueta": "Sin material", "registradoAt": "2026-12-19T23:00:00.000Z",
        "fechaSugerida": "2026-12-21T16:30:00.000Z" },
      { "titulo": "Sin id" },
      { "id": 9, "titulo": "", "fecha": null, "responsable": null, "fechaSugerida": "2026-12-21T15:00:00Z" }
    ] }
    """

    private func items() throws -> [NoCumplidasRules.Item] {
        let r = try JSONDecoder().decode(NoCumplidasRespuesta.self, from: Data(jsonLista.utf8))
        return NoCumplidasRules.items(r.items)
    }

    func testLaListaDescartaLoQueNoTraeIdYPoneTituloDeRespaldo() throws {
        let lista = try items()
        XCTAssertEqual(lista.map(\.id), [7, 9])
        XCTAssertEqual(lista[0].titulo, "Revisar NVR IPADE")
        XCTAssertEqual(lista[1].titulo, "Actividad 9")
    }

    func testFechasEnLaHoraDeLaEmpresa() throws {
        let lista = try items()
        XCTAssertTrue(lista[0].era.contains("19"), lista[0].era)
        XCTAssertTrue(lista[0].era.contains("10:30"), lista[0].era)
        XCTAssertTrue(lista[0].pasaA.contains("21"), lista[0].pasaA)
        XCTAssertEqual(lista[1].era, "sin fecha")
        XCTAssertTrue(lista[1].pasaA.contains("9:00"), lista[1].pasaA)
        XCTAssertEqual(NoCumplidasRules.cuando("no-es-fecha"), "sin fecha")
    }

    func testLineaJuntaPersonaYCausa() throws {
        let lista = try items()
        XCTAssertEqual(NoCumplidasRules.linea(lista[0]), "Oscar Muñoz · Sin material")
        XCTAssertEqual(NoCumplidasRules.linea(lista[1]), "")
    }

    func testMotivoPideDiezLetras() {
        XCTAssertFalse(NoCumplidasRules.motivoValido(nil))
        XCTAssertFalse(NoCumplidasRules.motivoValido("   corto   "))
        XCTAssertTrue(NoCumplidasRules.motivoValido("se cruzó con IPADE"))
    }

    func testTextos() {
        XCTAssertEqual(NoCumplidasRules.textoBoton(0), "Reprogramar")
        XCTAssertEqual(NoCumplidasRules.textoBoton(3), "Reprogramar (3)")
        XCTAssertEqual(NoCumplidasRules.tituloHoja(1), "Reprogramar 1 actividad")
        XCTAssertEqual(NoCumplidasRules.tituloHoja(2), "Reprogramar 2 actividades")
        XCTAssertEqual(NoCumplidasRules.textoTodas(elegidas: 2, total: 2), "Quitar todas")
        XCTAssertEqual(NoCumplidasRules.textoTodas(elegidas: 1, total: 2), "Elegir todas")
        XCTAssertEqual(NoCumplidasRules.textoTodas(elegidas: 0, total: 0), "Elegir todas")
    }

    func testResultadoDelLote() throws {
        let lista = try items()
        let json = """
        { "reprogramadas": 1, "fallidas": 1, "resultados": [
          { "id": 7, "ok": true, "fecha": "2026-12-21T16:30:00.000Z" },
          { "id": 9, "ok": false, "error": "Ya no está No cumplida" } ] }
        """
        let r = try JSONDecoder().decode(ReprogramarLoteRespuesta.self, from: Data(json.utf8))
        XCTAssertEqual(
            NoCumplidasRules.mensajeResultado(r, items: lista),
            "Se reprogramó 1 actividad. No se pudieron 1: Actividad 9 (Ya no está No cumplida)"
        )
        XCTAssertEqual(NoCumplidasRules.fallidas(r), [9])

        let todo = ReprogramarLoteRespuesta(resultados: [ResultadoNoCumplida(id: 7, ok: true), ResultadoNoCumplida(id: 9, ok: true)])
        XCTAssertEqual(NoCumplidasRules.mensajeResultado(todo, items: lista), "Se reprogramaron 2 actividades.")
        XCTAssertEqual(NoCumplidasRules.fallidas(todo), [])
    }
}
