import XCTest
import UserNotifications
@testable import NexaraApp

// MARK: - Acciones del aviso de chat (tanda 2 de «funciones que faltan», 20-12-2026)
//
// El API manda `aps.category = "CHAT_MESSAGE"` en los avisos de chat; la app registra esa categoría con «Responder» (texto)
// y «Abrir». Son reglas puras: qué categoría y acciones, qué texto se envía y a qué canal, y qué se avisa si no salió.
// Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class PushCategoriasTests: XCTestCase {

    // MARK: La categoría

    func testLaCategoriaEsLaMismaQueMandaElApi() {
        // `CATEGORIA_APNS_CHAT` de `push-dispatch.service.ts`.
        XCTAssertEqual(PushChatRules.categoria, "CHAT_MESSAGE")
        // La de antes sigue registrada con otro id: no se pisan.
        XCTAssertEqual(PushChatRules.categoriaAnterior, "chat")
        XCTAssertNotEqual(PushChatRules.categoria, PushChatRules.categoriaAnterior)
    }

    func testLaCategoriaTraeResponderYAbrirEnEseOrden() {
        let categoria = PushChatRules.categoriaChat()
        XCTAssertEqual(categoria.identifier, "CHAT_MESSAGE")
        XCTAssertEqual(categoria.actions.map { $0.identifier }, [PushChatRules.accionResponder, PushChatRules.accionAbrir])
        XCTAssertEqual(categoria.actions.map { $0.title }, ["Responder", "Abrir"])
    }

    func testResponderPideTextoYElTelefonoDesbloqueadoSinAbrirLaApp() {
        let acciones = PushChatRules.categoriaChat().actions
        let responder = acciones.first { $0.identifier == PushChatRules.accionResponder }
        XCTAssertTrue(responder is UNTextInputNotificationAction)
        XCTAssertTrue(responder?.options.contains(.authenticationRequired) == true)
        XCTAssertFalse(responder?.options.contains(.foreground) == true, "responder no abre la app")
    }

    func testAbrirSiAbreLaApp() {
        let abrir = PushChatRules.categoriaChat().actions.first { $0.identifier == PushChatRules.accionAbrir }
        XCTAssertTrue(abrir?.options.contains(.foreground) == true)
        XCTAssertFalse(abrir is UNTextInputNotificationAction)
    }

    func testLasAccionesSeDistinguenEntreSi() {
        XCTAssertTrue(PushChatRules.esResponder(PushChatRules.accionResponder))
        XCTAssertFalse(PushChatRules.esResponder(PushChatRules.accionAbrir))
        XCTAssertTrue(PushChatRules.esAbrir(PushChatRules.accionAbrir))
        XCTAssertFalse(PushChatRules.esAbrir(UNNotificationDefaultActionIdentifier))
    }

    // MARK: Qué se envía

    func testLaRespuestaSeLimpiaYLlevaSuCanal() {
        let respuesta = PushChatRules.respuesta(texto: "  Ya voy para allá \n", canal: 42)
        XCTAssertEqual(respuesta, PushChatRules.Respuesta(canal: 42, texto: "Ya voy para allá"))
    }

    func testSinTextoNoHayQueEnviar() {
        XCTAssertNil(PushChatRules.respuesta(texto: nil, canal: 42))
        XCTAssertNil(PushChatRules.respuesta(texto: "", canal: 42))
        XCTAssertNil(PushChatRules.respuesta(texto: "   \n  ", canal: 42))
    }

    func testSinCanalValidoNoSeAdivinaAQuienEscribirle() {
        XCTAssertNil(PushChatRules.respuesta(texto: "Hola", canal: nil))
        XCTAssertNil(PushChatRules.respuesta(texto: "Hola", canal: 0))
        XCTAssertNil(PushChatRules.respuesta(texto: "Hola", canal: -3))
    }

    func testUnTextoLargoSeRecortaAlMaximoDelApi() {
        let largo = String(repeating: "a", count: PushChatRules.largoMaximo + 500)
        let texto = PushChatRules.textoLimpio(largo)
        XCTAssertEqual(texto?.count, PushChatRules.largoMaximo)
        XCTAssertEqual(PushChatRules.largoMaximo, 8000, "igual que «Mensaje demasiado largo» del API")
    }

    // MARK: Si no salió

    func testElAvisoDeFalloDiceQueSeEscribioYAbreEseChat() {
        let aviso = PushChatRules.avisoDeFallo(PushChatRules.Respuesta(canal: 42, texto: "Ya voy para allá"))
        XCTAssertEqual(aviso.titulo, "No se envió tu respuesta")
        XCTAssertTrue(aviso.cuerpo.contains("Ya voy para allá"))
        // Las mismas llaves que un aviso de chat: `PushManager` abre el canal por `thread_id`.
        XCTAssertEqual(aviso.userInfo["kind"], "chat")
        XCTAssertEqual(aviso.userInfo["thread_id"], "42")
    }

    func testSinCanalConocidoElAvisoLlevaLasLlavesDelAvisoOriginal() {
        let aviso = PushChatRules.avisoDeFallo(texto: "Listo, ya salgo", userInfo: ["url": "/erp/chat/9", "message_id": "77"])
        XCTAssertTrue(aviso.cuerpo.contains("Listo, ya salgo"))
        XCTAssertEqual(aviso.userInfo["url"], "/erp/chat/9")
        XCTAssertEqual(aviso.userInfo["message_id"], "77")
        // Aunque el original no lo trajera, es un aviso de chat: así `PushManager` lo trata como tal al tocarlo.
        XCTAssertEqual(aviso.userInfo["kind"], "chat")
    }

    func testElAvisoDeFalloRecortaUnTextoLargo() {
        let largo = String(repeating: "x", count: 300)
        let aviso = PushChatRules.avisoDeFallo(PushChatRules.Respuesta(canal: 7, texto: largo))
        XCTAssertLessThan(aviso.cuerpo.count, 160)
        XCTAssertTrue(aviso.cuerpo.contains("…"))
    }
}
