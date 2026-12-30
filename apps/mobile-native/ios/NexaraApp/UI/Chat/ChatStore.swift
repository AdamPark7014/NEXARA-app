import Foundation

// Estado y reglas del chat — paridad Android `ChatViewModel` (`ui/chat/ChatScreen.kt`)
// y `ChatListFilter.kt`. Las vistas (`ChatView`) solo pintan lo que hay aquí.

/// Filtros locales de la lista de conversaciones (Android `ChatListFilter`). No
/// piden nada al servidor: acotan los canales ya cargados.
enum ChatListFilter: String, CaseIterable, Identifiable {
    /// `supervision`: conversaciones de otros por supervisión y canales de procesos, aparte (Adam, 12-12-2026).
    case todos, noLeidos, directos, canales, favoritos, supervision

    var id: String { rawValue }

    /// Los chips que llevan número («Todos 6», «No leídos 4»); en los demás contar no ayuda (maqueta 09).
    var conConteo: Bool { self == .todos || self == .noLeidos || self == .supervision }

    var label: String {
        switch self {
        case .todos: return "Todos"
        case .noLeidos: return "No leídos"
        case .favoritos: return "Favoritos"
        case .directos: return "Directos"
        case .canales: return "Canales"
        case .supervision: return "Supervisión"
        }
    }
}

/// Android `ChatListFiltering`.
enum ChatListFiltering {
    /// Nombre, tema o descripción; sin distinguir mayúsculas ni acentos.
    static func matchesQuery(_ channel: ChatChannelRow, _ query: String) -> Bool {
        let q = normalize(query)
        if q.isEmpty { return true }
        return [channel.name, channel.topic, channel.description]
            .contains { normalize($0).contains(q) }
    }

    /// Se mira, no se conversa: de otros por supervisión o el canal de avisos de procesos. Android `esDeSupervision`.
    static func esDeSupervision(_ channel: ChatChannelRow) -> Bool {
        if channel.supervised { return true }
        return normalize(channel.name) == normalize("Supervisión de Actividades")
    }

    static func matchesFilter(_ channel: ChatChannelRow, _ filter: ChatListFilter, _ favorites: Set<Int64>) -> Bool {
        if filter == .supervision { return esDeSupervision(channel) }
        if esDeSupervision(channel) && !favorites.contains(channel.id) { return false }
        switch filter {
        case .todos, .supervision: return true
        case .noLeidos: return channel.unreadCount > 0 || channel.unread
        case .favoritos: return favorites.contains(channel.id)
        case .directos: return channel.isDirect
        case .canales: return !channel.isDirect
        }
    }

    static func apply(
        _ channels: [ChatChannelRow],
        query: String,
        filter: ChatListFilter,
        favorites: Set<Int64>
    ) -> [ChatChannelRow] {
        channels.filter { matchesFilter($0, filter, favorites) && matchesQuery($0, query) }
    }

    /// Cuántos entran en cada chip (sin la búsqueda de texto, para que el número
    /// no baile al escribir).
    static func count(_ channels: [ChatChannelRow], _ filter: ChatListFilter, _ favorites: Set<Int64>) -> Int {
        channels.filter { matchesFilter($0, filter, favorites) }.count
    }

    static func normalize(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased()
    }
}

/// Elemento de la conversación: divisor de fecha, divisor «Mensajes nuevos», mensaje o un envío pendiente
/// (un mensaje o una nota de voz que todavía no está en el servidor).
enum ChatConversationItem: Identifiable {
    case day(key: String, label: String)
    case unread
    case message(ChatMessageRow)
    case pendiente(ChatPendiente)

    var id: String {
        switch self {
        case .day(let key, _): return "day-\(key)"
        case .unread: return "unread-divider"
        case .message(let msg): return "m-\(msg.id)"
        case .pendiente(let pendiente): return "p-\(pendiente.id.uuidString)"
        }
    }

    /// Android `buildChatListItems`: divisor por día y, una sola vez, «Mensajes
    /// nuevos» antes del primer mensaje ajeno posterior a la última lectura.
    static func build(_ messages: [ChatMessageRow], currentUserId: Int64, unreadBoundaryAt: String?) -> [ChatConversationItem] {
        var items: [ChatConversationItem] = []
        var lastDay: String?
        var dividerShown = false
        let boundary = unreadBoundaryAt.flatMap { ChatTime.parse($0) }
        // «Hoy» / «Ayer» de los divisores salen del reloj de la app (en el demo, la mañana fija).
        let now = NxClock.now
        for msg in messages {
            let day = ChatTime.dayKey(msg.createdAt)
            if day != lastDay {
                items.append(.day(key: day, label: ChatTime.dayLabel(msg.createdAt, now: now)))
                lastDay = day
            }
            if let boundary, !dividerShown, msg.authorId != currentUserId,
               let at = ChatTime.parse(msg.createdAt), at > boundary {
                items.append(.unread)
                dividerShown = true
            }
            items.append(.message(msg))
        }
        return items
    }
}

/// Aviso de abajo de la lista de conversaciones («Silenciaste operaciones»), con su «Deshacer» opcional.
struct ChatAvisoLista: Identifiable {
    let id = UUID()
    let mensaje: String
    var deshacer: (() -> Void)?
}

/// Favoritos del chat: solo en este teléfono (Android `ChatFavoritesStore`).
private enum ChatFavoritesStore {
    private static let key = "nexara.chat.favoriteChannelIds"

    static func load() -> Set<Int64> {
        let arr = UserDefaults.standard.array(forKey: key) as? [Int] ?? []
        return Set(arr.map { Int64($0) })
    }

    static func save(_ ids: Set<Int64>) {
        UserDefaults.standard.set(ids.map { Int($0) }, forKey: key)
    }
}

@MainActor
final class ChatStore: ObservableObject {
    // MARK: Lista
    @Published private(set) var loading = true
    @Published private(set) var refreshing = false
    @Published private(set) var channels: [ChatChannelRow] = []
    @Published var error: String?
    @Published private(set) var favoriteIds: Set<Int64> = ChatFavoritesStore.load()
    @Published private(set) var loadedOnce = false

    // MARK: Conversación
    @Published private(set) var selectedChannel: ChatChannelRow?
    @Published private(set) var messages: [ChatMessageRow] = [] { didSet { scheduleLigas() } }
    @Published private(set) var hasMore = false
    @Published private(set) var loadingOlder = false
    @Published private(set) var pinnedMessages: [ChatMessageRow] = [] { didSet { scheduleLigas() } }
    @Published private(set) var unreadBoundaryAt: String?
    @Published private(set) var refreshingMessages = false
    @Published var messagesError: String?
    @Published private(set) var channelDetail: ChatChannelDetail?
    /// Mensaje al que hay que desplazar la lista (`?channel&msg`, búsqueda).
    @Published var jumpTargetId: Int64?
    @Published private(set) var typingUsers: [Int64: ChatTypingUser] = [:]

    // MARK: Hilo y respuesta
    @Published private(set) var threadRoot: ChatMessageRow? = nil { didSet { scheduleLigas() } }
    @Published private(set) var threadReplies: [ChatMessageRow] = [] { didSet { scheduleLigas() } }
    @Published private(set) var threadLoading = false
    @Published private(set) var threadError: String?
    @Published var replyTo: ChatMessageRow?

    // MARK: Envío
    @Published private(set) var sending = false

    // MARK: Sala del cliente (`ChatSala.swift`)
    /// Carriles de la sala abierta que la persona ve (vacío fuera de una sala).
    @Published private(set) var carriles: [ChatCarril] = []
    /// Carril elegido; `nil` = «Todo».
    @Published var carrilActivo: Int64?
    /// Leyendo «Todo»: a quién eligió mandar la persona; `nil` = todavía no elige.
    @Published private(set) var destinoElegido: Int64?
    /// Se intentó enviar sin elegir a quién le llega.
    @Published private(set) var faltaDestino = false
    /// Un envío que el guardia detuvo, esperando «Enviar así».
    @Published var guardiaPendiente: ChatGuardiaPendiente?
    @Published private(set) var uploading = false
    /// Mensajes y notas de voz que todavía no están en el servidor (sin señal, subiendo o con error).
    @Published private(set) var pendientes: [ChatPendiente] = [] {
        // Lo grabado que no ha salido sigue ahí aunque se cierre la app.
        didSet { if oldValue != pendientes { grabaciones.guardar(pendientes) } }
    }
    private let grabaciones: ChatGrabacionesGuardadas

    // MARK: Lista (dirección v2)
    /// Última vez que la lista se actualizó bien: la franja «Sin conexión · 09:12» la dice.
    @Published private(set) var ultimaActualizacion: Date?
    /// Aviso de abajo de la lista («Silenciaste operaciones» con su «Deshacer»).
    @Published var avisoLista: ChatAvisoLista?
    /// Mi colección; `nil` = todavía no se pide.
    @Published private(set) var stickers: [ChatStickerPropio]?
    @Published private(set) var stickersError: String?
    @Published private(set) var creandoSticker = false
    /// «Guardado en tus stickers.»
    @Published var avisoCorto: String?

    // MARK: «@ Menciones» de la lista: los mensajes donde me arrobaron (27-12-2026)
    @Published private(set) var showMentions = false
    @Published private(set) var mentions: [ChatSearchHit] = []
    @Published private(set) var mentionsLoading = false
    @Published private(set) var mentionsHayMas = false
    @Published private(set) var mentionsError: String?

    // MARK: La @ y la info de la conversación (27-12-2026)
    /// A quién se le puede poner una @ en la conversación abierta.
    @Published private(set) var mencionables: [ChatMencionable] = []
    /// La info de la conversación está a la vista (tocar el encabezado).
    @Published var verInfo = false

    // MARK: Selector «Mencionar actividad / evidencia»
    @Published var showEntityPicker = false
    @Published private(set) var entityKind = "ACTIVITY"
    @Published private(set) var entityMentions: [ChatMentionRow] = []
    @Published private(set) var entityMentionsLoading = false

