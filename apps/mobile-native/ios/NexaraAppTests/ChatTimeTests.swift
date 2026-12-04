import XCTest
@testable import NexaraApp

// MARK: - Pruebas de las horas del chat y del subtítulo de un canal
//
// Mismo contrato que SISTEMA-APPS (capataz 03-12-2026): 24 h («16:42»), «ayer», «2 dic» en la lista de
// conversaciones, «Hoy» / «Ayer» / «mié 2 dic» en los divisores de la conversación, y un mensaje directo
// nunca dice «Mensaje directo · Mensaje directo». Todo en la zona de México (UTC-6, sin horario de verano),
// así que no depende del simulador. Escritas sin Mac (03-12-2026); las corre el trabajo
// «iOS · pruebas unitarias» del CI.

final class ChatTimeTests: XCTestCase {

    /// Jueves 3 dic 2026, 17:00 en México.
    private let ahora = ISO8601DateFormatter().date(from: "2026-12-03T23:00:00Z")!

    // MARK: Lista de conversaciones

    func testHoySeEscribeEn24Horas() {
        XCTAssertEqual(ChatTime.channelTime("2026-12-03T22:42:00Z", now: ahora), "16:42")
        // 14:05 UTC es la mañana en México: «08:05», con cero a la izquierda y sin «a. m.».
        XCTAssertEqual(ChatTime.channelTime("2026-12-03T14:05:00Z", now: ahora), "08:05")
    }

    func testAyerYDiasAnteriores() {
        XCTAssertEqual(ChatTime.channelTime("2026-12-02T20:00:00Z", now: ahora), "ayer")
        XCTAssertEqual(ChatTime.channelTime("2026-11-20T15:00:00Z", now: ahora), "20 nov")
        XCTAssertEqual(ChatTime.channelTime("2025-04-12T18:00:00Z", now: ahora), "12 abr 2025")
    }

    func testNuncaSeEnseñaElTextoCrudoDelApi() {
        XCTAssertEqual(ChatTime.channelTime("no es fecha", now: ahora), "")
        XCTAssertEqual(ChatTime.messageTime("no es fecha"), "")
        XCTAssertEqual(ChatTime.dayLabel("no es fecha", now: ahora), "Sin fecha")
    }

    // MARK: Burbujas y divisores

    func testHoraDeUnMensajeEn24Horas() {
        XCTAssertEqual(ChatTime.messageTime("2026-12-03T22:05:00Z"), "16:05")
        XCTAssertEqual(ChatTime.messageTime("2026-12-03T14:30:00Z"), "08:30")
    }

    func testDivisoresDeFecha() {
        XCTAssertEqual(ChatTime.dayLabel("2026-12-03T15:00:00Z", now: ahora), "Hoy")
        XCTAssertEqual(ChatTime.dayLabel("2026-12-02T15:00:00Z", now: ahora), "Ayer")
        XCTAssertEqual(ChatTime.dayLabel("2026-12-01T15:00:00Z", now: ahora), "mar 1 dic")
        XCTAssertEqual(ChatTime.dayLabel("2026-11-25T15:00:00Z", now: ahora), "mié 25 nov")
    }

    func testReaccionesDicenDiasCompletos() {
        XCTAssertEqual(ChatTime.relativeReaction("2026-12-03T22:59:30Z", now: ahora), "ahora")
        XCTAssertEqual(ChatTime.relativeReaction("2026-12-03T22:55:00Z", now: ahora), "hace 5 min")
        XCTAssertEqual(ChatTime.relativeReaction("2026-12-03T20:00:00Z", now: ahora), "hace 3 h")
        XCTAssertEqual(ChatTime.relativeReaction("2026-12-02T20:00:00Z", now: ahora), "hace 1 día")
        XCTAssertEqual(ChatTime.relativeReaction("2026-11-30T23:00:00Z", now: ahora), "hace 3 días")
        XCTAssertEqual(ChatTime.relativeReaction("2026-11-20T23:00:00Z", now: ahora), "20 nov")
    }

    // MARK: Subtítulo de un canal

    private func canal(kind: String, topic: String) -> ChatChannelRow {
        ChatChannelRow(raw: ["id": 1, "kind": kind, "name": "Diego Ramírez Soto", "topic": topic])
    }

    func testMensajeDirectoNoSeRepite() {
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "DIRECT", topic: "Mensaje directo")), "Mensaje directo")
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "DIRECT", topic: "")), "Mensaje directo")
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "DIRECT", topic: " mensaje DIRECTO ")), "Mensaje directo")
    }

    func testMensajeDirectoUsaElPuestoDeLaPersona() {
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "DIRECT", topic: "Ingeniero de Campo")), "Ingeniero de Campo")
    }

    func testCanalUsaSuTemaOSuTipo() {
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "PUBLIC", topic: "Coordinación del trabajo en campo")),
                       "Coordinación del trabajo en campo")
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "PUBLIC", topic: "")), "Canal público")
        XCTAssertEqual(ChatChannelKind.subtitle(canal(kind: "PRIVATE", topic: "")), "Canal privado")
    }

    func testTipoDeMencionEnEspanol() {
        XCTAssertEqual(ChatLigas.etiquetaDeKind("USER"), "Persona")
        XCTAssertEqual(ChatLigas.etiquetaDeKind("ACTIVITY"), "Actividad")
        XCTAssertEqual(ChatLigas.etiquetaDeKind("desconocido"), "")
    }
}
