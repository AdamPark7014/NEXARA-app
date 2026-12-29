import SwiftUI

/// Tipo de cambio en cola, deducido de la ruta (Android `OfflineMutationKind`).
private enum OfflineMutationKind {
    case evidencia, actividad, chat, asistencia, gps, nota, viatico, gasto, generico

    init(url: String) {
        let path = (URL(string: url)?.path ?? url).lowercased()
        // Las notas del Historial van a `expediente/<tipo>/<id>/notas`. Se revisa primero: la de una
        // actividad también dice «activity» en la ruta y saldría como «Actividad».
        if path.contains("/expediente/") && path.hasSuffix("/notas") {
            self = .nota
        } else if path.contains("viatic") {
            self = .viatico
        } else if path.contains("expense") || path.contains("gasto") {
            self = .gasto
        } else if path.contains("evidencia") || path.contains("evidence") {
            self = .evidencia
        } else if path.contains("actividad") || path.contains("activity") || path.contains("activities") {
            self = .actividad
        } else if path.contains("chat") || path.contains("message") {
            self = .chat
        } else if path.contains("asistencia") || path.contains("attendance") || path.contains("lunch") {
            self = .asistencia
        } else if path.contains("gps") || path.contains("location") {
            self = .gps
        } else {
            self = .generico
        }
    }

    var label: String {
        switch self {
        case .evidencia: return "Evidencia"
        case .actividad: return "Actividad"
        case .chat: return "Chat"
        case .asistencia: return "Asistencia"
        case .gps: return "GPS"
        case .nota: return "Nota del historial"
        case .viatico: return "Viático"
        case .gasto: return "Gasto"
        case .generico: return "Cambio pendiente"
        }
    }

    var systemImage: String {
        switch self {
        case .evidencia: return "camera"
        case .actividad: return "calendar"
        case .chat: return "message"
        case .asistencia: return "list.clipboard"
        case .gps: return "location"
        case .nota: return "text.bubble"
        case .viatico, .gasto: return "banknote"
        case .generico: return "arrow.triangle.2.circlepath.icloud"
        }
    }

    var tint: Color {
        switch self {
        case .evidencia: return NxColors.info
        case .actividad: return NxColors.brand
        case .chat: return NxColors.infoText
        case .asistencia: return NxColors.brandText
        case .gps: return NxColors.accent
        case .nota: return NxColors.brandText
        case .viatico, .gasto: return NxColors.warning
        case .generico: return NxColors.muted
        }
    }
}

/// Cola de cambios sin conexión — igual que `OfflineQueueScreen` de Android:
/// encabezado con el estado de la red, un dato por renglón (pendientes,
/// reintentos y red), «Sincronizar ahora» y «Vaciar cola», y una línea de
/// tiempo de cambios que se desliza a la derecha para reintentar y a la
/// izquierda para descartar (los dos con su botón, y descartar siempre con
/// confirmación). Al volver la red se sincroniza sola. El vacío es una frase.
struct OfflineQueueView: View {
    @ObservedObject private var network = NetworkMonitor.shared
    @State private var items: [QueuedMutation] = []
    @State private var syncing = false
    @State private var autoSync = false
    @State private var message: String?
    @State private var messageError = false
    @State private var confirmarVaciar = false
    @State private var porDescartar: QueuedMutation?

    private var rechazadas: Int { items.filter { $0.rechazo != nil }.count }
    private var porEnviar: Int { items.count - rechazadas }
    private var ocupado: Bool { syncing || autoSync }