    // MARK: Búsqueda (`chat/search`)
    @Published var showSearch = false
    @Published var searchQuery = ""
    @Published private(set) var searchResults: [ChatSearchHit] = []
    @Published private(set) var searchLoading = false
    @Published var searchError: String?
    /// `true` = la búsqueda se limita al canal abierto.
    @Published private(set) var searchInChannel = false

    // MARK: Ligas y asistente (paridad web, 29-10-2026)
    /// Tarjetas de las ligas ya pedidas (`POST chat/ligas`), por ref; se piden en lote.
    @Published private(set) var ligaTarjetas: [String: ChatTarjetaLiga] = [:]
    /// Conversación con el asistente de #general: solo en este teléfono, nunca en el canal.
    @Published private(set) var asistenteTurnos: [ChatTurnoAsistente] = [] { didSet { scheduleLigas() } }
    /// Propuestas de «asígnale a…» creadas, descartadas o en curso (clave `turno-índice`).
    @Published private(set) var asistentePropuestas: [String: ChatCreacionPropuesta] = [:]
    /// Texto que vuelve al redactor porque el asistente no pudo contestar.
    @Published var draftRestore: String?

    // MARK: Chat privado y grupos del asistente (16-12-2026)
    /// Qué tiene encendido el asistente (`GET chat/asistente/estado`). `nil` = aún no se sabe o el API es anterior:
    /// queda lo de siempre (`@asistente` solo en #general, con respuesta privada y sin publicar).
    @Published private(set) var asistenteEstado: ChatEstadoAsistente?
    /// El chat privado «Nexi» está abierto: ocupa el lugar de la conversación.
    @Published private(set) var asistenteAbierto = false
    /// Canales donde el asistente está contestando una mención (`modo: "grupo"`).
    @Published private(set) var asistenteContestando: Set<Int64> = []

    // MARK: Acciones de canal
    @Published var showCreateChannel = false
    @Published var showDmPicker = false
    @Published var showInviteMember = false
    @Published var showEditTopic = false
    @Published var editingMessage: ChatMessageRow?
    @Published private(set) var colleagues: [ChatColleagueRow] = []
    @Published private(set) var colleaguesLoading = false
    @Published private(set) var channelActionLoading = false
    @Published var channelActionError: String?

    let currentUserId: Int64
    private let currentUserName: String
    private var lastTypingEmitAt: Date?
    private var joinedChannelId: Int64?
    /// La pantalla está a la vista (pestaña Chat y app en primer plano).
    private(set) var screenActive = false
    /// El usuario pidió «Cargar anteriores»: al recargar se conservan.
    private var pagedOlder = false
    private var polling = false
    private var colleaguesRequest = 0
    private var entityRequest = 0
    /// Junta en una sola petición las tarjetas que piden la carga, el sondeo y el socket.
    private var ligasTask: Task<Void, Never>?
    /// Refs pedidas y sin respuesta todavía.
    private var ligasEnVuelo = Set<String>()
    /// Refs que fallaron y cuándo: se reintentan pasados 30 s, no en cada sondeo.
    private var ligasFallidas: [String: Date] = [:]
    /// Lo que el asistente contestó en su chat privado: sus ligas piden tarjeta con el mismo caché del chat.
    private var textosDelChatPrivado: [String] = []

    init() {
        let user = SessionStore.shared.currentUser
        currentUserId = Int64(user?.id ?? "") ?? 0
        currentUserName = user?.nombre ?? ""
        grabaciones = ChatGrabacionesGuardadas(usuarioId: currentUserId)
        pendientes = grabaciones.leer()
    }

    // MARK: Reglas de la ficha

    /// Silenciado según la ficha; si aún no llegó, se asume que no.
    var isMuted: Bool { channelDetail?.muted == true }

    /// Salir solo en canales de equipo: el servidor rechaza los DM y los canales
    /// `general` / `anuncios`, y una vista supervisada no es membresía.
    var canLeaveChannel: Bool {
        guard let channel = selectedChannel, !channel.isDirect else { return false }
        let slug = channelDetail?.slug.nilIfEmpty ?? channel.slug
        if slug == "general" || slug == "anuncios" { return false }
        return channelDetail?.supervised != true
    }

    /// «Agregar al grupo»: nunca en un directo ni donde solo se lee; lo demás lo decide la API.
    var puedeAgregar: Bool {
        guard let channel = selectedChannel, !channel.isDirect, let detail = channelDetail else { return false }
        return !detail.readOnly && detail.puedeAgregar
    }

    static let textoAlSalir = "Dejarás de recibir sus mensajes y desaparecerá de tu lista. Si es un canal abierto podrás volver a entrar; si es un grupo privado, alguien tendrá que agregarte."

    /// Silenciar exige membresía real: ni supervisado ni solo lectura.
    var canMuteChannel: Bool {
        guard let detail = channelDetail else { return false }
        return !detail.supervised && !detail.readOnly
    }

    /// Slug del canal abierto. La ficha manda; sin ella, el listado. Si ninguno lo
    /// trae, un canal público llamado «general» se toma por #general (el API lo
    /// vuelve a comprobar).
    var channelSlug: String? {
        guard let channel = selectedChannel else { return nil }
        if let slug = (channelDetail?.slug.nilIfEmpty ?? channel.slug.nilIfEmpty)?
            .trimmingCharacters(in: .whitespaces).nilIfEmpty {
            return slug
        }
        let nombre = channel.name.trimmingCharacters(in: .whitespaces).lowercased()
        let limpio = nombre.hasPrefix("#") ? String(nombre.dropFirst()) : nombre
        return (limpio == ChatAsistente.slugGeneral && channel.kind.uppercased() == "PUBLIC") ? limpio : nil
    }

    /// El asistente solo vive en #general.
    var isGeneral: Bool { channelSlug?.lowercased() == ChatAsistente.slugGeneral }

    /// Sala de un cliente de servicio (`servicio-<id>`).
    var esSala: Bool { ChatSalaRules.esSala(channelSlug) }

    /// A quién le llega un mensaje nuevo (`nil` fuera de una sala o si falta elegir).
    var carrilDeEnvio: ChatCarril? {
        guard esSala else { return nil }
        return ChatSalaRules.carrilDeEnvio(carriles, activo: carrilActivo, elegido: destinoElegido)
    }

    /// Sala en «Todo» sin destino elegido: un mensaje nuevo no sale.
    var sinDestino: Bool { esSala && !carriles.isEmpty && carrilDeEnvio == nil }

    /// El carril de lo que se contesta: la respuesta siempre va a ese.
    func carrilDeRespuesta(_ padreId: Int64) -> ChatCarril? {
        guard esSala else { return nil }
        let padre = [threadRoot, replyTo].compactMap { $0 }.first(where: { $0.id == padreId }) ?? messages.first(where: { $0.id == padreId })
        guard let audiencia = padre?.audienciaId else { return nil }
        return carriles.first(where: { $0.id == audiencia })
    }

    /// Otra pestaña: lo elegido en «Todo» no se arrastra.
    func cambiarCarril(_ id: Int64?) {
        carrilActivo = id
        elegirDestino(nil)
    }

    func elegirDestino(_ id: Int64?) {
        destinoElegido = id
        faltaDestino = false
    }

    func avisarFaltaDestino() {
        faltaDestino = true
        NxHaptics.tick()
    }

    /// El destino de un mensaje nuevo que ya va en camino: al cliente se vuelve a elegir en el siguiente.
    private func soltarDestino(_ destino: ChatCarril?) {
        elegirDestino(ChatSalaRules.elegidoTrasEnviar(destino))
    }

    /// La pantalla ya lo detiene antes; aquí se asegura que nada nuevo salga sin destino.
    private func detenerSinDestino(padre: Int64?) -> Bool {
        guard padre == nil, sinDestino else { return false }
        faltaDestino = true
        avisoCorto = ChatSalaRules.faltaDestino
        return true
    }

    /// Leyendo «Todo», el carril del mensaje (para su etiqueta); con un carril elegido ya se sabe cuál es.
    func carrilEtiqueta(_ mensaje: ChatMessageRow) -> ChatCarril? {
        guard esSala, carrilActivo == nil else { return nil }
        return carriles.first(where: { $0.id == mensaje.audienciaId })
    }

    /// Mueve el mensaje o manda la copia revisada (`ChatPasarCarrilSheet`). Devuelve «mueve» o «copia».
    func pasarDeCarril(
        _ mensaje: ChatMessageRow, a carrilId: Int64, texto: String?, conAdjunto: Bool?, confirmarGuardia: Bool
    ) async throws -> String {
        let r = try await ChatRepository.shared.pasarDeCarril(
            messageId: mensaje.id, carrilId: carrilId, texto: texto, conAdjunto: conAdjunto, confirmarGuardia: confirmarGuardia
        )
        if r.mensaje.id > 0, selectedChannel?.id == mensaje.channelId { messages = merge(messages, [r.mensaje]) }
        return r.modo
    }

    private func cargarCarriles(channelId: Int64) async {
        guard let lista = try? await ChatRepository.shared.audiencias(channelId: channelId),
              selectedChannel?.id == channelId else { return }
        carriles = lista
        carrilActivo = ChatSalaRules.carrilInicial(lista)
    }

    var conversationItems: [ChatConversationItem] {
        let visibles = esSala ? ChatSalaRules.filtrar(messages, carril: carrilActivo) : messages
        var items = ChatConversationItem.build(visibles, currentUserId: currentUserId, unreadBoundaryAt: unreadBoundaryAt)
        // Lo pendiente de ESTE canal va al final, con su reloj (las respuestas de hilo se ven en el hilo).
        for pendiente in pendientes where pendiente.channelId == selectedChannel?.id && pendiente.parentId == nil {
            items.append(.pendiente(pendiente))
        }
        return items
    }

    /// En un mensaje directo, la otra persona (para «Crear actividad desde este mensaje»).
    var interlocutorId: Int64? {
        guard selectedChannel?.isDirect == true else { return nil }
        return channelDetail?.members.first(where: { $0.id != currentUserId && $0.id > 0 })?.id
    }

