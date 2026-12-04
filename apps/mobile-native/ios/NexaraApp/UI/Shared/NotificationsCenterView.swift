import Combine
import SwiftUI

/// Bandeja de notificaciones — igual que `NotificationsScreen` de Android (y el
/// centro web `/erp/notifications-center`).
///
/// - Una sola fila de chips que se desliza (`NxFilterBar`): «Nuevos» · Todas / Actividades /
///   Asistencia / Chat / Otras con su conteo (las vacías no salen) · «Actividad reciente».
/// - Abrir la bandeja la da por vista: un solo «leer todo» al cargar (y al deslizar para
///   actualizar). Lo que llegó sin leer se queda marcado «nuevo» mientras sigas aquí, con UNA sola
///   señal: un punto de marca en la esquina del icono y el título en seminegrita (antes eran tres:
///   punto, negrita y fondo teñido). «Marcar todas como leídas» quita esas marcas.
/// - Tocar un aviso lo abre por el mismo camino que un push; el menú ⋮ lo elimina.
struct NotificationsCenterView: View {
    let onBack: () -> Void

    @State private var rows: [[String: Any]] = []
    @State private var isLoading = true
    @State private var saving = false
    @State private var error: String?
    @State private var aviso: String?
    @State private var unreadCount = 0
    /// Avisos que llegaron sin leer en esta visita (Android `newIds`).
    @State private var newIds: Set<Int64> = []
    @State private var soloNuevos = false
    @State private var categoria: NotifCategoria = .todas
    @State private var verFeed = false
    @State private var feedItems: [[String: Any]] = []
    @State private var feedLoading = false
    @State private var feedError: String?
    @State private var ultimoEvento = Date.distantPast

    // MARK: Reglas (Android `visibleNotificationRows` / `NotificationSeen`)

    private func id(_ n: [String: Any]) -> Int64 { ConsoleHelpers.mapInt64(n, "id") ?? -1 }
    private func leida(_ n: [String: Any]) -> Bool { (n["isRead"] as? Bool) == true }
    private func esNueva(_ n: [String: Any]) -> Bool { newIds.contains(id(n)) || !leida(n) }

    /// Sin los avisos de módulos que ya no están en Core.
    private var nucleo: [[String: Any]] {
        rows.filter { !NotifCategoria.esHeredada(ConsoleHelpers.mapStr($0, "category")) }
    }

    private var visibles: [[String: Any]] {
        nucleo
            .filter { !soloNuevos || esNueva($0) }
            .filter { categoria == .todas || NotifCategoria.de(ConsoleHelpers.mapStr($0, "category")) == categoria }
    }

    private var nuevos: Int { nucleo.filter { esNueva($0) }.count }

    private func conteo(_ cat: NotifCategoria) -> Int {
        cat == .todas ? nucleo.count : nucleo.filter { NotifCategoria.de(ConsoleHelpers.mapStr($0, "category")) == cat }.count
    }

    // MARK: Vista

