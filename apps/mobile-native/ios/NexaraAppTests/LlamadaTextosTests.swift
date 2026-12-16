import XCTest
@testable import NexaraApp

// MARK: - Llamadas (16-12-2026)
//
// Mismos textos y reglas que la web (`lib/llamadas-api.ts`) y Android (`LlamadaTextosTest`).

final class LlamadaTextosTests: XCTestCase {

    private func llamada(origen: String, cliente: String? = nil, participantes: [LlamadaParticipanteDto] = []) -> LlamadaDto {
        LlamadaDto(id: 1, origen: origen, carril: nil, estado: "EN_CURSO", video: false, motivo: nil, ticketFolio: nil,
                   cliente: cliente, meetingId: nil, contestadaAt: nil, yo: nil, participantes: participantes, pase: nil)
    }

    private func persona(_ userId: Int64, _ nombre: String, _ estado: String) -> LlamadaParticipanteDto {
        LlamadaParticipanteDto(id: userId, userId: userId, nombre: nombre, puesto: nil, foto: nil, rol: "PERSONAL", estado: estado)
    }

    func testTipoDeLlamada() {
        XCTAssertEqual(LlamadaTextos.tipo(origen: "CLIENTE", carril: "SOPORTE", video: false), "Cliente · Soporte")
        XCTAssertEqual(LlamadaTextos.tipo(origen: "REUNION", carril: nil, video: true), "Videollamada de reunión")
        XCTAssertEqual(LlamadaTextos.tipo(origen: "INTERNA", carril: nil, video: true), "Videollamada")
        XCTAssertEqual(LlamadaTextos.tipo(origen: nil, carril: nil, video: false), "Llamada")
    }

    func testTituloNombraALosDemas() {
        let l = llamada(origen: "INTERNA", participantes: [
            persona(1, "Christian Del Pozo", "DENTRO"),
            persona(8, "David Morales", "DENTRO"),
            persona(6, "Daniela Galindo", "SONANDO"),
            persona(5, "Mónica García", "SALIO"),
        ])
        XCTAssertEqual(LlamadaTextos.titulo(l, yoId: 1), "David, Daniela")
        XCTAssertEqual(LlamadaTextos.titulo(llamada(origen: "CLIENTE", cliente: "ACME"), yoId: 1), "ACME")
        XCTAssertEqual(LlamadaTextos.titulo(llamada(origen: "INTERNA"), yoId: 1), "Llamada")
    }

    func testCronometroEIniciales() {
        XCTAssertEqual(LlamadaTextos.cronometro(-5), "00:00")
        XCTAssertEqual(LlamadaTextos.cronometro(134), "02:14")
        XCTAssertEqual(LlamadaTextos.cronometro(3605), "1:00:05")
        XCTAssertEqual(LlamadaTextos.iniciales("Carolina Juárez Álvarez"), "CJ")
        XCTAssertEqual(LlamadaTextos.iniciales("  "), "·")
    }

    func testFechaIso() {
        XCTAssertEqual(LlamadaTextos.fecha("2026-12-16T08:00:00.000Z")?.timeIntervalSince1970, 1_797_408_000)
        XCTAssertEqual(LlamadaTextos.fecha("2026-12-16T08:00:00Z")?.timeIntervalSince1970, 1_797_408_000)
        XCTAssertNil(LlamadaTextos.fecha("ayer"))
        XCTAssertNil(LlamadaTextos.fecha(nil))
    }