    // MARK: Lista de canales

    private func sorted(_ list: [ChatChannelRow]) -> [ChatChannelRow] {
        list.filter { favoriteIds.contains($0.id) } + list.filter { !favoriteIds.contains($0.id) }
    }

    func loadChannels() async {
        loading = true
        error = nil
        do {
            channels = sorted(try await ChatRepository.shared.channels())
            loadedOnce = true
            ultimaActualizacion = NxClock.now
        } catch {
            self.error = error.toUserMessage()
        }
        loading = false
    }

    func refreshChannels() async {
        refreshing = true
        error = nil
        do {
            let list = try await ChatRepository.shared.channels()
            if let current = selectedChannel, let fresh = list.first(where: { $0.id == current.id }) {
                var updated = fresh
                if let detail = channelDetail, detail.id == fresh.id { updated = fresh.merged(with: detail) }
                selectedChannel = updated
            }
            channels = sorted(list)
            loading = false
            loadedOnce = true
            ultimaActualizacion = NxClock.now
        } catch {
            self.error = error.toUserMessage()
        }
        refreshing = false
    }

    func toggleFavorite(_ channelId: Int64) {
        if favoriteIds.contains(channelId) {
            favoriteIds.remove(channelId)
        } else {
            favoriteIds.insert(channelId)
        }
        ChatFavoritesStore.save(favoriteIds)
        channels = sorted(channels)
    }

    /// Deslizar o mantener pulsada una conversación → «Leído». La lista lo refleja al instante y el servidor se
    /// entera después (`PATCH chat/channels/:id/read`, que falla en silencio como en Android).
    func marcarLeido(_ channelId: Int64) {
        guard channels.contains(where: { $0.id == channelId && ($0.unreadCount > 0 || $0.unread) }) else { return }
        markChannelRead(channelId)
        Task { await ChatRepository.shared.markRead(channelId: channelId) }
    }

    /// Deslizar o mantener pulsada una conversación → «Silenciar» / «Activar sonido». Se refleja al instante y,
    /// si el servidor lo rechaza, vuelve a como estaba y lo dice. El aviso de abajo trae el «Deshacer».
    func alternarSilencio(_ channelId: Int64) {
        guard let canal = channels.first(where: { $0.id == channelId }),
              ChatV2Rules.puedeSilenciar(supervisado: canal.supervised, soloLectura: canal.readOnly) else { return }
        let objetivo = !canal.muted
        asignarSilencio(channelId, silenciado: objetivo)
        Task {
            do {
                let detalle = try await ChatRepository.shared.setChannelMuted(channelId: channelId, muted: objetivo)
                asignarSilencio(channelId, silenciado: detalle.muted)
                if selectedChannel?.id == channelId { channelDetail = detalle }
                avisoLista = ChatAvisoLista(
                    mensaje: ChatV2Rules.avisoDeSilencio(nombre: canal.name, silenciado: detalle.muted),
                    deshacer: { [weak self] in self?.alternarSilencio(channelId) }
                )
            } catch {
                asignarSilencio(channelId, silenciado: !objetivo)
                self.error = error.toUserMessage(
                    fallback: objetivo ? "No se pudo silenciar \(canal.name)" : "No se pudo reactivar \(canal.name)"
                )
            }
        }
    }

    private func asignarSilencio(_ channelId: Int64, silenciado: Bool) {
        channels = channels.map { canal in
            guard canal.id == channelId else { return canal }
            var copia = canal
            copia.muted = silenciado
            return copia
        }
    }

    // MARK: Pantalla visible, sala del socket y presencia

    /// La pestaña Chat se ve (o deja de verse). Android: `ON_RESUME` / `ON_PAUSE`.
    func setScreenActive(_ active: Bool) {
        guard active != screenActive else { return }
        screenActive = active
        RealtimeBus.shared.emitChat("chat:presence", ["status": active ? "online" : "away"])
        if active, let id = selectedChannel?.id {
            // Conversación visible: su push no se muestra.
            ActiveConversation.shared.set(id)
            joinRoom(id)
            Task { await pollNewMessages() }
        } else {
            ActiveConversation.shared.clear()
        }
    }

    private func joinRoom(_ channelId: Int64) {
        if let current = joinedChannelId, current != channelId {
            RealtimeBus.shared.emitChat("chat:leave", ["channelId": current])
        }
        RealtimeBus.shared.emitChat("chat:join", ["channelId": channelId])
        joinedChannelId = channelId
    }

    private func leaveRoom() {
        if let current = joinedChannelId {
            RealtimeBus.shared.emitChat("chat:leave", ["channelId": current])
        }
        joinedChannelId = nil
    }

    // MARK: Abrir y cerrar conversación

    func selectChannel(_ channel: ChatChannelRow) {
        openChannel(channel, aroundMessageId: nil, openThreadOf: nil)
    }

    /// Abre el canal. Con `aroundMessageId` trae la ventana centrada en ese
    /// mensaje (enlace o búsqueda); con `openThreadOf` abre además ese hilo.
    func openChannel(_ channel: ChatChannelRow, aroundMessageId: Int64?, openThreadOf: Int64?) {
        joinRoom(channel.id)
        selectedChannel = channel
        // Un canal y el chat privado no se ven a la vez (así se abre un directo desde el chat privado).
        if asistenteAbierto { asistenteAbierto = false }
        textosDelChatPrivado = []
        messages = []
        hasMore = false
        pagedOlder = false
        pinnedMessages = []
        unreadBoundaryAt = channel.lastReadAt.nilIfEmpty
        messagesError = nil
        threadRoot = nil
        threadReplies = []
        threadError = nil
        replyTo = nil
        typingUsers = [:]
        channelDetail = nil
        showSearch = false
        searchResults = []
        searchError = nil
        jumpTargetId = nil
        channelActionError = nil
        carriles = []
        carrilActivo = nil
        elegirDestino(nil)
        guardiaPendiente = nil
        verInfo = false
        mencionables = []
        Task { await cargarMencionables(channel.id) }
        if ChatSalaRules.esSala(channel.slug) { Task { await cargarCarriles(channelId: channel.id) } }
        if screenActive { ActiveConversation.shared.set(channel.id) }
        Task {
            if let around = aroundMessageId, around > 0 {
                await jumpToMessage(channelId: channel.id, messageId: around, markRead: true)
            } else {
                await refreshMessages(channelId: channel.id, markRead: true)
            }
            if let rootId = openThreadOf, rootId > 0, selectedChannel?.id == channel.id,
               let root = messages.first(where: { $0.id == rootId }) {
                openThread(root)
            }
        }
        Task { await loadChannelDetail(channel.id) }
    }

    /// Enlace o push a un canal (`?channel&msg`). Android abre el hilo del mensaje
    /// enlazado; si el canal no está en la lista se intenta con su ficha.
    func openFromLink(channelId: Int64, messageId: Int64?) async {
        guard channelId > 0 else { return }
        let msg = (messageId ?? 0) > 0 ? messageId : nil
        if let channel = channels.first(where: { $0.id == channelId }) {
            openChannel(channel, aroundMessageId: msg, openThreadOf: msg)
            return
        }
        guard let detail = try? await ChatRepository.shared.channelDetail(channelId: channelId), detail.id > 0 else { return }
        let channel = ChatChannelRow(raw: detail.raw)
        openChannel(channel, aroundMessageId: msg, openThreadOf: msg)
    }

    func clearChannel() {
        guard selectedChannel != nil else { return }
        leaveRoom()
        ActiveConversation.shared.clear()
        selectedChannel = nil
        unreadBoundaryAt = nil
        messagesError = nil
        threadRoot = nil
        threadReplies = []
        threadError = nil
        replyTo = nil
        typingUsers = [:]
        channelDetail = nil
        // La búsqueda sobrevive al cierre solo si era global.
        let wasGlobal = showSearch && !searchInChannel
        if searchInChannel { searchResults = [] }
        showSearch = wasGlobal
        searchInChannel = false
        jumpTargetId = nil
        showEntityPicker = false
        editingMessage = nil
        showInviteMember = false
        showEditTopic = false
        verInfo = false
        mencionables = []
    }

    // MARK: Info de la conversación y la @ (27-12-2026)

    private func cargarMencionables(_ channelId: Int64) async {
        guard let lista = try? await ChatRepository.shared.mencionables(channelId: channelId),
              selectedChannel?.id == channelId else { return }
        mencionables = lista
    }

    /// Tocar la foto de un grupo en la lista: abre la conversación con su info encima.
    func abrirInfo(de channel: ChatChannelRow) {
        selectChannel(channel)
        Task {
            // La hoja se presenta cuando la conversación ya terminó de entrar.
            try? await Task.sleep(for: .milliseconds(600))
            if selectedChannel?.id == channel.id { verInfo = true }
        }
    }

    /// «Ver en el chat» desde lo compartido: va al mensaje y, si es una respuesta, abre su hilo.
    func irAlMensaje(canalId: Int64, mensajeId: Int64, padreId: Int64?) async {
        guard selectedChannel?.id == canalId else { return }
        let objetivo = padreId ?? mensajeId
        if messages.contains(where: { $0.id == objetivo }) {
            jumpTargetId = objetivo
        } else {
            await jumpToMessage(channelId: canalId, messageId: objetivo)
        }
        if let padreId, let raiz = messages.first(where: { $0.id == padreId }) { openThread(raiz) }
    }

    // MARK: Mensajes

    private func merge(_ existing: [ChatMessageRow], _ incoming: [ChatMessageRow]) -> [ChatMessageRow] {
        guard !incoming.isEmpty else { return existing }
        var byId: [Int64: ChatMessageRow] = [:]
        for msg in existing { byId[msg.id] = msg }
        for msg in incoming { byId[msg.id] = msg }
        return byId.values.sorted { $0.id < $1.id }
    }

