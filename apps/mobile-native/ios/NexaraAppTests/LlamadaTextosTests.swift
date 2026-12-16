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
}
