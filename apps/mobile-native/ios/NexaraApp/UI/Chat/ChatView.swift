import SwiftUI

/// Chat nativo iOS — paridad Android `ChatScreen` (`ui/chat/ChatScreen.kt`) con la dirección v2 (04-12-2026).
/// Lista agrupada de conversaciones SIN bordes bajo un título grande «Chat» que se encoge al desplazar (la
/// campana solo vive en Inicio), con la búsqueda bajo el título, filtros y deslizar para fijar / marcar leído /
/// silenciar; al tocar una, la conversación se apila. El estado y las reglas viven en `ChatStore` y `ChatV2Rules`.
/// Con el chat privado encendido, arriba de la lista va fijada la fila «Nexi» (`AsistentePrivado.swift`).
struct ChatView: View {
    var initialChannelId: Int64? = nil
    var initialMessageId: Int64? = nil
    /// Texto que queda escrito (sin enviar) al abrir la conversación de `initialChannelId` («Pedir más información»).
    var initialDraft: String? = nil
    /// Se avisa al usarlo, para que no se vuelva a escribir si la pestaña se reconstruye.
    var onInitialDraftUsed: (() -> Void)? = nil
    /// iPad: el orbe de la barra abre directo el chat privado con Nexi (si la persona lo tiene).
    var abrirAsistente: Bool = false
    var onAsistenteAbierto: (() -> Void)? = nil

    @StateObject private var store = ChatStore()
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var sinMovimiento
    @Environment(\.nxAbrirPersona) private var abrirPersona

    @State private var visible = false
    @State private var listQuery = ""
    @State private var listFilter: ChatListFilter = .todos
    /// `true` tras «Buscar en los mensajes»: resultados de `chat/search` arriba de la lista.
    @State private var searchingMessages = false
    @State private var showNewConversation = false
    @State private var pendingNew: ChatViewPendingNew?
    @State private var didOpenInitial = false
    @State private var showConversation = false
    /// Hay una hoja de la lista a la vista: la conversación se apila al cerrarse.
    @State private var listSheetVisible = false
    @State private var pendingPush = false

    private var screenActive: Bool { visible && scenePhase == .active }

    private var visibleChannels: [ChatChannelRow] {
        ChatListFiltering.apply(store.channels, query: listQuery, filter: listFilter, favorites: store.favoriteIds)
    }