    var body: some View {
        List {
            fila {
                // El título ya lo pone la barra: aquí solo el estado.
                Text(network.isOnline
                     ? "Con conexión: los cambios se envían solos"
                     : "Sin conexión: tus cambios se guardan aquí y se envían al volver la señal")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }

            if ocupado {
                fila { indicadorAutoSync }
            }

            if let message, !message.isEmpty {
                fila {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Image(systemName: messageError ? "exclamationmark.circle" : "checkmark.circle")
                            .accessibilityHidden(true)
                        Text(message)
                    }
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(messageError ? NxColors.dangerText : NxColors.successText)
                }
            }

            fila { tarjetaEstado }

            fila {
                HStack(spacing: NxSpacing.s) {
                    Button(ocupado ? "Enviando…" : "Enviar ahora") {
                        Task { await syncNow() }
                    }
                    .buttonStyle(NxPillButtonStyle(fill: NxColors.brand, foreground: .white))
                    .disabled(ocupado || !network.isOnline || porEnviar == 0)
                    if !items.isEmpty {
                        NxBotonContorno(title: "Descartar todo") { confirmarVaciar = true }
                    }
                }
            }

            if items.isEmpty {
                fila {
                    NxEmptyState(
                        title: "Todo está enviado",
                        subtitle: ""
                    )
                }
            } else {
                fila {
                    Text("Desliza a la derecha para reintentar, a la izquierda para descartar")
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                }
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    renglon(item, primero: index == 0, ultimo: index == items.count - 1)
                        .listRowInsets(EdgeInsets(top: 5, leading: NxSpacing.l, bottom: 5, trailing: NxSpacing.l))
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden)
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            if network.isOnline {
                                Button { Task { await retry(item) } } label: {
                                    Label("Reintentar", systemImage: "arrow.clockwise")
                                }
                                .tint(NxColors.brand)
                            }
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                            // Regresa a su lugar: el diálogo de confirmación decide si se borra.
                            Button { porDescartar = item } label: {
                                Label("Descartar", systemImage: "trash")
                            }
                            .tint(NxColors.danger)
                        }
                }
            }

            fila { Spacer().frame(height: 24) }
        }
        .listStyle(.plain)
        .environment(\.defaultMinListRowHeight, 1)
        .nxListBackground()
        .task { refresh() }
        .onReceive(NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)) { _ in
            refresh()
        }
        .onChange(of: network.isOnline) { wasOnline, isOnline in
            // Al volver la red, se manda lo pendiente sin que nadie lo pida.
            guard isOnline, !wasOnline, !items.isEmpty else { return }
            Task {
                autoSync = true
                await OfflineSyncCoordinator.shared.replay()
                refresh()
                autoSync = false
            }
        }
        .alert("¿Descartar todo?", isPresented: $confirmarVaciar) {
            Button("Cancelar", role: .cancel) {}
            Button("Descartar todo", role: .destructive) { vaciar() }
        } message: {
            Text("Se pierden los \(items.count) cambios que no se han enviado desde este teléfono (fotos, cambios de actividad) y no se pueden recuperar.")
        }
        .alert(
            "¿Descartar este cambio?",
            isPresented: Binding(get: { porDescartar != nil }, set: { if !$0 { porDescartar = nil } }),
            presenting: porDescartar
        ) { pendiente in
            Button("Cancelar", role: .cancel) {}
            Button("Descartar", role: .destructive) { descartar(pendiente) }
        } message: { pendiente in
            Text("No se va a enviar (\(OfflineMutationKind(url: pendiente.url).label.lowercased())) y no se puede recuperar.")
        }
    }

    /// Renglón sin fondo ni separador, con el margen de 16 de la pantalla.
    private func fila<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        content()
            .frame(maxWidth: .infinity, alignment: .leading)
            .listRowInsets(EdgeInsets(top: 5, leading: NxSpacing.l, bottom: 5, trailing: NxSpacing.l))
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }

    // MARK: Piezas

    private var indicadorAutoSync: some View {
        HStack(spacing: 10) {
            ProgressView()
                .controlSize(.small)
                .tint(NxColors.brand)
                .frame(width: 18, height: 18)
            Text("Volvió la señal: enviando…")
                .font(NxFont.fijo(size: 12, weight: .semibold))
                .foregroundStyle(NxColors.brandText)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
    }

    private var tarjetaEstado: some View {
        VStack(alignment: .leading, spacing: 8) {
            dato("Por enviar", "\(porEnviar)", color: NxColors.fg)
            if rechazadas > 0 {
                dato("No se pudieron enviar", "\(rechazadas)", color: NxColors.dangerText)
            }
            dato("Señal", network.isOnline ? "Con conexión" : "Sin conexión",
                 color: network.isOnline ? NxColors.success : NxColors.warning)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            items.isEmpty ? NxColors.successSoft : NxColors.warningSoft,
            in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        )
    }

    /// Un dato por renglón: etiqueta a la izquierda, valor a la derecha.
    private func dato(_ etiqueta: String, _ valor: String, color: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(etiqueta)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            Spacer(minLength: 8)
            Text(valor)
                .font(NxFont.fijo(size: 17, weight: .bold))
                .foregroundStyle(color)
        }
        .accessibilityElement(children: .combine)
    }

    private func renglon(_ item: QueuedMutation, primero: Bool, ultimo: Bool) -> some View {
        let kind = OfflineMutationKind(url: item.url)
        return HStack(alignment: .top, spacing: 8) {
            VStack(spacing: 0) {
                if !primero {
                    Rectangle().fill(NxColors.muted.opacity(0.35)).frame(width: 2, height: 8)
                }
                Image(systemName: kind.systemImage)
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(kind.tint)
                    .frame(width: 36, height: 36)
                    .background(kind.tint.opacity(0.12), in: Circle())
                    .accessibilityLabel(kind.label)
                if !ultimo {
                    Rectangle().fill(NxColors.muted.opacity(0.35)).frame(width: 2, height: 24)
                }
            }
            .frame(width: 44)

            NxPanelShell(padding: 12) {
                HStack(alignment: .center, spacing: 0) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(kind.label)
                            .font(NxFont.fijo(size: 17, weight: .semibold))
                            .foregroundStyle(NxColors.fg)
                        if let rechazo = item.rechazo {
                            Text(rechazo)
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.dangerText)
                                .fixedSize(horizontal: false, vertical: true)
                        } else if item.attempts > 0 {
                            HStack(alignment: .firstTextBaseline, spacing: 4) {
                                Image(systemName: "exclamationmark.arrow.triangle.2.circlepath")
                                    .font(.system(size: 12))
                                    .accessibilityHidden(true)
                                Text(item.attempts == 1 ? "Se intentó una vez. Se vuelve a intentar solo." : "Se intentó \(item.attempts) veces. Se vuelve a intentar solo.")
                                    .lineLimit(2)
                            }
                            .font(NxType.labelSmall)
                            .foregroundStyle(NxColors.warningText)
                        }
                        // `nexara-media://` (fotos en JSON) y `nexara-media-bin://` (multipart guardado en disco).
                        if (item.body ?? "").contains("nexara-media") {
                            Text("Con foto o archivo")
                                .font(NxType.labelSmall)
                                .foregroundStyle(NxColors.infoText)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if network.isOnline {
                        Button { Task { await retry(item) } } label: {
                            Image(systemName: "arrow.triangle.2.circlepath")
                                .font(.system(size: 17, weight: .regular))
                                .foregroundStyle(NxColors.brandText)
                                .frame(width: 44, height: 44)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.borderless)
                        .accessibilityLabel("Reintentar")
                    }
                    Button { porDescartar = item } label: {
                        Image(systemName: "trash")
                            .font(.system(size: 17, weight: .regular))
                            .foregroundStyle(NxColors.dangerText)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel("Descartar")
                }
            }
        }
    }

    // MARK: Acciones

    private func refresh() {
        items = OfflineMutationQueue.shared.loadDeLaSesion()
    }

    private func syncNow() async {
        syncing = true
        message = nil
        await OfflineSyncCoordinator.shared.replay(forzar: true)
        refresh()
        messageError = false
        message = porEnviar == 0 ? nil : "Quedan \(porEnviar) por enviar. Se vuelve a intentar solo."
        syncing = false
    }

    /// Reintenta este cambio ya, sin esperar el compás de reintentos: se le quita
    /// la hora del último intento y se manda la cola (lo demás pendiente también
    /// sale, que es lo que tocaba de todos modos).
    private func retry(_ item: QueuedMutation) async {
        var listo = item
        listo.lastAttemptAt = nil
        listo.rechazo = nil
        OfflineMutationQueue.shared.upsert(listo)
        await OfflineSyncCoordinator.shared.replay()
        refresh()
        let ok = !items.contains { $0.id == item.id }
        messageError = !ok
        message = ok ? "Enviado" : "No se pudo enviar. Abajo dice por qué."
    }

    private func vaciar() {
        for item in items {
            OfflineMediaStore.shared.purgeRefs(in: item.body)
        }
        OfflineMutationQueue.shared.removeIds(Set(items.map(\.id)))
        refresh()
        messageError = false
        message = "Cambios descartados"
    }

    private func descartar(_ item: QueuedMutation) {
        OfflineMediaStore.shared.purgeRefs(in: item.body)
        OfflineMutationQueue.shared.removeIds([item.id])
        refresh()
        messageError = false
        message = "Cambio descartado"
    }
}
