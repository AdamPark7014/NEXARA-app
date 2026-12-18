import XCTest
@testable import NexaraApp

/// Foto e ícono del canal (18-12-2026): el evento trae solo lo que cambió y no debe borrar lo demás.
final class ChatIconoCanalTests: XCTestCase {
    private func canal() -> ChatChannelRow {
        ChatChannelRow(raw: [
            "id": 5, "name": "Gastos", "kind": "PUBLIC", "topic": "Caja chica",
            "fotoUrl": "/uploads/chat/a.jpg", "icono": "💰", "iconoColor": "verde",
        ])
    }

    func testElEventoSeMezclaSinBorrarLoDemas() {
        let soloFoto = ChatIconoCanal.mezclar(canal(), ["id": 5, "fotoUrl": NSNull()])
        XCTAssertEqual(soloFoto.fotoUrl, "")
        XCTAssertEqual(soloFoto.topic, "Caja chica")
        XCTAssertEqual(soloFoto.icono, "💰")
        let soloTema = ChatIconoCanal.mezclar(canal(), ["id": 5, "topic": "Nuevo"])
        XCTAssertEqual(soloTema.topic, "Nuevo")
        XCTAssertEqual(soloTema.fotoUrl, "/uploads/chat/a.jpg")
    }

    func testColoresYQuienLlevaFoto() {
        XCTAssertNotNil(ChatIconoCanal.color("verde"))
        XCTAssertNil(ChatIconoCanal.color("fucsia"))
        XCTAssertTrue(ChatIconoCanal.llevaFoto(kind: "PUBLIC"))
        XCTAssertFalse(ChatIconoCanal.llevaFoto(kind: "DIRECT"))
    }
}