    private var trimmedQuery: String { listQuery.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// La fila «Nexi», fijada arriba: solo con el chat privado encendido y sin un filtro elegido.
    private var filaAsistente: Bool {
        ChatAsistente.filaFijada(estado: store.asistenteEstado, busqueda: listQuery, sinFiltro: listFilter == .todos)
    }

    var body: some View {
        NavigationStack {
            listScreen
                // Una sola cabecera: el título grande NATIVO que pone `NxPantallaGrande` (Ola 1, 19-12-2026: ya no se
                // esconde la barra del sistema). La conversación apilada trae la suya.
                // En el iPad acostado, la conversación abre a la derecha y la lista se queda.
                .nxDetalle(
                    presentado: $showConversation,
                    abierto: store.selectedChannel.map { Int($0.id) },
                    vacio: "Elige una conversación", "Aquí lees y contestas sin perder la lista."
                ) {
                    ChatDestino(store: store)
                }
        }
        .environment(\.openURL, OpenURLAction { ChatLinks.handle($0, abrirPersona: abrirPersona) })
        .onAppear {
            visible = true
            store.setScreenActive(scenePhase == .active)
        }
        .onDisappear {
            visible = false
            store.setScreenActive(false)
        }
        .onChange(of: scenePhase) { _, phase in
            store.setScreenActive(visible && phase == .active)
            if visible && phase == .active {
                Task { await store.refreshChannels() }
                // Dirección pudo encender o apagar el asistente mientras la app estaba atrás.
                Task { await store.refrescarEstadoAsistente() }
            }
        }
        .onReceive(RealtimeBus.shared.chatEvents.receive(on: DispatchQueue.main)) { event in
            store.handle(event)
        }
        .onChange(of: store.selectedChannel?.id) { _, id in
            if id == nil {
                // Abrir el chat privado cierra el canal: la pantalla apilada sigue, con el asistente.
                if !store.asistenteAbierto { showConversation = false }
            } else if !showConversation {
                if listSheetVisible { pendingPush = true } else { showConversation = true }
            }
        }
        .onChange(of: store.asistenteAbierto) { _, abierto in
            if abierto {
                showConversation = true
            } else if store.selectedChannel == nil {
                // Se apagó el chat privado con él abierto: de vuelta a la lista.
                showConversation = false
            }
        }
        .onChange(of: showConversation) { _, shown in
            if !shown {
                store.clearChannel()
                store.cerrarChatPrivado()
            }
        }
        .task { await initialLoad() }
        .task { await store.refrescarEstadoAsistente() }
        .onChange(of: abrirAsistente && store.asistenteEstado?.privado == true, initial: true) { _, toca in
            guard toca else { return }
            store.abrirChatPrivado()
            onAsistenteAbierto?()
        }
        .task(id: "\(store.selectedChannel?.id ?? 0)-\(screenActive)") { await pollLoop() }
        .task { await typingSweepLoop() }
        .modifier(ChatListSheets(
            store: store,
            showNewConversation: $showNewConversation,
            pendingNew: $pendingNew,
            onSheetShown: { listSheetVisible = true },
            onSheetDismissed: sheetDismissed
        ))
    }

    // MARK: Lista

    private var listScreen: some View {
        ZStack(alignment: .bottom) {
            // Chat premium (20-12-2026): el mismo título grande nativo, sobre el fondo de Inicio premium.
            ChatPantallaPremium(
                titulo: "Chat",
                refrescar: { await store.refreshChannels() },
                accesorio: { accesoriosCabecera },
                content: { contenidoLista }
            )
            if let aviso = store.avisoLista {
                ChatV2AvisoListaVista(aviso: aviso) {
                    if store.avisoLista?.id == aviso.id { store.avisoLista = nil }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.bottom, 12)
                .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(sinMovimiento ? nil : .easeOut(duration: 0.2), value: store.avisoLista?.id)
        .onChange(of: listQuery) { _, _ in searchingMessages = false }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("chat-lista")
    }

    /// A la derecha de la cabecera solo «Nuevo» (maqueta 09): Nexi tiene su fila y la campana y la foto viven en Inicio.
    private var accesoriosCabecera: some View {
        ChatBotonNuevo { showNewConversation = true }
    }

    private var contenidoLista: some View {
        VStack(alignment: .leading, spacing: 12) {
            ChatV2FranjaConexion(horaDeActualizacion: store.ultimaActualizacion)
            NxSearchField(text: $listQuery, placeholder: "Buscar conversación o mensaje")
                .onSubmit { launchMessageSearch() }
                .accessibilityIdentifier("chat-buscar")
            filterRow
            if store.showMentions {
                ChatMentionsPanel(store: store)
            } else if store.loading {
                ChatV2EsqueletoLista()
            } else {
                resultados
            }
        }
    }

    /// Android `ChatFilterRow`: un filtro a la vez (tocar el activo vuelve a «Todos») y «@ Menciones» enseña
    /// los mensajes donde me arrobaron, en lugar de la lista. Las cifras salen de una sola fuente (`ChatV2Rules.conteoDeFiltro`).
    private var filterRow: some View {
        NxFilterBar {
            ForEach(ChatListFilter.allCases) { filter in
                let count = ChatV2Rules.conteoDeFiltro(filter, canales: store.channels, favoritos: store.favoriteIds)
                // «Supervisión» solo sale a quien tiene algo que supervisar.
                if filter != .supervision || count > 0 || listFilter == filter {
                NxFilterPill(
                    label: filter.label,
                    count: count == 0 || !filter.conConteo ? nil : count,
                    selected: !store.showMentions && listFilter == filter
                ) {
                    NxHaptics.tick()
                    if store.showMentions {
                        store.toggleShowMentions()
                        listFilter = filter
                        return
                    }
                    listFilter = (listFilter == filter && filter != .todos) ? .todos : filter
                }
                }
            }
            NxFilterPill(label: "@ Menciones", selected: store.showMentions) {
                NxHaptics.tick()
                store.toggleShowMentions()
            }
        }
        // Los chips llegan hasta el borde de la pantalla aunque el contenido tenga su margen.
        .padding(.horizontal, -NxSpacing.screenH)
    }

    @ViewBuilder
    private var resultados: some View {
        if trimmedQuery.count >= 2 {
            if searchingMessages {
                ChatSearchResultsCard(store: store) { searchingMessages = false }
            } else {
                Button(action: launchMessageSearch) {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass")
                            .font(.system(size: 15))
                        Text("Buscar «\(trimmedQuery)» en los mensajes")
                            .font(NxV2Type.secundarioFuerte)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                    .foregroundStyle(NxColors.brandText)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("chat-buscar-mensajes")
            }
        }
        if let error = store.error {
            NxErrorBlock(message: error) {
                Task {
                    if store.channels.isEmpty { await store.loadChannels() } else { await store.refreshChannels() }
                }
            }
        }
        if filaAsistente {
            NxAgrupada(vidrio: true) { ChatFilaAsistente { store.abrirChatPrivado() } }
        }
        if store.channels.isEmpty && store.error == nil {
            NxEmptyState(
                title: "Aún no hay conversaciones",
                subtitle: "Escríbele a alguien del equipo o crea un canal para hablar de un tema.",
                systemImage: "bubble.left.and.bubble.right",
                actionLabel: "Nueva conversación",
                onAction: { showNewConversation = true }
            )
        } else if !store.channels.isEmpty && visibleChannels.isEmpty && !filaAsistente {
            // Si la búsqueda nombra al asistente, su fila es la coincidencia.
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ninguna conversación coincide con la búsqueda o el filtro.",
                systemImage: "magnifyingglass",
                actionLabel: "Quitar filtros",
                onAction: {
                    listQuery = ""
                    listFilter = .todos
                    searchingMessages = false
                }
            )
        }
        if !visibleChannels.isEmpty {
            // «Fijados» (los que fijó la persona) y «Recientes», como en la maqueta; sin fijados, la lista sola.
            let grupos = ChatListaSecciones.dividir(visibleChannels, favoritos: store.favoriteIds)
            if !grupos.fijados.isEmpty {
                ChatSeccionTitulo(texto: "Fijados", systemImage: "pin.fill")
                grupoDeCanales(grupos.fijados)
                if !grupos.recientes.isEmpty {
                    ChatSeccionTitulo(texto: "Recientes")
                }
            }
            if !grupos.recientes.isEmpty {
                grupoDeCanales(grupos.recientes)
            }
        }
    }

    private func grupoDeCanales(_ canales: [ChatChannelRow]) -> some View {
        NxAgrupada(vidrio: true) {
            ForEach(Array(canales.enumerated()), id: \.element.id) { indice, canal in
                if indice > 0 { ChatV2Divisor() }
                ChatV2FilaCanal(
                    canal: canal,
                    esFavorito: store.favoriteIds.contains(canal.id),
                    onAbrir: { store.selectChannel(canal) },
                    onFijar: { store.toggleFavorite(canal.id) },
                    onLeido: { store.marcarLeido(canal.id) },
                    onSilenciar: { store.alternarSilencio(canal.id) },
                    onFoto: { tocarFoto(canal) }
                )
                .nxRenglonAbierto(Int(canal.id))
            }
        }
    }

    // MARK: Acciones

    /// Un directo abre la ficha de esa persona; un grupo o canal, su info.
    private func tocarFoto(_ canal: ChatChannelRow) {
        if canal.isDirect, let persona = canal.peerId, let abrirPersona {
            abrirPersona(persona)
        } else {
            store.abrirInfo(de: canal)
        }
    }

    private func launchMessageSearch() {
        guard trimmedQuery.count >= 2 else { return }
        store.searchQuery = trimmedQuery
        searchingMessages = true
        Task { await store.runSearch() }
    }

    private func initialLoad() async {
        if !store.loadedOnce { await store.loadChannels() }
        guard !didOpenInitial, let channelId = initialChannelId, channelId > 0 else { return }
        didOpenInitial = true
        await store.openFromLink(channelId: channelId, messageId: initialMessageId)
        if let texto = initialDraft, !texto.isEmpty, store.selectedChannel?.id == channelId {
            store.draftRestore = texto
        }
        onInitialDraftUsed?()
    }

    /// Sondeo de 3 s con una conversación abierta; 15 s de lista sin ella
    /// (Android: los dos `LaunchedEffect` con `delay`). Solo con la pantalla a la vista.
    private func pollLoop() async {
        guard screenActive else { return }
        let conversationOpen = store.selectedChannel != nil
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(conversationOpen ? 3 : 15))
            if Task.isCancelled { break }
            if conversationOpen {
                await store.pollNewMessages()
            } else if !store.loading {
                await store.refreshChannels()
            }
        }
    }

    private func typingSweepLoop() async {
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { break }
            store.sweepTyping()
        }
    }