    func testAQuienLeSuena() {
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "DIRECT", peerId: 8, miembros: nil, yoId: 1, supervisada: false), [8])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "DIRECT", peerId: 8, miembros: nil, yoId: 1, supervisada: true), [])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "PRIVATE", peerId: nil, miembros: [1, 5, 6, 5], yoId: 1, supervisada: false), [5, 6])
        XCTAssertEqual(LlamadaTextos.destinatarios(kind: "PUBLIC", peerId: nil, miembros: Array(1...20), yoId: 1, supervisada: false), [])
    }

    func testErroresEnPalabras() {
        XCTAssertEqual(LlamadaTextos.error(ApiError.http(503, nil)), "El servidor de video aún no está listo.")
        XCTAssertEqual(LlamadaTextos.error(URLError(.notConnectedToInternet)), "Sin señal. Intenta de nuevo.")
    }

    // MARK: Mosaico y equipo (pulido visual del 16-12-2026, igual que la web)

    func testFilasDelMosaicoDePie() {
        XCTAssertEqual(LlamadaTextos.filasMosaico(0, acostado: false), [])
        XCTAssertEqual(LlamadaTextos.filasMosaico(1, acostado: false), [1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(2, acostado: false), [1, 1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(3, acostado: false), [2, 1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(4, acostado: false), [2, 2])
        XCTAssertEqual(LlamadaTextos.filasMosaico(6, acostado: false), [2, 2, 2])
        XCTAssertEqual(LlamadaTextos.filasMosaico(7, acostado: false), [3, 3, 1])
        XCTAssertEqual(LlamadaTextos.filasMosaico(12, acostado: false), [3, 3, 3])
    }

    func testFilasDelMosaicoAcostado() {
        XCTAssertEqual(LlamadaTextos.filasMosaico(2, acostado: true), [2])
        XCTAssertEqual(LlamadaTextos.filasMosaico(3, acostado: true), [3])
        XCTAssertEqual(LlamadaTextos.filasMosaico(4, acostado: true), [4])
        XCTAssertEqual(LlamadaTextos.filasMosaico(5, acostado: true), [3, 2])
    }

    private func colega(_ id: Int64, _ nombre: String, puesto: String? = nil, area: String? = nil, areaNombre: String? = nil, ocupado: Bool? = false) -> LlamadaColegaDto {
        LlamadaColegaDto(id: id, nombre: nombre, avatarUrl: nil, puesto: puesto, area: area, areaNombre: areaNombre, enLlamada: ocupado)
    }

    func testGruposDelEquipoPorArea() {
        let equipo = [
            colega(26, "Luis Aguilar", puesto: "Supervisor General"),
            colega(25, "Christian Del Pozo", area: "DIRECCION", areaNombre: "Dirección"),
            colega(23, "Daniela Galindo", area: "COMERCIAL", areaNombre: "Clientes y cotizaciones"),
            colega(21, "Alejandro González", area: "SOPORTE", areaNombre: "Soporte"),
            colega(12, "Carolina Juárez", area: "SOPORTE", areaNombre: "Soporte"),
        ]
        let grupos = LlamadaTextos.gruposColegas(equipo, buscar: "", excluir: [12])
        XCTAssertEqual(grupos.map { $0.titulo }, ["Soporte", "Clientes y cotizaciones", "Dirección", "Todo el equipo"])
        XCTAssertEqual(grupos[0].gente.compactMap { $0.id }, [21], "quien ya está en la llamada no sale")
        // La búsqueda ignora acentos y también mira el área.
        XCTAssertEqual(LlamadaTextos.gruposColegas(equipo, buscar: "gonzalez", excluir: []).first?.gente.first?.id, 21)
        XCTAssertEqual(LlamadaTextos.gruposColegas(equipo, buscar: "direccion", excluir: []).map { $0.titulo }, ["Dirección"])
        XCTAssertTrue(LlamadaTextos.gruposColegas(equipo, buscar: "nadie así", excluir: []).isEmpty)
    }

    func testDetalleDelColegaYCuantos() {
        XCTAssertEqual(LlamadaTextos.detalleColega(colega(1, "A", puesto: "Ingeniero de Campo")), "Ingeniero de Campo · libre")
        XCTAssertEqual(LlamadaTextos.detalleColega(colega(1, "A", ocupado: true)), "en otra llamada")
        XCTAssertEqual(LlamadaTextos.detalleColega(colega(1, "A", puesto: "Técnico", ocupado: nil)), "Técnico", "API anterior: no se sabe si está libre")
        XCTAssertEqual(LlamadaTextos.cuantosEnLlamada(1), "Solo tú por ahora")
        XCTAssertEqual(LlamadaTextos.cuantosEnLlamada(3), "3 en la llamada")
    }
}
