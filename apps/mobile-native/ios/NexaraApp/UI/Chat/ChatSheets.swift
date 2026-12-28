import SwiftUI

// Diálogos, hojas y paneles del chat — paridad Android `CreateChannelDialog`,
// `EditTopicDialog`, `ColleaguesPickerDialog`, `EditMessageDialog`,
// `EntityMentionPickerDialog`, `NewConversationSheet`, `MentionsPanel`,
// `ChatSearchPanel`, `ChatSearchResults` y `SearchHitsBody`.

// MARK: - Piezas comunes

/// Hoja del chat: desde la ronda 2 es la hoja única de la app (`NxSheet`). Conserva la forma de llamarla
/// de los diálogos de Android (título, contenido, error, «Cancelar»/«Cerrar» y una acción opcional), pero
/// «Cancelar» o «Cerrar» va arriba a la izquierda, la acción arriba a la derecha y, si está apagada, dice por
/// qué (`disabledReason`).
struct ChatDialog<Content: View>: View {
    let title: String
    let confirmLabel: String?
    let confirmEnabled: Bool
    let loading: Bool
    let error: String?
    let dismissLabel: String
    let disabledReason: String?
    let size: NxSheetSize
    let onConfirm: () -> Void
    let onDismiss: () -> Void
    let content: Content

    init(
        title: String,
        confirmLabel: String? = nil,
        confirmEnabled: Bool = true,
        loading: Bool = false,
        error: String? = nil,
        dismissLabel: String = "Cancelar",
        disabledReason: String? = nil,
        size: NxSheetSize = .corta,
        onConfirm: @escaping () -> Void = {},
        onDismiss: @escaping () -> Void,
        @ViewBuilder content: () -> Content
    ) {
        self.title = title
        self.confirmLabel = confirmLabel
        self.confirmEnabled = confirmEnabled
        self.loading = loading
        self.error = error
        self.dismissLabel = dismissLabel
        self.disabledReason = disabledReason
        self.size = size
        self.onConfirm = onConfirm
        self.onDismiss = onDismiss
        self.content = content()
    }

    var body: some View {
        NxSheet(
            title: title,
            cancelLabel: dismissLabel,
            actionLabel: confirmLabel,
            actionEnabled: confirmEnabled && !loading,
            actionLoading: loading && confirmLabel != nil,
            disabledReason: disabledReason,
            size: size,
            onCancel: onDismiss,
            onAction: confirmLabel == nil ? nil : onConfirm
        ) {
            VStack(alignment: .leading, spacing: 16) {
                content
                if let error, !error.isEmpty {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

/// `TextButton` de Material: letra de marca (`brand-text`, AA) sin fondo y 44 pt de toque.
struct ChatTextButtonStyle: ButtonStyle {
    var color: Color = NxColors.brandText

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(NxType.labelLarge)
            .foregroundStyle(color)
            .padding(.horizontal, 12)
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// `OutlinedTextField` con etiqueta: contorno #CBD5E1 (marca con foco), radio 12.
struct ChatOutlinedField: View {
    let label: String
    @Binding var text: String
    var placeholder = ""
    var multiline = false
    var submitLabel: SubmitLabel = .done
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(NxType.bodySmall.weight(.medium))
                .foregroundStyle(focused ? NxColors.brandText : NxColors.muted)
            Group {
                if multiline {
                    TextField("", text: $text, prompt: Text(placeholder).foregroundColor(NxColors.muted), axis: .vertical)
                        .lineLimit(1...5)
                } else {
                    TextField("", text: $text, prompt: Text(placeholder).foregroundColor(NxColors.muted))
                }
            }
            .font(NxType.bodyLarge)
            .foregroundStyle(NxColors.fg)
            .tint(NxColors.brand)
            .focused($focused)
            .submitLabel(submitLabel)
            .padding(.horizontal, 14)
            .padding(.vertical, 14)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(focused ? NxColors.brand : NxColors.borderStrong, lineWidth: 1)
            )
            .accessibilityLabel(label)
        }
    }
}

// MARK: - Nueva conversación

/// Android `NewConversationSheet`: las dos formas de empezar a hablar. Hoja única con un grupo de filas.
struct ChatNewConversationSheet: View {
    let onDirect: () -> Void
    let onChannel: () -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NxSheet(title: "Nueva conversación", size: .corta, onCancel: { dismiss() }) {
            NxFormGroup {
                NxFormRow("Mensaje directo", detalle: "Escríbele a una persona del equipo.", onClick: onDirect, trailing: { chevron })
                NxInsetDivider()
                NxFormRow("Canal", detalle: "Un espacio para un tema o un grupo.", onClick: onChannel, trailing: { chevron })
            }
        }
    }

    private var chevron: some View {
        Image(systemName: "chevron.right")
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(NxColors.muted)
            .accessibilityHidden(true)
    }
}

// MARK: - Adjuntar o ligar

/// Hoja del «+» del redactor (maqueta premium, 20-12-2026): «ADJUNTAR» (Cámara, Fotos, Archivo y Ubicación) y «LIGAS DEL
/// SISTEMA» (Cotización, Actividad y Evidencia), en mosaicos de 72 pt con su color. Ubicación va como un mensaje de texto
/// con un enlace de Mapas (`ChatUbicacion`): el API del chat solo recibe texto y un archivo. El mosaico elegido cierra la
/// hoja y la pantalla ejecuta la acción cuando la hoja terminó de cerrarse.
struct ChatAttachSheet: View {
    let mosaicos: [ChatV2Rules.Mosaico]
    let onElegir: (ChatV2Rules.Mosaico) -> Void

    @Environment(\.dismiss) private var dismiss

    private var adjuntar: [ChatV2Rules.Mosaico] { mosaicos.filter { !$0.esLiga } }
    private var ligas: [ChatV2Rules.Mosaico] { mosaicos.filter { $0.esLiga } }

    /// Cuatro columnas parejas: los renglones con menos mosaicos quedan alineados a la izquierda.
    private func rejilla(_ lista: [ChatV2Rules.Mosaico]) -> some View {
        LazyVGrid(
            columns: Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .top), count: 4),
            alignment: .center,
            spacing: 14
        ) {
            ForEach(lista) { mosaico in
                ChatMosaicoAdjuntar(mosaico: mosaico) { onElegir(mosaico) }
            }
        }
    }

