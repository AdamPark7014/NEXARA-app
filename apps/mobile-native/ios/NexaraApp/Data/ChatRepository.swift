import Foundation

/// Página de mensajes — paridad Android `ChatMessagesResponse`.
struct ChatMessagesPage {
    let messages: [ChatMessageRow]
    let hasMore: Bool
}

/// Cuerpo de `POST chat/channels/:id/messages`. Va aparte del repositorio para probar, sin red, qué JSON sale (y
/// qué JSON se guarda en la cola sin conexión): `duracionMs` solo existe si hay adjunto y es un entero válido.
struct ChatMensajeCuerpo: Encodable, Equatable {
    let body: String
    let parentId: Int64?
    let attachmentUrl: String?
    let attachmentName: String?
    let duracionMs: Int?
    /// Carril de la sala del cliente (`ChatSala.swift`). Una respuesta hereda el de su padre en la API.
    let audienciaId: Int64?
    /// Quien escribe ya vio el aviso del guardia y lo manda así.
    let confirmarGuardia: Bool?

    init(
        body: String,
        parentId: Int64?,
        attachmentUrl: String?,
        attachmentName: String?,
        duracionMs: Int?,
        audienciaId: Int64? = nil,
        confirmarGuardia: Bool? = nil
    ) {
        self.audienciaId = audienciaId
        self.confirmarGuardia = confirmarGuardia == true ? true : nil
        self.body = body.trimmingCharacters(in: .whitespacesAndNewlines)
        self.parentId = parentId
        self.attachmentUrl = attachmentUrl
        self.attachmentName = attachmentName
        let conAdjunto = !(attachmentUrl ?? "").isEmpty
        self.duracionMs = conAdjunto ? ChatV2Rules.duracionParaApi(duracionMs) : nil
    }
}

/// Chat del equipo — paridad Android `ChatRepository` / `ChatApi`
/// (mismos endpoints, mismos parámetros, mismos recortes).
final class ChatRepository {
    static let shared = ChatRepository()
    private let api = ApiClient.shared
    private init() {}

    // MARK: Canales

    /// Lista cruda de `chat/channels`. La usa el shell para la insignia de Chat.
    func listChannels() async throws -> [[String: Any]] {
        ApiClient.decodeMapList(try await api.get("chat/channels"))
    }

    /// Canales con tipo (lo que pinta la lista).
    func channels() async throws -> [ChatChannelRow] {
        try await listChannels().map(ChatChannelRow.init).filter { $0.id > 0 }
    }

    func createChannel(
        name: String,
        kind: String? = nil,
        topic: String? = nil,
        description: String? = nil
    ) async throws -> ChatChannelRow {
        struct Body: Encodable {
            let name: String
            let kind: String?
            let topic: String?
            let description: String?
        }
        let data = try await api.postJSON(
            "chat/channels",
            body: Body(
                name: name.trimmingCharacters(in: .whitespacesAndNewlines),
                kind: kind,
                topic: topic?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                description: description?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
            )
        )
        return ChatChannelRow(raw: ConsoleHelpers.decodeMap(data))
    }

    /// Ficha del canal — GET `chat/channels/:id`: miembros, silencio y si la
    /// vista es supervisada (la lista no trae miembros).
    func channelDetail(channelId: Int64) async throws -> ChatChannelDetail {
        let data = try await api.get("chat/channels/\(channelId)")
        return ChatChannelDetail(raw: ConsoleHelpers.decodeMap(data))
    }

    /// Silencia o reactiva — PATCH `chat/channels/:id/mute`. El API devuelve la
    /// ficha ya actualizada, así que no hace falta releer.
    @discardableResult
    func setChannelMuted(channelId: Int64, muted: Bool) async throws -> ChatChannelDetail {
        struct Body: Encodable { let muted: Bool }
        let data = try await api.patchJSON("chat/channels/\(channelId)/mute", body: Body(muted: muted))
        return ChatChannelDetail(raw: ConsoleHelpers.decodeMap(data))
    }