    private func markChannelRead(_ channelId: Int64) {
        let now = NxFormat.isoString(NxClock.now)
        channels = channels.map { channel in
            guard channel.id == channelId else { return channel }
            var copy = channel
            copy.unreadCount = 0
            copy.unread = false
            copy.lastReadAt = now
            return copy
        }
        if selectedChannel?.id == channelId {
            selectedChannel?.unreadCount = 0
            selectedChannel?.unread = false
        }
    }

    /// Recarga la última página, los fijados y, si hay hilo abierto, sus respuestas.
    func refreshMessages(channelId: Int64? = nil, markRead: Bool = false) async {
        guard let id = channelId ?? selectedChannel?.id else { return }
        let threadParentId = threadRoot?.id
        refreshingMessages = true
        messagesError = nil
        do {
            let page = try await ChatRepository.shared.listMessages(channelId: id)
            let pins = try await ChatRepository.shared.listPins(channelId: id)
            var replies: [ChatMessageRow]?
            if let threadParentId {
                replies = try await ChatRepository.shared.listMessages(channelId: id, limit: 100, parentId: threadParentId).messages
            }
            if markRead { await ChatRepository.shared.markRead(channelId: id) }
            guard selectedChannel?.id == id else {
                refreshingMessages = false
                return
            }
            if pagedOlder, let newest = page.messages.first?.id {
                // Con páginas viejas ya cargadas se conservan las anteriores a esta.
                messages = merge(messages.filter { $0.id < newest }, page.messages)
            } else {
                messages = page.messages
                hasMore = page.hasMore
            }
            pinnedMessages = pins
            if let replies, threadRoot?.id == threadParentId { threadReplies = replies }
            if markRead { markChannelRead(id) }
        } catch {
            if selectedChannel?.id == id { messagesError = error.toUserMessage() }
        }
        refreshingMessages = false
    }

    /// Sondeo de 3 s (además del socket): solo agrega lo nuevo.
    func pollNewMessages() async {
        guard let id = selectedChannel?.id, !refreshingMessages, !polling else { return }
        polling = true
        defer { polling = false }
        do {
            let afterId = messages.map(\.id).max()
            let page = try await ChatRepository.shared.listMessages(channelId: id)
            let fresh = afterId.map { after in page.messages.filter { $0.id > after } } ?? page.messages
            var freshReplies: [ChatMessageRow] = []
            if let parentId = threadRoot?.id {
                let afterReply = threadReplies.map(\.id).max()
                let replies = try await ChatRepository.shared.listMessages(channelId: id, limit: 100, parentId: parentId).messages
                freshReplies = afterReply.map { after in replies.filter { $0.id > after } } ?? replies
            }
            guard selectedChannel?.id == id else { return }
            if !fresh.isEmpty {
                messages = merge(messages, fresh)
                // Lo que se ve en pantalla queda leído: sin esto, con el socket
                // caído, el canal volvía a la lista con su contador viejo.
                if screenActive, fresh.contains(where: { $0.authorId != currentUserId }) {
                    await ChatRepository.shared.markRead(channelId: id)
                    markChannelRead(id)
                }
            }
            if !freshReplies.isEmpty { threadReplies = merge(threadReplies, freshReplies) }
        } catch {
            // El sondeo falla en silencio; el error se ve al recargar a mano.
        }
    }

    /// «Cargar anteriores» (la web lo tiene): página previa con `beforeId`.
    func loadOlder() async {
        guard let id = selectedChannel?.id, hasMore, !loadingOlder,
              let oldest = messages.map(\.id).min() else { return }
        loadingOlder = true
        do {
            let page = try await ChatRepository.shared.listMessages(channelId: id, beforeId: oldest)
            guard selectedChannel?.id == id else {
                loadingOlder = false
                return
            }
            messages = merge(messages, page.messages)
            hasMore = page.hasMore
            pagedOlder = true
        } catch {
            messagesError = error.toUserMessage()
        }
        loadingOlder = false
    }

    /// Ventana centrada en un mensaje que puede no estar en la última página.
    func jumpToMessage(channelId: Int64, messageId: Int64, markRead: Bool = false) async {
        guard messageId > 0 else { return }
        refreshingMessages = true
        messagesError = nil
        do {
            let page = try await ChatRepository.shared.listMessages(channelId: channelId, aroundId: messageId)
            let pins = try await ChatRepository.shared.listPins(channelId: channelId)
            if markRead { await ChatRepository.shared.markRead(channelId: channelId) }
            guard selectedChannel?.id == channelId else {
                refreshingMessages = false
                return
            }
            messages = page.messages
            hasMore = page.hasMore
            pagedOlder = false
            pinnedMessages = pins
            jumpTargetId = messageId
            if markRead { markChannelRead(channelId) }
        } catch {
            messagesError = error.toUserMessage()
        }
        refreshingMessages = false
    }

    // MARK: Hilos

    func openThread(_ msg: ChatMessageRow) {
        guard let channelId = selectedChannel?.id else { return }
        threadRoot = msg
        threadReplies = []
        threadError = nil
        replyTo = nil
        Task { await loadThreadReplies(channelId: channelId, parentId: msg.id) }
    }

    func closeThread() {
        threadRoot = nil
        threadReplies = []
        threadError = nil
        replyTo = nil
    }

    func loadThreadReplies(channelId: Int64, parentId: Int64) async {
        threadLoading = true
        threadError = nil
        do {
            let page = try await ChatRepository.shared.listMessages(channelId: channelId, limit: 100, parentId: parentId)
            if threadRoot?.id == parentId { threadReplies = page.messages }
        } catch {
            threadError = error.toUserMessage()
        }
        threadLoading = false
    }

    /// «Responder»: abre el hilo del mensaje (o de su raíz) y deja la respuesta apuntada.
    func replyToMessage(_ msg: ChatMessageRow) {
        let root: ChatMessageRow?
        if let parentId = msg.parentId {
            root = messages.first(where: { $0.id == parentId }) ?? (threadRoot?.id == parentId ? threadRoot : nil)
        } else {
            root = msg
        }
        guard let root else { return }
        if threadRoot?.id != root.id { openThread(root) }
        replyTo = root
    }

    // MARK: Menciones

    func toggleShowMentions() {
        showMentions.toggle()
        if showMentions { Task { await loadMentions() } }
    }

    func loadMentions(mas: Bool = false) async {
        guard !mentionsLoading else { return }
        mentionsLoading = true
        mentionsError = nil
        do {
            let pagina = try await ChatRepository.shared.misMenciones(antesDe: mas ? mentions.last?.id : nil)
            let previos = mas ? mentions : []
            let vistos = Set(previos.map(\.id))
            mentions = previos + pagina.mensajes.filter { !vistos.contains($0.id) }
            mentionsHayMas = pagina.hayMas
        } catch {
            mentionsError = error.toUserMessage(fallback: "No se pudieron cargar tus menciones")
        }
        mentionsLoading = false
    }

    /// Abre la conversación en el mensaje donde me arrobaron; si ya no se puede, lo dice ahí mismo.
    func abrirMencion(_ hit: ChatSearchHit) async {
        searchError = nil
        await openSearchHit(hit)
        if let motivo = searchError {
            mentionsError = motivo
            searchError = nil
        }
    }

    func openEntityPicker(kind: String) {
        entityKind = kind
        entityMentions = []
        showEntityPicker = true
        Task { await loadEntityMentions(query: nil) }
    }

    func setEntityKind(_ kind: String) {
        entityKind = kind
        entityMentions = []
        Task { await loadEntityMentions(query: nil) }
    }

    func loadEntityMentions(query: String?) async {
        entityRequest += 1
        let request = entityRequest
        let kind = entityKind
        entityMentionsLoading = true
        let list = try? await ChatRepository.shared.mentions(query: query, kind: kind)
        guard request == entityRequest else { return }
        if let list { entityMentions = list }
        entityMentionsLoading = false
    }

    // MARK: Enviar