    var body: some View {
        NxSheet(title: "Adjuntar o ligar", cancelLabel: "Cerrar", size: .ajustada, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: 14) {
                if !adjuntar.isEmpty {
                    ChatSeccionTitulo(texto: "Adjuntar")
                    rejilla(adjuntar)
                }
                if !ligas.isEmpty {
                    ChatSeccionTitulo(texto: "Ligas del sistema")
                    rejilla(ligas)
                }
                Text("Mantén presionado el micrófono para una nota de voz, o la cámara para un video.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
            }
        }
    }
}

// MARK: - Crear canal y editar tema

/// Android `CreateChannelDialog`.
struct ChatCreateChannelSheet: View {
    let loading: Bool
    let error: String?
    let onCreate: (_ name: String, _ topic: String, _ isPrivate: Bool) -> Void
    let onDismiss: () -> Void

    @State private var name = ""
    @State private var topic = ""
    @State private var isPrivate = false

    private var nombreValido: Bool { name.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 }

    var body: some View {
        ChatDialog(
            title: "Crear canal",
            confirmLabel: "Crear",
            confirmEnabled: nombreValido,
            loading: loading,
            error: error,
            disabledReason: "Ponle un nombre de al menos 2 letras.",
            size: .alta,
            onConfirm: { onCreate(name, topic, isPrivate) },
            onDismiss: onDismiss
        ) {
            ChatOutlinedField(label: "Nombre *", text: $name, placeholder: "nombre-del-canal")
            ChatOutlinedField(label: "Tema", text: $topic, placeholder: "De qué trata este canal")
            NxFormGroup {
                NxFormRow("Canal privado", detalle: "Solo se entra por invitación.", trailing: {
                    Toggle("Canal privado", isOn: $isPrivate)
                        .labelsHidden()
                        .tint(NxColors.brand)
                })
            }
        }
    }
}

/// Android `EditTopicDialog`.
struct ChatEditTopicSheet: View {
    let loading: Bool
    let error: String?
    let onSave: (String) -> Void
    let onDismiss: () -> Void

    @State private var topic: String

    init(currentTopic: String, loading: Bool, error: String?, onSave: @escaping (String) -> Void, onDismiss: @escaping () -> Void) {
        self.loading = loading
        self.error = error
        self.onSave = onSave
        self.onDismiss = onDismiss
        _topic = State(initialValue: currentTopic)
    }

    var body: some View {
        ChatDialog(
            title: "Editar tema",
            confirmLabel: "Guardar",
            loading: loading,
            error: error,
            onConfirm: { onSave(topic) },
            onDismiss: onDismiss
        ) {
            ChatOutlinedField(label: "Tema", text: $topic, multiline: true)
        }
    }
}