    /// Sale del canal — DELETE `chat/channels/:id/leave`. El API rechaza los DM y
    /// los canales `general` / `anuncios`.
    func leaveChannel(channelId: Int64) async throws {
        try await api.delete("chat/channels/\(channelId)/leave")
    }

    /// PATCH `chat/channels/:id/topic`. Devuelve la ficha del canal.
    func updateTopic(channelId: Int64, topic: String) async throws -> ChatChannelDetail {
        struct Body: Encodable { let topic: String }
        let data = try await api.patchJSON(
            "chat/channels/\(channelId)/topic",
            body: Body(topic: topic.trimmingCharacters(in: .whitespacesAndNewlines))
        )
        return ChatChannelDetail(raw: ConsoleHelpers.decodeMap(data))
    }

    /// PATCH `chat/channels/:id/foto`: la `url` de `chat/upload`; `nil` la quita (18-12-2026).
    func ponerFotoCanal(channelId: Int64, url: String?) async throws -> ChatChannelDetail {
        struct Body: Encodable {
            let url: String?
            func encode(to encoder: Encoder) throws {
                var c = encoder.container(keyedBy: CodingKeys.self)
                try c.encode(url, forKey: .url)
            }
            enum CodingKeys: String, CodingKey { case url }
        }
        let data = try await api.patchJSON("chat/channels/\(channelId)/foto", body: Body(url: url))
        return ChatChannelDetail(raw: ConsoleHelpers.decodeMap(data))
    }

    /// POST `chat/channels/:id/members`. Devuelve la ficha del canal.
    func addMember(channelId: Int64, userId: Int64) async throws -> ChatChannelDetail {
        struct Body: Encodable { let userId: Int64 }
        let data = try await api.postJSON(
            "chat/channels/\(channelId)/members",
            body: Body(userId: userId)
        )
        return ChatChannelDetail(raw: ConsoleHelpers.decodeMap(data))
    }

    func colleagues(query: String? = nil) async throws -> [ChatColleagueRow] {
        var q: [String: String] = [:]
        if let clean = query?.trimmingCharacters(in: .whitespacesAndNewlines), !clean.isEmpty {
            q["q"] = clean
        }
        return ApiClient.decodeMapList(try await api.get("chat/colleagues", query: q))
            .map(ChatColleagueRow.init)
            .filter { $0.id > 0 }
    }

    func openDm(userId: Int64) async throws -> ChatChannelRow {
        struct Body: Encodable { let userId: Int64 }
        let data = try await api.postJSON("chat/dm", body: Body(userId: userId))
        return ChatChannelRow(raw: ConsoleHelpers.decodeMap(data))
    }

    // MARK: Mensajes

    /// GET `chat/channels/:id/messages`. Sin `parentId` trae solo los mensajes
    /// del canal (no las respuestas de hilo). `aroundId` centra la ventana en
    /// ese mensaje: así un enlace `?channel&msg` abre uno anterior a los últimos 50.
    func listMessages(
        channelId: Int64,
        limit: Int = 50,
        parentId: Int64? = nil,
        beforeId: Int64? = nil,
        aroundId: Int64? = nil
    ) async throws -> ChatMessagesPage {
        var q: [String: String] = ["limit": String(limit)]
        if let parentId, parentId > 0 { q["parentId"] = String(parentId) }
        if let beforeId, beforeId > 0 { q["beforeId"] = String(beforeId) }
        if let aroundId, aroundId > 0, beforeId == nil { q["aroundId"] = String(aroundId) }
        let data = try await api.get("chat/channels/\(channelId)/messages", query: q)
        let map = ConsoleHelpers.decodeMap(data)
        let raw: [[String: Any]]
        if let list = map["messages"] as? [[String: Any]] {
            raw = list
        } else {
            raw = ApiClient.decodeMapList(data)
        }
        let messages = raw.map(ChatMessageRow.init).filter { $0.id > 0 }
        return ChatMessagesPage(messages: messages, hasMore: ChatJSON.bool(map["hasMore"]))
    }

