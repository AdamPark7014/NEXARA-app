import SwiftUI
import UIKit

// Info de la conversación, lo compartido e info del mensaje, como en WhatsApp (Adam, 27-12-2026). Paridad Android
// `ui/chat/ChatInfo.kt`.

/// Lo compartido de la conversación abierta; lo que ya se leyó no se vuelve a pedir.
@MainActor
final class ChatCompartidoModelo: ObservableObject {
    let canalId: Int64
    @Published private(set) var conteos: [ChatTipoCompartido: Int]?
    @Published private(set) var items: [ChatTipoCompartido: [ChatCompartidoItem]] = [:]
    @Published private(set) var hayMas: Set<ChatTipoCompartido> = []
    @Published private(set) var cargando: Set<ChatTipoCompartido> = []
    @Published private(set) var error: String?

    init(canalId: Int64) { self.canalId = canalId }

    var total: Int? { conteos?.values.reduce(0, +) }

    func pedir(_ tipo: ChatTipoCompartido, mas: Bool = false) async {
        if cargando.contains(tipo) || (!mas && items[tipo] != nil) { return }
        cargando.insert(tipo)
        error = nil
        do {
            let pagina = try await ChatRepository.shared.compartido(
                channelId: canalId, tipo: tipo, antesDe: mas ? items[tipo]?.last?.id : nil
            )
            conteos = pagina.conteos
            let previos = mas ? (items[tipo] ?? []) : []
            let vistos = Set(previos.map(\.id))
            items[tipo] = previos + pagina.items.filter { !vistos.contains($0.id) }
            if pagina.hayMas { hayMas.insert(tipo) } else { hayMas.remove(tipo) }
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar lo compartido")
        }
        cargando.remove(tipo)
    }
}

// MARK: - Info de la conversación

/// Tocar el encabezado: quién es, llamar, buscar, silenciar, lo que se ha compartido y la gente, con «Agregar al grupo» y quitar.
struct ChatInfoSheet: View {
    @ObservedObject var store: ChatStore
    /// Vacío = no se ofrece llamar.
    let aQuienLlamar: [Int64]
    /// Se corre con la hoja ya cerrada (buscar, saltar a un mensaje, abrir una liga).
    let alCerrar: (@escaping () -> Void) -> Void

