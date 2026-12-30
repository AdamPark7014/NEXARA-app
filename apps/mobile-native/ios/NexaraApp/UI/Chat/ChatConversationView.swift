import SwiftUI
import UIKit
import PhotosUI
import QuickLook
import UniformTypeIdentifiers

// Conversación abierta — paridad Android `ChatScreen` con `selectedChannel`
// (barra con fijados, búsqueda, recargar y menú del canal; lista con fijados,
// divisores y burbujas; barra para escribir; hoja del hilo).

// MARK: - Adjuntos

/// PDF descargado que se ve dentro de la app.
struct ChatPdfItem: Identifiable {
    let id = UUID()
    let title: String
    let data: Data
}

/// Abre un adjunto dentro de la app (Android `openChatAttachment`): el PDF en el
/// visor propio y lo demás con Vista Rápida. Nunca manda al navegador.
@MainActor
final class ChatAttachmentViewer: ObservableObject {
    @Published var pdf: ChatPdfItem?
    @Published var previewURL: URL?
    @Published private(set) var opening = false
    @Published var error: String?

    func open(url: String, name: String) {
        guard !opening else { return }
        opening = true
        error = nil
        Task {
            do {
                let data = try await AuthenticatedAssetLoader.shared.data(for: url)
                let title = name.nilIfEmpty ?? Self.fileName(from: url)
                if ChatMarkup.isPdf(name: name, url: url) {
                    pdf = ChatPdfItem(title: title, data: data)
                } else {
                    let file = FileManager.default.temporaryDirectory
                        .appendingPathComponent(UUID().uuidString, isDirectory: true)
                    try FileManager.default.createDirectory(at: file, withIntermediateDirectories: true)
                    let target = file.appendingPathComponent(Self.safeName(title, url: url))
                    try data.write(to: target, options: .atomic)
                    previewURL = target
                }
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo abrir el archivo")
            }
            opening = false
        }
    }

    private static func fileName(from url: String) -> String {
        let last = URL(string: url)?.lastPathComponent ?? ""
        return last.isEmpty ? "Adjunto" : last
    }

    /// Vista Rápida necesita la extensión para saber qué es.
    private static func safeName(_ title: String, url: String) -> String {
        var name = title.replacingOccurrences(of: "/", with: "-")
        if (name as NSString).pathExtension.isEmpty {
            let ext = (URL(string: url)?.pathExtension ?? "")
            if !ext.isEmpty { name += "." + ext }
        }
        return name.isEmpty ? "adjunto" : name
    }
}

/// Visor de PDF, Vista Rápida, aviso de error y el velo «Subiendo adjunto…» /
/// «Abriendo archivo…».
struct ChatAttachmentPresenter: ViewModifier {
    @ObservedObject var viewer: ChatAttachmentViewer
    let uploading: Bool

    private var errorShown: Binding<Bool> {
        Binding(
            get: { viewer.error != nil },
            set: { if !$0 { viewer.error = nil } }
        )
    }

    func body(content: Content) -> some View {
        content
            .overlay {
                if viewer.opening || uploading {
                    ZStack {
                        Color.black.opacity(0.25).ignoresSafeArea()
                        VStack(spacing: 12) {
                            ProgressView()
                                .controlSize(.large)
                                .tint(NxColors.brand)
                            Text(uploading ? "Subiendo adjunto…" : "Abriendo archivo…")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.fg)
                        }
                        .padding(24)
                        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                    }
                }
            }
            .sheet(item: $viewer.pdf) { item in
                NavigationStack {
                    PDFViewerScreen(title: item.title, data: item.data)
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button("Cerrar") { viewer.pdf = nil }
                            }
                        }
                }
            }
            .quickLookPreview($viewer.previewURL)
            .alert("No se pudo abrir", isPresented: errorShown) {
                Button("Aceptar", role: .cancel) {}
            } message: {
                Text(viewer.error ?? "")
            }
    }
}

/// «Fotos», «Cámara» y «Archivo» (PDF) para adjuntar.
struct ChatAttachmentPickers: ViewModifier {
    @Binding var showPhotos: Bool
    @Binding var showPdf: Bool
    @Binding var showCamera: Bool
    let onPicked: (_ data: Data, _ fileName: String, _ mimeType: String) -> Void
    let onError: (String) -> Void

    @State private var photoItem: PhotosPickerItem?

    func body(content: Content) -> some View {
        content
            .photosPicker(isPresented: $showPhotos, selection: $photoItem, matching: .images)
            .onChange(of: photoItem) { _, item in
                guard let item else { return }
                photoItem = nil
                Task {
                    do {
                        guard let raw = try await item.loadTransferable(type: Data.self) else {
                            onError("No se pudo leer la imagen")
                            return
                        }
                        let jpeg = UIImage(data: raw)?.jpegData(compressionQuality: 0.85) ?? raw
                        onPicked(jpeg, "imagen-\(Int(Date().timeIntervalSince1970)).jpg", "image/jpeg")
                    } catch {
                        onError("No se pudo leer la imagen")
                    }
                }
            }
            .fileImporter(isPresented: $showPdf, allowedContentTypes: [.pdf]) { result in
                guard case .success(let url) = result else { return }
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                if let data = try? Data(contentsOf: url) {
                    onPicked(data, url.lastPathComponent, "application/pdf")
                } else {
                    onError("No se pudo leer el PDF")
                }
            }
            .fullScreenCover(isPresented: $showCamera) {
                CameraCaptureView { image in
                    showCamera = false
                    guard let image else { return }
                    guard let data = image.jpegData(compressionQuality: 0.85) else {
                        onError("No se pudo leer la foto")
                        return
                    }
                    onPicked(data, "imagen-\(Int(Date().timeIntervalSince1970)).jpg", "image/jpeg")
                }
                .ignoresSafeArea()
            }
    }
}

// MARK: - Barra para escribir

/// Un solo botón «+» (44 pt) que abre la hoja de mosaicos de 72 pt con todo lo que se puede adjuntar o ligar en
/// el mensaje (cámara, fotos, PDF, cotización, actividad, evidencia). El mosaico elegido se ejecuta cuando la
/// hoja ya terminó de cerrarse: una foto o un archivo no se pueden presentar mientras otra hoja se está yendo.
struct ChatAttachButton: View {
    let enabled: Bool
    let mosaicos: [ChatV2Rules.Mosaico]
    let onPick: (ChatV2Rules.Mosaico) -> Void

    @State private var showSheet = false
    @State private var pending: ChatV2Rules.Mosaico?

    var body: some View {
        Button {
            showSheet = true
        } label: {
            Image(systemName: "plus")
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(enabled ? NxColors.brandText : NxColors.muted)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityLabel("Adjuntar o ligar")
        .accessibilityIdentifier("chat-mas")
        .sheet(isPresented: $showSheet, onDismiss: runPending) {
            ChatAttachSheet(mosaicos: mosaicos) { mosaico in
                pending = mosaico
                showSheet = false
            }
        }
    }

    private func runPending() {
        guard let mosaico = pending else { return }
        pending = nil
        onPick(mosaico)
    }
}

/// La barra para escribir (dirección v2): «+» a la izquierda, el campo redondeado y a la derecha el micrófono
/// (mantener = grabar, arriba = bloquear, izquierda = cancelar) o, con texto escrito, el botón de enviar. Mientras
/// se graba, la barra de la nota sustituye al campo y el micrófono se queda donde está el dedo.
struct ChatComposeBar: View {
    @Binding var draft: String
    let placeholder: String
    let sending: Bool
    let uploading: Bool
    @ObservedObject var grabador: ChatNotaGrabador
    let mosaicos: [ChatV2Rules.Mosaico]
    let onSend: () -> Void
    let onPick: (ChatV2Rules.Mosaico) -> Void
    let onNota: (ChatNotaGrabada) -> Void
    /// La @: al escribirla salen las personas de la conversación (y Nexi en un grupo). `nil` = no se ofrece.
    var arroba: ChatArrobaEnBarra? = nil
    /// En una sala con cliente: a quién le llega, escrito en el botón de enviar.
    var destino: ChatCarril? = nil
    /// Falta elegir a quién le llega: enviar, grabar o adjuntar avisan en vez de mandar.
    var faltaDestino: (() -> Void)? = nil