    func listPins(channelId: Int64) async throws -> [ChatMessageRow] {
        let data = try await api.get("chat/channels/\(channelId)/pins")
        let map = ConsoleHelpers.decodeMap(data)
        let raw = (map["messages"] as? [[String: Any]]) ?? ApiClient.decodeMapList(data)
        return raw.map(ChatMessageRow.init).filter { $0.id > 0 }
    }

    // MARK: Info de la conversación, la @ y las menciones (27-12-2026)

    /// DELETE `chat/channels/:id/members/:userId`. Devuelve la ficha del canal.
    func quitarMiembro(channelId: Int64, userId: Int64) async throws -> ChatChannelDetail {
        ChatChannelDetail(raw: ConsoleHelpers.decodeMap(try await api.deleteData("chat/channels/\(channelId)/members/\(userId)")))
    }

    /// GET `chat/channels/:id/mencionables`: a quién se le puede poner una @ aquí.
    func mencionables(channelId: Int64) async throws -> [ChatMencionable] {
        ApiClient.decodeMapList(try await api.get("chat/channels/\(channelId)/mencionables")).map(ChatMencionable.init).filter { $0.id > 0 }
    }

    /// GET `chat/channels/:id/compartido`: fotos, links o archivos, del más nuevo al más viejo.
    func compartido(channelId: Int64, tipo: ChatTipoCompartido, antesDe: Int64? = nil) async throws -> ChatCompartidoPagina {
        var q = ["tipo": tipo.rawValue]
        if let antesDe { q["beforeId"] = String(antesDe) }
        return ChatCompartidoPagina(raw: ConsoleHelpers.decodeMap(try await api.get("chat/channels/\(channelId)/compartido", query: q)))
    }

    /// GET `chat/messages/:id/reads`: quién vio un mensaje MÍO.
    func lecturas(messageId: Int64) async throws -> ChatLecturas {
        ChatLecturas(raw: ConsoleHelpers.decodeMap(try await api.get("chat/messages/\(messageId)/reads")))
    }

    /// GET `chat/mis-menciones`: los mensajes donde me arrobaron, con su conversación.
    func misMenciones(antesDe: Int64? = nil) async throws -> (mensajes: [ChatSearchHit], hayMas: Bool) {
        let q = antesDe.map { ["beforeId": String($0)] } ?? [:]
        let raw = ConsoleHelpers.decodeMap(try await api.get("chat/mis-menciones", query: q))
        let mensajes = ((raw["messages"] as? [[String: Any]]) ?? []).map(ChatSearchHit.init).filter { $0.id > 0 }
        return (mensajes, ChatJSON.bool(raw["hasMore"]))
    }

    /// GET `chat/mentions`. Sin `kind` devuelve personas, actividades y evidencias.
    func mentions(query: String? = nil, kind: String? = nil) async throws -> [ChatMentionRow] {
        var q: [String: String] = [:]
        if let clean = query?.trimmingCharacters(in: .whitespacesAndNewlines), !clean.isEmpty {
            q["q"] = clean
        }
        if let kind, !kind.isEmpty { q["kind"] = kind }
        return ApiClient.decodeMapList(try await api.get("chat/mentions", query: q)).map(ChatMentionRow.init)
    }

    /// PATCH `chat/channels/:id/read`. Falla en silencio, como Android.
    func markRead(channelId: Int64) async {
        _ = try? await api.patchJSON("chat/channels/\(channelId)/read", body: EmptyBody())
    }