    private func sheetDismissed() {
        listSheetVisible = false
        if pendingPush {
            pendingPush = false
            if store.selectedChannel != nil { showConversation = true }
        }
    }
}

// MARK: - Lo que se apila sobre la lista

/// El chat privado con el asistente, los prospectos por hilo (canal «Prospectos») o la conversación de un canal.
private struct ChatDestino: View {
    @ObservedObject var store: ChatStore
    /// Lo último que se mostró. Al volver a la lista ya no hay canal ni chat privado, y la pantalla que se va no
    /// debe cambiarse por otra a media animación.
    @State private var ultimo: Tipo = .conversacion

    private enum Tipo { case asistente, mesa, conversacion }

    private var tipo: Tipo {
        if store.asistenteAbierto { return .asistente }
        guard store.selectedChannel != nil else { return ultimo }
        return ChatMesa.esMesa(store.channelSlug) ? .mesa : .conversacion
    }

    var body: some View {
        Group {
            switch tipo {
            case .asistente: AsistentePrivadoView(chat: store)
            case .mesa: ChatMesaView(chat: store)
            case .conversacion: ChatConversationView(store: store)
            }
        }
        .onChange(of: tipo, initial: true) { _, nuevo in ultimo = nuevo }
    }
}

// MARK: - Hojas de la lista

