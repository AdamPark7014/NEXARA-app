import SwiftUI

// Burbuja de mensaje y piezas de la conversación — paridad Android
// `ChatMessageCard`, `ReactionChips`, `QuickReactionPicker`,
// `PinnedMessagesSection`, `ChatDateDivider`, `ChatUnreadDivider` y
// `ReactionsBottomSheetContent` (`ui/chat/ChatScreen.kt`).

/// Lo que se puede hacer con un mensaje. Lo arma la pantalla que lo aloja
/// (conversación o hilo).
struct ChatMessageActions {
    var onOpenThread: (ChatMessageRow) -> Void
    var onReply: (ChatMessageRow) -> Void
    var onReact: (ChatMessageRow, String) -> Void
    var onEdit: (ChatMessageRow) -> Void
    var onPin: (ChatMessageRow) -> Void
    var onOpenAttachment: (_ url: String, _ name: String) -> Void
    var onShowReactors: (ChatMessageRow, String?) -> Void
}

/// Reacciones rápidas (Android `QUICK_REACTIONS`).
enum ChatQuickReactions {
    static let emojis = ["👍", "❤️", "😂", "🎉"]
}

/// Hoja «Reacciones» de un mensaje.
struct ChatReactorsItem: Identifiable {
    let id = UUID()
    let reactions: [ChatReactionRow]
    let initialEmoji: String?
}

struct ChatMessageCard: View {
    let msg: ChatMessageRow
    let currentUserId: Int64
    var pinned = false
    var compact = false
    var showThreadHint = true
    let actions: ChatMessageActions

    @State private var showReactionPicker = false

    private var isOwn: Bool { msg.authorId == currentUserId }
    private var canThread: Bool { msg.isRoot }
    /// UNA convención (SISTEMA-APPS): la mía en `brandSoft` con letra `fg` y filo de marca suave; la
    /// ajena en tarjeta (`card`) con filo `border`. Todo el texto pasa AA sobre los dos rellenos.
    private var bubbleColor: Color { isOwn ? NxColors.brandSoft : NxColors.card }
    private var bubbleBorder: Color { isOwn ? NxColors.brand.opacity(0.35) : NxColors.border }
    private var primaryText: Color { NxColors.fg }
    private var metaText: Color { NxColors.muted }
    private var accent: Color { NxColors.brandText }

    /// Radios del sistema: 16 y la esquina de la «cola» en 8.
    private var bubbleShape: UnevenRoundedRectangle {
        UnevenRoundedRectangle(
            topLeadingRadius: NxRadius.l,
            bottomLeadingRadius: isOwn ? NxRadius.l : NxRadius.s,
            bottomTrailingRadius: isOwn ? NxRadius.s : NxRadius.l,
            topTrailingRadius: NxRadius.l,
            style: .continuous
        )
    }

    var body: some View {
        bubble
            .frame(maxWidth: .infinity, alignment: isOwn ? .trailing : .leading)
    }

    private var bubble: some View {
        VStack(alignment: .leading, spacing: 4) {
            header
            if !msg.body.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                Text(ChatMarkup.attributed(msg.body, primary: primaryText, mention: accent))
                    .font(NxType.bodyMedium)
                    .tint(accent)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                // Tarjeta de cada liga bajo el texto, como la web (hasta tres por mensaje).
                ChatLigaCards(body: msg.body)
                    .padding(.top, 2)
            }
            attachment
            if !msg.reactions.isEmpty {
                reactionChips
            }
            if showReactionPicker {
                quickPicker
            }
            meta
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .frame(maxWidth: compact ? 240 : 300, alignment: .leading)
        .background(bubbleColor, in: bubbleShape)
        .overlay(bubbleShape.stroke(bubbleBorder, lineWidth: 1))
        .contentShape(.contextMenuPreview, bubbleShape)
        // Las acciones (reaccionar, responder, editar, fijar…) van al mantener pulsado, no en un ⋮ por burbuja.
        .contextMenu { actionItems }
    }

    // MARK: Cabecera

