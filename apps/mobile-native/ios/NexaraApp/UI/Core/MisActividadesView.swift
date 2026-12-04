import SwiftUI

private struct PendingMove: Identifiable {
    let id = UUID()
    let item: MyActivityItem
    let from: Int
    let to: Int
}

/// Mis actividades (GET me/activities), Android `MisActividadesContent`: cola
/// numerada con «Empieza por aquí», un solo botón lleno (la #1), reordenar con
/// motivo (encargados), auto-asignarse, repartir despachos, seguimiento y hechas hoy.
struct MisActividadesView: View {
    /// Abre el detalle en la pestaña indicada (nil = Detalle).
    let onOpenActivity: (Int, String?) -> Void
    /// «Repartir» lleva al día de uno mismo, donde está el panel de despacho.
    let onOpenPerson: (Int) -> Void

    @ObservedObject private var session = SessionStore.shared
    @State private var data: MyActivitiesResponse?
    @State private var loading = true
    @State private var error: String?
    @State private var pendingMove: PendingMove?
    @State private var highlightId: Int?
    @State private var showDone = false
    @State private var showSelfAssign = false
    // Regla del 18-09: lo que te asignan no se acepta ni se rechaza, únicamente se inicia.
    @State private var iniciandoId: Int?
    @State private var iniciarError: String?
    @State private var iniciarErrorId: Int?

    private var open: [MyActivityItem] { data?.open ?? [] }
    private var done: [MyActivityItem] { data?.doneToday ?? [] }
    private var seguimiento: [MyActivityItem] { data?.seguimiento ?? [] }
    private var urgentes: Int { open.filter { ActividadesUx.esUrgente($0.prioridad) }.count }
    private var canReorder: Bool { data?.canReorder == true && open.count > 1 }
    private var canSelfAssign: Bool { data?.canSelfAssign == true }
    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    private var firstName: String { ActividadesTexto.primerNombre(session.currentUser?.nombre) }
    private var hayAlgo: Bool { !open.isEmpty || !done.isEmpty || !seguimiento.isEmpty }

    private var estado: ActividadesPantalla {
        .de(cargando: loading && data == nil, error: error, hayDatos: hayAlgo)
    }

