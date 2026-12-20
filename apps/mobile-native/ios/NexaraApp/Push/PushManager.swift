import Foundation
import UIKit
import UserNotifications
#if canImport(FirebaseCore) && canImport(FirebaseMessaging)
import FirebaseCore
import FirebaseMessaging
#endif

/// Notificaciones push.
///
/// El API envía con firebase-admin (FCM), y FCM no acepta tokens APNs crudos:
/// por eso el token que se registra en `POST devices/push-token` es el de FCM,
/// que Firebase obtiene a partir del token APNs. Si el binario se construyó sin
/// `GoogleService-Info.plist`, Firebase no se configura y se registra el token
/// APNs como antes (la app funciona, pero esos push no llegan).
final class PushManager: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PushManager()

    /// `true` cuando Firebase quedó configurado en este arranque.
    private(set) var firebaseEnabled = false
    /// Token recibido antes de iniciar sesión.
    private var pendingToken: String?
    /// Último registro enviado a `devices/push-token` (token push + sesión).
    /// `SessionStore.save` llama a `ensureRegisteredAfterLogin` en cada guardado;
    /// solo se repite el POST si cambia el token de push, el usuario o el token
    /// de sesión (login nuevo o renovación).
    private var lastRegistrationKey: String?
    private let registrationLock = NSLock()

    func configure() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        // Categorías para agrupar y enriquecer avisos (extensión de notificación)
        // «chat» es la de antes (sin acciones); los avisos de chat de hoy llegan como `CHAT_MESSAGE`, con «Responder» y «Abrir».
        let chat = UNNotificationCategory(identifier: PushChatRules.categoriaAnterior, actions: [], intentIdentifiers: [], options: [.customDismissAction])
        let chatMensaje = PushChatRules.categoriaChat()
        let tickets = UNNotificationCategory(identifier: "tickets", actions: [], intentIdentifiers: [], options: [])
        let alerts = UNNotificationCategory(identifier: "alerts", actions: [], intentIdentifiers: [], options: [.customDismissAction])
        let ops = UNNotificationCategory(identifier: "ops", actions: [], intentIdentifiers: [], options: [])
        let approvals = UNNotificationCategory(identifier: "approvals", actions: [], intentIdentifiers: [], options: [])
        let attendance = UNNotificationCategory(identifier: "attendance", actions: [], intentIdentifiers: [], options: [])
        let quotes = UNNotificationCategory(identifier: "quotes", actions: [], intentIdentifiers: [], options: [])
        let finance = UNNotificationCategory(identifier: "finance", actions: [], intentIdentifiers: [], options: [])
        let security = UNNotificationCategory(identifier: "security", actions: [], intentIdentifiers: [], options: [])
        center.setNotificationCategories([chat, chatMensaje, tickets, alerts, ops, approvals, attendance, quotes, finance, security])
        #if canImport(FirebaseCore) && canImport(FirebaseMessaging)
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            if FirebaseApp.app() == nil {
                FirebaseApp.configure()
            }
            Messaging.messaging().delegate = self
            firebaseEnabled = true
        } else {
            print("PushManager: sin GoogleService-Info.plist; se usa el token APNs crudo.")
        }
        #endif
    }

    /// Pide permiso de avisos (alerta, sonido, globo) solo si aún no se ha
    /// decidido y registra el dispositivo en APNs. `prompt: false` no muestra el
    /// diálogo (arranque sin sesión): el permiso se pide al iniciar sesión.
    func requestPermissionAndRegister(prompt: Bool = true) async {
        // Modo demostración: no se pide permiso de avisos ni se registra el teléfono.
        guard !DemoMode.isActive else { return }
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        if settings.authorizationStatus == .notDetermined {
            guard prompt else { return }
            do {
                _ = try await center.requestAuthorization(options: [.alert, .sound, .badge])
            } catch {
                print("PushManager: permiso denegado - \(error.localizedDescription)")
            }
        }
        // Se registra aunque la persona haya negado los avisos: si luego los
        // activa en Ajustes, el servidor ya tiene a dónde mandarlos.
        await MainActor.run { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// Llamar tras login: pide permiso y registra el token vigente.
    func ensureRegisteredAfterLogin() async {
        guard !DemoMode.isActive else { return }
        await requestPermissionAndRegister()
        await LlamadaCallKit.shared.enviarToken()
        #if canImport(FirebaseCore) && canImport(FirebaseMessaging)
        if firebaseEnabled {
            do {
                let token = try await Messaging.messaging().token()
                pendingToken = nil
                await sendTokenToBackend(token)
            } catch {
                // Aún sin token APNs: el de FCM llegará por `didReceiveRegistrationToken`.
                if let token = pendingToken {
                    pendingToken = nil
                    await sendTokenToBackend(token)
                }
            }
            return
        }
        #endif
        if let token = pendingToken {
            pendingToken = nil
            await sendTokenToBackend(token)
        }
    }

    /// Token APNs del sistema. Con Firebase se le entrega a Messaging; sin él, se registra crudo.
    func didRegisterForRemoteNotifications(deviceToken: Data) {
        #if canImport(FirebaseCore) && canImport(FirebaseMessaging)
        if firebaseEnabled {
            Messaging.messaging().apnsToken = deviceToken
            return
        }
        #endif
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        Task { await self.sendTokenToBackend(hex) }
    }

    /// Compatibilidad con llamadas anteriores.
    func registerDeviceTokenWithBackend(_ deviceToken: Data) async {
        didRegisterForRemoteNotifications(deviceToken: deviceToken)
    }

    fileprivate func sendTokenToBackend(_ token: String) async {
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        // La sesión demo no es una sesión real: su token no se manda a ningún servidor.
        guard !DemoMode.isActive else { return }
        guard let session = SessionStore.shared.currentUser, !session.token.isEmpty else {
            pendingToken = trimmed
            return
        }
        // Portal de servicio del cliente: su token solo vale en `servicios/portal/*`; el aviso al teléfono no aplica.
        guard !ServicioPortalRules.esSesion(session) else { return }
        let key = "\(trimmed)|\(session.id)|\(session.token.hashValue)"
        guard claimRegistration(key) else { return }
        struct Body: Encodable {
            let token: String
            let platform: String
        }
        do {
            _ = try await ApiClient.shared.postJSON(
                "devices/push-token",
                body: Body(token: trimmed, platform: "ios")
            )
        } catch {
            releaseRegistration(key)
            print("PushManager: error registrando token - \(error.localizedDescription)")
        }
    }

    /// `true` si este registro aún no se ha enviado (y lo marca como enviado).
    private func claimRegistration(_ key: String) -> Bool {
        registrationLock.lock()
        defer { registrationLock.unlock() }
        if lastRegistrationKey == key { return false }
        lastRegistrationKey = key
        return true
    }

    /// El POST falló: el siguiente guardado de sesión lo vuelve a intentar.
    private func releaseRegistration(_ key: String) {
        registrationLock.lock()
        defer { registrationLock.unlock() }
        if lastRegistrationKey == key { lastRegistrationKey = nil }
    }

    /// Aviso con la app abierta: SIEMPRE banner + bandeja + sonido + globo, como
    /// WhatsApp. Única excepción: un mensaje de chat (`kind=chat`) de la misma
    /// conversación que la persona tiene abierta en pantalla.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let content = notification.request.content
        // Recordatorio del GPS de jornada con la app abierta: no hace falta el aviso, se mide ya.
        if Self.text(content.userInfo, "event") == "gps-latido" {
            Task { @MainActor in await ShiftGpsTracker.shared.resumeIfNeeded() }
            completionHandler([])
            return
        }
        // Llamada que entra con la app abierta: la pantalla de llamada, no un banner.
        if Self.text(content.userInfo, "event") == "llamada-entrante" {
            let datos = content.userInfo
            Task { @MainActor in LlamadasCentro.shared.entrante(userInfo: datos) }
            completionHandler([.sound])
            return
        }
        // La campana del shell se refresca con cada push, no solo cada 45 s.
        Task { @MainActor in await NotificationsBadgeStore.shared.refresh() }
        if Self.isChat(content.userInfo),
           let channelId = Self.chatChannelId(userInfo: content.userInfo, threadIdentifier: content.threadIdentifier),
           ActiveConversation.shared.isOpen(channelId) {
            completionHandler([])
            return
        }
        completionHandler([.banner, .list, .sound, .badge])
    }

    /// Toque en la notificación: `url`/`relatedUrl` → `entityType` + `relatedEntityId` → `category`.
    /// Un chat sin `url` abre su conversación por `thread_id`.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let content = response.notification.request.content
        let userInfo = content.userInfo
        if Self.text(userInfo, "event") == "llamada-entrante" {
            Task { @MainActor in LlamadasCentro.shared.entrante(userInfo: userInfo) }
            completionHandler()
            return
        }
        // «Responder» desde el aviso de un chat: se envía sin abrir la app y no navega a ningún lado (la acción no abre la
        // app, así que un deep link aquí quedaría esperando y movería a la persona a otra pantalla más tarde).
        if PushChatRules.esResponder(response.actionIdentifier) {
            responderDesdeAviso(response, completionHandler: completionHandler)
            return
        }
        Task { @MainActor in await NotificationsBadgeStore.shared.refresh() }
        var destination = NotificationDeepLinkResolver.resolve(userInfo: userInfo)
        if Self.isChat(userInfo), Self.lacksChatChannel(destination) {
            let channelId = Self.chatChannelId(userInfo: userInfo, threadIdentifier: content.threadIdentifier)
            if channelId != nil || destination == nil {
                let messageId = Self.text(userInfo, "message_id").flatMap { Int64($0) }
                destination = .core(CoreLink(module: .chat, chatChannelId: channelId, chatMessageId: messageId))
            }
        }
        if let destination {
            Task { @MainActor in
                DeepLinkCoordinator.shared.ingest(destination: destination)
            }
        }
        completionHandler()
    }

    // MARK: Responder desde el aviso

    /// «Responder»: el texto escrito en el aviso va al canal del aviso. Sin texto no hay nada que hacer. Sin un canal
    /// conocido no se adivina a quién escribirle (sería escribir en otra conversación): se avisa que no salió y el toque
    /// abre lo mismo que habría abierto el aviso original.
    private func responderDesdeAviso(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) {
        let content = response.notification.request.content
        let userInfo = content.userInfo
        guard let texto = PushChatRules.textoLimpio((response as? UNTextInputNotificationResponse)?.userText) else {
            completionHandler()
            return
        }
        let canal = Self.chatChannelId(userInfo: userInfo, threadIdentifier: content.threadIdentifier)
        if let respuesta = PushChatRules.respuesta(texto: texto, canal: canal) {
            enviarRespuestaRapida(respuesta, completionHandler: completionHandler)
            return
        }
        var llaves: [String: String] = [:]
        for clave in ["url", "relatedUrl", "thread_id", "message_id"] {
            if let valor = Self.text(userInfo, clave) { llaves[clave] = valor }
        }
        let aviso = PushChatRules.avisoDeFallo(texto: texto, userInfo: llaves)
        Task {
            await Self.mostrarAviso(aviso)
            completionHandler()
        }
    }

    /// Envía la respuesta escrita en el aviso: el mismo `POST chat/channels/:id/messages` que usa el chat al mandar un
    /// mensaje (`ChatRepository.postMessage`). Sin señal el mensaje queda en la cola sin conexión y sale al volver la red,
    /// igual que dentro de la app. El tiempo extra de `beginBackgroundTask` evita que iOS suspenda la app a medio envío;
    /// el `completionHandler` solo se llama cuando ya terminó (o falló). Si no salió, un aviso local lo dice (con el texto
    /// escrito) y, al tocarlo, abre ese chat para mandarlo de nuevo.
    private func enviarRespuestaRapida(_ respuesta: PushChatRules.Respuesta, completionHandler: @escaping () -> Void) {
        Task { @MainActor in
            let tarea = TareaEnSegundoPlano()
            tarea.id = UIApplication.shared.beginBackgroundTask(withName: "nexara-responder-aviso") {
                // Se acabó el tiempo que da iOS: se cierra la tarea para que no suspenda la app con el envío abierto.
                UIApplication.shared.endBackgroundTask(tarea.id)
                tarea.id = .invalid
            }
            var enviada = false
            do {
                let mensaje = try await ChatRepository.shared.postMessage(channelId: respuesta.canal, body: respuesta.texto)
                enviada = true
                // Contestar es haberlo leído: el mensaje ya publicado (no uno en cola) marca el canal como leído.
                if mensaje.id > 0 { await ChatRepository.shared.markRead(channelId: respuesta.canal) }
            } catch {
                print("PushManager: no se pudo enviar la respuesta del aviso - \(error.localizedDescription)")
            }
            if !enviada { await Self.mostrarAviso(PushChatRules.avisoDeFallo(respuesta)) }
            if tarea.id != .invalid {
                UIApplication.shared.endBackgroundTask(tarea.id)
                tarea.id = .invalid
            }
            completionHandler()
        }
    }

    /// Aviso local de «no se envió» (mismas llaves que un aviso de chat, para que el toque abra ese canal). Cada uno con
    /// su identificador: un segundo fallo no borra el texto del primero.
    private static func mostrarAviso(_ aviso: PushChatRules.AvisoDeFallo) async {
        let contenido = UNMutableNotificationContent()
        contenido.title = aviso.titulo
        contenido.body = aviso.cuerpo
        contenido.sound = .default
        contenido.userInfo = aviso.userInfo
        let pedido = UNNotificationRequest(identifier: "nexara-respuesta-fallida-\(UUID().uuidString)", content: contenido, trigger: nil)
        try? await UNUserNotificationCenter.current().add(pedido)
    }

    // MARK: Datos del push

    private static func text(_ userInfo: [AnyHashable: Any], _ key: String) -> String? {
        let value = userInfo[AnyHashable(key)]
        if let string = value as? String {
            let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        }
        if let number = value as? NSNumber {
            return number.stringValue
        }
        return nil
    }

    private static func isChat(_ userInfo: [AnyHashable: Any]) -> Bool {
        text(userInfo, "kind")?.lowercased() == "chat"
    }

    /// Sin destino, o un chat genérico sin canal: vale la pena usar `thread_id`.
    private static func lacksChatChannel(_ destination: DeepLinkDestination?) -> Bool {
        guard let destination else { return true }
        if case .core(let link) = destination, link.module == .chat, link.chatChannelId == nil {
            return true
        }
        return false
    }

    /// Canal de chat del push: primero la ruta `url` (`/erp/chat/:id`), luego
    /// `thread_id` (o el `thread-id` de APNs) si es un id numérico, con o sin
    /// prefijo (`12`, `chat:12`, `chat-12`).
    private static func chatChannelId(userInfo: [AnyHashable: Any], threadIdentifier: String) -> Int64? {
        if let url = text(userInfo, "url") ?? text(userInfo, "relatedUrl"),
           case .core(let link)? = DeepLinkParser.parseWebPath(url),
           link.module == .chat,
           let id = link.chatChannelId, id > 0 {
            return id
        }
        let candidates = [text(userInfo, "thread_id"), threadIdentifier.isEmpty ? nil : threadIdentifier]
        for raw in candidates.compactMap({ $0 }) {
            if let id = numericThreadId(raw) { return id }
        }
        return nil
    }

    /// `12` / `chat:12` / `chat-12` / `chat_channel_12` → 12. Con más de un número
    /// (p. ej. `dm-3-9`) no se adivina: `nil`, y el aviso se muestra.
    private static func numericThreadId(_ raw: String) -> Int64? {
        let parts = raw.split(whereSeparator: { !$0.isNumber })
        guard parts.count == 1, let last = raw.last, last.isNumber,
              let id = Int64(parts[0]), id > 0 else {
            return nil
        }
        return id
    }
}

