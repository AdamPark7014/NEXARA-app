import SwiftUI
import UIKit

// Burbuja de mensaje y piezas de la conversación — paridad Android `ChatMessageCard`, `ReactionChips`,
// `PinnedMessagesSection`, `ChatDateDivider`, `ChatUnreadDivider` y `ReactionsBottomSheetContent`
// (`ui/chat/ChatScreen.kt`), con la dirección v2 (04-12-2026): fondo plano, burbujas de radio 18 a un máximo
// del 82 % del ancho, responder deslizando a la derecha, tres reacciones al mantener pulsado, nota de voz con velocidad y la cotización como tarjeta accionable.

/// Lo que se puede hacer con un mensaje. Lo arma la pantalla que lo aloja (conversación o hilo).
struct ChatMessageActions {
    var onOpenThread: (ChatMessageRow) -> Void
    var onReply: (ChatMessageRow) -> Void
    var onReact: (ChatMessageRow, String) -> Void
    var onEdit: (ChatMessageRow) -> Void
    var onPin: (ChatMessageRow) -> Void
    var onOpenAttachment: (_ url: String, _ name: String) -> Void
    var onShowReactors: (ChatMessageRow, String?) -> Void
    /// «Crear actividad desde este mensaje»; `nil` si la pantalla no lo ofrece.
    var onCrearActividad: ((ChatMessageRow) -> Void)? = nil
    /// «Eliminar»; `nil` si la pantalla no lo ofrece. Cada burbuja lo muestra solo si `ChatAtajos.puedeEliminar` lo permite
    /// (el CEO cualquiera; los demás su mensaje en las primeras 24 h). Pide confirmación aparte.
    var onDelete: ((ChatMessageRow) -> Void)? = nil
    /// «Reenviar» a otro chat (20-12-2026); `nil` si la pantalla no lo ofrece (el hilo no lo ofrece).
    var onReenviar: ((ChatMessageRow) -> Void)? = nil
    /// El menú premium (barra de reacciones, mensaje enfocado y acciones) al mantener pulsado. `nil`: el menú nativo de
    /// siempre (`contextMenu`), que es el que usa el hilo.
    var onMenu: ((ChatMessageRow) -> Void)? = nil
    /// «Info del mensaje»: quién lo vio y quién no (27-12-2026). También deslizando a la izquierda.
    var onInfo: ((ChatMessageRow) -> Void)? = nil
    /// «Guardar en mis stickers»; sale solo en un sticker.
    var onGuardarSticker: ((ChatMessageRow) -> Void)? = nil
}

/// Las tres reacciones del menú NATIVO de mantener pulsado (el del hilo). El menú premium de la conversación usa las
/// seis de la maqueta (`ChatMenuRules.reaccionesRapidas`).
enum ChatQuickReactions {
    static let emojis = ["👍", "❤️", "🎉"]
}

/// Hoja «Reacciones» de un mensaje.
struct ChatReactorsItem: Identifiable {
    let id = UUID()
    let reactions: [ChatReactionRow]
    let initialEmoji: String?
}

// MARK: - Ancho máximo

/// Limita a su hijo al 82 % del ancho que le ofrecen, sin estirarlo: una burbuja corta queda corta.
struct ChatV2AnchoMaximo: Layout {
    var fraccion: CGFloat = ChatV2Rules.anchoMaximoBurbuja

    private func limitada(_ propuesta: ProposedViewSize) -> ProposedViewSize {
        guard let ancho = propuesta.width, ancho.isFinite else { return propuesta }
        return ProposedViewSize(width: ancho * fraccion, height: propuesta.height)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let hijo = subviews.first else { return .zero }
        return hijo.sizeThatFits(limitada(proposal))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let hijo = subviews.first else { return }
        let tamano = hijo.sizeThatFits(limitada(proposal))
        hijo.place(
            at: CGPoint(x: bounds.minX, y: bounds.minY),
            anchor: .topLeading,
            proposal: ProposedViewSize(width: tamano.width, height: tamano.height)
        )
    }
}

// MARK: - Deslizar un mensaje

/// Deslizar a la derecha responde; a la izquierda, la info del mensaje (quién lo vio), como en WhatsApp. `nil` = ese lado
/// no hace nada. Con VoiceOver son las acciones «Responder» e «Info del mensaje».
struct ChatV2Deslizable<Content: View>: View {
    let onResponder: (() -> Void)?
    let onInfo: (() -> Void)?
    let content: Content

