import XCTest
@testable import NexaraApp

// MARK: - Sala del cliente en el chat (16-12-2026)
//
// Mismo contrato que la web (`lib/sala-cliente.spec.ts`) y Android (`ChatSalaTest`): la sala se reconoce por su
// slug, abre en «Cliente directo», cada carril tiene su color y «Todo» deja todos los mensajes que la persona ve.

final class ChatSalaRulesTests: XCTestCase {

    private func carril(_ id: Int64, _ clave: String) -> ChatCarril {
        ChatCarril(id: id, clave: clave, nombre: clave, externa: clave == "cliente" || clave.hasPrefix("sucursal:"))
    }

    func testReconoceLaSalaPorSuSlug() {
        XCTAssertTrue(ChatSalaRules.esSala("servicio-7"))
        XCTAssertTrue(ChatSalaRules.esSala("proyecto-4"))
        XCTAssertFalse(ChatSalaRules.esSala("servicio-"))
        XCTAssertFalse(ChatSalaRules.esSala("servicio-abc"))
        XCTAssertFalse(ChatSalaRules.esSala("general"))
        XCTAssertFalse(ChatSalaRules.esSala(nil))
    }

    func testAbreEnClienteDirecto() {
        XCTAssertEqual(ChatSalaRules.carrilInicial([carril(5, "campo"), carril(4, "cliente")]), 4)
        XCTAssertEqual(ChatSalaRules.carrilInicial([carril(5, "campo")]), 5)
        XCTAssertNil(ChatSalaRules.carrilInicial([]))
        XCTAssertTrue(carril(9, "sucursal:19").esSucursal)
    }

    func testLeeCarrilesDeLaApi() {
        let c = ChatCarril(raw: ["id": 6, "clave": "sucursal:20", "nombre": "Sucursal 102 · Cholula", "externa": true])
        XCTAssertEqual(c.id, 6)
        XCTAssertTrue(c.externa)
        XCTAssertTrue(c.esSucursal)
    }

    func testFiltraPorCarrilYConTodoDejaTodo() {
        let a = ChatMessageRow(raw: ["id": 1, "body": "a", "audienciaId": 4])
        let b = ChatMessageRow(raw: ["id": 2, "body": "b", "audienciaId": 5])
        let c = ChatMessageRow(raw: ["id": 3, "body": "c"])
        XCTAssertEqual(ChatSalaRules.filtrar([a, b, c], carril: 4).map(\.id), [1])
        XCTAssertEqual(ChatSalaRules.filtrar([a, b, c], carril: nil).count, 3)
        XCTAssertNil(c.audienciaId)
    }

    func testElAvisoDelGuardiaDiceQueYDonde() {
        let p = ChatGuardiaPendiente(
            texto: "Sale en $2,450",
            parentId: nil,
            carril: carril(4, "cliente"),
            motivos: [ChatMotivoGuardia(raw: ["texto": "Lleva un monto.", "fragmento": "$2,450"])]
        )
        XCTAssertEqual(p.mensaje, "Lleva un monto. («$2,450») ¿Lo mandas así a «cliente»?")
    }

    func testElCuerpoSoloLlevaCarrilYConfirmacionCuandoHacenFalta() throws {
        let sin = try JSONSerialization.jsonObject(with: JSONEncoder().encode(
            ChatMensajeCuerpo(body: "hola", parentId: nil, attachmentUrl: nil, attachmentName: nil, duracionMs: nil)
        )) as? [String: Any]
        XCTAssertNil(sin?["audienciaId"])
        XCTAssertNil(sin?["confirmarGuardia"])
        let con = try JSONSerialization.jsonObject(with: JSONEncoder().encode(
            ChatMensajeCuerpo(body: "hola", parentId: nil, attachmentUrl: nil, attachmentName: nil, duracionMs: nil, audienciaId: 4, confirmarGuardia: true)
        )) as? [String: Any]
        XCTAssertEqual(con?["audienciaId"] as? Int, 4)
        XCTAssertEqual(con?["confirmarGuardia"] as? Bool, true)
    }
}