    @State private var consulta: ChatArroba.Consulta?
    @FocusState private var escribiendo: Bool

    private var sugerencias: [ChatArroba.Sugerencia] {
        guard let arroba, let consulta, !grabador.grabando else { return [] }
        return ChatArroba.sugerencias(consulta.texto, personas: arroba.personas, conNexi: arroba.conNexi)
    }

    private var hayTexto: Bool { !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    private var canSend: Bool { hayTexto && !sending && !uploading }
    private var canAttach: Bool { !sending && !uploading }

    private func elegir(_ mosaico: ChatV2Rules.Mosaico) {
        if let faltaDestino { faltaDestino() } else { onPick(mosaico) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let aviso = grabador.aviso {
                Text(aviso)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, 20)
                    .task(id: aviso) {
                        try? await Task.sleep(nanoseconds: 3_500_000_000)
                        if grabador.aviso == aviso { grabador.aviso = nil }
                    }
            }
            if !sugerencias.isEmpty {
                ChatListaArroba(sugerencias: sugerencias, onElegir: elegirArroba)
            }
            HStack(alignment: .bottom, spacing: 6) {
                if grabador.grabando {
                    ChatV2BarraGrabando(grabador: grabador)
                        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 22, style: .continuous)
                                .strokeBorder(NxColors.border, lineWidth: 1)
                        )
                } else {
                    ChatAttachButton(enabled: canAttach, mosaicos: mosaicos, onPick: elegir)
                    campo
                }
                derecha
            }
        }
        // Revisión a ojo 06-12: el micrófono y el «+» quedaban a 8 pt del filo; con 12 respiran como en Mensajes.
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .modifier(ChatV2DialogoMicrofono(grabador: grabador))
        .onChange(of: draft) { antes, ahora in
            guard let arroba else { return }
            consulta = ChatArroba.consulta(ahora, cursor: ChatArroba.cursor(antes: antes, ahora: ahora), menciones: arroba.menciones.wrappedValue)
        }
    }

    private func elegirArroba(_ sugerencia: ChatArroba.Sugerencia) {
        guard let arroba, let actual = consulta else { return }
        NxHaptics.tick()
        // Primero la mención: así el cambio del texto ya la reconoce como elegida y la lista se cierra.
        arroba.menciones.wrappedValue.append(sugerencia.mencion)
        consulta = nil
        draft = ChatArroba.poner(draft, actual, sugerencia)
        escribiendo = true
    }

    /// El campo con stickers y la cámara adentro, igual que en Android; al escribir dejan su lugar al texto. La lista de
    /// personas sale sola al escribir @. La cámara: un toque toma una foto; mantenerla apretada graba un mensaje de video.
    private var campo: some View {
        HStack(alignment: .bottom, spacing: 0) {
            campoDeTexto
            if !hayTexto && mosaicos.contains(.stickers) {
                botonDelCampo("face.smiling", "Stickers", id: "chat-stickers") { elegir(.stickers) }
            }
            if !hayTexto && mosaicos.contains(.camara) { botonDeCamara }
        }
        // Campo de vidrio (maqueta premium): material + velo de tarjeta + filo.
        .background { NxVidrioFondo(forma: RoundedRectangle(cornerRadius: 22, style: .continuous)) }
    }

    /// Gestos y no un `Button`: un botón también contaría el toque al soltar después de mantenerlo.
    private var botonDeCamara: some View {
        Image(systemName: "camera")
            .font(.system(size: 18, weight: .regular))
            .foregroundStyle(NxColors.muted)
            .frame(width: 40, height: NxMetrics.minTap)
            .contentShape(Rectangle())
            .onTapGesture { if canAttach { elegir(.camara) } }
            .onLongPressGesture(minimumDuration: 0.35) {
                guard canAttach else { return }
                NxHaptics.tick()
                elegir(.video)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Tomar una foto")
            .accessibilityHint("Mantén apretado para grabar un mensaje de video")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { if canAttach { elegir(.camara) } }
            .accessibilityAction(named: "Grabar un mensaje de video") { if canAttach { elegir(.video) } }
            .accessibilityIdentifier("chat-camara")
    }

    private func botonDelCampo(_ simbolo: String, _ nombre: String, id: String, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            Image(systemName: simbolo)
                .font(.system(size: 18, weight: .regular))
                .foregroundStyle(NxColors.muted)
                .frame(width: 40, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!canAttach)
        .accessibilityLabel(nombre)
        .accessibilityIdentifier(id)
    }

    private var campoDeTexto: some View {
        TextField("", text: $draft, prompt: Text(placeholder).foregroundColor(NxColors.muted), axis: .vertical)
            .lineLimit(1...5)
            .font(NxV2Type.lectura)
            .foregroundStyle(NxColors.fg)
            .tint(NxColors.brand)
            .focused($escribiendo)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: NxMetrics.minTap)
            .accessibilityLabel(placeholder)
            .accessibilityIdentifier("chat-campo-mensaje")
    }

    /// Enviar la nota bloqueada, enviar el texto o el micrófono: el último es el que se queda bajo el dedo.
    @ViewBuilder
    private var derecha: some View {
        if grabador.fase == .bloqueada {
            ChatV2BotonEnviarNota(grabador: grabador, onNota: onNota)
        } else if hayTexto {
            Button(action: faltaDestino ?? onSend) {
                HStack(spacing: 6) {
                    if let destino {
                        Text(ChatSalaRules.destinoDelBoton(destino))
                            .font(NxFont.fijo(size: 13, weight: .semibold))
                            .lineLimit(1)
                            .fixedSize()
                    }
                    Image(systemName: "paperplane.fill")
                        .font(.system(size: 17, weight: .semibold))
                }
                    .foregroundStyle(canSend ? Color.white : NxColors.muted)
                    .padding(.horizontal, destino == nil ? 0 : 12)
                    .frame(minWidth: 40, minHeight: 40, maxHeight: 40)
                    .background(
                        canSend
                            ? AnyShapeStyle(LinearGradient(
                                colors: [NxColors.rgb(NxProfundidad.botonArriba), NxColors.rgb(NxProfundidad.botonAbajo)],
                                startPoint: .top,
                                endPoint: .bottom
                            ))
                            : AnyShapeStyle(NxColors.sunken),
                        in: Capsule()
                    )
                    .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!canSend)
            .accessibilityLabel(destino.map { "Enviar a «\($0.nombre)»" } ?? "Enviar")
            .accessibilityIdentifier("chat-enviar")
        } else if let faltaDestino, !grabador.grabando {
            botonDelCampo("mic.fill", "Grabar una nota de voz", id: "chat-nota-falta-destino", accion: faltaDestino)
        } else {
            ChatV2BotonMicrofono(grabador: grabador, habilitado: canAttach, onNota: onNota)
                .overlay(alignment: .top) {
                    if grabador.fase == .grabando {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 16, weight: .semibold))
                            .foregroundStyle(NxColors.fg2)
                            .frame(width: 40, height: 40)
                            .background(NxColors.card, in: Circle())
                            .overlay(Circle().strokeBorder(NxColors.border, lineWidth: 1))
                            .offset(y: -64)
                            .allowsHitTesting(false)
                            .accessibilityHidden(true)
                    }
                }
        }
    }
}

/// Android `ReplyPreviewBar`.
struct ChatReplyPreviewBar: View {
    let author: String
    let text: String
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "arrowshape.turn.up.left.fill")
                .foregroundStyle(NxColors.brandText)
                .accessibilityLabel("Respondiendo")
            VStack(alignment: .leading, spacing: 1) {
                Text("Respondiendo a \(author)")
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg)
                Text(ChatMarkup.readable(text))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
            Button(action: onDismiss) {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(NxColors.fg2)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cancelar respuesta")
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 4)
        .padding(.vertical, 4)
        .background(NxColors.sunken)
    }
}

// MARK: - Conversación

