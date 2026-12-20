import SwiftUI

private struct PendingMove: Identifiable {
    let id = UUID()
    let item: MyActivityItem
    let from: Int
    let to: Int
}

/// Mis actividades (GET me/activities), Android `MisActividadesContent`: cola numerada con
/// «Empieza por aquí», UNA sola acción llena (la de la #1), reordenar con motivo (encargados), tomar
/// una actividad, repartir despachos, seguimiento y hechas hoy.
///
/// Ronda 2 (T3): cada tarjeta es tocable entera (abre el detalle) y lleva su chip de estado y un
/// chevron; el botón lleno ya no se repite en todas.
struct MisActividadesView: View {
    @AppStorage("nx.consejo.ordenar.visto") private var consejoOrdenVisto = false

    /// Abre el detalle en la pestaña indicada (nil = Detalle).
    let onOpenActivity: (Int, String?) -> Void
    /// «Repartir» lleva al día de uno mismo, donde está el panel de despacho.
    let onOpenPerson: (Int) -> Void
    /// «Anteriores»: lo cerrado en los últimos 30 días (tanda 2 de «funciones que faltan», 20-12-2026).
    var onOpenAnteriores: () -> Void = {}

    @ObservedObject private var session = SessionStore.shared
    @State private var data: MyActivitiesResponse?
    @State private var loading = true
    @State private var error: String?
    @State private var pendingMove: PendingMove?
    @State private var highlightId: Int?
    @State private var showDone = false
    @State private var showSelfAssign = false
    /// Cifra tocada de la tira («Por atender», «Hechas hoy», «En seguimiento»): deja solo esa lista.
    @State private var seleccion: String?
    /// Lo escrito en el buscador (título, cliente, proyecto o folio).
    @State private var busqueda = ""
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

    /// La cifra elegida, mientras siga en la tira.
    private var seleccionVigente: String? {
        ActividadesFiltro.seleccionVigente(seleccion, claves: metricas.map { $0.clave })
    }
    private var partes: ActividadesFiltro.Partes { ActividadesFiltro.partes(seleccion: seleccionVigente) }
    private var buscando: Bool { !ActividadesFiltro.palabras(busqueda).isEmpty }
    /// La cola con su lugar REAL (#3 sigue siendo #3 aunque la búsqueda esconda la #1 y la #2).
    private var colaVisible: [(offset: Int, element: MyActivityItem)] {
        Array(open.enumerated()).filter { ActividadesFiltro.coincide($0.element, busqueda) }
    }
    private var seguimientoVisible: [MyActivityItem] { ActividadesFiltro.buscar(seguimiento, busqueda) }
    private var hechasVisibles: [MyActivityItem] { ActividadesFiltro.buscar(done, busqueda) }
    private var sinCoincidencias: Bool {
        var visibles = 0
        if partes.cola { visibles += colaVisible.count }
        if partes.seguimiento { visibles += seguimientoVisible.count }
        if partes.hechas { visibles += hechasVisibles.count }
        return visibles == 0
    }