    /// POST `chat/channels/:id/messages`. `duracionMs` es la de una nota de voz (1 a 3,600,000 ms; el API la guarda
    /// solo si el adjunto es audio): se manda dentro del mismo cuerpo, así que si el envío se encola sin señal
    /// (`OfflineMutationQueue` guarda el JSON tal cual) sale con su duración al volver la conexión.
    func postMessage(
        channelId: Int64,
        body: String,
        parentId: Int64? = nil,
        attachmentUrl: String? = nil,
        attachmentName: String? = nil,
        duracionMs: Int? = nil,
        audienciaId: Int64? = nil,
        confirmarGuardia: Bool = false
    ) async throws -> ChatMessageRow {
        let data = try await api.postJSON(
            "chat/channels/\(channelId)/messages",
            body: ChatMensajeCuerpo(
                body: body,
                parentId: parentId,
                attachmentUrl: attachmentUrl,
                attachmentName: attachmentName,
                duracionMs: duracionMs,
                audienciaId: audienciaId,
                confirmarGuardia: confirmarGuardia
            )
        )
        return ChatMessageRow(raw: ConsoleHelpers.decodeMap(data))
    }

    /// GET `chat/channels/:id/audiencias`: los carriles de la sala del cliente que la persona ve.
    func audiencias(channelId: Int64) async throws -> [ChatCarril] {
        ApiClient.decodeMapList(try await api.get("chat/channels/\(channelId)/audiencias"))
            .map(ChatCarril.init(raw:))
            .filter { $0.id > 0 }
    }

    /// POST `chat/guardia-cliente`: qué detendría el guardia en este texto (solo revisa, no envía).
    func guardiaCliente(texto: String) async throws -> [ChatMotivoGuardia] {
        struct Body: Encodable { let texto: String }
        let raw = ConsoleHelpers.decodeMap(try await api.postJSON("chat/guardia-cliente", body: Body(texto: texto)))
        return ((raw["motivos"] as? [[String: Any]]) ?? []).map(ChatMotivoGuardia.init(raw:))
    }

    /// POST `chat/messages/:id/carril/propuesta`: qué pasaría al pasarlo a ese carril (no escribe nada).
    func proponerPase(messageId: Int64, carrilId: Int64) async throws -> ChatPropuestaPase {
        struct Body: Encodable { let audienciaId: Int64 }
        let data = try await api.postJSON("chat/messages/\(messageId)/carril/propuesta", body: Body(audienciaId: carrilId))
        return ChatPropuestaPase(raw: ConsoleHelpers.decodeMap(data))
    }

    /// POST `chat/messages/:id/carril`: lo mueve o manda la copia revisada. Devuelve el modo y el mensaje resultante.
    func pasarDeCarril(
        messageId: Int64, carrilId: Int64, texto: String?, conAdjunto: Bool?, confirmarGuardia: Bool
    ) async throws -> (modo: String, mensaje: ChatMessageRow) {
        struct Body: Encodable {
            let audienciaId: Int64
            let texto: String?
            let conAdjunto: Bool?
            let confirmarGuardia: Bool?
        }
        let raw = ConsoleHelpers.decodeMap(try await api.postJSON(
            "chat/messages/\(messageId)/carril",
            body: Body(audienciaId: carrilId, texto: texto, conAdjunto: conAdjunto, confirmarGuardia: confirmarGuardia ? true : nil)
        ))
        return (StockParse.str(raw["modo"]), ChatMessageRow(raw: (raw["mensaje"] as? [String: Any]) ?? [:]))
    }

    /// POST `chat/messages/:id/reactions`: pone o quita la reacción y devuelve el
    /// mensaje ya actualizado (id 0 si la respuesta no lo trae).
    func toggleReaction(messageId: Int64, emoji: String) async throws -> ChatMessageRow {
        struct Body: Encodable { let emoji: String }
        let data = try await api.postJSON("chat/messages/\(messageId)/reactions", body: Body(emoji: emoji))
        return ChatMessageRow(raw: ConsoleHelpers.decodeMap(data))
    }