struct ChatConversationView: View {
    @ObservedObject var store: ChatStore
    /// Cotización abierta desde una liga (se presenta aquí si no hay hilo abierto).
    @ObservedObject private var ligaSheets = ChatLigaSheets.shared

    @StateObject private var viewer = ChatAttachmentViewer()
    /// La nota de voz del redactor (mantener el micrófono).
    @StateObject private var grabador = ChatNotaGrabador()
    @ObservedObject private var red = NetworkMonitor.shared
    @State private var draft = ""
    /// Menciones del borrador: se ven como «@Nombre» y su código va aparte hasta enviar (Adam, 12-12-2026).
    @State private var menciones: [ChatMarkup.MencionBorrador] = []
    @State private var showPhotos = false
    @State private var showPdf = false
    @State private var showCamera = false
    @State private var grabarVideo = false
    @State private var verStickers = false
    /// Foto del canal (18-12-2026): galería o cámara, aparte de los adjuntos.
    @State private var fotoCanalGaleria = false
    @State private var fotoCanalCamara = false
    @State private var fotoCanalPdf = false
    @State private var confirmLeave = false
    @State private var reactors: ChatReactorsItem?
    @State private var scrollToTop = 0
    /// «Eliminar» (el CEO cualquiera; los demás el suyo en 24 h): el mensaje que espera su confirmación.
    @State private var porEliminar: ChatMessageRow?
    /// «Crear actividad desde este mensaje».
    @State private var crearOrigen: ChatActividadOrigen?
    /// Llamadas: «Llamar» y «Videollamada» como dos íconos a la vista junto a «Opciones» (Adam 18-12-2026: «falta el
    /// icono de llamada o videollamada en el chat»), solo con el módulo encendido.
    @State private var llamadasActivas = false
    /// Chat premium (20-12-2026): el mensaje del menú de mantener pulsado, el que se reenvía, qué fijado enseña la franja
    /// y la alerta de «Compartir ubicación».
    @State private var menuMensaje: ChatMessageRow?
    @State private var reenviarOrigen: ChatMessageRow?
    /// «Pasar a otro carril» (salas).
    @State private var paseOrigen: ChatMessageRow?
    @State private var indiceFijado = 0
    @State private var alertaUbicacion: ChatUbicacionAlerta?
    @State private var leyendoUbicacion = false
    /// «Info del mensaje» (deslizar a la izquierda) y lo que se eligió en la info de la conversación, que corre al cerrarse.
    @State private var infoMensaje: ChatMessageRow?
    @State private var trasInfo: (() -> Void)?
    @Environment(\.accessibilityReduceMotion) private var sinMovimiento

    private var channel: ChatChannelRow? { store.selectedChannel }
    private var title: String { channel.map(ChatChannelKind.title) ?? "" }
    private var isDirect: Bool { channel?.isDirect == true }

    /// En un mensaje directo, el puesto de la persona (sin él, «Mensaje directo»); en un canal, los
    /// miembros y los avisos de silencio y solo lectura. El tema del canal va en su propia línea bajo la
    /// barra (antes se cortaba con «…» en el subtítulo).
    private var subtitle: String {
        guard let channel else { return "" }
        var parts: [String] = channel.isDirect ? [ChatChannelKind.subtitle(channel)] : []
        if !channel.isDirect && channel.memberCount > 0 {
            parts.append(ChatInfoSheet.personas(channel.memberCount))
        }
        if store.isMuted { parts.append("silenciado") }
        if store.channelDetail?.readOnly == true { parts.append("solo lectura") }
        return parts.joined(separator: " · ")
    }

    var body: some View {
        withSheets(screen)
            .environment(\.chatLigaTarjetas, store.ligaTarjetas)
            .environment(\.chatRecargarLiga, { ref in await store.recargarLiga(ref) })
            .onChange(of: draft) { _, value in
                if !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { store.notifyDraftChanged() }
            }
            // El asistente no pudo contestar: la pregunta vuelve al redactor.
            .onChange(of: store.draftRestore) { _, texto in
                guard let texto else { return }
                if draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { draft = texto }
                store.draftRestore = nil
            }
            // Cola sin conexión: lo guardado se ve con su reloj y sale solo al volver la señal.
            .onReceive(
                NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                    .receive(on: DispatchQueue.main)
            ) { _ in
                store.colaCambio(pendientesEnCola: OfflineMutationQueue.shared.pendingCount)
            }
            .onChange(of: red.isOnline) { _, enLinea in
                if enLinea { store.reintentarNotasPendientes() }
            }
            .onAppear {
                grabador.alAlcanzarTope = { nota in store.enviarNota(nota) }
                // Un borrador que ya estaba esperando (abrir el chat desde una aprobación): `onChange` no se dispara
                // con un valor que ya estaba puesto al aparecer la pantalla.
                if let texto = store.draftRestore {
                    if draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { draft = texto }
                    store.draftRestore = nil
                }
            }
            .onDisappear { grabador.cancelar() }
    }

    private var guardiaVisible: Binding<Bool> {
        Binding(get: { store.guardiaPendiente != nil }, set: { if !$0 { store.guardiaPendiente = nil } })
    }