    /// Positivo a la derecha, negativo a la izquierda.
    @State private var desplazamiento: CGFloat = 0
    @State private var avisado = false
    @Environment(\.accessibilityReduceMotion) private var sinMovimiento

    init(onResponder: (() -> Void)?, onInfo: (() -> Void)? = nil, @ViewBuilder content: () -> Content) {
        self.onResponder = onResponder
        self.onInfo = onInfo
        self.content = content()
    }

    private var pasoElUmbral: Bool { abs(desplazamiento) >= ChatV2Rules.umbralResponder }

    var body: some View {
        content
            .offset(x: desplazamiento)
            .background(alignment: .leading) { senal("arrowshape.turn.up.left.fill", avance: desplazamiento) }
            .background(alignment: .trailing) { senal("info.circle.fill", avance: -desplazamiento) }
            .simultaneousGesture(
                DragGesture(minimumDistance: 24, coordinateSpace: .local)
                    .onChanged { valor in
                        let ancho = valor.translation.width
                        let alto = valor.translation.height
                        guard abs(ancho) > abs(alto) || desplazamiento != 0 else { return }
                        let tope = ChatV2Rules.maximoDeslizarResponder
                        desplazamiento = min(max(ancho, onInfo == nil ? 0 : -tope), onResponder == nil ? 0 : tope)
                        if pasoElUmbral, !avisado {
                            avisado = true
                            NxHaptics.tick()
                        }
                    }
                    .onEnded { _ in
                        let accion = pasoElUmbral ? (desplazamiento > 0 ? onResponder : onInfo) : nil
                        avisado = false
                        if sinMovimiento {
                            desplazamiento = 0
                        } else {
                            withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { desplazamiento = 0 }
                        }
                        accion?()
                    }
            )
    }

    private func senal(_ simbolo: String, avance: CGFloat) -> some View {
        let progreso = Double(min(max(avance, 0) / ChatV2Rules.umbralResponder, 1))
        return Image(systemName: simbolo)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(NxColors.brandText)
            .frame(width: 32, height: 32)
            .background(NxColors.brandSoft, in: Circle())
            .scaleEffect(0.6 + 0.4 * progreso)
            .opacity(progreso)
            .accessibilityHidden(true)
    }
}

// MARK: - Acciones de VoiceOver

/// Cada gesto o menú de un mensaje también es una acción de VoiceOver.
private struct ChatV2AccionesDeVoz: ViewModifier {
    let acciones: [(titulo: String, accion: () -> Void)]

    func body(content: Content) -> some View {
        acciones.reduce(AnyView(content)) { vista, item in
            AnyView(vista.accessibilityAction(named: Text(item.titulo)) { item.accion() })
        }
    }
}

// MARK: - Burbuja

struct ChatMessageCard: View {
    let msg: ChatMessageRow
    /// El mensaje con su menú de mantener pulsado abierto (lo pone la conversación).
    @Environment(\.chatMenuAbiertoId) private var menuAbiertoId
    /// El manejador de ligas de la conversación (`ChatLinks.handle`); las ligas del texto lo llaman a través del filtro
    /// del menú abierto.
    @Environment(\.openURL) private var abrirLiga
    @Environment(\.nxAbrirPersona) private var abrirPersona
    let currentUserId: Int64
    var pinned = false
    var compact = false
    var showThreadHint = true
    /// En un mensaje directo el nombre de la otra persona no se repite sobre cada burbuja.
    var mostrarAutor = true
    /// Leyendo «Todo» en una sala: el carril del mensaje.
    var carril: ChatCarril? = nil
    let actions: ChatMessageActions

