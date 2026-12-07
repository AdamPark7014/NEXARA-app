import XCTest
@testable import NexaraApp

// MARK: - Pruebas de las palomitas del chat
//
// Mismo contrato que Android `ChatReciboRulesTest` (07-12-2026): `sent` = una palomita, `delivered` = dos,
// `read` = dos en celeste; sin recibo nunca se inventa un «leído». Escritas sin Mac; las corre el trabajo
// «iOS · pruebas unitarias» del CI.

final class ChatReciboRulesTests: XCTestCase {

    func testEstadoSaleDelStateDeLaApi() {
        XCTAssertEqual(ChatReciboRules.estado(ChatReceiptRow(state: "read")), .leido)
        XCTAssertEqual(ChatReciboRules.estado(ChatReceiptRow(state: " Delivered ")), .entregado)
        XCTAssertEqual(ChatReciboRules.estado(ChatReceiptRow(state: "sent")), .enviado)
    }

    func testSinReciboOEstadoDesconocidoCuentaComoEnviado() {
        XCTAssertEqual(ChatReciboRules.estado(nil), .enviado)
        XCTAssertEqual(ChatReciboRules.estado(ChatReceiptRow(state: "")), .enviado)
        XCTAssertEqual(ChatReciboRules.estado(ChatReceiptRow(state: "visto")), .enviado)
    }

    func testDescripcionParaVoiceOver() {
        XCTAssertEqual(ChatReciboRules.descripcion(nil), "Enviado")
        XCTAssertEqual(ChatReciboRules.descripcion(ChatReceiptRow(state: "read", readCount: 1, recipientCount: 1)), "Leído")
        XCTAssertEqual(
            ChatReciboRules.descripcion(ChatReceiptRow(state: "delivered", readCount: 2, recipientCount: 5)),
            "Entregado, visto por 2 de 5"
        )
        // En un directo o sin nadie que lo haya visto, no se dice «visto por».
        XCTAssertEqual(ChatReciboRules.descripcion(ChatReceiptRow(state: "delivered", readCount: 0, recipientCount: 5)), "Entregado")
        XCTAssertEqual(ChatReciboRules.descripcion(ChatReceiptRow(state: "delivered", readCount: 1, recipientCount: 1)), "Entregado")
    }

    func testElMensajeLeeSuRecibo() {
        let propio = ChatMessageRow(raw: [
            "id": 9, "authorId": 1, "body": "Hola",
            "receipt": ["messageId": 9, "state": "read", "readCount": 3, "recipientCount": 3],
        ])
        XCTAssertEqual(propio.receipt, ChatReceiptRow(state: "read", readCount: 3, recipientCount: 3))
        let ajeno = ChatMessageRow(raw: ["id": 10, "authorId": 2, "body": "Qué tal"])
        XCTAssertNil(ajeno.receipt)
    }
}
