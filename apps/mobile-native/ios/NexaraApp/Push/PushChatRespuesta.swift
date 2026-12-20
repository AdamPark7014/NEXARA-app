import Foundation
import UserNotifications

/// Acciones del aviso de un mensaje de chat (tanda 2 de «funciones que faltan», 20-12-2026): al mantener pulsado el aviso,
/// «Responder» (escribe y envía sin abrir la app) y «Abrir».
///
/// El API manda `aps.category = "CHAT_MESSAGE"` solo en los avisos de chat (`categoriaApns` de `push-dispatch.service.ts`);
/// la app registra aquí esa categoría con sus acciones. La categoría `"chat"` de antes se conserva en `PushManager` por si
/// queda un aviso viejo en la bandeja.
///
/// Son reglas puras (se prueban en `PushCategoriasTests`): qué categoría y qué acciones, qué texto se envía y qué se le
/// dice a la persona si la respuesta no pudo salir.
enum PushChatRules {

    /// `aps.category` de los avisos de chat (igual que `CATEGORIA_APNS_CHAT` del API).
    static let categoria = "CHAT_MESSAGE"
    /// La categoría sin acciones que la app registraba antes.
    static let categoriaAnterior = "chat"

    static let accionResponder = "CHAT_RESPONDER"
    static let accionAbrir = "CHAT_ABRIR"

    /// Lo máximo que acepta el API en un mensaje (`Mensaje demasiado largo` arriba de 8,000).
    static let largoMaximo = 8000

    // MARK: Acciones

    static func esResponder(_ accion: String) -> Bool { accion == accionResponder }

    static func esAbrir(_ accion: String) -> Bool { accion == accionAbrir }

    /// La categoría de los avisos de chat con sus dos acciones.
    ///
    /// «Responder» pide el teléfono desbloqueado (`authenticationRequired`): así la sesión guardada en el llavero está a
    /// la mano y nadie contesta desde la pantalla de bloqueo en nombre de otra persona. No abre la app. «Abrir» sí la
    /// abre (`foreground`) en ese mismo chat. Sin `customDismissAction`: descartar el aviso no avisa a la app.
    static func categoriaChat() -> UNNotificationCategory {
        let responder = UNTextInputNotificationAction(
            identifier: accionResponder,
            title: "Responder",
            options: [.authenticationRequired],
            textInputButtonTitle: "Enviar",
            textInputPlaceholder: "Escribe tu respuesta"
        )
        let abrir = UNNotificationAction(
            identifier: accionAbrir,
            title: "Abrir",
            options: [.foreground]
        )
        return UNNotificationCategory(
            identifier: categoria,
            actions: [responder, abrir],
            intentIdentifiers: [],
            options: []
        )
    }

    // MARK: Respuesta

    /// Lo que se va a enviar: a qué canal y qué texto.
    struct Respuesta: Equatable {
        let canal: Int64
        let texto: String
    }

    /// El texto sin espacios de más, recortado al máximo del API; nil si no queda nada que enviar.
    static func textoLimpio(_ crudo: String?) -> String? {
        let limpio = (crudo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if limpio.isEmpty { return nil }
        return String(limpio.prefix(largoMaximo))
    }

    /// La respuesta lista para enviar, o nil si no hay texto o no se sabe a qué canal va (un canal sin número válido no se
    /// adivina: sería escribirle a otra conversación).
    static func respuesta(texto: String?, canal: Int64?) -> Respuesta? {
        guard let canal, canal > 0, let limpio = textoLimpio(texto) else { return nil }
        return Respuesta(canal: canal, texto: limpio)
    }

    // MARK: Si no salió

    /// El aviso local que se muestra cuando la respuesta no pudo enviarse: dice qué se escribió y, al tocarlo, abre ese chat
    /// (mismas llaves que un aviso de chat: `kind` y `thread_id`).
    struct AvisoDeFallo: Equatable {
        let titulo: String
        let cuerpo: String
        let userInfo: [String: String]
    }

    static func avisoDeFallo(_ respuesta: Respuesta) -> AvisoDeFallo {
        avisoDeFallo(texto: respuesta.texto, userInfo: ["kind": "chat", "thread_id": String(respuesta.canal)])
    }

    /// Lo mismo cuando no se supo a qué canal iba: lleva las llaves del aviso original (`url`, `thread_id`…) para que el
    /// toque abra lo mismo que habría abierto él. Siempre marca `kind = chat`.
    static func avisoDeFallo(texto: String, userInfo: [String: String]) -> AvisoDeFallo {
        let vista = texto.count > 80 ? String(texto.prefix(79)) + "…" : texto
        var llaves = userInfo
        llaves["kind"] = "chat"
        return AvisoDeFallo(
            titulo: "No se envió tu respuesta",
            cuerpo: "«\(vista)». Toca para abrir el chat y mandarla de nuevo.",
            userInfo: llaves
        )
    }
}