    func editMessage(messageId: Int64, body: String) async throws -> ChatMessageRow {
        struct Body: Encodable { let body: String }
        let data = try await api.patchJSON(
            "chat/messages/\(messageId)",
            body: Body(body: body.trimmingCharacters(in: .whitespacesAndNewlines))
        )
        return ChatMessageRow(raw: ConsoleHelpers.decodeMap(data))
    }

    /// POST `chat/messages/:id/pin`: fija o desfija.
    func pinMessage(messageId: Int64) async throws -> ChatMessageRow {
        let data = try await api.postJSON("chat/messages/\(messageId)/pin", body: EmptyBody())
        return ChatMessageRow(raw: ConsoleHelpers.decodeMap(data))
    }

    /// DELETE `chat/messages/:id`: borra el mensaje. El API deja al CEO (usuario 1) borrar cualquiera y a los demás solo el
    /// suyo, en las primeras 24 horas, sin el del asistente ni el del cliente del portal; el resto recibe 403.
    func deleteMessage(messageId: Int64) async throws {
        try await api.delete("chat/messages/\(messageId)")
    }

    /// POST `chat/upload` (multipart). `duracionMs` viaja como campo de texto junto al archivo; la respuesta trae
    /// la que guardó el API (`nil` si no vino o el archivo no es audio).
    func uploadAttachment(
        data: Data,
        fileName: String,
        mimeType: String,
        duracionMs: Int? = nil
    ) async throws -> (url: String, name: String, duracionMs: Int?) {
        let response = try await api.uploadMultipart(
            "chat/upload",
            fields: ChatV2Rules.camposDeSubida(duracionMs: duracionMs),
            fileField: "file",
            fileData: data,
            fileName: fileName,
            mimeType: mimeType
        )
        let map = ConsoleHelpers.decodeMap(response)
        let url = ConsoleHelpers.mapStr(map, "url", "attachmentUrl")
        let returned = ConsoleHelpers.mapStr(map, "name", "attachmentName", "fileName")
        guard !url.isEmpty else { throw ApiError.http(-1, "Respuesta de upload inválida") }
        return (url, returned.isEmpty ? fileName : returned, ChatJSON.duracionMs(map["duracionMs"]))
    }

    /// Mensaje de video: el campo `medio` = «video» le dice al servidor que va en su carpeta.
    func subirVideo(data: Data, duracionMs: Int) async throws -> (url: String, name: String, duracionMs: Int?) {
        var campos = ChatV2Rules.camposDeSubida(duracionMs: duracionMs)
        campos["medio"] = "video"
        let map = ConsoleHelpers.decodeMap(try await api.uploadMultipart(
            "chat/upload", fields: campos, fileField: "file", fileData: data, fileName: "mensaje-de-video.mp4", mimeType: "video/mp4"
        ))
        let url = ConsoleHelpers.mapStr(map, "url")
        guard !url.isEmpty else { throw ApiError.http(-1, "Respuesta de upload inválida") }
        return (url, ConsoleHelpers.mapStr(map, "name").nilIfEmpty ?? "mensaje-de-video.mp4", ChatJSON.duracionMs(map["duracionMs"]))
    }

    // MARK: Stickers propios

    func stickers() async throws -> [ChatStickerPropio] {
        let map = ConsoleHelpers.decodeMap(try await api.get("chat/stickers"))
        return ((map["stickers"] as? [[String: Any]]) ?? []).map(ChatStickerPropio.init(raw:)).filter { $0.id > 0 && !$0.url.isEmpty }
    }

    /// `forma`: «cuadro», «circulo» o «libre» (ya sin fondo).
    func crearSticker(png: Data, forma: String) async throws -> ChatStickerPropio {
        let respuesta = try await api.uploadMultipart(
            "chat/stickers", fields: ["forma": forma], fileField: "file", fileData: png, fileName: "sticker.png", mimeType: "image/png"
        )
        return ChatStickerPropio(raw: ConsoleHelpers.decodeMap(respuesta))
    }