/// Android `EditMessageDialog`.
struct ChatEditMessageSheet: View {
    let loading: Bool
    let error: String?
    let onSave: (String) -> Void
    let onDismiss: () -> Void

    @State private var draft: String

    init(currentBody: String, loading: Bool, error: String?, onSave: @escaping (String) -> Void, onDismiss: @escaping () -> Void) {
        self.loading = loading
        self.error = error
        self.onSave = onSave
        self.onDismiss = onDismiss
        _draft = State(initialValue: currentBody)
    }

    var body: some View {
        ChatDialog(
            title: "Editar mensaje",
            confirmLabel: "Guardar",
            confirmEnabled: !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
            loading: loading,
            error: error,
            disabledReason: "El mensaje no puede quedar vacío.",
            onConfirm: { onSave(draft) },
            onDismiss: onDismiss
        ) {
            ChatOutlinedField(label: "Mensaje", text: $draft, multiline: true)
        }
    }
}

// MARK: - Compañeros (mensaje directo y agregar al grupo)

/// Android `ColleaguesPickerDialog`: «Mensaje directo» o «Agregar al grupo». Hoja única (alta): buscador
/// y la lista de personas en un grupo de filas con el mismo sangrado.
struct ChatColleaguesSheet: View {
    let title: String
    let colleagues: [ChatColleagueRow]
    let loading: Bool
    let error: String?
    let onSearch: (String) -> Void
    let onPick: (Int64) -> Void
    let onDismiss: () -> Void

    @State private var query = ""

    var body: some View {
        ChatDialog(title: title, error: error, dismissLabel: "Cerrar", size: .alta, onDismiss: onDismiss) {
            ChatOutlinedField(label: "Buscar compañero", text: $query, placeholder: "Nombre o correo", submitLabel: .search)
                .onChange(of: query) { _, value in onSearch(value) }
            if loading && colleagues.isEmpty {
                NxSkeletonList(itemCount: 3, itemHeight: 52)
            } else if colleagues.isEmpty {
                Text("Sin resultados")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            } else {
                NxFormGroup {
                    ForEach(Array(colleagues.enumerated()), id: \.element.id) { indice, colleague in
                        if indice > 0 { NxInsetDivider() }
                        row(colleague)
                    }
                }
            }
        }
    }