    @ViewBuilder
    private var header: some View {
        if !isOwn || pinned || msg.isPinned {
            HStack(alignment: .center, spacing: 4) {
                if !isOwn {
                    Text(msg.authorName.nilIfEmpty ?? "Usuario")
                        .font(NxType.labelMedium.weight(.semibold))
                        .foregroundStyle(NxColors.brandText)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                Spacer(minLength: 0)
                if pinned || msg.isPinned {
                    Image(systemName: "pin")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityLabel("Fijado")
                }
            }
        }
    }

    /// Android `messageActionItems` (+ «Ver reacciones», que allá es mantener
    /// presionado un chip).
    @ViewBuilder
    private var actionItems: some View {
        Button {
            showReactionPicker = true
        } label: {
            Label("Reaccionar", systemImage: "face.smiling")
        }
        Button {
            actions.onReply(msg)
        } label: {
            Label("Responder", systemImage: "arrowshape.turn.up.left")
        }
        if isOwn {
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
    }

    // MARK: Adjunto

    @ViewBuilder
    private var attachment: some View {
        let url = msg.attachmentUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = msg.attachmentName.nilIfEmpty ?? "Adjunto"
        if !url.isEmpty {
            if ChatMarkup.isImage(name: msg.attachmentName, url: url) {
                Button {
                    actions.onOpenAttachment(url, msg.attachmentName)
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
                    actions.onOpenAttachment(url, msg.attachmentName)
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
        .font(NxType.bodySmall)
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
        let fill: Color = mine ? NxColors.brandSoft2 : NxColors.sunken
        let edge: Color = mine ? NxColors.brand : NxColors.border
        return Button {
            actions.onReact(msg, reaction.emoji)
        } label: {
            HStack(spacing: 4) {
                Text(reaction.emoji)
                    .font(NxType.bodyMedium)
                Text("\(reaction.count)")
                    .font(.system(size: 13, weight: mine ? .semibold : .medium))
                    .monospacedDigit()
                    .foregroundStyle(mine ? NxColors.brandText : NxColors.fg2)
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
        .accessibilityLabel("\(reaction.emoji) \(reaction.count)")
    }

    private var quickPicker: some View {
        HStack(spacing: 0) {
            ForEach(ChatQuickReactions.emojis, id: \.self) { emoji in
                Button {
                    actions.onReact(msg, emoji)
                    showReactionPicker = false
                } label: {
                    Text(emoji)
                        .font(.system(size: 17))
                        .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            Spacer(minLength: 0)
            Button {
                showReactionPicker = false
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.fg2)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cerrar")
        }
        .padding(.horizontal, 4)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
    }

    // MARK: Pie

    private var meta: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 8) {
                Text(ChatTime.messageTime(msg.createdAt))
                    .font(NxType.labelSmall)
                    .foregroundStyle(metaText)
                if msg.isEdited {
                    Text("(editado)")
                        .font(NxType.labelSmall)
                        .italic()
                        .foregroundStyle(metaText)
                }
            }
            if showThreadHint && canThread && msg.replyCount > 0 {
                Button {
                    actions.onOpenThread(msg)
                } label: {
                    Text("\(msg.replyCount) \(msg.replyCount == 1 ? "respuesta" : "respuestas") · Ver hilo")
                        .font(NxType.labelMedium.weight(.semibold))
                        .foregroundStyle(accent)
                        .frame(minHeight: NxMetrics.minTap, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }
}

// MARK: - Divisores

/// Android `ChatDateDivider`.
struct ChatDateDivider: View {
    let label: String

    var body: some View {
        HStack(spacing: 12) {
            line
            Text(label)
                .font(NxType.labelMedium.weight(.semibold))
                .foregroundStyle(NxColors.muted)
                .lineLimit(1)
            line
        }
        .padding(.vertical, 8)
    }

    private var line: some View {
        Rectangle()
            .fill(NxColors.border)
            .frame(height: 1)
    }
}

/// Android `ChatUnreadDivider`.
struct ChatUnreadDivider: View {
    var body: some View {
        HStack(spacing: 12) {
            line
            Text("Mensajes nuevos")
                .font(NxType.labelMedium.weight(.semibold))
                .foregroundStyle(NxColors.brandText)
                .lineLimit(1)
            line
        }
        .padding(.vertical, 6)
    }

    /// Marca, no rojo: «Mensajes nuevos» no es una alarma.
    private var line: some View {
        Rectangle()
            .fill(NxColors.brand.opacity(0.35))
            .frame(height: 1)
    }
}

// MARK: - Fijados

/// Android `PinnedMessagesSection`: tarjeta de marca al 8 % con sus mensajes compactos.
struct ChatPinnedSection: View {
    let messages: [ChatMessageRow]
    let currentUserId: Int64
    let actions: ChatMessageActions

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "pin.fill")
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
                Text("Mensajes fijados")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.brandText)
                Text("\(messages.count)")
                    .font(.system(size: 12, weight: .semibold))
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
            NxAvatar(nombre: user.nombre, url: user.avatarUrl.nilIfEmpty, size: 32)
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
                    .font(.system(size: 17))
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
    }
}