    private var screen: some View {
        VStack(spacing: 0) {
            if store.esSala, !store.carriles.isEmpty {
                ChatSalaBarra(carriles: store.carriles, activo: store.carrilActivo) { store.cambiarCarril($0) }
            }
            if store.showSearch {
                ChatSearchPanel(store: store)
            }
            // «Fijado · 1 de N»: el mensaje fijado a la vista; un toque va a él y pasa al siguiente.
            ChatFranjaFijado(fijados: fijadosOrdenados, indice: indiceFijado, onTocar: tocarFijado)
            ChatMessageList(
                store: store,
                scrollToTop: scrollToTop,
                actions: actions
            )
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { bottomBar }
        .overlay(alignment: .top) { avisoLeyendoUbicacion }
        .overlay { menuOverlay }
        // Las burbujas ignoran sus botones mientras su menú está abierto (el dedo de la pulsación larga sigue abajo).
        .environment(\.chatMenuAbiertoId, menuMensaje?.id)
        .animation(sinMovimiento ? nil : .easeOut(duration: 0.15), value: menuMensaje?.id)
        .onChange(of: store.pinnedMessages.count) { _, total in
            indiceFijado = ChatFijadoRules.indiceValido(indiceFijado, total: total)
        }
        .onChange(of: store.selectedChannel?.id) { _, _ in
            indiceFijado = 0
            menuMensaje = nil
        }
        .alert(
            alertaUbicacion?.titulo ?? "",
            isPresented: ubicacionAlertaBinding,
            presenting: alertaUbicacion
        ) { alerta in
            switch alerta {
            case .confirmar(let punto):
                Button("Enviar") { Task { await store.compartirUbicacion(punto) } }
                Button("Cancelar", role: .cancel) {}
            case .aviso:
                Button("Abrir Ajustes") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
                Button("Cerrar", role: .cancel) {}
            }
        } message: { alerta in
            Text(alerta.mensaje(canal: title))
        }
        .background(NxFondoProfundo().ignoresSafeArea())
        .navigationTitle(title)
        .nxBrandNavBar(showsBell: false)
        // Título junto a la flecha: a la izquierda la flecha de volver; a la derecha llamar y videollamada (si el módulo
        // está prendido) y UN menú «Opciones» con la búsqueda y los fijados (ronda 2, T4).
        .toolbar {
            ToolbarItem(placement: .principal) { header }
            // Con el menú del mensaje abierto, llamar y «Opciones» no responden (Atrás sí: el sistema no deja apagarlo).
            ToolbarItem(placement: .topBarTrailing) { trailingButtons.disabled(menuMensaje != nil) }
        }
        .task { llamadasActivas = await LlamadasRepository.shared.activo() }
        // La conversación es una pantalla de detalle: la barra de pestañas se va mientras está a la vista.
        .nxOcultaBarraInferior()
        .modifier(ChatMediosPresentador(store: store, grabando: $grabarVideo, stickers: $verStickers))
        .modifier(NxAvisoCorto(mensaje: $store.avisoCorto))
        .modifier(ChatAttachmentPresenter(viewer: viewer, uploading: store.uploading))
        .modifier(ChatAttachmentPickers(
            showPhotos: $showPhotos,
            showPdf: $showPdf,
            showCamera: $showCamera,
            onPicked: { data, name, mime in upload(data: data, fileName: name, mimeType: mime) },
            onError: { store.messagesError = $0 }
        ))
        .modifier(ChatAttachmentPickers(
            showPhotos: $fotoCanalGaleria,
            showPdf: $fotoCanalPdf,
            showCamera: $fotoCanalCamara,
            onPicked: { data, _, _ in Task { await store.ponerFotoCanal(data) } },
            onError: { store.channelActionError = $0 }
        ))
    }

    private func withSheets<Content: View>(_ content: Content) -> some View {
        content
            .fullScreenCover(item: threadBinding) { _ in
                ChatThreadSheet(store: store)
                    .nxConFichaDePersona(enHoja: true)
            }
            .sheet(isPresented: $store.verInfo, onDismiss: correrTrasInfo) {
                ChatInfoSheet(store: store, aQuienLlamar: llamadasActivas ? aQuienLlamar : []) { accion in
                    trasInfo = accion
                    store.verInfo = false
                }
                .nxConFichaDePersona(enHoja: true)
            }
            .sheet(item: $infoMensaje) { mensaje in
                ChatInfoMensajeSheet(mensaje: mensaje, propio: esMio(mensaje))
                    .nxConFichaDePersona(enHoja: true)
            }
            .sheet(item: $reactors) { item in
                ChatReactorsSheet(reactions: item.reactions, initialEmoji: item.initialEmoji)
                    .nxConFichaDePersona(enHoja: true)
            }
            .sheet(item: $crearOrigen) { origen in
                ChatCrearActividadSheet(origen: origen, store: store, onCerrar: { crearOrigen = nil })
            }
            .sheet(item: $reenviarOrigen) { origen in
                ChatReenviarSheet(store: store, mensaje: origen, onCerrar: { reenviarOrigen = nil })
            }
            .sheet(item: $paseOrigen) { origen in
                ChatPasarCarrilSheet(store: store, mensaje: origen, onCerrar: { paseOrigen = nil })
            }
            .sheet(isPresented: inviteBinding) {
                ChatAgregarSheet(store: store) { store.setShowInviteMember(false) }
            }
            .sheet(isPresented: editTopicBinding) {
                ChatEditTopicSheet(
                    currentTopic: channel?.topic ?? "",
                    loading: store.channelActionLoading,
                    error: store.channelActionError,
                    onSave: { topic in Task { await store.updateTopic(topic) } },
                    onDismiss: { store.setShowEditTopic(false) }
                )
            }
            .sheet(item: editingBinding) { msg in
                ChatEditMessageSheet(
                    currentBody: msg.body,
                    loading: store.channelActionLoading,
                    error: store.channelActionError,
                    onSave: { body in Task { await store.editMessage(msg.id, body: body) } },
                    onDismiss: { store.setEditingMessage(nil) }
                )
            }
            .sheet(isPresented: entityBinding) {
                ChatEntityPickerSheet(
                    kind: store.entityKind,
                    mentions: store.entityMentions,
                    loading: store.entityMentionsLoading,
                    onKindChange: { store.setEntityKind($0) },
                    onSearch: { query in Task { await store.loadEntityMentions(query: query) } },
                    onPick: { entity in
                        let agregada = ChatMarkup.agregar(token: ChatMarkup.entityToken(entity), a: draft)
                        draft = agregada.texto
                        menciones.append(agregada.mencion)
                        store.showEntityPicker = false
                    },
                    onDismiss: { store.showEntityPicker = false }
                )
            }
            .sheet(item: cotizacionBinding) { item in
                ChatCotizacionSheet(item: item) { ligaSheets.cotizacion = nil }
            }
            .alert("Esto lo ve el cliente", isPresented: guardiaVisible, presenting: store.guardiaPendiente) { _ in
                Button("Corregir", role: .cancel) { store.guardiaPendiente = nil }
                Button("Enviar así", role: .destructive) {
                    let visible = draft
                    draft = ""
                    Task { if !(await store.enviarPeseAlGuardia()) && draft.isEmpty { draft = visible } }
                }
            } message: { pendiente in
                Text(pendiente.mensaje)
            }
            .alert("Salir de \(channel?.name ?? "")", isPresented: $confirmLeave) {
                Button("Salir", role: .destructive) {
                    Task { await store.leaveChannel() }
                }
                Button("Cancelar", role: .cancel) {}
            } message: {
                Text(ChatStore.textoAlSalir)
            }
            .modifier(ChatEliminarAlerta(mensaje: $porEliminar) { msg in Task { await store.deleteMessage(msg) } })
    }

    // MARK: Barra superior

    private var header: some View {
        // Maqueta premium: el glifo del canal (o la cara de la persona) junto al nombre, y «Fernanda escribe…» en lugar
        // del subtítulo mientras alguien escribe.
        let escribiendo = store.typingLabel
        let segundaLinea = escribiendo.isEmpty ? subtitle : escribiendo
        return Button { store.verInfo = true } label: { HStack(spacing: 8) {
            glifoDelCanal
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    if let icon = channel.flatMap({ ChatChannelKind.systemImage($0.kind) }) {
                        Image(systemName: icon)
                            .font(.system(size: 13, weight: .semibold))
                            .accessibilityHidden(true)
                    }
                    Text(title)
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                if !segundaLinea.isEmpty {
                    Text(segundaLinea)
                        .font(NxType.labelMedium)
                        .foregroundStyle(escribiendo.isEmpty ? NxColors.muted : NxColors.brandText)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
        }
        .foregroundStyle(NxColors.fg)
        // Pegado a la flecha de volver, como en Android.
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(menuMensaje != nil)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits([.isHeader, .isButton])
        .accessibilityHint(isDirect ? "Ver la info del contacto" : "Ver la info y lo compartido")
        .accessibilityIdentifier("chat-encabezado")
    }

    @ViewBuilder
    private var glifoDelCanal: some View {
        if let canal = channel {
            if canal.isDirect {
                NxAvatar(nombre: canal.name, url: canal.peerAvatarUrl.nilIfEmpty, size: 36, estilo: .persona)
            } else {
                ChatCuadroCanal(canal: canal, lado: 36)
            }
        }
    }

    /// A la derecha: llamar y videollamada a la vista (como en la web) y «Opciones» con buscar, fijados y lo del canal.
    private var trailingButtons: some View {
        HStack(spacing: 0) {
            if llamadasActivas, !aQuienLlamar.isEmpty {
                botonLlamar(video: false)
                botonLlamar(video: true)
            }
            menuOpciones
        }
    }

    private func botonLlamar(video: Bool) -> some View {
        Button {
            LlamadasCentro.shared.llamar(aQuienLlamar, video: video)
        } label: {
            Image(systemName: video ? "video" : "phone")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(NxColors.fg)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(video ? "Videollamada" : "Llamar")
        .accessibilityIdentifier(video ? "chat-videollamada" : "chat-llamar")
    }

    private var menuOpciones: some View {
        Menu {
            channelMenu
        } label: {
            Image(systemName: "ellipsis")
                .foregroundStyle(NxColors.fg)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Opciones")
    }

    /// A quién le suena si llamas desde aquí (regla igual que la web y Android).
    private var aQuienLlamar: [Int64] {
        guard let channel else { return [] }
        return LlamadaTextos.destinatarios(
            kind: channel.kind,
            peerId: store.interlocutorId,
            miembros: store.channelDetail?.members.map { $0.id },
            yoId: store.currentUserId,
            supervisada: channel.supervised || channel.readOnly || store.channelDetail?.supervised == true,
            conCliente: store.channelDetail?.conCliente
                ?? LlamadaTextos.conversacionConCliente(marcado: nil, slug: channel.slug)
        )
    }

    @ViewBuilder
    private var channelMenu: some View {
        Button {
            store.verInfo = true
        } label: {
            Label(isDirect ? "Info del contacto" : "Info del grupo", systemImage: "info.circle")
        }
        Button {
            store.toggleSearch()
        } label: {
            Label("Buscar mensajes", systemImage: "magnifyingglass")
        }
        if !store.pinnedMessages.isEmpty {
            Button {
                scrollToTop += 1
            } label: {
                Label("Ver fijados (\(store.pinnedMessages.count))", systemImage: "pin")
            }
        }
        Button {
            Task { await store.refreshMessages() }
        } label: {
            Label("Actualizar", systemImage: "arrow.clockwise")
        }
        if !isDirect {
            if store.puedeAgregar {
                Button {
                    store.setShowInviteMember(true)
                } label: {
                    Label("Agregar al grupo", systemImage: "person.badge.plus")
                }
            }
            Button {
                store.setShowEditTopic(true)
            } label: {
                Label("Editar tema", systemImage: "pencil")
            }
            // Foto del canal (Adam, 18-12-2026): quien puede escribir; galería o cámara, y quitarla si ya tiene.
            if let ch = channel, ChatIconoCanal.llevaFoto(kind: ch.kind), store.channelDetail?.readOnly != true {
                Button {
                    fotoCanalGaleria = true
                } label: {
                    Label(ch.fotoUrl.isEmpty ? "Poner foto (galería)" : "Cambiar foto (galería)", systemImage: "photo")
                }
                .disabled(store.channelActionLoading)
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button {
                        fotoCanalCamara = true
                    } label: {
                        Label("Tomar foto del canal", systemImage: "camera")
                    }
                    .disabled(store.channelActionLoading)
                }
                if !ch.fotoUrl.isEmpty {
                    Button(role: .destructive) {
                        Task { await store.ponerFotoCanal(nil) }
                    } label: {
                        Label("Quitar foto", systemImage: "trash")
                    }
                    .disabled(store.channelActionLoading)
                }
            }
        }
        if store.canMuteChannel {
            Button {
                Task { await store.toggleMuted() }
            } label: {
                Label(
                    store.isMuted ? "Reactivar avisos" : "Silenciar canal",
                    systemImage: store.isMuted ? "bell" : "bell.slash"
                )
            }
            .disabled(store.channelActionLoading)
        }
        if store.canLeaveChannel {
            Button(role: .destructive) {
                confirmLeave = true
            } label: {
                Label("Salir del canal", systemImage: "rectangle.portrait.and.arrow.right")
            }
            .disabled(store.channelActionLoading)
        }
    }

    // MARK: Abajo

    /// A quién le llega lo que se escribe: el carril de lo que se contesta o el del mensaje nuevo.
    private var destino: ChatCarril? {
        if let reply = store.replyTo { return store.carrilDeRespuesta(reply.id) }
        return store.carrilDeEnvio
    }

    private var bottomBar: some View {
        VStack(spacing: 0) {
            // «X está escribiendo…» ya no va aquí: se lee en la cabecera, bajo el nombre del canal (maqueta premium).
            // El asistente está contestando una mención hecha en este canal (grupos encendidos).
            if let canal = store.selectedChannel?.id, store.asistenteContestando.contains(canal) {
                ChatAsistenteContestando()
            }
            // Lo que el asistente le contestó en privado a esta persona en este canal: sin turnos no pinta nada.
            ChatAsistentePanel(store: store)
            if store.replyTo == nil, store.esSala, store.carrilActivo == nil, store.carriles.count > 1 {
                ChatSalaElegirDestino(carriles: store.carriles, elegido: store.destinoElegido, falta: store.faltaDestino) { store.elegirDestino($0) }
            } else if let carril = destino {
                ChatSalaDondeEscribes(carril: carril)
            }
            if let reply = store.replyTo {
                ChatReplyPreviewBar(
                    author: reply.authorName.nilIfEmpty ?? "Usuario",
                    text: reply.body,
                    onDismiss: { store.replyTo = nil }
                )
            }
            ChatComposeBar(
                draft: $draft,
                placeholder: store.replyTo != nil
                    ? "Responder en el hilo…"
                    : ChatAsistente.placeholderDelCanal(slug: store.channelSlug, estado: store.asistenteEstado),
                sending: store.sending,
                uploading: store.uploading,
                grabador: grabador,
                mosaicos: mosaicos,
                onSend: send,
                onPick: elegir,
                onNota: { nota in store.enviarNota(nota) },
                arroba: ChatArrobaEnBarra(
                    personas: store.mencionables,
                    conNexi: !isDirect && ChatAsistente.sePuedeArrobar(slug: store.channelSlug, estado: store.asistenteEstado),
                    menciones: $menciones
                ),
                destino: destino,
                faltaDestino: store.replyTo == nil && store.sinDestino ? { store.avisarFaltaDestino() } : nil
            )
        }
        .background(NxColors.surface.ignoresSafeArea(edges: .bottom))
    }

    /// Los mosaicos del «+»: la cámara solo sale si el teléfono la tiene.
    private var mosaicos: [ChatV2Rules.Mosaico] {
        ChatV2Rules.mosaicos(camaraDisponible: UIImagePickerController.isSourceTypeAvailable(.camera))
    }

    private func elegir(_ mosaico: ChatV2Rules.Mosaico) {
        switch mosaico {
        case .camara: showCamera = true
        case .fotos: showPhotos = true
        case .archivo: showPdf = true
        case .ubicacion: pedirUbicacion()
        case .video: grabarVideo = true
        case .stickers: verStickers = true
        case .cotizacion: store.openEntityPicker(kind: "QUOTE")
        case .actividad: store.openEntityPicker(kind: "ACTIVITY")
        case .evidencia: store.openEntityPicker(kind: "EVIDENCE")
        case .otrasLigas: store.openEntityPicker(kind: "CLIENT")
        }
    }

    // MARK: Chat premium: fijados, menú del mensaje y ubicación (20-12-2026)

    private var fijadosOrdenados: [ChatMessageRow] { ChatFijadoRules.ordenar(store.pinnedMessages) }

    /// Un toque en la franja: va al mensaje fijado que se ve (aunque no esté cargado) y deja listo el siguiente.
    private func tocarFijado() {
        let lista = fijadosOrdenados
        guard !lista.isEmpty, let canal = store.selectedChannel else { return }
        let actual = ChatFijadoRules.indiceValido(indiceFijado, total: lista.count)
        let objetivo = lista[actual]
        indiceFijado = ChatFijadoRules.siguiente(actual, total: lista.count)
        NxHaptics.tick()
        if store.messages.contains(where: { $0.id == objetivo.id }) {
            store.jumpTargetId = objetivo.id
        } else {
            Task { await store.jumpToMessage(channelId: canal.id, messageId: objetivo.id) }
        }
    }

    @ViewBuilder
    private var menuOverlay: some View {
        if let msg = menuMensaje {
            ChatMenuMensaje(
                mensaje: msg,
                esPropio: !msg.asistente && msg.authorId == store.currentUserId,
                acciones: ChatMenuRules.acciones(
                    para: msg,
                    miId: store.currentUserId,
                    conActividad: true,
                    conEliminar: true,
                    conReenviar: true,
                    conPasarCarril: store.esSala && ChatPaseRules.sePuede(msg, store.carriles)
                ),
                onReaccion: { emoji in
                    menuMensaje = nil
                    Task { await store.react(msg.id, emoji: emoji) }
                },
                onAccion: { accion in
                    menuMensaje = nil
                    ejecutar(accion, en: msg)
                },
                onCerrar: { menuMensaje = nil }
            )
            .transition(.opacity)
        }
    }

    private func ejecutar(_ accion: ChatMenuRules.Accion, en msg: ChatMessageRow) {
        switch accion {
        case .responder:
            store.replyToMessage(msg)
        case .reenviar:
            reenviarOrigen = msg
        case .pasarCarril:
            paseOrigen = msg
        case .info:
            infoMensaje = msg
        case .guardarSticker:
            Task { await store.guardarSticker(msg) }
        case .copiar:
            if let texto = ChatAtajos.textoParaCopiar(cuerpo: msg.body, nombreAdjunto: msg.attachmentName) {
                UIPasteboard.general.string = texto
                NxHaptics.tick()
            }
        case .fijar, .desfijar:
            Task { await store.pinMessage(msg.id) }
        case .verHilo:
            store.openThread(msg)
        case .crearActividad:
            crearOrigen = ChatActividadOrigen(mensaje: msg)
        case .editar:
            store.setEditingMessage(msg)
        case .verReacciones:
            reactors = ChatReactorsItem(reactions: msg.reactions, initialEmoji: nil)
        case .eliminar:
            porEliminar = msg
        }
    }

    /// «Leyendo tu ubicación…»: la lectura puede tardar hasta 20 s y sin aviso parecía que el toque no hizo nada.
    @ViewBuilder
    private var avisoLeyendoUbicacion: some View {
        if leyendoUbicacion {
            HStack(spacing: 8) {
                ProgressView().tint(NxColors.brand)
                Text("Leyendo tu ubicación…")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.fg)
            }
            .padding(.horizontal, 14)
            .frame(minHeight: NxMetrics.minTap)
            .background { NxVidrioFondo(forma: Capsule()) }
            .padding(.top, 8)
            .transition(.opacity)
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Leyendo tu ubicación")
            .accessibilityIdentifier("chat-leyendo-ubicacion")
        }
    }

    /// «Ubicación» del «+»: pide el permiso si hace falta, lee el punto y pregunta antes de mandarlo.
    private func pedirUbicacion() {
        if leyendoUbicacion || store.sending { return }
        leyendoUbicacion = true
        UIAccessibility.post(notification: .announcement, argument: "Leyendo tu ubicación")
        Task {
            let lectura = await ChatUbicacionLector.leer()
            leyendoUbicacion = false
            if let punto = lectura.punto {
                alertaUbicacion = .confirmar(punto)
            } else {
                alertaUbicacion = .aviso(lectura.aviso ?? "No se pudo leer tu ubicación. Vuelve a intentar.")
            }
        }
    }

    private var ubicacionAlertaBinding: Binding<Bool> {
        Binding(get: { alertaUbicacion != nil }, set: { if !$0 { alertaUbicacion = nil } })
    }

    // MARK: Acciones

    /// «Eliminar» (tanda 2, 20-12-2026): la pantalla siempre lo ofrece y cada burbuja decide si lo muestra
    /// (`ChatAtajos.puedeEliminar`: el CEO cualquiera; los demás su mensaje en las primeras 24 h). Pide confirmación aparte.
    private var accionEliminar: ((ChatMessageRow) -> Void)? {
        return { msg in porEliminar = msg }
    }

    private var actions: ChatMessageActions {
        ChatMessageActions(
            onOpenThread: { store.openThread($0) },
            onReply: { store.replyToMessage($0) },
            onReact: { msg, emoji in Task { await store.react(msg.id, emoji: emoji) } },
            onEdit: { store.setEditingMessage($0) },
            onPin: { msg in Task { await store.pinMessage(msg.id) } },
            onOpenAttachment: { url, name in viewer.open(url: url, name: name) },
            onShowReactors: { msg, emoji in reactors = ChatReactorsItem(reactions: msg.reactions, initialEmoji: emoji) },
            onCrearActividad: { msg in crearOrigen = ChatActividadOrigen(mensaje: msg) },
            onDelete: accionEliminar,
            onReenviar: { msg in reenviarOrigen = msg },
            onMenu: { msg in
                cerrarTeclado()
                menuMensaje = msg
            },
            onInfo: { msg in infoMensaje = msg }
        )
    }

    private func send() {
        let visible = draft
        let pendientes = menciones
        let text = ChatMarkup.aMarkdown(draft, menciones)
        draft = ""
        menciones = []
        Task {
            let sent = await store.send(text)
            if !sent && draft.isEmpty { draft = visible; menciones = pendientes }
        }
    }

    private func upload(data: Data, fileName: String, mimeType: String) {
        let visible = draft
        let pendientes = menciones
        let text = ChatMarkup.aMarkdown(draft, menciones)
        draft = ""
        menciones = []
        Task {
            let sent = await store.uploadAndSend(data: data, fileName: fileName, mimeType: mimeType, text: text)
            if !sent && draft.isEmpty { draft = visible; menciones = pendientes }
        }
    }

    // MARK: Hojas

    private func esMio(_ mensaje: ChatMessageRow) -> Bool {
        !mensaje.asistente && mensaje.portalAutor.isEmpty && mensaje.authorId == store.currentUserId
    }

    private func correrTrasInfo() {
        let accion = trasInfo
        trasInfo = nil
        accion?()
    }

    private var threadBinding: Binding<ChatMessageRow?> {
        Binding(
            get: { store.threadRoot },
            set: { if $0 == nil { store.closeThread() } }
        )
    }

    private var inviteBinding: Binding<Bool> {
        Binding(get: { store.showInviteMember }, set: { store.setShowInviteMember($0) })
    }

    private var editTopicBinding: Binding<Bool> {
        Binding(get: { store.showEditTopic }, set: { store.setShowEditTopic($0) })
    }

    /// Con el hilo abierto, la edición y el selector los presenta la hoja del hilo.
    private var editingBinding: Binding<ChatMessageRow?> {
        Binding(
            get: { store.threadRoot == nil ? store.editingMessage : nil },
            set: { if $0 == nil { store.setEditingMessage(nil) } }
        )
    }

    private var entityBinding: Binding<Bool> {
        Binding(
            get: { store.showEntityPicker && store.threadRoot == nil },
            set: { if !$0 { store.showEntityPicker = false } }
        )
    }

    /// Con el hilo abierto, la cotización de una liga la presenta la hoja del hilo.
    private var cotizacionBinding: Binding<ChatCotizacionLiga?> {
        Binding(
            get: { store.threadRoot == nil ? ligaSheets.cotizacion : nil },
            set: { if $0 == nil { ligaSheets.cotizacion = nil } }
        )
    }
}

// MARK: - Lista de mensajes

/// Errores, fijados, divisores y burbujas, con «tira para actualizar», el salto
/// a un mensaje (`jumpTargetId`) y el desplazamiento al final cuando llega uno nuevo.
private struct ChatMessageList: View {
    @ObservedObject var store: ChatStore
    let scrollToTop: Int
    let actions: ChatMessageActions

    private static let topId = "chat-top"

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    Color.clear.frame(height: 0).id(Self.topId)
                    if store.hasMore {
                        Button {
                            Task { await store.loadOlder() }
                        } label: {
                            HStack(spacing: 6) {
                                if store.loadingOlder {
                                    ProgressView().controlSize(.small).tint(NxColors.brand)
                                }
                                Text("Cargar anteriores")
                                    .font(NxType.labelLarge)
                                    .foregroundStyle(NxColors.brandText)
                            }
                            .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                        }
                        .buttonStyle(.plain)
                        .disabled(store.loadingOlder)
                    }
                    if let error = store.channelActionError {
                        NxErrorBlock(message: error)
                    }
                    if let error = store.messagesError {
                        NxErrorBlock(message: error) {
                            Task { await store.refreshMessages() }
                        }
                    }
                    // El tema del canal, completo y en su propia línea (no cortado en la barra).
                    if let canal = store.selectedChannel, !canal.isDirect,
                       !canal.topic.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text(canal.topic.trimmingCharacters(in: .whitespacesAndNewlines))
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    if !store.pinnedMessages.isEmpty {
                        ChatPinnedSection(
                            messages: store.pinnedMessages,
                            currentUserId: store.currentUserId,
                            mostrarAutor: !(store.selectedChannel?.isDirect ?? false),
                            actions: actions
                        )
                    }
                    // Cargando con la forma de las burbujas; sin mensajes, un vacío con su ícono (la burbuja).
                    if store.messages.isEmpty && store.messagesError == nil {
                        if store.refreshingMessages {
                            ChatV2EsqueletoMensajes()
                        } else {
                            NxEmptyState(
                                title: "Aún no hay mensajes",
                                subtitle: "Escribe el primero en la barra de abajo.",
                                systemImage: "bubble.left"
                            )
                        }
                    }
                    ForEach(store.conversationItems) { item in
                        row(item)
                            .id(item.id)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
            .defaultScrollAnchor(.bottom)
            .scrollDismissesKeyboard(.interactively)
            .nxRecargable { await store.refreshMessages() }
            .onChange(of: store.messages.last?.id) { _, lastId in
                guard store.jumpTargetId == nil, let lastId else { return }
                withAnimation(.easeOut(duration: 0.2)) {
                    proxy.scrollTo("m-\(lastId)", anchor: .bottom)
                }
            }
            // Un mensaje o una nota que apenas se manda (o se guarda sin señal) se ve al final.
            .onChange(of: store.pendientes.count) { _, _ in
                guard let ultimo = store.conversationItems.last?.id else { return }
                withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(ultimo, anchor: .bottom) }
            }
            .onChange(of: store.jumpTargetId) { _, target in
                guard let target else { return }
                Task {
                    try? await Task.sleep(for: .milliseconds(150))
                    withAnimation { proxy.scrollTo("m-\(target)", anchor: .center) }
                    store.jumpTargetId = nil
                }
            }
            .onChange(of: scrollToTop) { _, _ in
                withAnimation { proxy.scrollTo(Self.topId, anchor: .top) }
            }
        }
    }

    @ViewBuilder
    private func row(_ item: ChatConversationItem) -> some View {
        switch item {
        case .day(_, let label):
            ChatDateDivider(label: label)
        case .unread:
            ChatUnreadDivider()
        case .message(let msg):
            if msg.esAviso {
                ChatAvisoDelGrupo(texto: msg.body)
            } else {
                // Deslizar a la derecha responde y a la izquierda da la info; en un directo no se repite el nombre.
                ChatV2Deslizable(onResponder: { actions.onReply(msg) }, onInfo: actions.onInfo.map { info in { info(msg) } }) {
                    ChatMessageCard(
                        msg: msg,
                        currentUserId: store.currentUserId,
                        mostrarAutor: !(store.selectedChannel?.isDirect ?? false),
                        carril: store.carrilEtiqueta(msg),
                        actions: actions
                    )
                }
            }
        case .pendiente(let pendiente):
            ChatPendienteBurbuja(
                pendiente: pendiente,
                onReintentar: { store.reintentarPendiente(pendiente.id) },
                onDescartar: { store.descartarPendiente(pendiente.id) }
            )
        }
    }
}

// MARK: - Hilo

/// El hilo a pantalla completa (27-12-2026): el mensaje de origen, cuántas respuestas lleva, las respuestas y el mismo
/// redactor de la conversación (la @, adjuntar y nota de voz). Android `ChatHiloPantalla`.
struct ChatThreadSheet: View {
    @ObservedObject var store: ChatStore
    @ObservedObject private var ligaSheets = ChatLigaSheets.shared