/// Lo que se eligió en «Nueva conversación»: se abre al cerrarse esa hoja.
private enum ChatViewPendingNew { case direct, channel }

/// «Nueva conversación», «Crear canal» y «Mensaje directo». Una hoja se abre
/// cuando la anterior terminó de cerrarse (dos a la vez no se pueden).
private struct ChatListSheets: ViewModifier {
    @ObservedObject var store: ChatStore
    @Binding var showNewConversation: Bool
    @Binding var pendingNew: ChatViewPendingNew?
    let onSheetShown: () -> Void
    let onSheetDismissed: () -> Void

    private var createBinding: Binding<Bool> {
        Binding(get: { store.showCreateChannel }, set: { store.setShowCreateChannel($0) })
    }

    private var dmBinding: Binding<Bool> {
        Binding(get: { store.showDmPicker }, set: { store.setShowDmPicker($0) })
    }

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: $showNewConversation, onDismiss: openPending) {
                ChatNewConversationSheet(
                    onDirect: {
                        pendingNew = .direct
                        showNewConversation = false
                    },
                    onChannel: {
                        pendingNew = .channel
                        showNewConversation = false
                    }
                )
            }
            .sheet(isPresented: createBinding, onDismiss: onSheetDismissed) {
                ChatCreateChannelSheet(
                    loading: store.channelActionLoading,
                    error: store.channelActionError,
                    onCreate: { name, topic, isPrivate in
                        Task { await store.createChannel(name: name, topic: topic, isPrivate: isPrivate) }
                    },
                    onDismiss: { store.setShowCreateChannel(false) }
                )
                .onAppear(perform: onSheetShown)
            }
            .sheet(isPresented: dmBinding, onDismiss: onSheetDismissed) {
                ChatColleaguesSheet(
                    title: "Mensaje directo",
                    colleagues: store.colleagues,
                    loading: store.colleaguesLoading || store.channelActionLoading,
                    error: store.channelActionError,
                    onSearch: { query in Task { await store.loadColleagues(query: query) } },
                    onPick: { userId in Task { await store.openDm(userId: userId) } },
                    onDismiss: { store.setShowDmPicker(false) }
                )
                .onAppear(perform: onSheetShown)
            }
    }

    private func openPending() {
        guard let next = pendingNew else { return }
        pendingNew = nil
        switch next {
        case .direct: store.setShowDmPicker(true)
        case .channel: store.setShowCreateChannel(true)
        }
    }
}