    /// Una respuesta que Nexi publicó en el grupo no es de nadie del canal: nunca «mía».
    private var isOwn: Bool { !msg.asistente && msg.authorId == currentUserId }
    private var canThread: Bool { msg.isRoot }
    /// De quién se abre la ficha al tocar su foto o su nombre: ni Nexi ni el cliente del portal tienen.
    private var autorConFicha: Int64? {
        !msg.asistente && msg.portalAutor.isEmpty && msg.authorId > 0 ? msg.authorId : nil
    }
    /// «Eliminar» en el menú: el CEO cualquiera; los demás solo su mensaje, en las primeras 24 horas y sin el del asistente
    /// ni el del cliente del portal. El servidor vuelve a decidir (403).
    private var puedeEliminar: Bool { ChatAtajos.puedeEliminar(msg, miId: currentUserId) }
    private var textoVisible: String {
        ChatV2Rules.textoVisible(cuerpo: msg.body, nombreAdjunto: msg.attachmentName)
    }
    private var textoParaActividad: String {
        ChatV2Rules.textoParaActividad(cuerpo: msg.body, nombreAdjunto: msg.attachmentName)
    }
    /// «↪ Reenviado de Fernanda · #operaciones» al inicio del cuerpo (20-12-2026): se pinta como una línea aparte.
    private var reenvio: (encabezado: ChatReenvio.Encabezado, resto: String)? { ChatReenvio.leer(textoVisible) }
    private var cuerpoMostrado: String { reenvio?.resto ?? textoVisible }
    /// Una ubicación compartida (enlace de Mapas con coordenadas) se pinta como tarjeta, no como un enlace suelto.
    private var puntoUbicacion: ChatUbicacion.Punto? { ChatUbicacion.leer(cuerpoMostrado) }
    private var textoBurbuja: String {
        puntoUbicacion == nil ? cuerpoMostrado : ChatUbicacion.textoAparte(cuerpoMostrado)
    }
    /// Lo que «Copiar texto» deja en el portapapeles: el mensaje legible (menciones y ligas sin su marcado). nil si solo
    /// trae un adjunto.
    private var textoParaCopiar: String? {
        ChatAtajos.textoParaCopiar(cuerpo: msg.body, nombreAdjunto: msg.attachmentName)
    }
    private var esNota: Bool {
        ChatV2Rules.esNotaDeVoz(nombre: msg.attachmentName)
            || (msg.attachmentName.isEmpty && ChatV2Rules.esNotaDeVoz(nombre: msg.attachmentUrl))
    }

    /// Un sticker o un mensaje de video solo va sin burbuja, como en WhatsApp; la hora lleva su propio fondo para leerse.
    private var suelto: Bool {
        (ChatMedios.esSticker(url: msg.attachmentUrl, nombre: msg.attachmentName)
            || ChatMedios.esVideo(url: msg.attachmentUrl, nombre: msg.attachmentName))
            && textoVisible.isEmpty && msg.replyCount == 0 && carril == nil
    }

    /// La mía en verde lleno con texto blanco (5.6:1, paridad Android 07-12) y la ajena en la superficie de
    /// tarjeta con filo: de un vistazo se sabe qué dije yo.
    private var bubbleColor: Color { isOwn ? ChatColores.burbujaPropia : NxColors.card }
    private var primaryText: Color { isOwn ? .white : NxColors.fg }
    private var metaText: Color { isOwn ? ChatColores.metaPropia : NxColors.muted }
    private var accent: Color { isOwn ? .white : NxColors.brandText }

    /// Radio 18 con la esquina de la «cola» más cerrada.
    private var bubbleShape: UnevenRoundedRectangle {
        UnevenRoundedRectangle(
            topLeadingRadius: ChatV2Rules.radioBurbuja,
            bottomLeadingRadius: isOwn ? ChatV2Rules.radioBurbuja : ChatV2Rules.radioCola,
            bottomTrailingRadius: isOwn ? ChatV2Rules.radioCola : ChatV2Rules.radioBurbuja,
            topTrailingRadius: ChatV2Rules.radioBurbuja,
            style: .continuous
        )
    }