    @StateObject private var viewer = ChatAttachmentViewer()
    @StateObject private var grabador = ChatNotaGrabador()
    @State private var draft = ""
    /// Menciones del borrador: se ven como «@Nombre» y su código va aparte hasta enviar (Adam, 12-12-2026).
    @State private var menciones: [ChatMarkup.MencionBorrador] = []
    @State private var showPhotos = false
    @State private var showPdf = false
    @State private var showCamera = false
    @State private var grabarVideo = false
    @State private var verStickers = false
    @State private var reactors: ChatReactorsItem?
    @State private var crearOrigen: ChatActividadOrigen?
    /// «Eliminar» (el CEO cualquiera; los demás el suyo en 24 h): el mensaje que espera su confirmación.
    @State private var porEliminar: ChatMessageRow?

    @State private var infoMensaje: ChatMessageRow?
    @Environment(\.nxAbrirPersona) private var abrirPersona

    /// Lo que se está mandando a este hilo: con su reloj, al final.
    private var pendientes: [ChatPendiente] {
        store.pendientes.filter { $0.parentId != nil && $0.parentId == store.threadRoot?.id }
    }

    /// En el hilo no se ofrece «Ubicación»: se comparte en la conversación, no en una respuesta.
    private var mosaicos: [ChatV2Rules.Mosaico] {
        ChatV2Rules.mosaicos(camaraDisponible: UIImagePickerController.isSourceTypeAvailable(.camera), conUbicacion: false)
    }

