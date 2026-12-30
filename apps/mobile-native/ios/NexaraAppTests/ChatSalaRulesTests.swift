import XCTest
@testable import NexaraApp

// MARK: - Sala del cliente en el chat (16-12-2026)
//
// Mismo contrato que la web (`lib/sala-cliente.spec.ts`) y Android (`ChatSalaTest`): la sala se reconoce por su
// slug, abre en «Todo» sin destino por omisión, cada carril tiene su color y «Todo» deja todos los mensajes que la persona ve.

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

    // MARK: Pasar a otro carril

    func testSoloElMensajePrincipalYConOtroCarrilADondeIr() {
        let carriles = [carril(4, "cliente"), carril(5, "campo")]
        let raiz = ChatMessageRow(raw: ["id": 50, "body": "ya quedo", "audienciaId": 5])
        let respuesta = ChatMessageRow(raw: ["id": 51, "body": "va", "audienciaId": 5, "parentId": 50])
        XCTAssertTrue(ChatPaseRules.sePuede(raiz, carriles))
        XCTAssertFalse(ChatPaseRules.sePuede(raiz, [carril(5, "campo")]))
        XCTAssertFalse(ChatPaseRules.sePuede(respuesta, carriles))
        XCTAssertEqual(ChatPaseRules.destinos(raiz, carriles).map(\.id), [4])
    }

    func testAlClienteNoSaleVacioYElGuardiaCambiaElBoton() {
        let copia = ChatPropuestaPase(raw: ["modo": "copia", "via": "interno", "original": "ya quedo"])
        XCTAssertFalse(ChatPaseRules.puedePasar(nil, texto: "hola", conAdjunto: false))
        XCTAssertFalse(ChatPaseRules.puedePasar(copia, texto: "  ", conAdjunto: false))
        XCTAssertTrue(ChatPaseRules.puedePasar(copia, texto: "", conAdjunto: true))
        XCTAssertEqual(ChatPaseRules.accion(copia, hayMotivos: false), "Enviar")
        XCTAssertEqual(ChatPaseRules.accion(copia, hayMotivos: true), "Enviar así")
        XCTAssertEqual(ChatPaseRules.accion(ChatPropuestaPase(raw: ["modo": "mueve"]), hayMotivos: false), "Mover")
    }

    func testEnTodoNoHayDestinoPorOmision() {
        let todos = [carril(4, "cliente"), carril(9, "sucursal:19"), carril(5, "campo")]
        XCTAssertNil(ChatSalaRules.carrilDeEnvio(todos, activo: nil, elegido: nil))
        XCTAssertNil(ChatSalaRules.carrilDeEnvio(todos.reversed(), activo: nil, elegido: nil))
        XCTAssertNil(ChatSalaRules.carrilDeEnvio(todos, activo: 99, elegido: nil))
        XCTAssertNil(ChatSalaRules.carrilDeEnvio([], activo: nil, elegido: nil))
        XCTAssertEqual(ChatSalaRules.carrilDeEnvio(todos, activo: nil, elegido: 5)?.id, 5)
        XCTAssertEqual(ChatSalaRules.carrilDeEnvio(todos, activo: 4, elegido: nil)?.id, 4)
        XCTAssertEqual(ChatSalaRules.carrilDeEnvio(todos, activo: 5, elegido: 4)?.id, 5)
        XCTAssertEqual(ChatSalaRules.carrilDeEnvio([carril(5, "campo")], activo: nil, elegido: nil)?.id, 5)
    }

    func testAlClienteSeEligeEnCadaMensajeYAlEquipoSeQueda() {
        XCTAssertNil(ChatSalaRules.elegidoTrasEnviar(carril(4, "cliente")))
        XCTAssertNil(ChatSalaRules.elegidoTrasEnviar(carril(9, "sucursal:19")))
        XCTAssertEqual(ChatSalaRules.elegidoTrasEnviar(carril(5, "campo")), 5)
        XCTAssertEqual(ChatSalaRules.destinoDelBoton(carril(9, "sucursal:19")), "Al cliente")
        XCTAssertEqual(ChatSalaRules.destinoDelBoton(carril(5, "campo")), "Al equipo")
    }

    func testAbreEnTodoOEnSuUnicoCarril() {
        XCTAssertNil(ChatSalaRules.carrilInicial([carril(5, "campo"), carril(4, "cliente")]))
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