    /// Envía el texto. Sin `parentId` explícito va al hilo abierto o a la
    /// respuesta apuntada. Devuelve `false` si no salió (el borrador se repone).
    @discardableResult
    func send(_ text: String, parentId: Int64? = nil, confirmado: Bool = false) async -> Bool {
        guard let channel = selectedChannel else { return false }
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return false }
        let effectiveParent = parentId ?? threadRoot?.id ?? replyTo?.id
        // Sala del cliente: un mensaje nuevo cae en el carril elegido; una respuesta hereda el de su padre (API).
        guard !detenerSinDestino(padre: effectiveParent) else { return false }
        let carril: ChatCarril?
        if let effectiveParent { carril = carrilDeRespuesta(effectiveParent) } else { carril = carrilDeEnvio }
        if let carril, carril.externa, !confirmado,
           let motivos = try? await ChatRepository.shared.guardiaCliente(texto: clean), !motivos.isEmpty {
            // Si la revisión previa falla, la API igual la hace al enviar y lo detiene.
            guardiaPendiente = ChatGuardiaPendiente(texto: clean, parentId: effectiveParent, carril: carril, motivos: motivos)
            return false
        }
        // Lo que se le dice a `@asistente`. Con un API anterior, en #general no se publica: va al asistente y solo
        // lo ve quien pregunta (si falla, el texto vuelve al redactor, `draftRestore`). Con los grupos encendidos se
        // publica como cualquier mensaje y después se le pregunta.
        let destino = ChatAsistente.destino(
            clean, slug: channelSlug, parentId: effectiveParent, conAdjunto: false, estado: asistenteEstado
        )
        if destino == .preguntarSinPublicar {
            preguntarAsistente(clean, channelId: channel.id)
            return true
        }
        sending = true
        let audiencia = effectiveParent == nil ? carril?.id : nil
        if effectiveParent == nil { soltarDestino(carril) }
        do {
            let msg = try await ChatRepository.shared.postMessage(
                channelId: channel.id, body: clean, parentId: effectiveParent,
                audienciaId: audiencia, confirmarGuardia: confirmado
            )
            if msg.id <= 0 {
                // Sin señal: `ApiClient` lo guardó en la cola y lo manda al volver la conexión. Se ve en la
                // conversación con su reloj; no se recarga (sin red solo daría un error encima).
                agregarPendiente(ChatPendiente(
                    id: UUID(), channelId: channel.id, parentId: effectiveParent, tipo: .texto, texto: clean,
                    archivo: nil, nombreArchivo: "", duracionMs: 0, estado: .enCola, creadoEn: NxClock.now,
                    audienciaId: audiencia
                ))
                replyTo = nil
                sending = false
                return true
            }
            applySent(msg, parentId: effectiveParent)
            sending = false
            // Solo con el mensaje ya publicado: uno en cola (sin señal) salió arriba y no pregunta nada.
            if destino == .publicarYPreguntar { preguntarEnGrupo(clean, channelId: channel.id) }
            await refreshMessages(channelId: channel.id)
            return true
        } catch {
            sending = false
            messagesError = error.toUserMessage()
            return false
        }
    }

    /// «Enviar así» en el aviso del guardia: manda el texto detenido tal cual, ya confirmado.
    @discardableResult
    func enviarPeseAlGuardia() async -> Bool {
        guard let pendiente = guardiaPendiente else { return false }
        guardiaPendiente = nil
        // El aviso es modal: el carril elegido sigue siendo el del texto detenido.
        return await send(pendiente.texto, parentId: pendiente.parentId, confirmado: true)
    }

    // MARK: Pendientes y notas de voz (dirección v2)

    private func agregarPendiente(_ pendiente: ChatPendiente) {
        pendientes.append(pendiente)
    }

    private func actualizarPendiente(_ id: UUID, _ cambio: (inout ChatPendiente) -> Void) {
        pendientes = pendientes.map { item in
            guard item.id == id else { return item }
            var copia = item
            cambio(&copia)
            return copia
        }
    }

    private func quitarPendiente(_ id: UUID) {
        if let item = pendientes.first(where: { $0.id == id }), let archivo = item.archivo {
            try? FileManager.default.removeItem(at: archivo)
        }
        pendientes.removeAll { $0.id == id }
    }

    /// Una nota de voz grabada: aparece al instante como «Subiendo la nota…», se sube como adjunto de audio
    /// (`POST chat/upload`) y se manda como mensaje con ese adjunto. Si falla, queda con «Reintentar».
    func enviarNota(_ nota: ChatNotaGrabada) {
        guard let channel = selectedChannel else { return }
        let ahoraMs = Int64(Date().timeIntervalSince1970 * 1000)
        let pendiente = ChatPendiente(
            id: UUID(),
            channelId: channel.id,
            parentId: threadRoot?.id ?? replyTo?.id,
            tipo: .nota,
            texto: "",
            archivo: grabaciones.mudar(nota.archivo),
            nombreArchivo: ChatV2Rules.nombreDeArchivo(ahoraMs: ahoraMs, duracionMs: nota.duracionMs),
            duracionMs: nota.duracionMs,
            estado: .enviando,
            creadoEn: NxClock.now,
            audienciaId: (threadRoot?.id ?? replyTo?.id) == nil ? carrilDeEnvio?.id : nil
        )
        mandarGrabacion(pendiente)
    }

    /// Si se pasó a «Todo» mientras grababa, la grabación espera en la conversación a que elija a quién le llega.
    private func mandarGrabacion(_ pendiente: ChatPendiente) {
        agregarPendiente(pendiente)
        if detenerSinDestino(padre: pendiente.parentId) {
            actualizarPendiente(pendiente.id) { $0.estado = .fallo(ChatSalaRules.faltaDestino) }
            return
        }
        if pendiente.parentId == nil { soltarDestino(carrilDeEnvio) }
        replyTo = nil
        Task { await subirNota(pendiente.id) }
    }

    /// Un mensaje de video ya revisado: sale igual que una nota de voz, con su «Subiendo…» y su «Reintentar».
    func enviarVideo(_ video: ChatVideoGrabado) {
        guard let channel = selectedChannel else { return }
        let padre = threadRoot?.id ?? replyTo?.id
        let pendiente = ChatPendiente(
            id: UUID(),
            channelId: channel.id,
            parentId: padre,
            tipo: .video,
            texto: "",
            archivo: grabaciones.mudar(video.archivo),
            nombreArchivo: "mensaje-de-video.mp4",
            duracionMs: video.duracionMs,
            estado: .enviando,
            creadoEn: NxClock.now,
            audienciaId: padre == nil ? carrilDeEnvio?.id : nil
        )
        mandarGrabacion(pendiente)
    }

    // MARK: Stickers

    func cargarStickers() async {
        stickersError = nil
        do {
            stickers = try await ChatRepository.shared.stickers()
        } catch {
            stickersError = error.toUserMessage(fallback: "No se pudieron leer tus stickers")
        }
    }

    func crearSticker(png: Data, forma: String) async -> Bool {
        guard !creandoSticker else { return false }
        creandoSticker = true
        stickersError = nil
        defer { creandoSticker = false }
        do {
            agregarSticker(try await ChatRepository.shared.crearSticker(png: png, forma: forma))
            return true
        } catch {
            stickersError = error.toUserMessage(fallback: "No se pudo crear el sticker")
            return false
        }
    }

    func quitarSticker(_ sticker: ChatStickerPropio) async {
        let antes = stickers
        stickersError = nil
        stickers?.removeAll { $0.id == sticker.id }
        do {
            try await ChatRepository.shared.quitarSticker(id: sticker.id)
        } catch {
            stickers = antes
            stickersError = error.toUserMessage(fallback: "No se pudo quitar el sticker")
        }
    }

    /// El sticker que mandó alguien, a los míos.
    func guardarSticker(_ msg: ChatMessageRow) async {
        do {
            agregarSticker(try await ChatRepository.shared.guardarSticker(messageId: msg.id))
            avisoCorto = "Guardado en tus stickers."
        } catch {
            avisoCorto = error.toUserMessage(fallback: "No se pudo guardar el sticker")
        }
    }

    private func agregarSticker(_ nuevo: ChatStickerPropio) {
        guard stickers != nil, nuevo.id > 0 else { return }
        stickers = [nuevo] + (stickers ?? []).filter { $0.id != nuevo.id }
    }

    func enviarSticker(_ sticker: ChatStickerPropio) async {
        guard let channel = selectedChannel else { return }
        let padre = threadRoot?.id ?? replyTo?.id
        guard !detenerSinDestino(padre: padre) else { return }
        let destino = padre == nil ? carrilDeEnvio : nil
        if padre == nil { soltarDestino(destino) }
        do {
            let msg = try await ChatRepository.shared.postMessage(
                channelId: channel.id,
                body: "",
                parentId: padre,
                attachmentUrl: sticker.url,
                attachmentName: ChatMedios.nombreSticker,
                audienciaId: destino?.id
            )
            replyTo = nil
            applySent(msg, parentId: padre)
            await refreshMessages(channelId: channel.id)
        } catch {
            avisoCorto = error.toUserMessage(fallback: "No se pudo enviar el sticker")
        }
    }

    /// Reintenta lo que quedó con error (o esperando señal).
    func reintentarPendiente(_ id: UUID) {
        guard let pendiente = pendientes.first(where: { $0.id == id }) else { return }
        if pendiente.estado == .fallo(ChatSalaRules.faltaDestino) {
            guard selectedChannel?.id == pendiente.channelId, let destino = carrilDeEnvio else { return avisarFaltaDestino() }
            actualizarPendiente(id) { $0.audienciaId = destino.id }
            soltarDestino(destino)
        }
        actualizarPendiente(id) { $0.estado = .enviando }
        switch pendiente.tipo {
        case .nota, .video:
            Task { await subirNota(id) }
        case .texto:
            Task {
                do {
                    let msg = try await ChatRepository.shared.postMessage(
                        channelId: pendiente.channelId, body: pendiente.texto, parentId: pendiente.parentId,
                        audienciaId: pendiente.audienciaId
                    )
                    if msg.id > 0 {
                        quitarPendiente(id)
                        applySent(msg, parentId: pendiente.parentId)
                        await refreshMessages(channelId: pendiente.channelId)
                    } else {
                        actualizarPendiente(id) { $0.estado = .enCola }
                    }
                } catch {
                    actualizarPendiente(id) { $0.estado = .fallo(error.toUserMessage(fallback: "No se pudo enviar")) }
                }
            }
        }
    }

    func descartarPendiente(_ id: UUID) {
        quitarPendiente(id)
    }

    private func subirNota(_ id: UUID) async {
        guard let pendiente = pendientes.first(where: { $0.id == id }), let archivo = pendiente.archivo else { return }
        // Sin señal no se intenta: el archivo se queda en el teléfono y se reintenta al volver la conexión.
        guard NetworkMonitor.shared.isOnline else {
            actualizarPendiente(id) { $0.estado = .fallo("Sin conexión. Toca Reintentar cuando haya señal.") }
            return
        }
        do {
            // La duración real de la grabación viaja al subir el audio y otra vez al crear el mensaje. Si el
            // mensaje se encola sin señal, el JSON guardado ya lleva `duracionMs`.
            let duracion = ChatV2Rules.duracionParaApi(pendiente.duracionMs)
            let subida: ChatPendiente.Subida
            if let hecha = pendiente.subida {
                subida = hecha
            } else {
                let datos = try Data(contentsOf: archivo)
                let r = pendiente.tipo == .video
                    ? try await ChatRepository.shared.subirVideo(data: datos, duracionMs: pendiente.duracionMs)
                    : try await ChatRepository.shared.uploadAttachment(
                        data: datos, fileName: pendiente.nombreArchivo, mimeType: "audio/mp4", duracionMs: duracion
                    )
                subida = ChatPendiente.Subida(url: r.url, nombre: r.name, duracionMs: r.duracionMs)
                actualizarPendiente(id) { $0.subida = subida }
            }
            let msg = try await ChatRepository.shared.postMessage(
                channelId: pendiente.channelId,
                body: "",
                parentId: pendiente.parentId,
                attachmentUrl: subida.url,
                attachmentName: subida.nombre,
                duracionMs: duracion ?? subida.duracionMs,
                audienciaId: pendiente.audienciaId
            )
            quitarPendiente(id)
            if msg.id > 0 { applySent(msg, parentId: pendiente.parentId) }
            NxHaptics.exito()
            await refreshMessages(channelId: pendiente.channelId)
        } catch {
            actualizarPendiente(id) {
                $0.estado = .fallo(error.toUserMessage(fallback: pendiente.tipo == .video ? "No se pudo enviar el video" : "No se pudo enviar la nota de voz"))
            }
        }
    }

    /// La cola sin conexión cambió: sin nada pendiente, los mensajes guardados ya salieron (el socket los trae
    /// de vuelta), así que se quitan y se recarga la conversación.
    func colaCambio(pendientesEnCola: Int) {
        guard pendientesEnCola == 0 else { return }
        let guardados = pendientes.filter { $0.estado == .enCola }
        guard !guardados.isEmpty else { return }
        let ids = Set(guardados.map(\.id))
        pendientes.removeAll { ids.contains($0.id) }
        if let id = selectedChannel?.id {
            Task { await refreshMessages(channelId: id) }
        }
    }

    /// Reintenta las notas que esperaban señal.
    func reintentarNotasPendientes() {
        // La que espera a que se elija a quién le llega no sale sola.
        for item in pendientes where item.tipo != .texto && item.estado != .fallo(ChatSalaRules.faltaDestino) {
            if case .fallo = item.estado { reintentarPendiente(item.id) }
        }
    }

    /// Después de aprobar una cotización desde su tarjeta: se vuelve a pedir esa tarjeta para que diga «Aprobada».
    func recargarLiga(_ ref: String) async {
        guard let mapa = try? await ChatRepository.shared.ligas(refs: [ref]), let tarjeta = mapa[ref] else { return }
        var nuevas = ligaTarjetas
        nuevas[ref] = tarjeta
        ligaTarjetas = nuevas
    }

    /// Sube el adjunto (`chat/upload`) y lo manda con el texto que hubiera.
    @discardableResult
    func uploadAndSend(data: Data, fileName: String, mimeType: String, text: String, parentId: Int64? = nil) async -> Bool {
        guard let channel = selectedChannel else { return false }
        let effectiveParent = parentId ?? threadRoot?.id ?? replyTo?.id
        guard !detenerSinDestino(padre: effectiveParent) else { return false }
        // El destino se fija antes de subir: cambiar de pestaña mientras sube no lo manda a otro lado.
        let destino = effectiveParent == nil ? carrilDeEnvio : nil
        if effectiveParent == nil { soltarDestino(destino) }
        uploading = true
        messagesError = nil
        do {
            let upload = try await ChatRepository.shared.uploadAttachment(data: data, fileName: fileName, mimeType: mimeType)
            let msg = try await ChatRepository.shared.postMessage(
                channelId: channel.id,
                body: text,
                parentId: effectiveParent,
                attachmentUrl: upload.url,
                attachmentName: upload.name,
                audienciaId: destino?.id
            )
            applySent(msg, parentId: effectiveParent)
            uploading = false
            await refreshMessages(channelId: channel.id)
            return true
        } catch {
            uploading = false
            messagesError = error.toUserMessage(fallback: "No se pudo enviar el adjunto")
            return false
        }
    }

    private func applySent(_ msg: ChatMessageRow, parentId: Int64?) {
        if let parentId {
            messages = messages.map { item in
                guard item.id == parentId else { return item }
                var copy = item
                copy.replyCount += 1
                return copy
            }
            if threadRoot?.id == parentId {
                if msg.id > 0 { threadReplies = merge(threadReplies, [msg]) }
                threadRoot?.replyCount += 1
            }
        } else if msg.id > 0 {
            messages = merge(messages, [msg])
        }
        replyTo = nil
    }

    // MARK: Tarjetas de las ligas

    /// Pide las tarjetas de todo lo que hay en pantalla (mensajes, hilo, fijados y
    /// respuestas del asistente) en una sola llamada cada vez que cambia, como la
    /// web junta las de una página.
    private func scheduleLigas() {
        ligasTask?.cancel()
        ligasTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(60))
            guard !Task.isCancelled else { return }
            await self?.ensureLigas()
        }
    }

    private func ensureLigas() async {
        var bodies = messages.map(\.body)
        if let root = threadRoot { bodies.append(root.body) }
        bodies += threadReplies.map(\.body)
        bodies += pinnedMessages.map(\.body)
        bodies += asistenteTurnos.compactMap { $0.respuesta?.texto }
        bodies += textosDelChatPrivado
        let ahora = Date()
        let faltan = ChatLigas.refsDeMensajes(bodies).filter { ref in
            if ligasEnVuelo.contains(ref) { return false }
            if let fallo = ligasFallidas[ref] { return ahora.timeIntervalSince(fallo) >= 30 }
            return ligaTarjetas[ref] == nil
        }
        guard !faltan.isEmpty else { return }
        ligasEnVuelo.formUnion(faltan)
        // Petición aparte: si llega otro cambio mientras viaja, no se cancela a medias.
        let mapa = await Task { (try? await ChatRepository.shared.ligas(refs: faltan)) ?? [:] }.value
        ligasEnVuelo.subtract(faltan)
        var nuevas = ligaTarjetas
        for ref in faltan {
            if let tarjeta = mapa[ref] {
                nuevas[ref] = tarjeta
                ligasFallidas[ref] = nil
            } else {
                ligasFallidas[ref] = Date()
                // Lo que falló por red no pisa una tarjeta buena que ya hubiera.
                if nuevas[ref]?.acceso != true { nuevas[ref] = ChatLigas.tarjetaSinCargar(ref) }
            }
        }
        ligaTarjetas = nuevas
    }

    // MARK: Asistente en un canal

    /// Pregunta privada al asistente desde un canal (`POST chat/asistente`). Nada se publica; la respuesta solo se ve
    /// en el panel de este teléfono. Con el chat privado encendido va con `modo: "privado"` y queda guardada en él;
    /// con un API anterior es la de siempre. Si el API falla, el aviso queda en el panel y el texto vuelve al redactor.
    func preguntarAsistente(_ texto: String, channelId: Int64) {
        let id = "a-\(Int(Date().timeIntervalSince1970 * 1000))-\(Int.random(in: 1000...9999))"
        agregarTurno(ChatTurnoAsistente(id: id, pregunta: texto, estado: .esperando, canalId: channelId))
        let modo = asistenteEstado?.privado == true ? ChatAsistente.modoPrivado : nil
        Task {
            do {
                let respuesta = try await ChatRepository.shared.preguntarAsistente(
                    texto: texto, channelId: channelId, modo: modo
                )
                actualizarTurno(id) { turno in
                    turno.estado = .listo
                    turno.respuesta = respuesta
                }
                // Le queda una pregunta abierta menos (o las mismas, si la contestó el código).
                await refrescarEstadoAsistente()
            } catch {
                let mensaje = error.toUserMessage(fallback: "El asistente no respondió.")
                actualizarTurno(id) { turno in
                    turno.estado = .error
                    turno.error = "\(mensaje) Tu pregunta volvió al cuadro de texto; intenta de nuevo."
                }
                draftRestore = texto
            }
        }
    }

    private func agregarTurno(_ turno: ChatTurnoAsistente) {
        var turnos = asistenteTurnos + [turno]
        if turnos.count > ChatAsistente.maxTurnos { turnos.removeFirst(turnos.count - ChatAsistente.maxTurnos) }
        asistenteTurnos = turnos
    }

    private func actualizarTurno(_ id: String, _ cambio: (inout ChatTurnoAsistente) -> Void) {
        asistenteTurnos = asistenteTurnos.map { turno in
            guard turno.id == id else { return turno }
            var copia = turno
            cambio(&copia)
            return copia
        }
    }

    /// Sugerencia tocada en el panel: una pregunta privada. Con el chat privado encendido va tal cual (y se guarda en
    /// él); con un API anterior solo existe en #general y lleva la mención, como si se hubiera escrito.
    func preguntarSugerencia(_ sugerencia: String) {
        let limpia = sugerencia.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let channel = selectedChannel, !limpia.isEmpty else { return }
        let privado = asistenteEstado?.privado == true
        guard privado || isGeneral else { return }
        preguntarAsistente(privado ? limpia : ChatAsistente.textoDeSugerencia(limpia), channelId: channel.id)
    }

    /// Grupos encendidos: el mensaje con `@asistente` ya se publicó como cualquiera; ahora se le pregunta
    /// (`modo: "grupo"`). Lo que el asistente puede decirle a todos lo publica él en el canal; lo personal llega al
    /// panel, solo para quien preguntó y con el porqué. Si falla, el aviso queda en el panel: el mensaje ya salió.
    private func preguntarEnGrupo(_ texto: String, channelId: Int64) {
        asistenteContestando.insert(channelId)
        Task {
            let id = "g-\(Int(Date().timeIntervalSince1970 * 1000))-\(Int.random(in: 1000...9999))"
            do {
                let respuesta = try await ChatRepository.shared.preguntarAsistente(
                    texto: texto, channelId: channelId, modo: ChatAsistente.modoGrupo
                )
                asistenteContestando.remove(channelId)
                if respuesta.publicado, let publicado = respuesta.mensaje {
                    // Suele llegar antes por el socket: `merge` no lo repite.
                    if selectedChannel?.id == channelId { messages = merge(messages, [publicado]) }
                } else {
                    agregarTurno(ChatTurnoAsistente(
                        id: id, pregunta: texto, estado: .listo, respuesta: respuesta, canalId: channelId
                    ))
                }
                await refrescarEstadoAsistente()
            } catch {
                asistenteContestando.remove(channelId)
                agregarTurno(ChatTurnoAsistente(
                    id: id, pregunta: texto, estado: .error,
                    error: error.toUserMessage(fallback: "El asistente no respondió: intenta de nuevo."),
                    canalId: channelId
                ))
            }
        }
    }

    // MARK: Chat privado «Nexi»

    /// Qué tiene encendido el asistente y cuántas preguntas abiertas le quedan hoy a la persona. Un API anterior no
    /// lo dice (`nil`): queda lo de siempre. Si la lectura falla se conserva lo que había: el asistente no se apaga
    /// por una mala señal.
    func refrescarEstadoAsistente() async {
        do {
            let estado = try await ChatRepository.shared.estadoAsistente()
            // Sin cambio no se publica nada: la lista y la conversación no se vuelven a pintar por esto.
            if estado != asistenteEstado { asistenteEstado = estado }
            // Si dirección apagó el chat privado con él abierto, se vuelve a la lista.
            if estado?.privado != true, asistenteAbierto { asistenteAbierto = false }
        } catch {
            // Se conserva lo que había.
        }
    }

    /// Abre el chat privado (la fila fijada arriba de la lista).
    func abrirChatPrivado() {
        guard asistenteEstado?.privado == true else { return }
        asistenteAbierto = true
        if selectedChannel != nil { clearChannel() }
    }

    func cerrarChatPrivado() {
        if asistenteAbierto { asistenteAbierto = false }
        textosDelChatPrivado = []
    }

    /// Tarjetas de las ligas que traen las respuestas del chat privado: mismo caché y mismos reintentos del chat.
    func pedirLigas(de textos: [String]) {
        guard textos != textosDelChatPrivado else { return }
        textosDelChatPrivado = textos
        scheduleLigas()
    }

    /// Cierra el panel de respuestas privadas del canal (la «x» del panel).
    func cerrarAsistente() {
        asistenteTurnos = []
        asistentePropuestas = [:]
    }

    static func clavePropuesta(_ turnoId: String, _ indice: Int) -> String { "\(turnoId)-\(indice)" }

    /// «Crear» en una propuesta de «asígnale a…»: `POST activities` con su cuerpo.
    func crearPropuesta(turnoId: String, indice: Int, propuesta: ChatPropuestaAsistente) {
        let clave = Self.clavePropuesta(turnoId, indice)
        if asistentePropuestas[clave] == .creando { return }
        asistentePropuestas[clave] = .creando
        Task {
            do {
                let creada = try await ChatRepository.shared.crearActividadPropuesta(propuesta.payload)
                if creada.id > 0 {
                    asistentePropuestas[clave] = .creada(id: creada.id, anNumber: creada.anNumber)
                } else if creada.enCola {
                    asistentePropuestas[clave] = .enCola
                } else {
                    asistentePropuestas[clave] = .fallo("No se pudo crear la actividad.")
                }
            } catch {
                asistentePropuestas[clave] = .fallo(error.toUserMessage(fallback: "No se pudo crear la actividad."))
            }
        }
    }

    func descartarPropuesta(turnoId: String, indice: Int) {
        asistentePropuestas[Self.clavePropuesta(turnoId, indice)] = .descartada
    }

    // MARK: Reacciones, edición y fijados

    func react(_ messageId: Int64, emoji: String) async {
        do {
            let msg = try await ChatRepository.shared.toggleReaction(messageId: messageId, emoji: emoji)
            if msg.id > 0 {
                handleMessageUpdated(msg)
            } else {
                await refreshMessages()
            }
        } catch {
            // Igual que Android: una reacción fallida no interrumpe la conversación.
        }
    }

    func editMessage(_ messageId: Int64, body: String) async {
        guard !body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            channelActionError = "El mensaje no puede estar vacío"
            return
        }
        channelActionLoading = true
        channelActionError = nil
        do {
            let msg = try await ChatRepository.shared.editMessage(messageId: messageId, body: body)
            if msg.id > 0 { handleMessageUpdated(msg) } else { await refreshMessages() }
            editingMessage = nil
        } catch {
            channelActionError = error.toUserMessage(fallback: "No se pudo editar el mensaje")
        }
        channelActionLoading = false
    }

    func pinMessage(_ messageId: Int64) async {
        do {
            let msg = try await ChatRepository.shared.pinMessage(messageId: messageId)
            if msg.id > 0 { handleMessageUpdated(msg) } else { await refreshMessages() }
        } catch {
            messagesError = error.toUserMessage()
        }
    }

    /// «Eliminar» un mensaje (el CEO cualquiera; los demás el suyo en 24 h; si no, el API contesta 403 y se enseña su
    /// motivo en `channelActionError`). Sale de la lista al volver el 200; el
    /// aviso en vivo `chat:message-deleted` llega después y ya no encuentra nada que quitar.
    func deleteMessage(_ msg: ChatMessageRow) async {
        guard msg.id > 0 else { return }
        channelActionError = nil
        do {
            try await ChatRepository.shared.deleteMessage(messageId: msg.id)
            handleDeleted(id: msg.id, parentId: msg.parentId)
        } catch {
            channelActionError = error.toUserMessage(fallback: "No se pudo eliminar el mensaje")
        }
    }

    // MARK: Ficha, silencio y salida

    /// Falla en silencio a propósito: la ficha solo alimenta el menú y el subtítulo.
    func loadChannelDetail(_ channelId: Int64) async {
        guard let detail = try? await ChatRepository.shared.channelDetail(channelId: channelId),
              selectedChannel?.id == channelId else { return }
        channelDetail = detail
        // El conteo de miembros de la ficha es el bueno.
        selectedChannel = selectedChannel?.merged(with: detail)
    }

    func toggleMuted() async {
        guard let channelId = selectedChannel?.id, canMuteChannel else { return }
        let target = !isMuted
        channelActionLoading = true
        channelActionError = nil
        do {
            let detail = try await ChatRepository.shared.setChannelMuted(channelId: channelId, muted: target)
            if selectedChannel?.id == channelId { channelDetail = detail }
            channels = channels.map { channel in
                guard channel.id == channelId else { return channel }
                var copy = channel
                copy.muted = target
                return copy
            }
        } catch {
            channelActionError = error.toUserMessage(
                fallback: target ? "No se pudo silenciar el canal" : "No se pudo reactivar el canal"
            )
        }
        channelActionLoading = false
    }

    /// Sale del canal; al lograrlo vuelve a la lista y la recarga. `true` si salió.
    @discardableResult
    func leaveChannel() async -> Bool {
        guard let channelId = selectedChannel?.id else { return false }
        channelActionLoading = true
        channelActionError = nil
        do {
            try await ChatRepository.shared.leaveChannel(channelId: channelId)
            channelActionLoading = false
            clearChannel()
            await refreshChannels()
            return true
        } catch {
            channelActionLoading = false
            channelActionError = error.toUserMessage(fallback: "No se pudo salir del grupo")
            return false
        }
    }

    // MARK: Búsqueda de mensajes

    /// Con un canal abierto arranca acotada a ese canal.
    func toggleSearch() {
        let opening = !showSearch
        showSearch = opening
        searchInChannel = opening && selectedChannel != nil
        searchError = nil
        if !opening { searchResults = [] }
    }

    func setSearchInChannel(_ value: Bool) {
        searchInChannel = value
        if searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 {
            Task { await runSearch() }
        }
    }

    func runSearch() async {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard q.count >= 2 else {
            searchResults = []
            searchError = "Escribe al menos dos letras"
            return
        }
        let channelId = searchInChannel ? selectedChannel?.id : nil
        searchLoading = true
        searchError = nil
        do {
            searchResults = try await ChatRepository.shared.searchMessages(query: q, channelId: channelId)
        } catch {
            searchResults = []
            searchError = error.toUserMessage(fallback: "No se pudo buscar")
        }
        searchLoading = false
    }

    /// Salta de un resultado a su canal y a su mensaje (o al hilo, si es respuesta).
    /// Si el canal no está en la lista se refresca primero.
    func openSearchHit(_ hit: ChatSearchHit) async {
        var channel = channels.first(where: { $0.id == hit.channelId })
        if channel == nil {
            do {
                channels = sorted(try await ChatRepository.shared.channels())
                channel = channels.first(where: { $0.id == hit.channelId })
            } catch {
                searchError = error.toUserMessage(fallback: "No se pudo abrir el canal")
                return
            }
        }
        guard let channel else {
            searchError = "El canal de ese mensaje ya no está a tu alcance"
            return
        }
        showSearch = false
        let target = hit.parentId ?? hit.id
        openChannel(channel, aroundMessageId: target, openThreadOf: hit.parentId)
    }

    // MARK: Nueva conversación, invitar y tema

    func setShowDmPicker(_ show: Bool) {
        channelActionError = nil
        showDmPicker = show
        if show { Task { await loadColleagues(query: nil) } }
    }

    func setShowInviteMember(_ show: Bool) {
        channelActionError = nil
        showInviteMember = show
    }

    func setShowCreateChannel(_ show: Bool) {
        channelActionError = nil
        showCreateChannel = show
    }

    func setShowEditTopic(_ show: Bool) {
        channelActionError = nil
        showEditTopic = show
    }

    func setEditingMessage(_ msg: ChatMessageRow?) {
        channelActionError = nil
        editingMessage = msg
    }

    func loadColleagues(query: String?) async {
        colleaguesRequest += 1
        let request = colleaguesRequest
        colleaguesLoading = true
        let list = try? await ChatRepository.shared.colleagues(query: query)
        guard request == colleaguesRequest else { return }
        colleagues = list ?? []
        colleaguesLoading = false
    }

    /// `true` si se creó (y ya quedó abierto).
    @discardableResult
    func createChannel(name: String, topic: String, isPrivate: Bool) async -> Bool {
        guard name.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 else {
            channelActionError = "El nombre debe tener al menos 2 caracteres"
            return false
        }
        channelActionLoading = true
        channelActionError = nil
        do {
            let channel = try await ChatRepository.shared.createChannel(
                name: name,
                kind: isPrivate ? "PRIVATE" : "PUBLIC",
                topic: topic
            )
            channelActionLoading = false
            showCreateChannel = false
            if channel.id > 0 {
                channels = sorted(channels.filter { $0.id != channel.id } + [channel])
                selectChannel(channel)
            }
            return true
        } catch {
            channelActionLoading = false
            channelActionError = error.toUserMessage(fallback: "No se pudo crear el canal")
            return false
        }
    }

    func openDm(userId: Int64) async {
        guard userId > 0 else { return }
        channelActionLoading = true
        channelActionError = nil
        do {
            let channel = try await ChatRepository.shared.openDm(userId: userId)
            channelActionLoading = false
            showDmPicker = false
            guard channel.id > 0 else { return }
            if let existing = channels.first(where: { $0.id == channel.id }) {
                selectChannel(existing)
            } else {
                channels = sorted(channels + [channel])
                selectChannel(channel)
            }
        } catch {
            channelActionLoading = false
            channelActionError = error.toUserMessage(fallback: "No se pudo abrir el mensaje directo")
        }
    }

    /// «Agregar al grupo». El aviso «Ana agregó a Luis» lo escribe el servidor: aquí solo se trae.
    func agregarMiembro(_ userId: Int64) async -> Bool {
        await cambiarMiembros(fallo: "No se pudo agregar al grupo") { try await ChatRepository.shared.addMember(channelId: $0, userId: userId) }
    }

    @discardableResult
    func quitarMiembro(_ userId: Int64) async -> Bool {
        await cambiarMiembros(fallo: "No se pudo quitar del grupo") { try await ChatRepository.shared.quitarMiembro(channelId: $0, userId: userId) }
    }

    private func cambiarMiembros(fallo: String, _ cambio: (Int64) async throws -> ChatChannelDetail) async -> Bool {
        guard let channelId = selectedChannel?.id, !channelActionLoading else { return false }
        channelActionLoading = true
        channelActionError = nil
        defer { channelActionLoading = false }
        do {
            applyDetail(try await cambio(channelId), channelId: channelId)
        } catch {
            channelActionError = error.toUserMessage(fallback: fallo)
            return false
        }
        await refreshMessages(channelId: channelId)
        await cargarMencionables(channelId)
        return true
    }

    /// Poner (`data`) o quitar (`nil`) la foto del canal: se sube con `chat/upload` y se fija.
    func ponerFotoCanal(_ data: Data?) async {
        guard let channelId = selectedChannel?.id else { return }
        channelActionLoading = true
        channelActionError = nil
        do {
            var url: String?
            if let data {
                url = try await ChatRepository.shared.uploadAttachment(
                    data: data,
                    fileName: "canal-\(channelId).jpg",
                    mimeType: "image/jpeg"
                ).url
            }
            let detail = try await ChatRepository.shared.ponerFotoCanal(channelId: channelId, url: url)
            applyDetail(detail, channelId: channelId)
        } catch {
            channelActionError = error.toUserMessage(fallback: "No se pudo cambiar la foto del canal")
        }
        channelActionLoading = false
    }

    func updateTopic(_ topic: String) async {
        guard let channelId = selectedChannel?.id else { return }
        channelActionLoading = true
        channelActionError = nil
        do {
            let detail = try await ChatRepository.shared.updateTopic(channelId: channelId, topic: topic)
            applyDetail(detail, channelId: channelId)
            showEditTopic = false
        } catch {
            channelActionError = error.toUserMessage(fallback: "No se pudo actualizar el tema")
        }
        channelActionLoading = false
    }

    private func applyDetail(_ detail: ChatChannelDetail, channelId: Int64) {
        guard detail.id == channelId else { return }
        channels = channels.map { $0.id == channelId ? $0.merged(with: detail) : $0 }
        if selectedChannel?.id == channelId {
            selectedChannel = selectedChannel?.merged(with: detail)
            channelDetail = detail
        }
    }

    // MARK: Escribiendo…

    /// `chat:typing` como mucho cada 1.2 s (Android `notifyDraftChanged`).
    func notifyDraftChanged() {
        guard let channelId = selectedChannel?.id, !currentUserName.isEmpty else { return }
        let now = Date()
        if let last = lastTypingEmitAt, now.timeIntervalSince(last) < 1.2 { return }
        lastTypingEmitAt = now
        RealtimeBus.shared.emitChat("chat:typing", [
            "channelId": channelId,
            "nombre": String(currentUserName.prefix(100)),
        ])
    }

    /// Quita a quien dejó de escribir hace más de 2.8 s.
    func sweepTyping() {
        guard !typingUsers.isEmpty else { return }
        let now = Date()
        let fresh = typingUsers.filter { now.timeIntervalSince($0.value.at) < 2.8 }
        if fresh.count != typingUsers.count { typingUsers = fresh }
    }

    var typingLabel: String {
        ChatChannelKind.typingLabel(typingUsers.values.map(\.nombre).sorted())
    }

    // MARK: Tiempo real (mismos eventos que la web)

    func handle(_ event: ChatSocketEvent) {
        let payload = event.payload
        switch event.name {
        case "connect":
            // Reconexión: volver a la sala y rellenar el hueco.
            joinedChannelId = nil
            if let id = selectedChannel?.id {
                joinRoom(id)
                Task { await pollNewMessages() }
            }
        case "chat:message":
            handleIncoming(ChatMessageRow(raw: payload))
        case "chat:message-updated":
            let msg = ChatMessageRow(raw: payload)
            if msg.id > 0 { handleMessageUpdated(msg) }
        case "chat:message-deleted":
            handleDeleted(id: StockParse.int64(payload["id"]) ?? 0, parentId: StockParse.int64(payload["parentId"]))
        case "chat:channel-activity":
            let channelId = StockParse.int64(payload["channelId"]) ?? 0
            let authorId = StockParse.int64(payload["authorId"]) ?? 0
            // El servidor la manda también a quien escribió: lo propio no es «no leído».
            guard channelId > 0, channelId != selectedChannel?.id, authorId != currentUserId else { return }
            bumpChannel(
                channelId,
                preview: StockParse.str(payload["preview"]),
                at: StockParse.str(payload["at"]),
                increment: true
            )
        case "chat:typing":
            let channelId = StockParse.int64(payload["channelId"]) ?? 0
            let userId = StockParse.int64(payload["userId"]) ?? 0
            guard channelId == selectedChannel?.id, userId > 0, userId != currentUserId else { return }
            typingUsers[userId] = ChatTypingUser(nombre: StockParse.str(payload["nombre"]), at: Date())
        case "chat:channel-updated":
            // Trae solo lo que cambió (tema, foto o ícono): se mezcla sin borrar lo demás (18-12-2026).
            let id = StockParse.int64(payload["id"]) ?? 0
            channels = channels.map { $0.id == id ? ChatIconoCanal.mezclar($0, payload) : $0 }
            if let actual = selectedChannel, actual.id == id { selectedChannel = ChatIconoCanal.mezclar(actual, payload) }
        case "chat:members-changed":
            let channelId = StockParse.int64(payload["channelId"]) ?? 0
            // Me quitaron: la conversación se va de la lista y, si la tenía abierta, se cierra y se dice por qué.
            if ChatJSON.bool(payload["retirado"]) {
                let nombre = channels.first(where: { $0.id == channelId })?.name ?? ""
                channels.removeAll { $0.id == channelId }
                if channelId > 0, channelId == selectedChannel?.id {
                    clearChannel()
                    avisoLista = ChatAvisoLista(mensaje: nombre.isEmpty ? "Ya no estás en esa conversación" : "Ya no estás en \(nombre)")
                }
                return
            }
            Task { await refreshChannels() }
            if channelId > 0, channelId == selectedChannel?.id {
                Task {
                    await refreshMessages(channelId: channelId)
                    await loadChannelDetail(channelId)
                    await cargarMencionables(channelId)
                }
            }
        default:
            break
        }
    }

    private func handleIncoming(_ msg: ChatMessageRow) {
        guard msg.id > 0, msg.channelId > 0 else { return }
        let selectedId = selectedChannel?.id
        if msg.channelId == selectedId {
            typingUsers[msg.authorId] = nil
            if msg.isRoot {
                messages = merge(messages, [msg])
                bumpChannel(msg.channelId, preview: msg.body, at: msg.createdAt, increment: false)
                Task { await ChatRepository.shared.markRead(channelId: msg.channelId) }
                markChannelRead(msg.channelId)
            } else if threadRoot?.id == msg.parentId {
                threadReplies = merge(threadReplies, [msg])
            }
        } else if msg.authorId != currentUserId, msg.isRoot {
            // Las respuestas de hilo no cuentan como no leídas ni cambian la
            // vista previa (el servidor tampoco las cuenta).
            bumpChannel(msg.channelId, preview: msg.body, at: msg.createdAt, increment: true)
        }
    }

    func handleMessageUpdated(_ msg: ChatMessageRow) {
        messages = messages.map { $0.id == msg.id ? msg : $0 }
        threadReplies = threadReplies.map { $0.id == msg.id ? msg : $0 }
        if threadRoot?.id == msg.id { threadRoot = msg }
        var pins = pinnedMessages.map { $0.id == msg.id ? msg : $0 }
        if msg.isPinned && !pins.contains(where: { $0.id == msg.id }) {
            pins.insert(msg, at: 0)
        } else if !msg.isPinned {
            pins.removeAll { $0.id == msg.id }
        }
        pinnedMessages = pins
    }

    private func handleDeleted(id: Int64, parentId: Int64?) {
        guard id > 0 else { return }
        if (parentId ?? 0) > 0 {
            threadReplies.removeAll { $0.id == id }
        } else {
            messages.removeAll { $0.id == id }
        }
        if threadRoot?.id == id {
            threadRoot = nil
            threadReplies = []
        }
        pinnedMessages.removeAll { $0.id == id }
    }

    /// Lista en vivo: no leídos, último mensaje y hora.
    private func bumpChannel(_ channelId: Int64, preview: String, at: String, increment: Bool) {
        channels = channels.map { channel in
            guard channel.id == channelId else { return channel }
            var copy = channel
            if increment {
                copy.unreadCount += 1
                copy.unread = true
            }
            if !preview.isEmpty { copy.lastMessagePreview = preview }
            if !at.isEmpty { copy.lastMessageAt = at }
            return copy
        }
    }
}