    private func row(_ colleague: ChatColleagueRow) -> some View {
        Button {
            onPick(colleague.id)
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(colleague.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if !colleague.email.isEmpty {
                    Text(colleague.email)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(loading)
    }
}

// MARK: - Mencionar actividad o evidencia

/// Android `EntityMentionPickerDialog`. Hoja única (alta): las pestañas de lo que se puede ligar son
/// chips de filtro y el resultado va en un grupo de filas.
struct ChatEntityPickerSheet: View {
    let kind: String
    let mentions: [ChatMentionRow]
    let loading: Bool
    let onKindChange: (String) -> Void
    let onSearch: (String) -> Void
    let onPick: (ChatMentionRow) -> Void
    let onDismiss: () -> Void

    @State private var query = ""

    /// Pestaña activa (las de la web, en su mismo orden).
    private var pestana: ChatPestanaLigar {
        ChatLigas.pestanas.first { $0.kind == kind } ?? ChatLigas.pestanas[0]
    }

    var body: some View {
        ChatDialog(title: "Ligar en el mensaje", dismissLabel: "Cerrar", size: .alta, onDismiss: onDismiss) {
            // Cada búsqueda la filtra el API con los permisos de quien busca (sin permiso, vacía).
            NxFilterBar(horizontalPadding: 0) {
                ForEach(ChatLigas.pestanas, id: \.kind) { item in
                    NxFilterPill(label: item.etiqueta, selected: kind == item.kind) {
                        guard kind != item.kind else { return }
                        query = ""
                        onKindChange(item.kind)
                    }
                }
            }
            ChatOutlinedField(
                label: "Buscar",
                text: $query,
                placeholder: pestana.buscar,
                submitLabel: .search
            )
            .onChange(of: query) { _, value in onSearch(value) }
            if loading && mentions.isEmpty {
                NxSkeletonList(itemCount: 3, itemHeight: 52)
            } else if mentions.isEmpty {
                Text("Sin resultados")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            } else {
                NxFormGroup {
                    ForEach(Array(mentions.enumerated()), id: \.element.id) { indice, mention in
                        if indice > 0 { NxInsetDivider() }
                        row(mention)
                    }
                }
            }
        }
    }

    private func row(_ mention: ChatMentionRow) -> some View {
        Button {
            onPick(mention)
        } label: {
            HStack(spacing: 8) {
                Image(systemName: ChatLigas.tipoDeKind(mention.kind.isEmpty ? kind : mention.kind)?.systemImage ?? "person")
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(mention.label)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    if !mention.subtitle.isEmpty {
                        Text(mention.subtitle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(loading)
    }
}

// MARK: - Menciones de la lista

/// «@ Menciones»: los mensajes donde me arrobaron, del más nuevo al más viejo. Tocar uno abre la conversación ahí mismo.
struct ChatMentionsPanel: View {
    @ObservedObject var store: ChatStore

    var body: some View {
        VStack(spacing: 12) {
            if let error = store.mentionsError {
                NxErrorBlock(message: error) { Task { await store.loadMentions() } }
            }
            if !store.mentions.isEmpty {
                NxAgrupada(vidrio: true) {
                    ForEach(Array(store.mentions.enumerated()), id: \.element.id) { indice, hit in
                        if indice > 0 { ChatV2Divisor() }
                        renglon(hit)
                    }
                }
                if store.mentionsHayMas {
                    Button(store.mentionsLoading ? "Cargando…" : "Ver más antiguas") { Task { await store.loadMentions(mas: true) } }
                        .buttonStyle(ChatTextButtonStyle())
                        .disabled(store.mentionsLoading)
                }
            } else if store.mentionsLoading {
                NxSkeletonList(itemCount: 4, itemHeight: 72)
            } else if store.mentionsError == nil {
                NxEmptyState(
                    title: "Nadie te ha mencionado",
                    subtitle: "Cuando alguien escriba @ y tu nombre, el mensaje sale aquí.",
                    systemImage: "at"
                )
            }
        }
        .accessibilityIdentifier("chat-menciones")
    }

    private func renglon(_ hit: ChatSearchHit) -> some View {
        Button { Task { await store.abrirMencion(hit) } } label: {
            HStack(alignment: .top, spacing: 12) {
                NxAvatar(nombre: hit.authorName, url: hit.authorAvatarUrl.nilIfEmpty, size: 44, estilo: .persona)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(hit.authorName.nilIfEmpty ?? "Usuario")
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                        Spacer(minLength: 0)
                        Text(ChatTime.channelTime(hit.createdAt)).font(NxV2Type.nota).foregroundStyle(NxColors.muted)
                    }
                    Text((hit.parentId == nil ? "" : "En un hilo de ") + ChatChannelKind.prefix(hit.channelKind) + hit.displayChannel)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                    Text(ChatMarkup.readable(hit.body).nilIfEmpty ?? hit.attachmentName.nilIfEmpty ?? "Adjunto")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isButton)
    }
}

// MARK: - Búsqueda de mensajes

/// Android `SearchHitsBody`: aviso, cargando, «escribe dos letras», sin
/// coincidencias o los resultados (con el aviso del tope de 30).
struct ChatSearchHitsBody: View {
    @ObservedObject var store: ChatStore
    /// Dentro del panel de la conversación la lista se acota en alto.
    var maxHeight: CGFloat?
    /// Filtros por tipo y por persona (20-12-2026). `GET chat/search` no filtra por tipo y sus resultados solo traen el
    /// nombre del adjunto: se aplican AQUÍ, sobre lo que ya llegó (30 como máximo). Ver `ChatBusquedaFiltro`.
    @State private var filtro: ChatBusquedaFiltro = .todo
    @State private var autor: String?

    private var filtrados: [ChatSearchHit] {
        ChatBusquedaFiltro.filtrar(store.searchResults, filtro: filtro, autor: autor)
    }

    private var nombreDelCanal: String? {
        store.searchInChannel ? store.selectedChannel.map(ChatChannelKind.title) : nil
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let error = store.searchError, !error.isEmpty {
                Text(error).nxSeVe(error)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
            }
            content
        }
        // Otra búsqueda, otros resultados: el filtro y la persona elegidos ya no aplican.
        .onChange(of: store.searchResults) { _, _ in
            filtro = .todo
            autor = nil
        }
    }

    @ViewBuilder
    private var content: some View {
        if store.searchLoading {
            HStack(spacing: 8) {
                ProgressView().tint(NxColors.brand)
                Text("Buscando…")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
        } else if store.searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).count < 2 {
            note("Escribe al menos dos letras para buscar.")
        } else if store.searchResults.isEmpty {
            note("Sin coincidencias.")
        } else {
            ChatBusquedaFiltrosFila(resultados: store.searchResults, filtro: $filtro, autor: $autor)
            Text(ChatBusquedaFiltro.titular(total: filtrados.count, canal: nombreDelCanal))
                .font(NxV2Type.notaFuerte)
                .foregroundStyle(NxColors.fg2)
            if filtrados.isEmpty {
                note("Ningún resultado es de este tipo. Prueba con otro filtro.")
            } else if let maxHeight {
                ScrollView { hits }
                    .frame(maxHeight: maxHeight)
            } else {
                hits
            }
            if let aviso = ChatBusquedaFiltro.avisoDeLimite(total: store.searchResults.count, filtro: filtro, autor: autor) {
                Text(aviso)
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
            } else if store.searchResults.count >= 30 {
                Text("Se muestran los 30 mensajes más recientes; afina la búsqueda para ver otros.")
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
    }

    private var hits: some View {
        LazyVStack(spacing: 4) {
            ForEach(filtrados) { hit in
                Button {
                    Task { await store.openSearchHit(hit) }
                } label: {
                    hitRow(hit)
                }
                .buttonStyle(NxPressableStyle())
            }
        }
    }

    private func hitRow(_ hit: ChatSearchHit) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 8) {
                Text(hit.authorName.nilIfEmpty ?? "Usuario")
                    .font(NxType.bodySmall.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Text(ChatTime.channelTime(hit.createdAt))
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
            }
            if !hit.channelName.isEmpty {
                HStack(spacing: 3) {
                    if let icon = ChatChannelKind.systemImage(hit.channelKind) {
                        Image(systemName: icon)
                            .font(.system(size: 12))
                            .accessibilityHidden(true)
                    }
                    Text(ChatChannelKind.prefix(hit.channelKind) + hit.channelName)
                        .lineLimit(1)
                }
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.brandText)
            }
            Text(hitBody(hit))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.fg)
                .lineLimit(3)
                .multilineTextAlignment(.leading)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .contentShape(Rectangle())
    }

    private func hitBody(_ hit: ChatSearchHit) -> String {
        let readable = ChatMarkup.readable(hit.body)
        if !readable.isEmpty { return readable }
        return hit.attachmentName.nilIfEmpty ?? "(adjunto)"
    }
}

/// Android `ChatSearchPanel`: «Buscar en el chat» dentro de la conversación.
struct ChatSearchPanel: View {
    @ObservedObject var store: ChatStore

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Buscar en el chat")
                    .font(NxType.bodyMedium.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                Spacer(minLength: 0)
                Button {
                    store.toggleSearch()
                } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(NxColors.fg2)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Cerrar búsqueda")
            }
            HStack(spacing: 0) {
                TextField("", text: $store.searchQuery, prompt: Text("Palabra o frase…").foregroundColor(NxColors.muted))
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .submitLabel(.search)
                    .autocorrectionDisabled()
                    .onSubmit { Task { await store.runSearch() } }
                    .padding(.leading, 14)
                Button {
                    Task { await store.runSearch() }
                } label: {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 17))
                        .foregroundStyle(NxColors.fg2)
                        .frame(width: 48, height: 48)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(store.searchLoading)
                .accessibilityLabel("Buscar")
            }
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
            )
            if store.selectedChannel != nil {
                HStack(spacing: 6) {
                    NxFilterPill(label: "Este canal", selected: store.searchInChannel) {
                        store.setSearchInChannel(true)
                    }
                    NxFilterPill(label: "Todos", selected: !store.searchInChannel) {
                        store.setSearchInChannel(false)
                    }
                }
            }
            ChatSearchHitsBody(store: store, maxHeight: 280)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface(radius: NxRadius.l, elevation: 1)
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 4)
    }
}

/// Android `ChatSearchResults`: «En los mensajes», arriba de la lista de conversaciones.
struct ChatSearchResultsCard: View {
    @ObservedObject var store: ChatStore
    let onClose: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("En los mensajes")
                    .font(NxType.bodyMedium.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                Spacer(minLength: 0)
                Button(action: onClose) {
                    Image(systemName: "xmark")
                        .font(.system(size: 15, weight: .medium))
                        .foregroundStyle(NxColors.fg2)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Cerrar resultados")
            }
            ChatSearchHitsBody(store: store)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface(radius: NxRadius.l, elevation: 1)
    }
}