    var body: some View {
        VStack(spacing: 0) {
            filtros
            if !verFeed && !isLoading && nuevos > 0 {
                resumenNuevos
            }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    if verFeed {
                        feed
                    } else {
                        bandeja
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.xs)
                .padding(.bottom, NxSpacing.sectionGap)
            }
            .refreshable {
                // Deslizar para actualizar es mirar la lista: lo nuevo también queda visto.
                if verFeed { await loadFeed() } else { await refresh(inicial: false, marcarVisto: true) }
            }
        }
        .nxScreenBackground()
        .nxAvisoCorto($aviso)
        // La flecha de cerrar la pone el shell (`closeItem`), como en las demás cubiertas:
        // con una propia aquí salían dos flechas en la barra.
        .task { await refresh(inicial: true, marcarVisto: true) }
        .onReceive(RealtimeBus.shared.events.receive(on: DispatchQueue.main)) { event in
            let model = (event.model ?? "").trimmingCharacters(in: .whitespaces).lowercased()
            guard model.isEmpty || model == "notification" else { return }
            // Ráfagas de eventos: como Android, una recarga cada 750 ms como mucho.
            let ahora = Date()
            guard ahora.timeIntervalSince(ultimoEvento) >= 0.75 else { return }
            ultimoEvento = ahora
            Task { await refresh(inicial: false, marcarVisto: false) }
        }
    }

    // MARK: Fila de filtros

    private var filtros: some View {
        // Categorías vacías no ocupan lugar; la elegida se queda aunque ya no tenga avisos.
        let categorias = NotifCategoria.allCases.filter { $0 == .todas || conteo($0) > 0 || $0 == categoria }
        return NxFilterBar {
            // «Nuevos» solo existe si esta visita trajo algo nuevo (o si ya está elegido).
            if nuevos > 0 || soloNuevos {
                NxFilterPill(label: "Nuevos", count: nuevos, selected: !verFeed && soloNuevos) {
                    verFeed = false
                    soloNuevos.toggle()
                }
            }
            ForEach(categorias) { cat in
                NxFilterPill(label: cat.titulo, count: conteo(cat), selected: !verFeed && categoria == cat) {
                    verFeed = false
                    categoria = cat
                }
            }
            NxFilterPill(label: "Actividad reciente", selected: verFeed) {
                verFeed.toggle()
                if verFeed && feedItems.isEmpty { Task { await loadFeed() } }
            }
        }
    }

    /// «6 sin leer» a la izquierda y, a la derecha, la acción de texto «Marcar todas como leídas»
    /// (con 44 pt de toque). Solo aparece mientras haya avisos marcados como nuevos.
    private var resumenNuevos: some View {
        HStack(alignment: .center, spacing: NxSpacing.s) {
            Text("\(nuevos) sin leer")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            Spacer(minLength: 0)
            Button {
                Task { await marcarTodasLeidas() }
            } label: {
                Text("Marcar todas como leídas")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
                    .padding(.horizontal, NxSpacing.xs)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
            .disabled(saving)
            .accessibilityIdentifier("notif-mark-all-read")
        }
        .padding(.horizontal, NxSpacing.screenH)
    }

    // MARK: Bandeja

    @ViewBuilder
    private var bandeja: some View {
        if isLoading && rows.isEmpty {
            NxSkeletonList()
        } else {
            if let error {
                NxErrorBlock(message: error) { Task { await refresh(inicial: true, marcarVisto: true) } }
            }
            let lista = visibles
            if lista.isEmpty {
                if error == nil {
                    if soloNuevos || categoria != .todas {
                        NxEmptyState(
                            title: "Nada con este filtro",
                            subtitle: "No hay avisos que coincidan.",
                            systemImage: "line.3.horizontal.decrease.circle",
                            actionLabel: "Ver todos",
                            onAction: {
                                soloNuevos = false
                                categoria = .todas
                            }
                        )
                    } else {
                        NxEmptyState(
                            title: "Todo al día",
                            subtitle: "Cuando algo necesite tu atención aparecerá aquí.",
                            systemImage: "bell.slash"
                        )
                    }
                }
            } else {
                ForEach(lista.indices, id: \.self) { i in
                    tarjeta(lista[i])
                }
            }
        }
    }

    private func tarjeta(_ n: [String: Any]) -> some View {
        let nueva = esNueva(n)
        let destino = NotificationDeepLinkResolver.resolve(notification: n)
        let titulo = ConsoleHelpers.mapStr(n, "title")
        let mensaje = ConsoleHelpers.mapStr(n, "message")
        let simbolo = NotificationIcon.symbol(for: n)
        let meta = Self.lineaMeta(
            categoria: NotifCategoria.etiqueta(ConsoleHelpers.mapStr(n, "category")),
            hace: Self.haceCuanto(ConsoleHelpers.mapStr(n, "createdAt"))
        )

        let contenido = HStack(alignment: .top, spacing: 12) {
            iconoDeAviso(simbolo, nueva: nueva)
            VStack(alignment: .leading, spacing: 4) {
                Text(titulo.isEmpty ? "Notificación" : titulo)
                    .font(.system(size: 15, weight: nueva ? .semibold : .regular))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if !mensaje.isEmpty {
                    Text(mensaje)
                        .nxTextStyle(.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                }
                if !meta.isEmpty {
                    Text(meta)
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.leading, 14)
        .padding(.vertical, 12)
        .contentShape(Rectangle())

        return HStack(alignment: .top, spacing: 0) {
            if let destino {
                Button { abrir(n, destino) } label: { contenido }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityElement(children: .combine)
                    .accessibilityValue(nueva ? "Sin leer" : "")
                    .accessibilityHint("Abre el aviso")
            } else {
                contenido
                    .accessibilityElement(children: .combine)
                    .accessibilityValue(nueva ? "Sin leer" : "")
            }
            Menu {
                Button(role: .destructive) {
                    Task { await eliminar(n) }
                } label: {
                    Text("Eliminar")
                }
            } label: {
                Image(systemName: "ellipsis")
                    .rotationEffect(.degrees(90))
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(NxColors.muted)
                    .frame(width: 44, height: 48)
                    .contentShape(Rectangle())
            }
            .disabled(saving)
            .accessibilityLabel("Opciones de la notificación")
            .padding(.trailing, 4)
            .padding(.top, 2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Tarjeta única (borde 1 px, radio 16). Lo «nuevo» ya no tiñe el fondo: lo dice el punto.
        .nxCardSurface(elevation: 1)
    }

    /// Icono del tipo de aviso en su baldosa. Si es nuevo, un punto de marca en la esquina: la
    /// única señal de «nuevo» (junto con el título en seminegrita).
    private func iconoDeAviso(_ simbolo: String, nueva: Bool) -> some View {
        ZStack(alignment: .topTrailing) {
            NxIconBadge(systemName: simbolo, tint: NotificationIcon.tint(forSymbol: simbolo), size: 36)
            if nueva {
                Circle()
                    .fill(NxColors.brand)
                    .frame(width: 12, height: 12)
                    .overlay(Circle().strokeBorder(NxColors.card, lineWidth: 2))
                    .offset(x: 4, y: -4)
                    .accessibilityHidden(true)
            }
        }
        .frame(width: 36, height: 36)
    }

    // MARK: Actividad reciente

    @ViewBuilder
    private var feed: some View {
        if feedLoading && feedItems.isEmpty {
            NxSkeletonList()
        } else if let feedError, feedItems.isEmpty {
            NxErrorBlock(message: feedError) { Task { await loadFeed() } }
        } else if feedItems.isEmpty {
            NxEmptyState(
                title: "Sin actividad reciente",
                subtitle: "Aquí verás lo último que pasó en tu equipo.",
                systemImage: "clock.arrow.circlepath"
            )
        } else {
            ForEach(feedItems.indices, id: \.self) { i in
                let item = feedItems[i]
                let titulo = ConsoleHelpers.mapStr(item, "title")
                let sub = ConsoleHelpers.mapStr(item, "subtitle")
                VStack(alignment: .leading, spacing: 0) {
                    Text(titulo.isEmpty ? "Evento" : titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    if !sub.isEmpty {
                        Text(sub)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .padding(NxSpacing.m)
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxCardSurface(elevation: 1)
                .accessibilityElement(children: .combine)
            }
        }
    }

    // MARK: Datos

    /// `marcarVisto`: la persona está mirando la lista (al abrir y al deslizar);
    /// lo que llegue sin leer se da por visto. Los refrescos en vivo no marcan nada.
    private func refresh(inicial: Bool, marcarVisto: Bool) async {
        if inicial { isLoading = true }
        error = nil
        do {
            let count = try await NotificationsRepository.shared.unreadCount()
            let list = try await NotificationsRepository.shared.list(limit: 50)
            rows = list
            unreadCount = count
            newIds.formUnion(list.filter { !leida($0) }.map { id($0) })
            isLoading = false
            if marcarVisto && (count > 0 || list.contains { !leida($0) }) {
                await marcarTodoVisto()
            }
        } catch {
            isLoading = false
            self.error = error.toUserMessage(fallback: "No se pudieron cargar notificaciones")
        }
    }

    /// Abrir la bandeja = verla: el mismo «leer todo» del API, una vez por carga y
    /// sin avisos en pantalla. Si falla (sin red) no pasa nada visible: los avisos
    /// siguen sin leer y se vuelve a intentar la próxima vez.
    private func marcarTodoVisto() async {
        do {
            try await NotificationsRepository.shared.markAllRead()
            rows = rows.map { fila in
                var copia = fila
                copia["isRead"] = true
                return copia
            }
            unreadCount = 0
            await NotificationsBadgeStore.shared.refresh()
        } catch {
            // Silencioso, como Android.
        }
    }

    /// «Marcar todas como leídas»: el mismo «leer todo» del API que ya usa `marcarTodoVisto`, pero
    /// pedido por la persona: quita las marcas «nuevo» de esta visita y lo confirma con un aviso
    /// corto. Si falla (sin red) lo dice, porque aquí sí hubo una orden explícita.
    private func marcarTodasLeidas() async {
        saving = true
        error = nil
        do {
            try await NotificationsRepository.shared.markAllRead()
            rows = rows.map { fila in
                var copia = fila
                copia["isRead"] = true
                return copia
            }
            unreadCount = 0
            newIds = []
            soloNuevos = false
            saving = false
            aviso = "Todas marcadas como leídas"
            await NotificationsBadgeStore.shared.refresh()
        } catch {
            saving = false
            self.error = error.toUserMessage(fallback: "No se pudieron marcar")
        }
    }

    private func loadFeed() async {
        feedLoading = true
        feedError = nil
        do {
            feedItems = try await NotificationsRepository.shared.activityFeed(limit: 40)
        } catch {
            feedError = error.toUserMessage(fallback: "No se pudo cargar el feed")
        }
        feedLoading = false
    }

    /// Abre el aviso por el mismo camino que un push. Si seguía sin leer, primero
    /// se marca; si eso falla, se queda aquí con el error (como Android).
    private func abrir(_ n: [String: Any], _ destino: DeepLinkDestination) {
        Task { @MainActor in
            if !leida(n), id(n) > 0 {
                saving = true
                do {
                    try await NotificationsRepository.shared.markRead(id: id(n))
                    saving = false
                    await NotificationsBadgeStore.shared.refresh()
                } catch {
                    saving = false
                    self.error = error.toUserMessage(fallback: "No se pudo marcar")
                    return
                }
            }
            // Primero se cierra la bandeja y, cuando ya bajó, el destino entra por el
            // camino de un push. En el mismo instante la cubierta nueva no se presenta.
            onBack()
            try? await Task.sleep(nanoseconds: 450_000_000)
            DeepLinkCoordinator.shared.ingest(destination: destino)
        }
    }

    private func eliminar(_ n: [String: Any]) async {
        let nid = id(n)
        guard nid > 0 else { return }
        saving = true
        error = nil
        do {
            try await NotificationsRepository.shared.delete(id: nid)
            saving = false
            aviso = "Eliminada"
            await refresh(inicial: false, marcarVisto: false)
            await NotificationsBadgeStore.shared.refresh()
        } catch {
            saving = false
            self.error = error.toUserMessage(fallback: "No se pudo eliminar")
        }
    }

    /// Hora relativa en español de campo, con espacio y en minúsculas (va después de «Evidencias ·»):
    /// «justo ahora», «hace 5 min», «hace 2 h» (mismo día en México), «ayer 16:42» y, más atrás,
    /// «29 nov, 16:42». Nunca «Hace 3h», «p. m.» ni segundos. Texto que no es fecha: «».
    static func haceCuanto(_ iso: String, ahora: Date = Date()) -> String {
        guard let date = NxFormat.parseISO(iso) else { return "" }
        let segundos = ahora.timeIntervalSince(date)
        let mins = Int(abs(segundos) / 60)
        if mins < 2 { return "justo ahora" }
        if segundos < 0 {
            // Reloj del teléfono atrasado respecto al servidor: se dice sin inventar «hace».
            if mins < 60 { return "en \(mins) min" }
            if mins < 24 * 60 { return "en \(mins / 60) h" }
            return NxFormat.dayTime(date, now: ahora)
        }
        if mins < 60 { return "hace \(mins) min" }
        let calendario = NxFormat.calendar
        if calendario.isDate(date, inSameDayAs: ahora) { return "hace \(mins / 60) h" }
        if let ayer = calendario.date(byAdding: .day, value: -1, to: ahora),
           calendario.isDate(date, inSameDayAs: ayer) {
            return "ayer \(NxFormat.time(date))"
        }
        return NxFormat.dayTime(date, now: ahora)
    }

    /// Renglón de datos de una tarjeta: «Evidencias · hace 41 min». Sin categoría, solo el tiempo
    /// con mayúscula inicial («Hace 41 min»); sin tiempo, solo la categoría.
    static func lineaMeta(categoria: String, hace: String) -> String {
        let cat = categoria.trimmingCharacters(in: .whitespacesAndNewlines)
        let tiempo = hace.trimmingCharacters(in: .whitespacesAndNewlines)
        if cat.isEmpty { return tiempo.prefix(1).uppercased() + tiempo.dropFirst() }
        if tiempo.isEmpty { return cat }
        return "\(cat) · \(tiempo)"
    }
}

/// Cubos de categoría del centro web (`bucketCategory` en
/// `apps/web/app/(panels)/erp/notifications-center`) = `NotificationCategory` de Android.
private enum NotifCategoria: String, CaseIterable, Identifiable {
    case todas, actividades, asistencia, chat, otras

    var id: String { rawValue }

    var titulo: String {
        switch self {
        case .todas: return "Todas"
        case .actividades: return "Actividades"
        case .asistencia: return "Asistencia"
        case .chat: return "Chat"
        case .otras: return "Otras"
        }
    }

    static func de(_ category: String) -> NotifCategoria {
        let c = category.trimmingCharacters(in: .whitespaces).lowercased()
        if c.contains("sla") || c.hasPrefix("activit") || c.hasPrefix("evidence")
            || c == "approval" || c == "confirmations" || c == "erp" {
            return .actividades
        }
        if c == "attendance" || c.hasPrefix("lunch") { return .asistencia }
        if c == "chat" { return .chat }
        return .otras
    }

    /// Categorías de módulos retirados de Core: sus avisos viejos no se listan.
    static func esHeredada(_ category: String) -> Bool {
        let c = category.trimmingCharacters(in: .whitespaces).lowercased()
        return [
            "quotes", "sales", "crm", "tool", "tools", "viatics", "vehicles", "fines", "tickets",
            "orders", "stock-alert", "margin-alert", "workflow", "asc", "ops-acs", "finance",
        ].contains(c)
    }

    /// Etiqueta legible de la categoría cruda (`CATEGORY_LABEL` de la web, solo Core).
    static func etiqueta(_ category: String) -> String {
        let raw = category.trimmingCharacters(in: .whitespaces)
        switch raw.lowercased() {
        case "attendance": return "Asistencia"
        case "lunch_break", "lunch_breaks": return "Comida"
        case "activity", "activities": return "Actividad"
        case "approval": return "Aprobación"
        case "evidence", "evidences": return "Evidencias"
        case "sla-alert", "sla-breach": return "Atraso"
        case "chat": return "Chat"
        case "profile": return "Perfil"
        case "confirmations": return "Confirmación"
        case "security": return "Seguridad"
        case "celebraciones": return "Celebraciones"
        default: return raw
        }
    }
}