    private var metricas: [NxMetric] {
        ActividadesUx.metricas(porHacer: open.count, urgentes: urgentes, hechasHoy: done.count, seguimiento: seguimiento.count)
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                encabezado
                // Regla 7: sin nada que contar, la tira no se pinta.
                if !metricas.isEmpty {
                    NxMetricStrip(items: metricas)
                }
                // Cola vacía pero hay hechas hoy o seguimiento: la pantalla no está
                // «vacía», así que el botón del estado vacío no sale. Este sí.
                if ActividadesUx.autoasignarProminente(canSelfAssign, porHacer: open.count) && estado == .contenido {
                    NxPrimaryButton("Auto-asignarme una actividad") { showSelfAssign = true }
                }
                cuerpo
                Color.clear.frame(height: NxSpacing.sectionGap)
            }
            .padding(NxSpacing.screenH)
        }
        .background(NxColors.surface)
        .refreshable { await load() }
        .task { await load() }
        .sheet(item: $pendingMove) { move in
            ReorderReasonSheet(move: move, openIds: open.map(\.id)) { next, movedId in
                if let next {
                    data = next
                } else {
                    // Quedó en la cola sin conexión: se vuelve a leer cuando haya red.
                    Task { await load() }
                }
                highlightId = movedId
            }
        }
        .sheet(isPresented: $showSelfAssign) {
            CoreSelfAssignSheet { newId in
                highlightId = newId
                Task { await load() }
            }
        }
    }

    // MARK: Encabezado

    /// Dos renglones: saludo y qué hacer ahora. Lo primero que se tiene que ver
    /// es la actividad, no la bienvenida.
    private var encabezado: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                Text(firstName.isEmpty ? "Tu día" : "Hola, \(firstName)")
                    .font(NxType.titleLarge)
                    .foregroundStyle(NxColors.fg)
                Text(ActividadesUx.instruccionDia(porHacer: open.count, cargando: loading && data == nil))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            // Siempre visible: con cola es secundario (el primario es la #1), con forma de botón
            // de contorno y no como texto suelto.
            if ActividadesUx.muestraAutoasignar(canSelfAssign) {
                Button("Auto-asignarme") { showSelfAssign = true }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
            }
        }
    }

    // MARK: Estados

    @ViewBuilder
    private var cuerpo: some View {
        switch estado {
        case .cargando:
            NxSkeletonList(itemCount: 3, itemHeight: 128)
        case .error:
            NxErrorBlock(message: error) { Task { await load() } }
        case .vacio:
            NxEmptyState(
                title: "Todo al día",
                subtitle: "Cuando te asignen algo aparecerá aquí.",
                systemImage: "checkmark.seal",
                actionLabel: canSelfAssign ? "Auto-asignarme una actividad" : nil,
                onAction: accionVacia
            )
        case .contenido:
            notaDeOrden
            cola
            if !seguimiento.isEmpty {
                NxDenseSectionHeader(
                    title: "En seguimiento · \(seguimiento.count)",
                    hint: seguimiento.count == 1
                        ? "Ya la repartiste: aquí ves a quién y cómo va quien la ejecuta."
                        : "Ya las repartiste: aquí ves a quién y cómo va quien las ejecuta."
                )
                .padding(.top, NxSpacing.listGap)
                ForEach(seguimiento) { s in
                    SeguimientoCard(
                        s: s,
                        onOpenHistory: { onOpenActivity(s.id, "historial") },
                        onReprogramado: { Task { await load() } }
                    )
                }
            }
            if !done.isEmpty {
                NxDenseSectionHeader(title: "Hechas hoy · \(done.count)") {
                    Button(showDone ? "Ocultar" : "Ver") { showDone.toggle() }
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
                }
                .padding(.top, NxSpacing.listGap)
                if showDone {
                    hechas
                }
            }
        }
    }

    private var accionVacia: (() -> Void)? {
        guard canSelfAssign else { return nil }
        return { showSelfAssign = true }
    }

    @ViewBuilder
    private var notaDeOrden: some View {
        if canReorder {
            Text("Puedes cambiar el orden con «Subir» y «Bajar»; te pediremos un motivo corto.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        } else if open.count > 1 {
            Text("El orden sale de la prioridad y la fecha. Si algo no cuadra, avísale a tu encargado.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    private var cola: some View {
        ForEach(Array(open.enumerated()), id: \.element.id) { index, a in
            OpenActivityCard(
                a: a,
                index: index,
                total: open.count,
                highlighted: highlightId == a.id,
                canReorder: canReorder,
                iniciando: iniciandoId == a.id,
                iniciarError: iniciarErrorId == a.id ? iniciarError : nil,
                onIniciar: { tab in Task { await iniciar(a, tab: tab) } },
                onOpen: { tab in onOpenActivity(a.id, tab) },
                onRepartir: { if let myId { onOpenPerson(myId) } },
                onMove: { from, to in
                    if open.indices.contains(to) && to != from {
                        pendingMove = PendingMove(item: a, from: from, to: to)
                    }
                }
            )
        }
    }

    /// Una sola superficie con filas separadas por una línea.
    private var hechas: some View {
        VStack(spacing: 0) {
            ForEach(Array(done.enumerated()), id: \.element.id) { i, a in
                if i > 0 {
                    Rectangle().fill(NxColors.borderSubtle).frame(height: 1)
                }
                Button { onOpenActivity(a.id, nil) } label: {
                    HStack(alignment: .center, spacing: 10) {
                        ActLineaIcono(
                            systemName: "checkmark.circle",
                            text: a.titulo ?? "",
                            color: NxColors.fg,
                            fontSize: 13,
                            lineLimit: 1,
                            iconColor: NxColors.successText
                        )
                        .frame(maxWidth: .infinity, alignment: .leading)
                        // El estado con el vocabulario único si no hay hora de cierre.
                        Text(a.fechaFinalizacion != nil
                             ? ActividadesTexto.hora(a.fechaFinalizacion)
                             : CoreStatusUI.estatus(a.estatus).label)
                            .font(.system(size: 13))
                            .monospacedDigit()
                            .foregroundStyle(NxColors.muted)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
    }

    // MARK: Acciones

    /// «Iniciar actividad»: guarda la hora real y abre la pestaña indicada.
    @MainActor
    private func iniciar(_ a: MyActivityItem, tab: String?) async {
        guard iniciandoId == nil else { return }
        iniciandoId = a.id
        iniciarError = nil
        defer { iniciandoId = nil }
        do {
            try await CoreRepository.shared.iniciarActividad(activityId: a.id)
            onOpenActivity(a.id, tab)
            await load()
        } catch {
            if !NetworkMonitor.shared.isOnline || error is URLError {
                // Sin señal no se inventa la hora: la foto de entrada marca el inicio al subirse.
                onOpenActivity(a.id, tab)
            } else {
                iniciarErrorId = a.id
                iniciarError = error.toUserMessage(fallback: "No se pudo iniciar la actividad")
            }
        }
    }

    @MainActor
    private func load() async {
        do {
            data = try await CoreRepository.shared.myActivities()
            error = nil
        } catch {
            if !Task.isCancelled {
                self.error = error.toUserMessage(fallback: "No se pudieron cargar tus actividades")
            }
        }
        loading = false
    }
}

// MARK: - Una actividad de la cola

/// El orden de lectura es el del técnico: número y título arriba y grandes,
/// enseguida el botón que dice el siguiente paso, y solo después el estado y los
/// datos. Los estados van como chips con el vocabulario único; el color, solo si pide acción.
///
/// UNA sola señal por tarjeta: el chip «Urgente» (nada de franja de color + borde de color +
/// punto). El borde es siempre el neutro; solo la tarjeta recién movida de lugar lo lleva de marca.
private struct OpenActivityCard: View {
    let a: MyActivityItem
    let index: Int
    let total: Int
    let highlighted: Bool
    let canReorder: Bool
    let iniciando: Bool
    let iniciarError: String?
    let onIniciar: (String?) -> Void
    let onOpen: (String?) -> Void
    let onRepartir: () -> Void
    let onMove: (Int, Int) -> Void

    private var first: Bool { index == 0 }
    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(a) }
    private var etiqueta: String { iniciando ? "Iniciando…" : accion.label }
    private var forma: RoundedRectangle { RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous) }

    private var tipoFolio: String {
        let folio = ActividadesTexto.limpio(a.anNumber).map { "Folio \($0)" }
        return [CoreStatusUI.kind(a.coreKind, ticketTypeCustom: a.ticketTypeCustom), folio]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    /// Varios días: «Día 3 de 10 · termina vie 25 sep» en vez de la hora del primer día.
    private var cuando: String {
        a.periodo?.texto ?? ActividadesTexto.cuando(a.fechaInicio ?? a.fechaMaxima) ?? "Sin fecha"
    }

    private var tiempo: String? {
        if let planReal = ActividadesSemaforo.planRealTexto(plan: a.minutosPlan?.value, real: a.minutosReales?.value) {
            return planReal
        }
        guard let est = a.tiempoEstimadoMin, est > 0 else { return nil }
        var tope = ""
        if let maximo = a.tiempoMaximoMin, maximo > 0 {
            tope = " · tope \(ActividadesTexto.minutos(Double(maximo)))"
        }
        return ActividadesTexto.minutos(Double(est)) + tope
    }

    private var lugar: String? {
        ActividadesTexto.limpio(a.cliente) ?? ActividadesTexto.limpio(a.proyecto)
    }

    /// Quién la mandó: dato de contexto, no otro chip de colores.
    private var quien: String? {
        if a.autoAsignada == true { return "Auto-asignada" }
        return ActividadesSemaforo.asignadaPorTexto(a.quienAsigno?.nombre)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            cabecera
            estados
            meta
            if let quien {
                ActLineaIcono(systemName: "person", text: quien)
            }
            // Nota con una línea de margen en vez de un recuadro relleno.
            if let indicaciones = ActividadesTexto.limpio(a.indicaciones) {
                ActNotaConMargen(text: indicaciones)
            }
            if let porQue = ActividadesTexto.limpio(a.ordenJustificacion) {
                ActLineaIcono(systemName: "doc.text", text: "Por qué va aquí: \(porQue)")
            }
            botones
            if let iniciarError {
                Text(iniciarError)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
            }
            if canReorder, hayMovimientos {
                NxRowDivider()
                reordenar
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: forma)
        .overlay(forma.strokeBorder(highlighted ? NxColors.brand : NxColors.border, lineWidth: highlighted ? 1.5 : 1))
    }

    private var cabecera: some View {
        HStack(alignment: .top, spacing: 10) {
            Text("\(index + 1)")
                .font(NxType.titleSmall)
                .foregroundStyle(first ? Color.white : NxColors.brandText)
                .frame(width: 28, height: 28)
                .background(first ? NxColors.brand : NxColors.brandSoft, in: Circle())
            VStack(alignment: .leading, spacing: 1) {
                if first {
                    Text("Empieza por aquí")
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.brandText)
                }
                Text(a.titulo ?? "")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                // El tipo, con su ícono: distingue una obra de un trámite de un vistazo.
                ActLineaIcono(
                    systemName: CoreStatusUI.kindSymbol(a.coreKind),
                    text: tipoFolio,
                    fontSize: 13,
                    lineLimit: 1
                )
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// La acción principal (solo la #1 va llena) y «Detalle» como botón de contorno: ninguno
    /// queda como texto suelto. Nunca dos botones primarios en la misma tarjeta.
    private var botones: some View {
        HStack(alignment: .center, spacing: 8) {
            Group {
                if first {
                    Button(etiqueta, action: alPulsar)
                        .buttonStyle(NxPillButtonStyle(fill: NxColors.brand, foreground: .white, fullWidth: true))
                } else {
                    Button(etiqueta, action: alPulsar)
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong, fullWidth: true))
                }
            }
            .disabled(iniciando)
            if accion.kind != .abrir {
                Button("Detalle") { onOpen(nil) }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.fg2, border: NxColors.borderStrong))
                    .accessibilityIdentifier("actividad-detalle")
            }
        }
    }

    private func alPulsar() {
        if accion.kind == .repartir {
            onRepartir()
        } else if accion.kind == .abrir {
            onOpen(nil)
        } else if accion.marcaInicio {
            onIniciar(accion.tab)
        } else {
            onOpen(accion.tab)
        }
    }

    /// Estados como chips con el vocabulario único: «En curso» (no «En Proceso»), el semáforo
    /// solo si pide acción («En tiempo» es lo normal y no se repite) y la prioridad (rojo solo
    /// «Urgente»; las demás en neutro).
    private var estados: some View {
        ActividadesFlow(horizontal: 6, vertical: 6) {
            if a.porRepartir == true {
                NxStatusChip(text: "Te toca repartirla", tone: .warning)
            }
            if let luz = ActividadesSemaforo.luz(a.semaforo), luz.pideAccion {
                NxStatusChip(text: luz.etiqueta, tone: luz.tono)
            }
            NxStatusChip(text: CoreStatusUI.estatus(a.estatus).label, tone: ActividadesUx.tonoEstatus(a.estatus))
            NxStatusChip(text: CoreStatusUI.priority(a.prioridad).label, tone: ActividadesUx.tonoPrioridad(a.prioridad))
        }
    }

    /// Cuándo, cuánto y dónde: tres datos con su ícono, en una sola línea si caben.
    private var meta: some View {
        ActividadesFlow {
            ActLineaIcono(systemName: "calendar", text: cuando)
            if let tiempo {
                ActLineaIcono(
                    systemName: "clock",
                    text: tiempo,
                    color: tiempo.hasPrefix("Plan") && a.excedida == true ? NxColors.dangerText : NxColors.muted
                )
            }
            if let lugar {
                ActLineaIcono(systemName: "mappin", text: lugar)
            }
        }
    }

    /// «Subir» no se ofrece en la primera ni «Bajar» en la última: un botón apagado a 1,8:1 no
    /// le sirve a nadie. Cada uno es legible y de 44 pt.
    private var hayMovimientos: Bool { index > 0 || index < total - 1 }

    private var reordenar: some View {
        HStack(spacing: 4) {
            if index > 0 {
                botonOrden("Subir", icono: "arrow.up") { onMove(index, index - 1) }
            }
            if index < total - 1 {
                botonOrden("Bajar", icono: "arrow.down") { onMove(index, index + 1) }
            }
            if index > 1 {
                botonOrden("Hacerla primero", icono: "arrow.up.to.line") { onMove(index, 0) }
            }
        }
    }

    private func botonOrden(_ texto: String, icono: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icono)
                    .font(.system(size: 13, weight: .semibold))
                    .accessibilityHidden(true)
                Text(texto)
                    .font(.system(size: 13, weight: .medium))
            }
            .foregroundStyle(NxColors.fg2)
            .padding(.horizontal, 8)
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

// MARK: - En seguimiento

/// Lo que ya repartí: a quién se la pasé y cómo va quien la ejecuta.
private struct SeguimientoCard: View {
    let s: MyActivityItem
    let onOpenHistory: () -> Void
    let onReprogramado: () -> Void

    private var pasadas: [MyActivityPassedTo] { s.passedTo }
    private var ejecutor: MyActivityPassedTo? {
        pasadas.last { ($0.rol ?? "").uppercased() != "LEAD" }
    }

    private var tipoFolio: String {
        let folio = ActividadesTexto.limpio(s.anNumber).map { "Folio \($0)" }
        return [CoreStatusUI.kind(s.coreKind, ticketTypeCustom: s.ticketTypeCustom), folio]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    private var enviada: String {
        let cadena = pasadas.map { CoreFormat.shortName($0.nombre) }.joined(separator: " → ")
        let cuando = ActividadesTexto.cuando(pasadas.first?.at).map { " · \($0)" } ?? ""
        return "Enviada a \(cadena)\(cuando)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(s.titulo ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                ActLineaIcono(
                    systemName: CoreStatusUI.kindSymbol(s.coreKind),
                    text: tipoFolio,
                    fontSize: 13,
                    lineLimit: 1
                )
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            ActividadesFlow(horizontal: 6, vertical: 6) {
                NxStatusChip(text: CoreStatusUI.estatus(s.estatus).label, tone: ActividadesUx.tonoEstatus(s.estatus))
                if let ejecutor {
                    NxStatusChip(
                        text: "\(CoreFormat.shortName(ejecutor.nombre)): \(CoreStatusUI.avance(ejecutor.evidenceStatus).label)",
                        tone: ejecutor.evidenceStatus == CoreEvidence.completed ? .success : .neutral
                    )
                } else {
                    NxStatusChip(text: "Falta asignar quién la ejecute", tone: .warning)
                }
            }
            if !pasadas.isEmpty {
                ActLineaIcono(systemName: "paperplane", text: enviada)
            }
            if let r = s.ultimaReprogramacion {
                let por = CoreFormat.shortName(r.por)
                ActLineaIcono(
                    systemName: "clock",
                    text: "Reprogramada por \(por.isEmpty ? "alguien" : por) · \(ActividadesTexto.cuando(r.at) ?? "")"
                )
            }
            ReprogramarDespachoInline(activityId: s.id, fechaActual: s.fechaInicio, onDone: onReprogramado)
            // «Ver registro» con forma de botón (contorno), no como texto suelto.
            Button("Ver registro", action: onOpenHistory)
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
    }
}

// MARK: - Reordenar (PATCH me/activities/order)

/// Android `ReorderDialog`: motivo obligatorio de al menos 10 caracteres.
private struct ReorderReasonSheet: View {
    static let minimo = 10

    let move: PendingMove
    let openIds: [Int]
    /// nil = quedó en la cola sin conexión.
    let onSaved: (MyActivitiesResponse?, Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var saving = false
    @State private var error: String?

    private var trimmedCount: Int {
        reason.trimmingCharacters(in: .whitespacesAndNewlines).count
    }

    private var puedeGuardar: Bool { !saving && trimmedCount >= Self.minimo }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Cambiar el orden")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                Text("«\(move.item.titulo ?? "")» pasa del lugar #\(move.from + 1) al #\(move.to + 1)")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
            }
            VStack(alignment: .leading, spacing: 6) {
                Text("¿Por qué la harás en ese lugar?")
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(error != nil ? NxColors.dangerText : NxColors.fg2)
                TextField(
                    "Ej. El cliente la necesita antes de las 12; la otra puede esperar a la tarde.",
                    text: Binding(get: { reason }, set: { reason = String($0.prefix(500)) }),
                    axis: .vertical
                )
                .lineLimit(3...6)
                .font(.system(size: 15))
                .padding(12)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .strokeBorder(error != nil ? NxColors.danger : NxColors.borderStrong, lineWidth: 1)
                )
                .disabled(saving)
                // La duda se resuelve bajo el control, al capturar, no después del error.
                Text(error ?? "Mínimo \(Self.minimo) caracteres · queda guardado junto a la actividad.")
                    .font(.system(size: 12))
                    .foregroundStyle(error != nil ? NxColors.dangerText : NxColors.muted)
            }
            HStack(spacing: 8) {
                Button("Cancelar") { dismiss() }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.fg2, border: NxColors.borderStrong, fullWidth: true))
                    .disabled(saving)
                Button { Task { await save() } } label: {
                    Text(saving ? "Guardando…" : "Guardar orden")
                }
                .buttonStyle(NxPillButtonStyle(fill: NxColors.brand, foreground: .white, fullWidth: true))
                .disabled(!puedeGuardar)
            }
            Spacer(minLength: 0)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.surface)
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(saving)
    }

    @MainActor
    private func save() async {
        let text = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= Self.minimo else {
            error = "Escribe al menos \(Self.minimo) caracteres: por qué la harás en ese lugar."
            return
        }
        var ids = openIds
        guard ids.indices.contains(move.from) else { return }
        let moved = ids.remove(at: move.from)
        ids.insert(moved, at: min(max(0, move.to), ids.count))
        saving = true
        error = nil
        defer { saving = false }
        do {
            let next = try await CoreRepository.shared.reorderMyActivities(
                activityIds: ids,
                movedActivityId: moved,
                justificacion: String(text.prefix(500))
            )
            onSaved(next, moved)
            dismiss()
        } catch CoreError.queuedOffline {
            onSaved(nil, moved)
            dismiss()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar el orden")
        }
    }
}