    @StateObject private var compartido: ChatCompartidoModelo
    @StateObject private var visor = ChatAttachmentViewer()
    @State private var agregando = false
    @State private var editandoTema = false
    @State private var porQuitar: ChatChannelMemberRow?
    @State private var saliendo = false
    @State private var galeria = false
    @State private var camara = false
    @State private var pdf = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.nxAbrirPersona) private var abrirPersona

    init(store: ChatStore, aQuienLlamar: [Int64], alCerrar: @escaping (@escaping () -> Void) -> Void) {
        self.store = store
        self.aQuienLlamar = aQuienLlamar
        self.alCerrar = alCerrar
        _compartido = StateObject(wrappedValue: ChatCompartidoModelo(canalId: store.selectedChannel?.id ?? 0))
    }

    private var canal: ChatChannelRow? { store.selectedChannel }
    private var detalle: ChatChannelDetail? { store.channelDetail }
    private var directo: Bool { canal?.isDirect == true }
    private var soloLectura: Bool { detalle?.readOnly == true }
    /// Quien creó el grupo primero; los demás por nombre, para encontrar a alguien de un vistazo.
    private var gente: [ChatChannelMemberRow] {
        (detalle?.members ?? []).sorted {
            if $0.creoElGrupo != $1.creoElGrupo { return $0.creoElGrupo }
            return $0.displayName.localizedCaseInsensitiveCompare($1.displayName) == .orderedAscending
        }
    }
    private var titulo: String {
        if directo { return "Info del contacto" }
        return canal?.kind.uppercased() == "PRIVATE" ? "Info del grupo" : "Info del canal"
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    if let canal { cabecera(canal) }
                    acciones
                    if let error = store.channelActionError { NxErrorBlock(message: error) }
                    loCompartido
                    if directo { ficha } else { personas; ajustes }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 16)
            }
            .background(NxFondoProfundo().ignoresSafeArea())
            .navigationTitle(titulo)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
            }
            .navigationDestination(for: ChatTipoCompartido.self) { _ in
                ChatCompartidoView(modelo: compartido, visor: visor, alCerrar: alCerrar) { item in
                    guard let canalId = store.selectedChannel?.id else { return }
                    alCerrar { Task { await store.irAlMensaje(canalId: canalId, mensajeId: item.id, padreId: item.parentId) } }
                }
            }
        }
        .modifier(ChatAttachmentPresenter(viewer: visor, uploading: false))
        .modifier(ChatAttachmentPickers(
            showPhotos: $galeria,
            showPdf: $pdf,
            showCamera: $camara,
            onPicked: { data, _, _ in Task { await store.ponerFotoCanal(data) } },
            onError: { store.channelActionError = $0 }
        ))
        .sheet(isPresented: $agregando) {
            ChatAgregarSheet(store: store) { agregando = false }
        }
        .sheet(isPresented: $editandoTema) {
            ChatEditTopicSheet(
                currentTopic: canal?.topic ?? "",
                loading: store.channelActionLoading,
                error: store.channelActionError,
                onSave: { tema in
                    Task {
                        await store.updateTopic(tema)
                        if store.channelActionError == nil { editandoTema = false }
                    }
                },
                onDismiss: { editandoTema = false }
            )
        }
        .alert("¿Quitar a \(porQuitar?.displayName ?? "")?", isPresented: quitando, presenting: porQuitar) { persona in
            Button("Quitar", role: .destructive) { Task { await store.quitarMiembro(persona.id) } }
            Button("Cancelar", role: .cancel) {}
        } message: { _ in
            Text("Deja de ver esta conversación. En el chat sale un aviso y la puedes volver a agregar cuando quieras.")
        }
        .alert("¿Salir de \(canal?.name ?? "")?", isPresented: $saliendo) {
            Button("Salir", role: .destructive) { alCerrar { Task { await store.leaveChannel() } } }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text(ChatStore.textoAlSalir)
        }
        .presentationDragIndicator(.visible)
        .task { await compartido.pedir(.fotos) }
        .task { if let id = canal?.id { await store.loadChannelDetail(id) } }
        // Me quitaron o salí mientras la veía: no hay nada que enseñar.
        .onChange(of: store.selectedChannel?.id) { _, id in if id == nil { dismiss() } }
        .accessibilityIdentifier("chat-info")
    }

    private var quitando: Binding<Bool> {
        Binding(get: { porQuitar != nil }, set: { if !$0 { porQuitar = nil } })
    }

    private func cabecera(_ canal: ChatChannelRow) -> some View {
        VStack(spacing: 4) {
            Group {
                if canal.isDirect {
                    NxAvatar(nombre: canal.name, url: canal.peerAvatarUrl.nilIfEmpty, size: 104, estilo: .persona)
                } else {
                    ChatCuadroCanal(canal: canal, lado: 104)
                }
            }
            .padding(.bottom, 8)
            .accessibilityHidden(true)
            Text(ChatChannelKind.title(canal))
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
                .accessibilityAddTraits(.isHeader)
            let linea = directo
                ? (gente.first { $0.id != store.currentUserId }?.puesto ?? "")
                : "\(ChatChannelKind.label(canal.kind)) · \(Self.personas(detalle?.memberCount ?? canal.memberCount))"
            if !linea.isEmpty {
                Text(linea).font(NxV2Type.cuerpo).foregroundStyle(NxColors.muted).multilineTextAlignment(.center)
            }
            let tema = canal.topic.trimmingCharacters(in: .whitespacesAndNewlines)
            if !directo, !tema.isEmpty {
                Text(tema).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg2).multilineTextAlignment(.center).padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private var acciones: some View {
        HStack(spacing: 8) {
            if !aQuienLlamar.isEmpty {
                NxBotonDeFicha(systemImage: "phone", texto: "Llamar") { llamar(video: false) }
                NxBotonDeFicha(systemImage: "video", texto: "Video") { llamar(video: true) }
            }
            NxBotonDeFicha(systemImage: "magnifyingglass", texto: "Buscar") {
                alCerrar { if !store.showSearch { store.toggleSearch() } }
            }
            if store.canMuteChannel {
                NxBotonDeFicha(
                    systemImage: store.isMuted ? "bell" : "bell.slash",
                    texto: store.isMuted ? "Activar" : "Silenciar",
                    habilitado: !store.channelActionLoading
                ) { Task { await store.toggleMuted() } }
            }
        }
    }

    private func llamar(video: Bool) {
        let ids = aQuienLlamar
        alCerrar { LlamadasCentro.shared.llamar(ids, video: video) }
    }

    private var loCompartido: some View {
        NavigationLink(value: ChatTipoCompartido.fotos) {
            NxAgrupada {
                NxFila(
                    titulo: "Fotos, links y archivos", chevron: true,
                    leading: { NxSimboloDeFila("photo.on.rectangle") },
                    trailing: {
                        if let total = compartido.total {
                            Text("\(total)").font(NxV2Type.cuerpo).monospacedDigit().foregroundStyle(NxColors.muted)
                        }
                    }
                )
                let fotos = Array((compartido.items[.fotos] ?? []).prefix(4))
                if !fotos.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(fotos) { ChatMiniatura(item: $0) }
                        ForEach(0..<(4 - fotos.count), id: \.self) { _ in Color.clear.aspectRatio(1, contentMode: .fit) }
                    }
                    .padding(.horizontal, 12)
                    .padding(.bottom, 12)
                }
            }
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("chat-info-compartido")
    }

    @ViewBuilder
    private var ficha: some View {
        if let abrirPersona, let otro = store.interlocutorId {
            NxAgrupada {
                NxFila(
                    titulo: "Ver su ficha", subtitulo: "Su puesto, su jefe y su equipo", chevron: true,
                    onClick: { abrirPersona(otro) },
                    leading: { NxSimboloDeFila("person") }, trailing: { EmptyView() }
                )
            }
        }
    }

    @ViewBuilder
    private var personas: some View {
        NxAgrupada(titulo: detalle == nil ? "Personas" : Self.personas(gente.count)) {
            if store.puedeAgregar {
                NxFila(
                    titulo: "Agregar al grupo", tituloColor: NxColors.brandText,
                    onClick: {
                        store.channelActionError = nil
                        agregando = true
                    },
                    leading: { NxSimboloDeFila("person.badge.plus") }, trailing: { EmptyView() }
                )
                .accessibilityIdentifier("chat-agregar-al-grupo")
                if !gente.isEmpty { NxAgrupadaDivisor() }
            }
            if detalle == nil { NxSkeletonList(itemCount: 3, itemHeight: 56) }
            ForEach(Array(gente.enumerated()), id: \.element.id) { indice, persona in
                if indice > 0 { NxAgrupadaDivisor() }
                miembro(persona)
            }
        }
    }

    private func miembro(_ m: ChatChannelMemberRow) -> some View {
        HStack(spacing: 0) {
            NxFila(
                titulo: m.id == store.currentUserId ? "Tú" : m.displayName,
                subtitulo: [m.creoElGrupo ? "Creó el grupo" : "", m.puesto].filter { !$0.isEmpty }.joined(separator: " · "),
                onClick: abrirPersona.map { abrir in { abrir(m.id) } },
                leading: { NxAvatar(nombre: m.displayName, url: m.avatarUrl.nilIfEmpty, size: 40, estilo: .persona) },
                trailing: { EmptyView() }
            )
            if m.sePuedeQuitar {
                Menu {
                    Button(role: .destructive) { porQuitar = m } label: {
                        Label("Quitar del grupo", systemImage: "person.badge.minus")
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .foregroundStyle(NxColors.muted)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .disabled(store.channelActionLoading)
                .accessibilityLabel("Opciones de \(m.displayName)")
            }
        }
    }

    @ViewBuilder
    private var ajustes: some View {
        let conFoto = canal.map { ChatIconoCanal.llevaFoto(kind: $0.kind) } == true && !soloLectura
        if conFoto || !soloLectura || store.canLeaveChannel {
            NxAgrupada {
                if conFoto {
                    Menu {
                        Button { galeria = true } label: { Label("Elegir de la galería", systemImage: "photo") }
                        if UIImagePickerController.isSourceTypeAvailable(.camera) {
                            Button { camara = true } label: { Label("Tomar foto", systemImage: "camera") }
                        }
                        if canal?.fotoUrl.isEmpty == false {
                            Button(role: .destructive) { Task { await store.ponerFotoCanal(nil) } } label: { Label("Quitar foto", systemImage: "trash") }
                        }
                    } label: {
                        NxFila(titulo: "Foto del grupo", chevron: true, leading: { NxSimboloDeFila("camera") }, trailing: { EmptyView() })
                    }
                    NxAgrupadaDivisor()
                }
                if !soloLectura {
                    NxFila(
                        titulo: "Editar el tema", chevron: true,
                        onClick: {
                            store.channelActionError = nil
                            editandoTema = true
                        },
                        leading: { NxSimboloDeFila("pencil") }, trailing: { EmptyView() }
                    )
                }
                if store.canLeaveChannel {
                    if !soloLectura { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: "Salir del grupo", tituloColor: NxColors.dangerText, onClick: { saliendo = true },
                        leading: { NxSimboloDeFila("rectangle.portrait.and.arrow.right", color: NxColors.dangerText) },
                        trailing: { EmptyView() }
                    )
                }
            }
            .disabled(store.channelActionLoading)
        }
    }

    static func personas(_ n: Int) -> String { n == 1 ? "1 persona" : "\(n) personas" }
}

/// «Agregar al grupo»: la misma lista de compañeros, sin quien ya está. Se cierra sola cuando se logró.
struct ChatAgregarSheet: View {
    @ObservedObject var store: ChatStore
    let onCerrar: () -> Void

    private var candidatos: [ChatColleagueRow] {
        let dentro = Set((store.channelDetail?.members ?? []).map(\.id))
        return store.colleagues.filter { !dentro.contains($0.id) }
    }

    var body: some View {
        ChatColleaguesSheet(
            title: "Agregar al grupo",
            colleagues: candidatos,
            loading: store.colleaguesLoading || store.channelActionLoading,
            error: store.channelActionError,
            onSearch: { texto in Task { await store.loadColleagues(query: texto) } },
            onPick: { id in Task { if await store.agregarMiembro(id) { onCerrar() } } },
            onDismiss: onCerrar
        )
        .task { await store.loadColleagues(query: nil) }
    }
}

// MARK: - Fotos, links y archivos

struct ChatCompartidoView: View {
    @ObservedObject var modelo: ChatCompartidoModelo
    @ObservedObject var visor: ChatAttachmentViewer
    let alCerrar: (@escaping () -> Void) -> Void
    let onIrAlMensaje: (ChatCompartidoItem) -> Void

    @State private var tipo: ChatTipoCompartido = .fotos

    private var items: [ChatCompartidoItem]? { modelo.items[tipo] }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                Picker("Qué ver", selection: $tipo) {
                    ForEach(ChatTipoCompartido.allCases) { t in
                        Text(modelo.conteos.map { "\(t.etiqueta) \($0[t] ?? 0)" } ?? t.etiqueta).tag(t)
                    }
                }
                .pickerStyle(.segmented)
                contenido
                if modelo.hayMas.contains(tipo) {
                    Button(modelo.cargando.contains(tipo) ? "Cargando…" : "Ver más antiguos") {
                        Task { await modelo.pedir(tipo, mas: true) }
                    }
                    .buttonStyle(ChatTextButtonStyle())
                    .disabled(modelo.cargando.contains(tipo))
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .background(NxFondoProfundo().ignoresSafeArea())
        .navigationTitle("Fotos, links y archivos")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: tipo) { await modelo.pedir(tipo) }
        .accessibilityIdentifier("chat-compartido")
    }

    @ViewBuilder
    private var contenido: some View {
        if let error = modelo.error {
            NxErrorBlock(message: error) { Task { await modelo.pedir(tipo, mas: items != nil) } }
        }
        if let items {
            if items.isEmpty {
                NxEmptyState(title: "Nada todavía", subtitle: tipo.vacio, systemImage: tipo.systemImage)
            } else if tipo == .fotos {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 4)], spacing: 4) {
                    ForEach(items) { item in
                        Button { visor.open(url: item.url, name: item.nombre) } label: { ChatMiniatura(item: item) }
                            .buttonStyle(.plain)
                            .contextMenu {
                                Button { onIrAlMensaje(item) } label: { Label("Ver en el chat", systemImage: "bubble.left") }
                            }
                    }
                }
            } else {
                LazyVStack(spacing: 8) {
                    ForEach(items) { renglon($0) }
                }
            }
        } else if modelo.error == nil {
            NxSkeletonList(itemCount: 4, itemHeight: 64)
        }
    }

    private func renglon(_ item: ChatCompartidoItem) -> some View {
        let pie = "\(item.autor) · \(ChatTime.channelTime(item.createdAt))"
        return NxAgrupada {
            if tipo == .links {
                ForEach(item.links, id: \.self) { link in
                    NxFila(
                        titulo: link.texto, subtitulo: pie,
                        onClick: { abrir(link.href) },
                        leading: { NxSimboloDeFila("link") }, trailing: { EmptyView() }
                    )
                }
            } else {
                NxFila(
                    titulo: item.nombre.nilIfEmpty ?? "Archivo", subtitulo: pie,
                    onClick: { visor.open(url: item.url, name: item.nombre) },
                    leading: { NxSimboloDeFila("doc") }, trailing: { EmptyView() }
                )
            }
            Button("Ver en el chat") { onIrAlMensaje(item) }
                .buttonStyle(ChatTextButtonStyle())
                .padding(.leading, 52)
        }
    }

    /// Un sitio se abre encima; una liga de la app, con la info ya cerrada.
    private func abrir(_ href: String) {
        if href.lowercased().hasPrefix("http") { ChatLinks.open(href) } else { alCerrar { ChatLinks.open(href) } }
    }
}