    private func elegir(_ mosaico: ChatV2Rules.Mosaico) {
        switch mosaico {
        case .camara: showCamera = true
        case .fotos: showPhotos = true
        case .archivo: showPdf = true
        case .ubicacion: break
        case .video: grabarVideo = true
        case .stickers: verStickers = true
        case .cotizacion: store.openEntityPicker(kind: "QUOTE")
        case .actividad: store.openEntityPicker(kind: "ACTIVITY")
        case .evidencia: store.openEntityPicker(kind: "EVIDENCE")
        case .otrasLigas: store.openEntityPicker(kind: "CLIENT")
        }
    }

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            conversacion
                .safeAreaInset(edge: .bottom, spacing: 0) { redactor }
                .background(NxFondoProfundo().ignoresSafeArea())
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
                    ToolbarItem(placement: .principal) {
                        VStack(spacing: 1) {
                            Text("Hilo").font(NxType.titleMedium).foregroundStyle(NxColors.fg)
                            Text(store.selectedChannel.map(ChatChannelKind.title) ?? "")
                                .font(NxType.labelMedium)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                        }
                        .accessibilityElement(children: .combine)
                        .accessibilityAddTraits(.isHeader)
                    }
                }
        }
        .onAppear { grabador.alAlcanzarTope = { nota in store.enviarNota(nota) } }
        .onDisappear { grabador.cancelar() }
        .sheet(item: $infoMensaje) { mensaje in
            ChatInfoMensajeSheet(
                mensaje: mensaje,
                propio: !mensaje.asistente && mensaje.portalAutor.isEmpty && mensaje.authorId == store.currentUserId
            )
            .nxConFichaDePersona(enHoja: true)
        }
        .environment(\.openURL, OpenURLAction { ChatLinks.handle($0, abrirPersona: abrirPersona) })
        .environment(\.chatLigaTarjetas, store.ligaTarjetas)
        .environment(\.chatRecargarLiga, { ref in await store.recargarLiga(ref) })
        .sheet(item: cotizacionBinding) { item in
            ChatCotizacionSheet(item: item) { ligaSheets.cotizacion = nil }
        }
        .modifier(ChatMediosPresentador(store: store, grabando: $grabarVideo, stickers: $verStickers))
        .modifier(NxAvisoCorto(mensaje: $store.avisoCorto))
        .modifier(ChatAttachmentPresenter(viewer: viewer, uploading: store.uploading))
        .modifier(ChatAttachmentPickers(
            showPhotos: $showPhotos,
            showPdf: $showPdf,
            showCamera: $showCamera,
            onPicked: { data, name, mime in upload(data: data, fileName: name, mimeType: mime) },
            onError: { viewer.error = $0 }
        ))
        .sheet(item: $reactors) { item in
            ChatReactorsSheet(reactions: item.reactions, initialEmoji: item.initialEmoji)
                .nxConFichaDePersona(enHoja: true)
        }
        .sheet(item: $crearOrigen) { origen in
            ChatCrearActividadSheet(origen: origen, store: store, onCerrar: { crearOrigen = nil })
        }
        .modifier(ChatEliminarAlerta(mensaje: $porEliminar) { msg in Task { await store.deleteMessage(msg) } })
        .sheet(item: editingBinding) { msg in
            ChatEditMessageSheet(
                currentBody: msg.body,
                loading: store.channelActionLoading,
                error: store.channelActionError,
                onSave: { body in Task { await store.editMessage(msg.id, body: body) } },
                onDismiss: { store.setEditingMessage(nil) }
            )
        }
        .sheet(isPresented: entityBinding) {
            ChatEntityPickerSheet(
                kind: store.entityKind,
                mentions: store.entityMentions,
                loading: store.entityMentionsLoading,
                onKindChange: { store.setEntityKind($0) },
                onSearch: { query in Task { await store.loadEntityMentions(query: query) } },
                onPick: { entity in
                    let agregada = ChatMarkup.agregar(token: ChatMarkup.entityToken(entity), a: draft)
                    draft = agregada.texto
                    menciones.append(agregada.mencion)
                    store.showEntityPicker = false
                },
                onDismiss: { store.showEntityPicker = false }
            )
        }
    }

    private var conversacion: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 8) {
                    if let raiz = store.threadRoot { mensaje(raiz) }
                    respuestas
                    ForEach(pendientes) { pendiente in
                        ChatPendienteBurbuja(
                            pendiente: pendiente,
                            onReintentar: { store.reintentarPendiente(pendiente.id) },
                            onDescartar: { store.descartarPendiente(pendiente.id) }
                        )
                    }
                    Color.clear.frame(height: 1).id(Self.idFinal)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: store.threadReplies.count + pendientes.count) { _, _ in
                withAnimation(.easeOut(duration: 0.2)) { proxy.scrollTo(Self.idFinal, anchor: .bottom) }
            }
        }
    }

    private static let idFinal = "hilo-final"

    @ViewBuilder
    private var respuestas: some View {
        if store.threadLoading && store.threadReplies.isEmpty {
            NxSkeletonList(itemCount: 2, itemHeight: 64)
        } else if let error = store.threadError {
            NxErrorBlock(message: error) { retry() }
        } else {
            let total = store.threadReplies.count
            // La raya separa el mensaje de origen de lo que le contestaron: por eso ninguna respuesta repite la cita.
            HStack(spacing: 10) {
                Text(total == 0 ? "Todavía nadie responde" : "\(total) \(total == 1 ? "respuesta" : "respuestas")")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize()
                Rectangle().fill(NxColors.border).frame(height: 1)
            }
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
            ForEach(store.threadReplies) { mensaje($0) }
        }
    }

    private func mensaje(_ msg: ChatMessageRow) -> some View {
        ChatV2Deslizable(onResponder: nil, onInfo: { infoMensaje = msg }) {
            ChatMessageCard(msg: msg, currentUserId: store.currentUserId, showThreadHint: false, actions: actions)
        }
    }

    private var redactor: some View {
        let destino = store.threadRoot.flatMap { store.carrilDeRespuesta($0.id) }
        return VStack(spacing: 0) {
            if let destino { ChatSalaDondeEscribes(carril: destino) }
            barra(destino)
        }
        .background(NxColors.surface.ignoresSafeArea(edges: .bottom))
    }

    private func barra(_ destino: ChatCarril?) -> some View {
        ChatComposeBar(
            draft: $draft,
            placeholder: "Responder en el hilo…",
            sending: store.sending,
            uploading: store.uploading,
            grabador: grabador,
            mosaicos: mosaicos,
            onSend: send,
            onPick: elegir,
            onNota: { nota in store.enviarNota(nota) },
            // Nexi no contesta dentro de un hilo: ahí no se ofrece.
            arroba: ChatArrobaEnBarra(
                personas: store.mencionables, conNexi: false, menciones: $menciones
            ),
            destino: destino
        )
    }

    /// «Eliminar» (tanda 2, 20-12-2026): la pantalla siempre lo ofrece y cada burbuja decide si lo muestra
    /// (`ChatAtajos.puedeEliminar`: el CEO cualquiera; los demás su mensaje en las primeras 24 h). Pide confirmación aparte.
    private var accionEliminar: ((ChatMessageRow) -> Void)? {
        return { msg in porEliminar = msg }
    }

    private var actions: ChatMessageActions {
        ChatMessageActions(
            onOpenThread: { _ in },
            onReply: { store.replyToMessage($0) },
            onReact: { msg, emoji in Task { await store.react(msg.id, emoji: emoji) } },
            onEdit: { store.setEditingMessage($0) },
            onPin: { msg in Task { await store.pinMessage(msg.id) } },
            onOpenAttachment: { url, name in viewer.open(url: url, name: name) },
            onShowReactors: { msg, emoji in reactors = ChatReactorsItem(reactions: msg.reactions, initialEmoji: emoji) },
            onCrearActividad: { msg in crearOrigen = ChatActividadOrigen(mensaje: msg) },
            onDelete: accionEliminar,
            onInfo: { msg in infoMensaje = msg },
            onGuardarSticker: { msg in Task { await store.guardarSticker(msg) } }
        )
    }

    private func retry() {
        guard let channelId = store.selectedChannel?.id, let rootId = store.threadRoot?.id else { return }
        Task { await store.loadThreadReplies(channelId: channelId, parentId: rootId) }
    }

    private func send() {
        guard let rootId = store.threadRoot?.id else { return }
        let visible = draft
        let pendientes = menciones
        let text = ChatMarkup.aMarkdown(draft, menciones)
        draft = ""
        menciones = []
        Task {
            let sent = await store.send(text, parentId: rootId)
            if !sent && draft.isEmpty { draft = visible; menciones = pendientes }
        }
    }

    private func upload(data: Data, fileName: String, mimeType: String) {
        let rootId = store.threadRoot?.id
        let visible = draft
        let pendientes = menciones
        let text = ChatMarkup.aMarkdown(draft, menciones)
        draft = ""
        menciones = []
        Task {
            let sent = await store.uploadAndSend(data: data, fileName: fileName, mimeType: mimeType, text: text, parentId: rootId)
            if !sent && draft.isEmpty { draft = visible; menciones = pendientes }
        }
    }

    private var editingBinding: Binding<ChatMessageRow?> {
        Binding(
            get: { store.threadRoot != nil ? store.editingMessage : nil },
            set: { if $0 == nil { store.setEditingMessage(nil) } }
        )
    }

    private var entityBinding: Binding<Bool> {
        Binding(
            get: { store.showEntityPicker && store.threadRoot != nil },
            set: { if !$0 { store.showEntityPicker = false } }
        )
    }

    private var cotizacionBinding: Binding<ChatCotizacionLiga?> {
        Binding(
            get: { store.threadRoot != nil ? ligaSheets.cotizacion : nil },
            set: { if $0 == nil { ligaSheets.cotizacion = nil } }
        )
    }
}