/// El identificador de una tarea en segundo plano (`beginBackgroundTask`), en una caja para que el cierre de «se acabó el
/// tiempo» y el cuerpo del envío compartan el mismo valor sin capturar una variable local.
fileprivate final class TareaEnSegundoPlano: @unchecked Sendable {
    var id: UIBackgroundTaskIdentifier = .invalid
}

/// Conversación de chat abierta en pantalla. La fija y la limpia `ChatView`;
/// `PushManager` la consulta para no mostrar el aviso de esa misma conversación.
/// Con candado porque `willPresent` puede llegar desde cualquier hilo.
final class ActiveConversation: @unchecked Sendable {
    static let shared = ActiveConversation()

    private let lock = NSLock()
    private var channelId: Int64?

    private init() {}

    func set(_ id: Int64?) {
        lock.lock()
        defer { lock.unlock() }
        if let id, id > 0 {
            channelId = id
        } else {
            channelId = nil
        }
    }

    func clear() {
        set(nil)
    }

    func isOpen(_ id: Int64) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return id > 0 && channelId == id
    }
}

#if canImport(FirebaseCore) && canImport(FirebaseMessaging)
extension PushManager: MessagingDelegate {
    /// Llega al arrancar y cada vez que FCM rota el token.
    func messaging(_ messaging: Messaging, didReceiveRegistrationToken fcmToken: String?) {
        guard let fcmToken, !fcmToken.isEmpty else { return }
        Task { await self.sendTokenToBackend(fcmToken) }
    }
}
#endif