    /// Guardar en los míos el sticker de un mensaje.
    func guardarSticker(messageId: Int64) async throws -> ChatStickerPropio {
        struct Nada: Encodable {}
        return ChatStickerPropio(raw: ConsoleHelpers.decodeMap(try await api.postJSON("chat/messages/\(messageId)/sticker", body: Nada())))
    }

    func quitarSticker(id: Int64) async throws {
        try await api.delete("chat/stickers/\(id)")
    }

    // MARK: Búsqueda

    /// GET `chat/search`. El servidor exige dos caracteres y devuelve como mucho
    /// 30; con menos de dos se corta aquí para no gastar la petición.
    func searchMessages(query: String, channelId: Int64? = nil) async throws -> [ChatSearchHit] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2 else { return [] }
        var params: [String: String] = ["q": q]
        if let channelId, channelId > 0 { params["channelId"] = String(channelId) }
        let data = try await api.get("chat/search", query: params)
        let map = ConsoleHelpers.decodeMap(data)
        let raw = (map["messages"] as? [[String: Any]]) ?? ApiClient.decodeMapList(data)
        return raw.map(ChatSearchHit.init).filter { $0.id > 0 }
    }

    // MARK: Ligas y asistente (paridad web, 29-10-2026)

    /// POST `chat/ligas`: tarjetas de varias ligas en una sola llamada (tandas de
    /// 40, el tope del API). Devuelve `ref → tarjeta`; las que el API no reconoce
    /// simplemente no vienen.
    func ligas(refs: [String]) async throws -> [String: ChatTarjetaLiga] {
        struct Body: Encodable { let refs: [String] }
        var unicas: [String] = []
        for ref in refs.map({ $0.trimmingCharacters(in: .whitespacesAndNewlines) }) where !ref.isEmpty && !unicas.contains(ref) {
            unicas.append(ref)
        }
        guard !unicas.isEmpty else { return [:] }
        var out: [String: ChatTarjetaLiga] = [:]
        var inicio = 0
        while inicio < unicas.count {
            let tanda = Array(unicas[inicio..<min(inicio + 40, unicas.count)])
            inicio += 40
            let data = try await api.postJSON("chat/ligas", body: Body(refs: tanda))
            for (ref, value) in ConsoleHelpers.decodeMap(data) {
                guard let raw = value as? [String: Any] else { continue }
                out[ref] = ChatTarjetaLiga(raw: raw)
            }
        }
        return out
    }

    /// POST `chat/asistente`. Sin `modo` (API anterior) la respuesta es solo para quien pregunta y nada se publica ni
    /// se guarda. Con `"privado"` va a su chat privado (el canal no cuenta); con `"grupo"` es una mención en
    /// `channelId` y puede publicarse ahí.
    func preguntarAsistente(texto: String, channelId: Int64?, modo: String? = nil) async throws -> ChatRespuestaAsistente {
        struct Body: Encodable {
            let texto: String
            let channelId: Int64?
            let modo: String?
        }
        let limpio = String(texto.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2000))
        let canal = modo == ChatAsistente.modoPrivado ? nil : channelId
        let data = try await api.postJSON("chat/asistente", body: Body(texto: limpio, channelId: canal, modo: modo))
        return ChatRespuestaAsistente(raw: ConsoleHelpers.decodeMap(data))
    }

    /// GET `chat/asistente/estado`: qué tiene encendido el asistente y el cupo del día. `nil` con un API anterior.
    func estadoAsistente() async throws -> ChatEstadoAsistente? {
        ChatAsistente.estadoDe(raw: ConsoleHelpers.decodeMap(try await api.get("chat/asistente/estado")))
    }

    /// GET `chat/asistente/conversacion`: la conversación privada, del mensaje más viejo al más nuevo. `antesDe` es
    /// el id del más viejo ya cargado.
    func conversacionAsistente(antesDe: Int64? = nil) async throws -> ChatConversacionAsistente {
        var q: [String: String] = [:]
        if let antesDe, antesDe > 0 { q["antesDe"] = String(antesDe) }
        let map = ConsoleHelpers.decodeMap(try await api.get("chat/asistente/conversacion", query: q))
        let mensajes = ((map["mensajes"] as? [[String: Any]]) ?? []).map { ChatMensajeAsistente(raw: $0) }.filter { $0.id > 0 }
        return ChatConversacionAsistente(mensajes: mensajes, hayMas: ChatJSON.bool(map["hayMas"]))
    }

    /// DELETE `chat/asistente/conversacion`: borra de verdad lo que la persona preguntó y lo que se le contestó.
    func borrarConversacionAsistente() async throws {
        try await api.delete("chat/asistente/conversacion")
    }

    // MARK: Mesa de clientes (un hilo privado por prospecto, 16-12-2026)

    /// GET `chat/mesa-clientes`: los hilos que la persona puede ver.
    func mesaClientes() async throws -> ChatMesaLista {
        ChatMesaLista(raw: ConsoleHelpers.decodeMap(try await api.get("chat/mesa-clientes")))
    }

    /// GET `chat/mesa-clientes/:leadId/mensajes`: las notas del hilo, de la más vieja a la más nueva.
    func mesaMensajes(leadId: Int64) async throws -> [ChatMesaMensaje] {
        let map = ConsoleHelpers.decodeMap(try await api.get("chat/mesa-clientes/\(leadId)/mensajes"))
        return ((map["mensajes"] as? [[String: Any]]) ?? []).map { ChatMesaMensaje(raw: $0) }.filter { $0.id > 0 }
    }

    /// POST `chat/mesa-clientes/:leadId/mensajes`: guarda una nota en el hilo (solo en línea).
    func mesaEscribir(leadId: Int64, texto: String) async throws -> ChatMesaMensaje {
        struct Body: Encodable { let texto: String }
        let limpio = String(texto.trimmingCharacters(in: .whitespacesAndNewlines).prefix(8000))
        let data = try await api.postJSON("chat/mesa-clientes/\(leadId)/mensajes", body: Body(texto: limpio))
        let nota = ChatMesaMensaje(raw: ConsoleHelpers.decodeMap(data))
        guard nota.id > 0 else { throw ApiError.http(-1, "No se guardó la nota") }
        return nota
    }

    /// GET `chat/mesa-clientes/personal`: a quién puede agregar gerencia a un hilo.
    func mesaPersonal() async throws -> [ChatMesaPersonal] {
        ApiClient.decodeMapList(try await api.get("chat/mesa-clientes/personal"))
            .map { ChatMesaPersonal(raw: $0) }
            .filter { $0.id > 0 }
    }

    /// POST `chat/mesa-clientes/:leadId/personas`: gerencia mete a alguien al hilo.
    func mesaAgregar(leadId: Int64, userId: Int64) async throws {
        struct Body: Encodable { let userId: Int64 }
        _ = try await api.postJSON("chat/mesa-clientes/\(leadId)/personas", body: Body(userId: userId))
    }

    /// DELETE `chat/mesa-clientes/:leadId/personas/:userId`: gerencia saca a alguien del hilo.
    func mesaQuitar(leadId: Int64, userId: Int64) async throws {
        try await api.delete("chat/mesa-clientes/\(leadId)/personas/\(userId)")
    }

    /// POST `activities` con el cuerpo de una propuesta del asistente (la persona
    /// tocó «Crear»).
    func crearActividadPropuesta(_ payload: ChatJSONValue) async throws -> ChatActividadCreada {
        let map = ConsoleHelpers.decodeMap(try await api.postJSON("activities", body: payload))
        return ChatActividadCreada(
            id: StockParse.int64(map["id"]) ?? 0,
            anNumber: StockParse.str(map["anNumber"]).nilIfEmpty,
            enCola: ChatJSON.bool(map["queued"])
        )
    }

    private struct EmptyBody: Encodable {}
}

// String.nilIfEmpty is provided globally in Support/String+NilIfEmpty.swift