struct ChatMiniatura: View {
    let item: ChatCompartidoItem

    var body: some View {
        // El cuadro manda; la foto lo llena recortada.
        Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay {
                if item.esVideo {
                    ZStack {
                        Color(.sRGB, red: 0.106, green: 0.141, blue: 0.188, opacity: 1)
                        Image(systemName: "play.fill").font(.system(size: 24)).foregroundStyle(Color.white)
                    }
                } else {
                    AuthenticatedImage(url: item.url, contentMode: .fill, background: NxColors.sunken)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(item.esVideo ? "Video" : "Foto") de \(item.autor), \(ChatTime.channelTime(item.createdAt))")
    }
}

// MARK: - Info del mensaje

/// Deslizar un mensaje a la izquierda: a quién le llegó y quién ya lo vio. En lo de otra persona, quién lo mandó y cuándo.
struct ChatInfoMensajeSheet: View {
    let mensaje: ChatMessageRow
    let propio: Bool

    @State private var lecturas: ChatLecturas?
    @State private var error: String?
    @State private var intento = 0
    @Environment(\.dismiss) private var dismiss

    private var resumen: String {
        let texto = ChatMarkup.readable(ChatV2Rules.textoVisible(cuerpo: mensaje.body, nombreAdjunto: mensaje.attachmentName))
        return texto.nilIfEmpty ?? ChatMedios.etiqueta(mensaje.attachmentName) ?? mensaje.attachmentName.nilIfEmpty ?? "Mensaje"
    }

    var body: some View {
        NxSheet(title: "Info del mensaje", cancelLabel: "Cerrar", size: .alta, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(resumen).font(NxV2Type.lectura).foregroundStyle(NxColors.fg).lineLimit(4)
                    Text("Enviado: \(ChatTime.dayLabel(mensaje.createdAt)), \(ChatTime.messageTime(mensaje.createdAt))")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(propio ? NxColors.brandSoft : NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                if propio { quienes } else { autor }
            }
        }
        .task(id: intento) { if propio { await cargar() } }
        .accessibilityIdentifier("chat-info-mensaje")
    }

    private var autor: some View {
        let deCliente = !mensaje.portalAutor.isEmpty
        let nombre = mensaje.asistente ? ChatAsistente.nombre : (mensaje.portalAutor.nilIfEmpty ?? mensaje.authorName)
        return NxAgrupada(titulo: "Lo mandó") {
            NxFila(
                titulo: nombre,
                leading: { NxAvatar(nombre: nombre, url: deCliente ? nil : mensaje.authorAvatarUrl.nilIfEmpty, size: 40, estilo: .persona) },
                trailing: { EmptyView() }
            )
            .nxAbrePersona(deCliente || mensaje.asistente ? nil : mensaje.authorId, nombre)
        }
    }

    @ViewBuilder
    private var quienes: some View {
        if let lecturas {
            ForEach(lecturas.grupos, id: \.titulo) { grupo in
                NxAgrupada(titulo: "\(grupo.titulo) · \(grupo.gente.count)") {
                    ForEach(Array(grupo.gente.enumerated()), id: \.element.id) { indice, persona in
                        if indice > 0 { NxAgrupadaDivisor() }
                        NxFila(
                            titulo: persona.nombre,
                            subtitulo: persona.readAt.isEmpty ? nil : "\(ChatTime.dayLabel(persona.readAt)), \(ChatTime.messageTime(persona.readAt))",
                            leading: { NxAvatar(nombre: persona.nombre, url: persona.avatarUrl.nilIfEmpty, size: 40, estilo: .persona) },
                            trailing: { EmptyView() }
                        )
                        .nxAbrePersona(persona.id, persona.nombre)
                    }
                }
            }
            if lecturas.grupos.isEmpty {
                Text("No hay nadie más en esta conversación.").font(NxV2Type.cuerpo).foregroundStyle(NxColors.muted)
            }
        } else if let error {
            NxErrorBlock(message: error) { intento += 1 }
        } else {
            NxSkeletonList(itemCount: 3, itemHeight: 56)
        }
    }

    private func cargar() async {
        error = nil
        do {
            lecturas = try await ChatRepository.shared.lecturas(messageId: mensaje.id)
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo ver quién lo leyó") }
        }
    }
}

// MARK: - Aviso del grupo

/// «Ana agregó a Luis»: al centro, sin burbuja, como en WhatsApp.
struct ChatAvisoDelGrupo: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxV2Type.secundario)
            .foregroundStyle(NxColors.fg2)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 14)
            .padding(.vertical, 6)
            .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 2)
    }
}