    var body: some View {
        ScrollView {
            // Los cumpleaños y aniversarios ya no van aquí arriba (empujaban todo hacia abajo al cargar): los pone
            // `ActividadesHomeView` como un aviso inferior que no mueve la lista (Ola 2, 19-12-2026).
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                encabezado
                // Regla 7: sin nada que contar, la tira no se pinta.
                if !metricas.isEmpty {
                    NxMetricStrip(
                        items: metricas,
                        seleccion: seleccionVigente,
                        onSelect: { clave in
                            NxHaptics.tick()
                            withAnimation(.snappy) { seleccion = ActividadesFiltro.alternar(seleccionVigente, clave) }
                        }
                    )
                }
                if estado == .contenido && ActividadesFiltro.muestraBuscador(total: open.count + seguimiento.count + done.count, consulta: busqueda) {
                    NxSearchField(text: $busqueda, placeholder: "Buscar por actividad, cliente o folio")
                }
                // Cola vacía pero hay hechas hoy o seguimiento: la pantalla no está
                // «vacía», así que el botón del estado vacío no sale. Este sí.
                if ActividadesUx.autoasignarProminente(canSelfAssign, porHacer: open.count) && estado == .contenido {
                    NxPrimaryButton("Tomar una actividad") { showSelfAssign = true }
                }
                cuerpo
                // Con una cifra o una búsqueda puestas, la pantalla ya está filtrando: el acceso espera a que se suelten.
                if (estado == .contenido || estado == .vacio) && seleccionVigente == nil && !buscando {
                    anterioresAcceso
                }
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

    /// Sin saludo ni instrucción (capataz 13-12: «Hola, Valeria / Empieza por la primera» era relleno que repetía
    /// Inicio). Solo «Tomar actividad», a la derecha, cuando se puede.
    @ViewBuilder
    private var encabezado: some View {
        if ActividadesUx.muestraAutoasignar(canSelfAssign) {
            HStack {
                Spacer(minLength: 0)
                Button("Tomar actividad") { showSelfAssign = true }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
            }
        }
    }

    // MARK: Estados

    @ViewBuilder
    private var cuerpo: some View {
        switch estado {
        case .cargando:
            NxSkeletonList(itemCount: 4, itemHeight: 88)
        case .error:
            NxErrorBlock(message: error) { Task { await load() } }
        case .vacio:
            NxEmptyState(
                title: "Todo al día",
                subtitle: "Cuando te asignen algo aparecerá aquí.",
                systemImage: "checklist",
                actionLabel: canSelfAssign ? "Tomar una actividad" : nil,
                onAction: accionVacia
            )
        case .contenido:
            if sinCoincidencias {
                vacioDelFiltro
            } else {
                if partes.cola {
                    cola
                }
                if partes.seguimiento && !seguimientoVisible.isEmpty {
                    // Sin la cuenta: ya está en la tira de cifras («En seguimiento 1»).
                    NxDenseSectionHeader(
                        title: "En seguimiento",
                        hint: seguimiento.count == 1
                            ? "Ya la repartiste: aquí ves a quién y cómo va quien la ejecuta."
                            : "Ya las repartiste: aquí ves a quién y cómo van quienes las ejecutan."
                    )
                    .padding(.top, partes.cola ? NxSpacing.listGap : 0)
                    ForEach(seguimientoVisible) { s in
                        SeguimientoCard(
                            s: s,
                            onOpenHistory: { onOpenActivity(s.id, "historial") },
                            onReprogramado: { Task { await load() } }
                        )
                    }
                }
                if partes.hechas && !hechasVisibles.isEmpty {
                    // Plegable solo cuando se ve todo; con la cifra «Hechas hoy» elegida o con una búsqueda, abierta.
                    if seleccionVigente == nil && !buscando {
                        NxDenseSectionHeader(title: "Hechas hoy") {
                            Button(showDone ? "Ocultar" : "Ver") { showDone.toggle() }
                                .font(NxType.labelLarge)
                                .foregroundStyle(NxColors.brandText)
                                .nxTapTarget()
                        }
                        .padding(.top, NxSpacing.listGap)
                        if showDone {
                            hechas
                        }
                    } else {
                        NxDenseSectionHeader(title: "Hechas hoy")
                            .padding(.top, partes.cola || partes.seguimiento ? NxSpacing.listGap : 0)
                        hechas
                    }
                }
            }
        }
    }

    /// Nada que mostrar con la búsqueda o la cifra elegida: lo dice y deja un solo toque para volver a verlo todo.
    @ViewBuilder
    private var vacioDelFiltro: some View {
        if buscando {
            NxEmptyState(
                title: "Sin resultados",
                subtitle: "Ninguna actividad coincide con lo que escribiste.",
                systemImage: "magnifyingglass",
                actionLabel: "Borrar búsqueda",
                onAction: { busqueda = "" }
            )
        } else {
            let vacio = ActividadesFiltro.vacioDe(seleccion: seleccionVigente)
            NxEmptyState(
                title: vacio.titulo,
                subtitle: vacio.detalle,
                systemImage: "checklist",
                actionLabel: "Ver todo",
                onAction: { seleccion = nil }
            )
        }
    }

    /// «Anteriores»: una fila al final de la lista, con el mismo aspecto de «Hechas hoy».
    private var anterioresAcceso: some View {
        Button {
            NxHaptics.tick()
            onOpenAnteriores()
        } label: {
            HStack(alignment: .center, spacing: 10) {
                Image(systemName: "clock.arrow.circlepath")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Anteriores")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    Text(ActividadesAnteriores.textoAcceso)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.m)
            .padding(.vertical, 10)
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
        .padding(.top, NxSpacing.listGap)
        .accessibilityIdentifier("actividades-anteriores")
    }

    private var accionVacia: (() -> Void)? {
        guard canSelfAssign else { return nil }
        return { showSelfAssign = true }
    }

    @ViewBuilder
    private var notaDeOrden: some View {
        if canReorder {
            // Consejo de una sola vez (revisión estricta 07-12): el menú «Ordenar» ya se explica solo; quien lo leyó
            // lo cierra y no vuelve a salir.
            if !consejoOrdenVisto {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text("Puedes cambiar el orden con «Ordenar»; te pediremos un motivo corto.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Button {
                        withAnimation(.snappy) { consejoOrdenVisto = true }
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .frame(width: NxMetrics.minTap, height: 28)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Entendido, no mostrar otra vez")
                }
            }
        } else if open.count > 1 {
            Text("El orden sale de la prioridad y la fecha. Si algo no cuadra, avísale a tu encargado.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var cola: some View {
        ForEach(colaVisible, id: \.element.id) { index, a in
            OpenActivityCard(
                a: a,
                index: index,
                total: open.count,
                highlighted: highlightId == a.id,
                // Con una búsqueda la cola no es la completa: mover «una posición» sería mover contra lo escondido.
                canReorder: canReorder && !buscando,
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

    /// Una sola superficie con filas separadas por una línea (el mismo sangrado de 16 en todas).
    private var hechas: some View {
        VStack(spacing: 0) {
            ForEach(Array(hechasVisibles.enumerated()), id: \.element.id) { i, a in
                if i > 0 { NxInsetDivider() }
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
                            .font(NxType.bodySmall)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.muted)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, NxSpacing.screenH)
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

/// Tarjeta tocable entera, en TRES líneas (Ola 2, 19-12-2026): el título, «cliente · folio» y «cuándo · cuánto», con una sola
/// palabra de color al final de la tercera SOLO si algo pide atención («Urgente», «Atrasada», «Por repartir», «Te la
/// regresaron»). Se acabaron el chip «En curso» (el botón ya lo dice), las indicaciones, «por qué va aquí» y «la
/// tomaste tú»: viven en el detalle. UN solo botón, el de la #1 («Iniciar actividad», «Tomar fotos», «Terminar
/// actividad»…: las mismas palabras que Inicio); en las demás el toque abre el detalle, donde el dock lleva la acción.
/// Con la evidencia a medias, debajo del botón una línea dice cuánto falta (ya no hay un segundo botón apagado). El orden
/// se cambia desde el menú «···» de la derecha (en vez de una fila «Ordenar» con su raya).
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

    @Environment(\.openURL) private var openURL

    private struct Alerta {
        let texto: String
        let color: Color
    }

    private var first: Bool { index == 0 }
    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(a) }
    private var forma: RoundedRectangle { RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous) }

    private var lugar: String? {
        ActividadesTexto.limpio(a.cliente) ?? ActividadesTexto.limpio(a.proyecto)
    }

    /// «Clínica Santa Elena · AN-0156»: el folio va DESPUÉS del cliente, secundario.
    private var clienteYFolio: String {
        [lugar, ActividadesTexto.limpio(a.anNumber)].compactMap { $0 }.joined(separator: " · ")
    }

    /// Varios días: «Día 3 de 10 · termina vie 25 sep»; si no, cuándo empieza en palabras de hoy/ayer.
    private var cuando: String {
        if let periodo = a.periodo?.texto { return periodo }
        let inicio = ActividadesTexto.cuandoMx(a.fechaInicio)
        if !inicio.isEmpty { return "Inicia \(inicio)" }
        let limite = ActividadesTexto.cuandoMx(a.fechaMaxima)
        return limite.isEmpty ? "Sin fecha" : "Entrega \(limite)"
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

    /// «hoy 11:15 · Plan 2 h · real 27 min».
    private var cuandoYTiempo: String {
        [cuando, tiempo].compactMap { $0 }.joined(separator: " · ")
    }

    /// Lo único que merece una palabra de color: primero un estado malo, luego por repartir, el semáforo y la urgencia.
    private var alerta: Alerta? {
        if let color = ActividadesUx.colorEstatus(a.estatus) {
            return Alerta(texto: CoreStatusUI.estatus(a.estatus).label, color: color)
        }
        if a.porRepartir == true { return Alerta(texto: "Por repartir", color: NxColors.warningText) }
        if let luz = ActividadesSemaforo.luz(a.semaforo), luz.pideAccion {
            return Alerta(texto: luz.etiqueta, color: luz.color)
        }
        if ActividadesUx.esUrgente(a.prioridad) {
            return Alerta(texto: CoreStatusUI.priority(a.prioridad).label, color: NxColors.dangerText)
        }
        return nil
    }

    /// Solo la #1 ya empezada y con pasos por hacer: «Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida.»
    private var motivoNoTerminar: String? {
        guard first, ActividadesUx.terminarAparte(a) else { return nil }
        return ActividadesUx.motivoNoTerminar(a)
    }

    /// «···» solo si hay a dónde moverla.
    private var mostrarOrden: Bool { canReorder && hayMovimientos }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 0) {
                Button { onOpen(nil) } label: {
                    contenido
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityElement(children: .combine)
                .accessibilityHint("Abre el detalle de la actividad")
                .accessibilityIdentifier("actividad-detalle")
                if mostrarOrden {
                    reordenar
                }
            }
            if first {
                boton
            }
            // Una acción que todavía no se puede dice cuánto falta, en una línea y sin segundo botón.
            if let motivoNoTerminar {
                Text(motivoNoTerminar)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let iniciarError {
                Text(iniciarError)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: forma)
        .overlay(forma.strokeBorder(highlighted ? NxColors.brand : NxColors.border, lineWidth: 1))
        // Quien no ve el menú «···» (VoiceOver) igual puede repartir una que le toca repartir.
        .accessibilityAction(named: Text("Repartir")) {
            if accion.kind == .repartir { onRepartir() }
        }
        // «Cómo llegar» con una pulsación larga: la lista solo trae el nombre del cliente o del proyecto (la dirección y
        // las coordenadas vienen en el detalle), así que Maps busca por ese nombre, igual que el Inicio del técnico.
        .contextMenu {
            if let ruta = InicioTecnicoV2Rules.urlComoLlegar(lugar) {
                Button {
                    openURL(ruta)
                } label: {
                    Label("Cómo llegar", systemImage: "map")
                }
            }
        }
    }

    private var contenido: some View {
        HStack(alignment: .top, spacing: 12) {
            Text("\(index + 1)")
                .font(NxType.titleSmall)
                .foregroundStyle(first ? Color.white : NxColors.brandText)
                .frame(width: 28, height: 28)
                .background(first ? NxColors.brand : NxColors.brandSoft, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(a.titulo ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if !clienteYFolio.isEmpty {
                    Text(clienteYFolio)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
                lineaCuando
                    .font(NxType.bodySmall)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !mostrarOrden {
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .frame(width: 20, height: 28)
                    .accessibilityHidden(true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    /// Tercera línea: «Inicia hoy 09:04 · Plan 2 h · real 37 min · Urgente» (la última palabra, de color, solo si hay alerta).
    private var lineaCuando: Text {
        let excedida = a.excedida == true && (tiempo ?? "").hasPrefix("Plan")
        var texto = Text(cuandoYTiempo).foregroundStyle(excedida ? NxColors.dangerText : NxColors.muted)
        if let alerta {
            texto = texto
                + Text(" · ").foregroundStyle(NxColors.muted)
                + Text(alerta.texto).fontWeight(.semibold).foregroundStyle(alerta.color)
        }
        return texto
    }

    /// La acción de la pantalla, llena, solo en la #1.
    private var boton: some View {
        NxPrimaryButton(accion.label, loading: iniciando, enabled: !iniciando, action: alPulsar)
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

    /// «Subir» no se ofrece en la primera ni «Bajar» en la última: un botón apagado a 1,8:1 no
    /// le sirve a nadie. Cada uno es legible y de 44 pt.
    private var hayMovimientos: Bool { index > 0 || index < total - 1 }

    /// Un menú «···» (el nativo) con lo que aplica: Hacerla primera · Subir · Bajar. Antes era una fila entera «Ordenar» con
    /// su raya debajo de cada tarjeta.
    private var reordenar: some View {
        Menu {
            if index > 1 {
                Button { onMove(index, 0) } label: { Label("Hacerla primera", systemImage: "arrow.up.to.line") }
            }
            if index > 0 {
                Button { onMove(index, index - 1) } label: { Label("Subir", systemImage: "arrow.up") }
            }
            if index < total - 1 {
                Button { onMove(index, index + 1) } label: { Label("Bajar", systemImage: "arrow.down") }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        // El icono queda alineado con el margen de la tarjeta (el área táctil sobresale 8 pt).
        .padding(.top, -8)
        .padding(.trailing, -8)
        .accessibilityLabel("Cambiar el orden de esta actividad")
        .accessibilityIdentifier("actividad-ordenar")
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

    /// «Clínica Santa Elena · AN-0156» (folio secundario, después del cliente).
    private var clienteYFolio: String {
        [
            ActividadesTexto.limpio(s.cliente) ?? ActividadesTexto.limpio(s.proyecto),
            ActividadesTexto.limpio(s.anNumber),
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    private var enviada: String {
        let cadena = pasadas.map { CoreFormat.shortName($0.nombre) }.joined(separator: " → ")
        let cuando = ActividadesTexto.cuandoMx(pasadas.first?.at)
        return cuando.isEmpty ? "Enviada a \(cadena)" : "Enviada a \(cadena) · \(cuando)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(s.titulo ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if !clienteYFolio.isEmpty {
                    Text(clienteYFolio)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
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
                    text: "Reprogramada por \(por.isEmpty ? "alguien" : por) · \(ActividadesTexto.cuandoMx(r.at))"
                )
            }
            ReprogramarDespachoInline(activityId: s.id, fechaActual: s.fechaInicio, onDone: onReprogramado)
            // «Ver registro» con forma de botón (contorno), no como texto suelto.
            NxSecondaryButton("Ver registro", fullWidth: true, action: onOpenHistory)
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
    }
}

// MARK: - Reordenar (PATCH me/activities/order)

/// Android `ReorderDialog`: motivo obligatorio de al menos 10 caracteres. Hoja única (`NxSheet`):
/// «Cancelar» a la izquierda y «Guardar» a la derecha, y si está apagada dice por qué.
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
        NxSheet(
            title: "Cambiar el orden",
            actionLabel: "Guardar",
            actionEnabled: puedeGuardar,
            actionLoading: saving,
            disabledReason: "Escribe al menos \(Self.minimo) caracteres: por qué la harás en ese lugar.",
            size: .corta,
            dismissDisabled: saving,
            onCancel: { dismiss() },
            onAction: { Task { await save() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Text("«\(move.item.titulo ?? "")» pasa del lugar \(move.from + 1) al \(move.to + 1)")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup(
                    header: "¿Por qué la harás en ese lugar?",
                    footer: "Mínimo \(Self.minimo) caracteres · queda guardado junto a la actividad."
                ) {
                    TextField(
                        "Ej. El cliente la necesita antes de las 12; la otra puede esperar a la tarde.",
                        text: Binding(get: { reason }, set: { reason = String($0.prefix(500)) }),
                        axis: .vertical
                    )
                    .lineLimit(3...6)
                    .font(NxType.bodyMedium)
                    .padding(NxSpacing.screenH)
                    .disabled(saving)
                }
                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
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