    /// La cara de quien escribe junto a su burbuja (paridad con Android, 07-12): solo en mensajes ajenos de un canal,
    /// no en un directo (ahí ya se sabe quién es) ni en la vista compacta. El asistente lleva la suya siempre: en un
    /// directo su respuesta no es de la otra persona.
    private var conCara: Bool { !isOwn && (mostrarAutor || msg.asistente) && !compact }

    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            if conCara {
                if msg.asistente {
                    // Quieto: en un canal puede haber muchas respuestas suyas a la vista.
                    PresenciaAsistente(talla: 26, quieta: true)
                        .frame(width: 30, height: 30)
                        .accessibilityHidden(true)
                } else {
                    NxAvatar(nombre: msg.authorName, url: msg.authorAvatarUrl.nilIfEmpty, size: 30, estilo: .persona)
                        .nxAbrePersona(autorConFicha, msg.authorName)
                        // VoiceOver la abre con la acción «Ver ficha» del mensaje.
                        .accessibilityHidden(true)
                }
            }
            ChatV2AnchoMaximo(fraccion: compact ? 1 : ChatV2Rules.anchoMaximoBurbuja) {
                bubble
            }
        }
        .frame(maxWidth: .infinity, alignment: isOwn ? .trailing : .leading)
    }

    /// Mantener pulsado: el menú premium si la pantalla lo da (`onMenu`); si no, el menú nativo de siempre.
    @ViewBuilder
    private var bubble: some View {
        if let menu = actions.onMenu {
            bubbleCuerpo
                // El menú sale con el dedo todavía abajo: al soltar, el botón de adentro (adjunto, ubicación, cotización,
                // reacción, hilo) no debe correr. Mientras el menú de este mensaje esté abierto, sus toques se ignoran.
                .allowsHitTesting(!toquesBloqueados)
                // Las ligas del texto (`openURL`) pasan por el mismo filtro; fuera del menú abren como siempre.
                .environment(\.openURL, OpenURLAction { url in
                    if toquesBloqueados { return .handled }
                    abrirLiga(url)
                    return .handled
                })
                .contentShape(bubbleShape)
                // `simultaneousGesture`: un `onLongPressGesture` del contenedor pierde contra los botones de adentro
                // (adjuntos, imágenes, tarjeta de ubicación y de cotización).
                .simultaneousGesture(
                    LongPressGesture(minimumDuration: 0.35).onEnded { _ in
                        NxHaptics.impacto()
                        menu(msg)
                    }
                )
                .accessibilityAction(named: "Más opciones") { menu(msg) }
                .accessibilityIdentifier("chat-mensaje-\(msg.id)")
        } else {
            bubbleCuerpo
                .contentShape(.contextMenuPreview, bubbleShape)
                // Las acciones (reaccionar, responder, editar, fijar…) van al mantener pulsado, no en un ⋮ por burbuja.
                .contextMenu { actionItems }
                .accessibilityIdentifier("chat-mensaje-\(msg.id)")
        }
    }

    /// Su menú de mantener pulsado está abierto (`ChatMenuGuarda`).
    private var toquesBloqueados: Bool {
        ChatMenuGuarda.bloquea(mensajeId: msg.id, menuAbiertoId: menuAbiertoId)
    }

    /// Los botones de la burbuja llaman a su acción solo si no los bloquea el menú (segunda barrera: la primera es
    /// `allowsHitTesting`, que no se puede comprobar sin un iPhone).
    private func siNoBloqueado(_ accion: () -> Void) {
        if !toquesBloqueados { accion() }
    }

    /// Mi burbuja lleva un degradado suave del verde de marca (maqueta premium); la ajena, la tarjeta con su filo.
    private var gradientePropio: LinearGradient {
        LinearGradient(
            colors: [ChatColores.burbujaPropia, Color(.sRGB, red: 0x0E / 255.0, green: 0x5E / 255.0, blue: 0x4E / 255.0, opacity: 1)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }

    private var bubbleCuerpo: some View {
        VStack(alignment: suelto && isOwn ? .trailing : .leading, spacing: 4) {
            VStack(alignment: .leading, spacing: 4) {
                if let carril { ChatEtiquetaCarril(carril: carril, color: metaText) }
                header
                if let reenviado = reenvio {
                    ChatEncabezadoReenviado(encabezado: reenviado.encabezado, color: metaText)
                }
                if !textoBurbuja.isEmpty {
                    Text(ChatMarkup.attributed(textoBurbuja, primary: primaryText, mention: accent))
                        .font(NxV2Type.lectura)
                        .tint(accent)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .combine)
            .modifier(ChatV2AccionesDeVoz(acciones: accionesDeVoz))
            if let punto = puntoUbicacion {
                ChatTarjetaUbicacion(punto: punto, propia: isOwn, bloqueada: toquesBloqueados)
                    .padding(.top, 2)
            }
            if !textoVisible.isEmpty {
                // Tarjeta de cada liga bajo el texto, como la web (hasta tres por mensaje); la cotización es
                // una tarjeta accionable.
                ChatLigaCards(body: msg.body, bloqueada: toquesBloqueados)
                    .padding(.top, 2)
            }
            attachment
            if !msg.reactions.isEmpty {
                reactionChips
            }
            meta
                .padding(.horizontal, suelto ? 8 : 0)
                .padding(.vertical, suelto ? 2 : 0)
                .background { if suelto { Capsule().fill(bubbleColor) } }
        }
        .padding(.horizontal, suelto ? 0 : 12)
        .padding(.vertical, suelto ? 0 : 8)
        .background {
            if suelto {
                Color.clear
            } else if isOwn {
                bubbleShape.fill(gradientePropio)
            } else {
                bubbleShape.fill(NxColors.card)
            }
        }
        // La ajena lleva un filo de 1 pt (como Android): blanca sobre el fondo gris claro se despegaba poco.
        .overlay { if !isOwn && !suelto { bubbleShape.strokeBorder(NxColors.border, lineWidth: 1) } }
    }

    // MARK: Cabecera

    @ViewBuilder
    private var header: some View {
        let mostrarNombre = !isOwn && (mostrarAutor || msg.asistente)
        if mostrarNombre || pinned || msg.isPinned {
            HStack(alignment: .center, spacing: 4) {
                if mostrarNombre && msg.asistente {
                    // El asistente no es una persona del canal: su nombre en el color de la marca y la marca «IA».
                    Text(ChatAsistente.nombre)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    ChatInsigniaIA()
                } else if mostrarNombre {
                    // Cada persona, su color (el de su avatar), como Android: en un grupo se ve quién habla sin leer.
                    Text(msg.authorName.nilIfEmpty ?? "Usuario")
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxTintas.textoDePersona(msg.authorName.nilIfEmpty ?? "Usuario"))
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            siNoBloqueado { if let abrirPersona, let autorConFicha { abrirPersona(autorConFicha) } }
                        }
                }
                if pinned || msg.isPinned {
                    Image(systemName: "pin")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(metaText)
                        .accessibilityLabel("Fijado")
                }
            }
        }
    }

    // MARK: Acciones

    private var accionesDeVoz: [(titulo: String, accion: () -> Void)] {
        var lista: [(titulo: String, accion: () -> Void)] = [
            (titulo: "Responder", accion: { actions.onReply(msg) }),
        ]
        if let reenviar = actions.onReenviar, ChatReenvio.puedeReenviar(msg) {
            lista.append((titulo: "Reenviar", accion: { reenviar(msg) }))
        }
        for emoji in ChatMenuRules.reaccionesRapidas {
            lista.append((titulo: "Reaccionar \(emoji)", accion: { actions.onReact(msg, emoji) }))
        }
        if let crear = actions.onCrearActividad, !textoParaActividad.isEmpty {
            lista.append((titulo: "Crear actividad desde este mensaje", accion: { crear(msg) }))
        }
        if let texto = textoParaCopiar {
            lista.append((titulo: "Copiar texto", accion: { UIPasteboard.general.string = texto }))
        }
        if let borrar = actions.onDelete, puedeEliminar {
            lista.append((titulo: "Eliminar", accion: { borrar(msg) }))
        }
        if canThread && msg.replyCount > 0 {
            lista.append((titulo: "Ver hilo", accion: { actions.onOpenThread(msg) }))
        }
        if let info = actions.onInfo {
            lista.append((titulo: "Info del mensaje", accion: { info(msg) }))
        }
        if !isOwn, let abrirPersona, let autorConFicha {
            lista.append((titulo: "Ver ficha de \(msg.authorName)", accion: { abrirPersona(autorConFicha) }))
        }
        return lista
    }

    /// Android `messageActionItems` (+ «Ver reacciones», que allá es mantener presionado un chip).
    @ViewBuilder
    private var actionItems: some View {
        ControlGroup {
            ForEach(ChatQuickReactions.emojis, id: \.self) { emoji in
                Button {
                    actions.onReact(msg, emoji)
                } label: {
                    Text(emoji)
                }
            }
        }
        Button {
            actions.onReply(msg)
        } label: {
            Label("Responder", systemImage: "arrowshape.turn.up.left")
        }
        if let reenviar = actions.onReenviar, ChatReenvio.puedeReenviar(msg) {
            Button {
                reenviar(msg)
            } label: {
                Label("Reenviar", systemImage: "arrowshape.turn.up.right")
            }
        }
        if let crear = actions.onCrearActividad, !textoParaActividad.isEmpty {
            Button {
                crear(msg)
            } label: {
                Label("Crear actividad desde este mensaje", systemImage: "sparkles")
            }
        }
        if let texto = textoParaCopiar {
            Button {
                UIPasteboard.general.string = texto
                NxHaptics.tick()
            } label: {
                Label("Copiar texto", systemImage: "doc.on.doc")
            }
        }
        if let info = actions.onInfo {
            Button {
                info(msg)
            } label: {
                Label("Info del mensaje", systemImage: "info.circle")
            }
        }
        if let guardar = actions.onGuardarSticker, ChatMedios.esSticker(url: msg.attachmentUrl) {
            Button {
                guardar(msg)
            } label: {
                Label("Guardar en mis stickers", systemImage: "face.smiling")
            }
        }
        if isOwn && !esNota && ChatMedios.etiqueta(msg.attachmentName) == nil {
            Button {
                actions.onEdit(msg)
            } label: {
                Label("Editar", systemImage: "pencil")
            }
        }
        if canThread {
            Button {
                actions.onPin(msg)
            } label: {
                Label(msg.isPinned ? "Desfijar" : "Fijar", systemImage: "pin")
            }
        }
        if canThread && msg.replyCount > 0 {
            Button {
                actions.onOpenThread(msg)
            } label: {
                Label("Ver hilo (\(msg.replyCount))", systemImage: "bubble.left.and.bubble.right")
            }
        }
        if !msg.reactions.isEmpty {
            Button {
                actions.onShowReactors(msg, nil)
            } label: {
                Label("Ver reacciones", systemImage: "person.2")
            }
        }
        if let borrar = actions.onDelete, puedeEliminar {
            Button(role: .destructive) {
                borrar(msg)
            } label: {
                Label("Eliminar", systemImage: "trash")
            }
        }
    }

    // MARK: Adjunto

    @ViewBuilder
    private var attachment: some View {
        let url = msg.attachmentUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = msg.attachmentName.nilIfEmpty ?? "Adjunto"
        if !url.isEmpty {
            if ChatMedios.esVideo(url: url, nombre: msg.attachmentName) {
                ChatVideoRedondo(
                    url: url, nombre: msg.attachmentName, duracionMs: msg.duracionMs, propia: isOwn && !suelto, bloqueado: toquesBloqueados
                )
            } else if ChatMedios.esSticker(url: url, nombre: msg.attachmentName) {
                AuthenticatedImage(url: url, contentMode: .fit, background: Color.clear)
                    .frame(width: 144, height: 144)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Sticker")
            } else if esNota {
                ChatNotaDeVozReproductor(
                    url: url,
                    nombre: msg.attachmentName.nilIfEmpty ?? url,
                    propia: isOwn,
                    duracionMs: msg.duracionMs,
                    bloqueada: toquesBloqueados
                )
            } else if ChatMarkup.isImage(name: msg.attachmentName, url: url) {
                Button {
                    siNoBloqueado { actions.onOpenAttachment(url, msg.attachmentName) }
                } label: {
                    AuthenticatedImage(url: url, contentMode: .fit, background: Color.clear)
                        .frame(maxWidth: .infinity)
                        .frame(height: 200)
                        .clipShape(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(name)
            } else {
                Button {
                    siNoBloqueado { actions.onOpenAttachment(url, msg.attachmentName) }
                } label: {
                    attachmentLabel(name)
                        .frame(minHeight: NxMetrics.minTap, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        } else if !msg.attachmentName.isEmpty {
            attachmentLabel(msg.attachmentName)
        }
    }

    private func attachmentLabel(_ name: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Image(systemName: "paperclip")
                .accessibilityHidden(true)
            Text(name)
                .lineLimit(2)
        }
        .font(NxV2Type.secundario)
        .foregroundStyle(accent)
    }

    // MARK: Reacciones

    private var reactionChips: some View {
        HStack(spacing: 6) {
            ForEach(msg.reactions) { reaction in
                reactionChip(reaction)
            }
        }
        .padding(.top, 2)
    }

    private func reactionChip(_ reaction: ChatReactionRow) -> some View {
        let mine = reaction.userIds.contains(currentUserId)
        // Dentro de mi burbuja (verde lleno) las cápsulas son blancas translúcidas para no perderse en el verde.
        let fill: Color = isOwn
            ? Color.white.opacity(mine ? 0.32 : 0.18)
            : (mine ? NxColors.brandSoft2 : NxColors.sunken)
        let edge: Color = isOwn
            ? Color.white.opacity(mine ? 0.7 : 0)
            : (mine ? NxColors.brand : NxColors.border)
        return Button {
            siNoBloqueado { actions.onReact(msg, reaction.emoji) }
        } label: {
            HStack(spacing: 4) {
                Text(reaction.emoji)
                    .font(NxV2Type.lectura)
                Text("\(reaction.count)")
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(isOwn ? Color.white : (mine ? NxColors.brandText : NxColors.fg2))
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(fill, in: Capsule())
            .overlay(Capsule().strokeBorder(edge, lineWidth: 1))
            // Área táctil de 44 pt aunque la cápsula se vea de ~28.
            .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(reaction.emoji), \(reaction.count)")
        .accessibilityHint(mine ? "Quita tu reacción" : "Reacciona igual")
    }

    // MARK: Pie

    private var meta: some View {
        VStack(alignment: .leading, spacing: 2) {
            // Respuesta del asistente en el grupo: quién la pidió y que la ve todo el grupo (como la web).
            if msg.asistente, let pie = ChatAsistente.pieDePedido(
                pedidoPorId: msg.pedidoPorId, pedidoPorNombre: msg.pedidoPorNombre, yoId: currentUserId
            ) {
                Text(pie)
                    .font(NxV2Type.nota)
                    .foregroundStyle(metaText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: 8) {
                Text(ChatTime.messageTime(msg.createdAt))
                    .font(NxV2Type.nota)
                    .monospacedDigit()
                    .foregroundStyle(metaText)
                if msg.isEdited {
                    Text("(editado)")
                        .font(NxV2Type.nota)
                        .italic()
                        .foregroundStyle(metaText)
                }
                if isOwn {
                    ChatPalomitas(recibo: msg.receipt)
                }
            }
            if showThreadHint && canThread && msg.replyCount > 0 {
                Button {
                    siNoBloqueado { actions.onOpenThread(msg) }
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "arrowshape.turn.up.left")
                            .font(.system(size: 12, weight: .semibold))
                            .accessibilityHidden(true)
                        Text("\(msg.replyCount) \(msg.replyCount == 1 ? "respuesta" : "respuestas") · Ver hilo")
                    }
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(accent)
                    .frame(minHeight: NxMetrics.minTap, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("chat-ver-hilo")
            }
        }
    }
}

// MARK: - Envío pendiente

/// Un mensaje o una nota de voz que todavía no está en el servidor: sin señal se ve con su reloj; mientras
/// sube dice «Subiendo la nota…»; si falla, con el motivo y «Reintentar».
struct ChatPendienteBurbuja: View {
    let pendiente: ChatPendiente
    let onReintentar: () -> Void
    let onDescartar: () -> Void

    /// Una nota de voz o un mensaje de video: se sube un archivo y no hay texto.
    private var esNota: Bool { pendiente.tipo != .texto }
    private var esVideo: Bool { pendiente.tipo == .video }

    private var hayFallo: Bool {
        if case .fallo = pendiente.estado { return true }
        return false
    }

    private var icono: String {
        switch pendiente.estado {
        case .enviando, .enCola: return "clock"
        case .fallo: return "exclamationmark.triangle"
        }
    }

    var body: some View {
        ChatV2AnchoMaximo {
            VStack(alignment: .leading, spacing: 4) {
                if esNota {
                    HStack(spacing: 8) {
                        Image(systemName: esVideo ? "video.fill" : "mic.fill")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.brandText)
                            .accessibilityHidden(true)
                        Text("\(esVideo ? "Mensaje de video" : "Nota de voz") · \(ChatV2Rules.reloj(milisegundos: pendiente.duracionMs))")
                            .font(NxV2Type.lectura)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                    }
                } else {
                    Text(pendiente.texto)
                        .font(NxV2Type.lectura)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    if pendiente.estado == .enviando && esNota {
                        ProgressView().controlSize(.mini)
                    } else {
                        Image(systemName: icono)
                            .font(.system(size: 12, weight: .semibold))
                            .accessibilityHidden(true)
                    }
                    Text(ChatV2Rules.textoDeEstado(pendiente.estado, esNota: esNota && !esVideo))
                        .fixedSize(horizontal: false, vertical: true)
                }
                .font(NxV2Type.nota)
                .foregroundStyle(hayFallo ? NxColors.dangerText : NxColors.fg2)
                if hayFallo {
                    HStack(spacing: 4) {
                        Button("Reintentar", action: onReintentar)
                            .buttonStyle(ChatTextButtonStyle())
                            .accessibilityIdentifier("chat-pendiente-reintentar")
                        Button("Descartar", action: onDescartar)
                            .buttonStyle(ChatTextButtonStyle(color: NxColors.muted))
                            .accessibilityIdentifier("chat-pendiente-descartar")
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(
                NxColors.brandSoft2.opacity(0.7),
                in: UnevenRoundedRectangle(
                    topLeadingRadius: ChatV2Rules.radioBurbuja,
                    bottomLeadingRadius: ChatV2Rules.radioBurbuja,
                    bottomTrailingRadius: ChatV2Rules.radioCola,
                    topTrailingRadius: ChatV2Rules.radioBurbuja,
                    style: .continuous
                )
            )
        }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("chat-pendiente")
    }
}

// MARK: - Divisores

/// El día, en una cápsula centrada (la maqueta de la dirección v2): «Hoy», «Ayer», «mié 2 dic».
struct ChatDateDivider: View {
    let label: String

    var body: some View {
        Text(label)
            .font(NxV2Type.notaFuerte)
            .foregroundStyle(NxColors.fg2)
            .lineLimit(1)
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background(NxColors.card, in: Capsule())
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .accessibilityAddTraits(.isHeader)
    }
}

/// Android `ChatUnreadDivider`: marca, no rojo; «Mensajes nuevos» no es una alarma.
struct ChatUnreadDivider: View {
    var body: some View {
        Text("Mensajes nuevos")
            .font(NxV2Type.notaFuerte)
            .foregroundStyle(NxColors.brandText)
            .lineLimit(1)
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background(NxColors.brandSoft, in: Capsule())
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Fijados

/// Android `PinnedMessagesSection`: tarjeta de marca al 8 % con sus mensajes compactos.
struct ChatPinnedSection: View {
    let messages: [ChatMessageRow]
    let currentUserId: Int64
    var mostrarAutor = true
    let actions: ChatMessageActions

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "pin.fill")
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
                Text("Mensajes fijados")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.brandText)
                Text("\(messages.count)")
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(Color.white)
                    .padding(.horizontal, 5)
                    .frame(minWidth: 18, minHeight: 18)
                    .background(NxColors.brand, in: Capsule())
            }
            ForEach(messages) { msg in
                ChatMessageCard(
                    msg: msg,
                    currentUserId: currentUserId,
                    pinned: true,
                    compact: true,
                    mostrarAutor: mostrarAutor,
                    actions: actions
                )
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }
}

// MARK: - Quién reaccionó

/// Android `ReactionsBottomSheetContent`: pestañas por emoji («Todas» primero)
/// y la lista de quienes reaccionaron, del más antiguo al más reciente.
struct ChatReactorsSheet: View {
    let reactions: [ChatReactionRow]
    @State private var active: String

    private static let all = "__all__"

    init(reactions: [ChatReactionRow], initialEmoji: String?) {
        self.reactions = reactions
        _active = State(initialValue: initialEmoji ?? Self.all)
    }

    private var total: Int { reactions.reduce(0) { $0 + $1.count } }

    private var reactors: [(user: ChatReactionUserRow, emoji: String)] {
        if active == Self.all {
            return reactions
                .flatMap { reaction in reaction.users.map { (user: $0, emoji: reaction.emoji) } }
                .sorted {
                    (ChatTime.parse($0.user.reactedAt) ?? .distantPast) < (ChatTime.parse($1.user.reactedAt) ?? .distantPast)
                }
        }
        let match = reactions.first { $0.emoji == active }
        return (match?.users ?? []).map { (user: $0, emoji: active) }
    }

    @Environment(\.dismiss) private var dismiss

    /// Hoja única (`NxSheet`): «Cerrar» arriba a la izquierda, los emojis como chips de filtro y la lista de
    /// quienes reaccionaron en un grupo de filas con el mismo sangrado.
    var body: some View {
        NxSheet(title: "Reacciones", cancelLabel: "Cerrar", size: .corta, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: 12) {
                NxFilterBar(horizontalPadding: 0) {
                    NxFilterPill(label: "Todas", count: total, selected: active == Self.all) {
                        active = Self.all
                    }
                    ForEach(reactions) { reaction in
                        NxFilterPill(label: reaction.emoji, count: reaction.count, selected: active == reaction.emoji) {
                            active = reaction.emoji
                        }
                    }
                }
                if reactors.isEmpty {
                    Text("Sin reacciones")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .padding(.vertical, 16)
                } else {
                    NxFormGroup {
                        ForEach(Array(reactors.enumerated()), id: \.offset) { indice, item in
                            if indice > 0 { NxInsetDivider() }
                            reactorRow(item.user, emoji: item.emoji)
                        }
                    }
                }
            }
        }
    }

    private func reactorRow(_ user: ChatReactionUserRow, emoji: String) -> some View {
        HStack(spacing: 10) {
            NxAvatar(nombre: user.nombre, url: user.avatarUrl.nilIfEmpty, size: 32, estilo: .persona)
            VStack(alignment: .leading, spacing: 1) {
                Text(user.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(ChatTime.relativeReaction(user.reactedAt).nilIfEmpty ?? "—")
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
            }
            Spacer(minLength: 0)
            if active == Self.all {
                Text(emoji)
                    .font(NxFont.fijo(size: 17))
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .nxAbrePersona(user.id, user.nombre)
    }
}