// MARK: - Enlaces del texto

/// Ligas dentro de los mensajes y en sus tarjetas (Android `openChatEntityLink`).
/// Cada una va a lo más cercano que tenga la app (`ChatLigas.destino`): su ficha,
/// su sección o, si la app no tiene esa pantalla (la asistencia de otra
/// persona), la misma ruta en la web del panel. Una persona arrobada abre su ficha y
/// un sitio, el navegador (27-12-2026: todo lo que se puede tocar abre algo).
enum ChatLinks {
    static func handle(_ url: URL, abrirPersona: ((Int64) -> Void)? = nil) -> OpenURLAction.Result {
        guard let href = ChatMarkup.href(from: url) else {
            return ["http", "https"].contains(url.scheme?.lowercased() ?? "") ? .systemAction : .discarded
        }
        if let persona = ChatArroba.idDePersona(href) {
            abrirPersona?(persona)
            return .handled
        }
        open(href)
        return .handled
    }

    static func open(_ href: String) {
        let clean = href.trimmingCharacters(in: .whitespacesAndNewlines)
        let lower = clean.lowercased()
        if clean.isEmpty || lower.hasPrefix("user:") { return }
        if lower.hasPrefix("http://") || lower.hasPrefix("https://") {
            if let sitio = URL(string: clean) { Task { @MainActor in UIApplication.shared.open(sitio) } }
            return
        }
        if lower.hasPrefix("nexara://") {
            guard let destination = URL(string: clean).flatMap({ DeepLinkParser.parse($0) }) else { return }
            Task { @MainActor in
                DeepLinkCoordinator.shared.ingest(destination: destination)
            }
            return
        }
        let yo = Int64(SessionStore.shared.currentUser?.id ?? "") ?? 0
        guard let destino = ChatLigas.destino(clean, usuarioActualId: yo) else { return }
        Task { @MainActor in
            switch destino {
            case .app(let destination):
                DeepLinkCoordinator.shared.ingest(destination: destination)
            case .cotizacion(let id):
                ChatLigaSheets.shared.cotizacion = ChatCotizacionLiga(id: id)
            case .web(let url):
                UIApplication.shared.open(url)
            }
        }
    }
}
