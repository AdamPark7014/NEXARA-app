import SwiftUI

private struct PendingMove: Identifiable {
    let id = UUID()
    let item: MyActivityItem
    let from: Int
    let to: Int
}

/// Mis actividades (GET me/activities), Android `MisActividadesContent`, en lenguaje de lista (maqueta v4, 24-12-2026): una
/// fila de chips, buscador con el mapa del día, la actividad de «Ahora» con UNA acción llena y, debajo, renglones: «Siguen hoy»,
/// «Próximas», «En seguimiento» y «Hechas hoy». Reordenar con motivo (encargados), autoasignarse, pedir a un compañero y
/// «Anteriores» siguen aquí.
struct MisActividadesView: View {
    /// «Mi equipo» y «Traslados», para quien tiene gente a su cargo: van al final de la misma fila de chips.
    var chipsDeEquipo: [PastillaDeConsulta] = []
    /// Abre el detalle en la pestaña indicada (nil = Detalle).
    let onOpenActivity: (Int, String?) -> Void
    /// «Repartir» lleva al día de uno mismo, donde está el panel de despacho.
    let onOpenPerson: (Int) -> Void
    /// «Anteriores»: lo cerrado en los últimos 30 días (tanda 2 de «funciones que faltan», 20-12-2026).
    var onOpenAnteriores: () -> Void = {}
    /// «Ruta del día»: el mapa con mis actividades abiertas que tienen lugar.
    var onOpenRuta: () -> Void = {}
    /// Avisa si no hay ninguna actividad (ni hecha hoy ni en seguimiento).
    var onVacia: (Bool) -> Void = { _ in }

    @ObservedObject private var session = SessionStore.shared
    @Environment(\.nxAnchoDePaneles) private var anchoDePaneles
    @State private var data: MyActivitiesResponse?
    @State private var loading = true
    @State private var error: String?
    @State private var pendingMove: PendingMove?
    @State private var highlightId: Int?
    @State private var showDone = false
    /// Sube al jalar para refrescar: las solicitudes entre compañeros también se vuelven a leer.
    @State private var vueltas = 0
    @State private var showSelfAssign = false
    /// Cifra tocada de la tira («Por atender», «Hechas hoy», «En seguimiento»): deja solo esa lista.
    @State private var seleccion: String?
    /// Lo escrito en el buscador (título, cliente, proyecto o folio).
    @State private var busqueda = ""
    // Regla del 18-09: lo que te asignan no se acepta ni se rechaza, únicamente se inicia.
    @State private var iniciandoId: Int?
    @State private var iniciarError: String?
    @State private var iniciarErrorId: Int?
    /// La hoja de Filtros (estado, prioridad, tipo, cliente y fecha) y lo que lleva puesto.
    @State private var mostrarFiltros = false
    @State private var filtros = ActividadesPremiumReglas.Filtros()
    /// Cuándo llegó la lista: base del cronómetro de la protagonista.
    @State private var cargadoEn = NxClock.now
    /// Dónde es la protagonista (el detalle trae las coordenadas; la lista no).
    @StateObject private var destinos = ActividadesDestinosModelo()

    private var open: [MyActivityItem] { data?.open ?? [] }
    private var done: [MyActivityItem] { data?.doneToday ?? [] }
    private var seguimiento: [MyActivityItem] { data?.seguimiento ?? [] }
    private var canReorder: Bool { data?.canReorder == true && open.count > 1 }
    private var canSelfAssign: Bool { data?.canSelfAssign == true }
    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    private var firstName: String { ActividadesTexto.primerNombre(session.currentUser?.nombre) }
    private var hayAlgo: Bool { !open.isEmpty || !done.isEmpty || !seguimiento.isEmpty }

    private var estado: ActividadesPantalla {
        .de(cargando: loading && data == nil, error: error, hayDatos: hayAlgo)
    }

    private var proximas: Int { open.filter { ActividadesListaReglas.esProxima($0) }.count }

    private var chips: [ActividadesListaReglas.Chip] {
        ActividadesListaReglas.chips(
            hoy: open.count - proximas,
            proximas: proximas,
            hechas: done.count,
            seguimiento: seguimiento.count
        )
    }

    /// El chip elegido, mientras siga en la fila; nil = «Hoy», que enseña todo.
    private var seleccionVigente: String? {
        ActividadesFiltro.seleccionVigente(seleccion, claves: chips.compactMap { $0.clave })
    }
    private var partes: ActividadesFiltro.Partes { ActividadesFiltro.partes(seleccion: seleccionVigente) }
    private var buscando: Bool { !ActividadesFiltro.palabras(busqueda).isEmpty }
    /// Hay criterios puestos en la hoja de Filtros.
    private var filtrando: Bool { filtros.hayFiltros }
    /// La cola con su lugar REAL (#3 sigue siendo #3 aunque la búsqueda o los filtros escondan la #1 y la #2).
    private var colaVisible: [(offset: Int, element: MyActivityItem)] {
        Array(open.enumerated()).filter {
            ActividadesFiltro.coincide($0.element, busqueda)
                && (seleccionVigente != ActividadesListaReglas.chipProximas || ActividadesListaReglas.esProxima($0.element))
                && ActividadesPremiumReglas.coincide($0.element, de: .cola, filtros: filtros)
        }
    }
    private var seguimientoVisible: [MyActivityItem] {
        ActividadesPremiumReglas.filtrar(ActividadesFiltro.buscar(seguimiento, busqueda), de: .seguimiento, filtros: filtros)
    }
    private var hechasVisibles: [MyActivityItem] {
        ActividadesPremiumReglas.filtrar(ActividadesFiltro.buscar(done, busqueda), de: .hechas, filtros: filtros)
    }
    /// La protagonista: la «de ahora» de Inicio, mientras la cola se vea y ella siga a la vista con la búsqueda y los filtros.
    /// En el iPad acostado no hay: su detalle está abierto al lado y habría dos «Iniciar actividad» a la vez.
    private var protagonista: MyActivityItem? {
        guard partes.cola, anchoDePaneles == nil else { return nil }
        return ActividadesPremiumReglas.protagonista(cola: open, visibles: colaVisible.map { $0.element })
    }
    /// Las demás de la cola, con su lugar real.
    private var filasEnCola: [(offset: Int, element: MyActivityItem)] {
        colaVisible.filter { $0.element.id != protagonista?.id }
    }
    /// Sin búsqueda, cifra ni filtros: se ve todo (el acceso a «Anteriores» y el pliegue de «Hechas hoy» dependen de esto).
    private var viendoTodo: Bool { seleccionVigente == nil && !buscando && !filtrando }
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
                FilaDePastillasDeConsulta(pastillas: pastillas, alBorde: true)
                if estado == .contenido {
                    ActividadesBuscador(
                        texto: $busqueda,
                        conFiltros: filtrando || ActividadesFiltro.muestraBuscador(
                            total: open.count + seguimiento.count + done.count,
                            consulta: busqueda
                        ),
                        filtrosPuestos: filtros.cantidad,
                        onFiltros: { mostrarFiltros = true },
                        onRuta: onOpenRuta
                    )
                }
                // Cola vacía pero hay hechas hoy o seguimiento: la pantalla no está
                // «vacía», así que el botón del estado vacío no sale. Este sí.
                if ActividadesUx.autoasignarProminente(canSelfAssign, porHacer: open.count) && estado == .contenido {
                    NxPrimaryButton("Asignarme una actividad") { showSelfAssign = true }
                }
                cuerpo
                // Con una cifra o una búsqueda puestas, la pantalla ya está filtrando: el acceso espera a que se suelten.
                if (estado == .contenido || estado == .vacio) && viendoTodo {
                    // Lo de vez en cuando, al final y en una sola lista: autoasignarse, pedirle algo a un compañero y lo ya cerrado.
                    SolicitudesCompanerosBloque(
                        refreshToken: vueltas,
                        onOpenActivity: { id in onOpenActivity(id, nil) },
                        onCambio: { Task { await load() } },
                        antes: { filaAsignarme },
                        despues: { filaAnteriores }
                    )
                }
                Color.clear.frame(height: NxSpacing.sectionGap)
            }
            .padding(.horizontal, NxSpacing.screenH)
        }
        .nxAbrirPrimero(ActividadesPremiumReglas.protagonista(cola: open, visibles: open)?.id ?? open.first?.id ?? seguimiento.first?.id ?? done.first?.id) { onOpenActivity($0, nil) }
        .onChange(of: data != nil && !hayAlgo, initial: true) { _, vacia in onVacia(vacia) }
        .nxRecargable {
            vueltas += 1
            await load()
        }
        .task { await load() }
        // Dónde es la protagonista: una sola consulta del detalle (con caché y reintento acotado); sin lugar, va sin mapa.
        .task(id: protagonista?.id) {
            if let id = protagonista?.id { await destinos.cargar(ids: [id]) }
        }
        .sheet(isPresented: $mostrarFiltros) {
            ActividadesFiltrosHoja(
                filtros: $filtros,
                tipos: ActividadesPremiumReglas.tipos(en: open + seguimiento + done),
                contar: { f in
                    ActividadesPremiumReglas.contar(cola: open, seguimiento: seguimiento, hechas: done, filtros: f)
                }
            )
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
        }
        .sheet(item: $pendingMove) { move in
            ReorderReasonSheet(move: move, openIds: open.map(\.id)) { next, movedId in
                if let next {
                    data = next
                    cargadoEn = NxClock.now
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

    // MARK: Chips

    private var pastillas: [PastillaDeConsulta] {
        chips.map { chip in
            PastillaDeConsulta(
                etiqueta: chip.etiqueta,
                conteo: chip.conteo,
                seleccionada: seleccionVigente == chip.clave,
                onClick: {
                    NxHaptics.tick()
                    withAnimation(.snappy) { seleccion = chip.clave }
                }
            )
        } + chipsDeEquipo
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
                actionLabel: canSelfAssign ? "Asignarme una actividad" : nil,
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
                    NxSeccionMaqueta("En seguimiento") {
                        VStack(spacing: NxSpacing.listGap) {
                            ForEach(seguimientoVisible) { s in
                                SeguimientoCard(
                                    s: s,
                                    onOpenHistory: { onOpenActivity(s.id, "historial") },
                                    onReprogramado: { Task { await load() } }
                                )
                            }
                        }
                    }
                    .padding(.top, NxSpacing.xs)
                }
                if partes.hechas && !hechasVisibles.isEmpty {
                    NxSeccionMaqueta("Hechas hoy") {
                        // Con el chip «Hechas» o una búsqueda se ven todas.
                        ActividadesListaCorta(hechasVisibles, visibles: viendoTodo ? 3 : hechasVisibles.count) { a in
                            hecha(a)
                        }
                    }
                    .padding(.top, NxSpacing.xs)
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
        } else if filtrando {
            NxEmptyState(
                title: ActividadesPremiumReglas.vacioDeFiltros.titulo,
                subtitle: ActividadesPremiumReglas.vacioDeFiltros.detalle,
                systemImage: "line.3.horizontal.decrease.circle",
                actionLabel: "Quitar filtros",
                onAction: { filtros = ActividadesPremiumReglas.Filtros() }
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

    @ViewBuilder
    private var filaAsignarme: some View {
        if ActividadesUx.muestraAutoasignar(canSelfAssign), !open.isEmpty {
            Button {
                NxHaptics.tick()
                showSelfAssign = true
            } label: {
                NxFilaMaqueta(.dibujo("actividades"), titulo: "Asignarme una actividad", subtitulo: "Eliges qué y cuándo")
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("actividades-asignarme")
            NxAgrupadaDivisor()
        }
    }

    @ViewBuilder
    private var filaAnteriores: some View {
        NxAgrupadaDivisor()
        Button {
            NxHaptics.tick()
            onOpenAnteriores()
        } label: {
            NxFilaMaqueta(.dibujo("asistencia"), titulo: "Anteriores", subtitulo: ActividadesAnteriores.textoAcceso)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("actividades-anteriores")
    }

    private var accionVacia: (() -> Void)? {
        guard canSelfAssign else { return nil }
        return { showSelfAssign = true }
    }

    /// La protagonista arriba y, debajo, «Siguen hoy» y «Próximas» en renglones, en el orden de la cola.
    @ViewBuilder
    private var cola: some View {
        if let p = protagonista, let lugarEnCola = open.firstIndex(where: { $0.id == p.id }) {
            ActividadesProtagonista(
                item: p,
                posicion: lugarEnCola + 1,
                total: open.count,
                cargado: cargadoEn,
                destino: destinos.destinos[p.id],
                // Con una búsqueda o filtros la cola no es la completa: mover «una posición» sería mover contra lo escondido.
                puedeReordenar: canReorder && !buscando && !filtrando,
                iniciando: iniciandoId == p.id,
                iniciarError: iniciarErrorId == p.id ? iniciarError : nil,
                onAbrir: { tab in onOpenActivity(p.id, tab) },
                onIniciar: { tab in Task { await iniciar(p, tab: tab) } },
                onRepartir: { if let myId { onOpenPerson(myId) } },
                onMove: { from, to in pedirMover(p, from: from, to: to) },
                onPausado: { Task { await load() } }
            )
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .strokeBorder(highlightId == p.id ? NxColors.brand : Color.clear, lineWidth: 1.5)
                    .allowsHitTesting(false)
            )
        }
        let deHoy = filasEnCola.filter { !ActividadesListaReglas.esProxima($0.element) }
        let siguientes = filasEnCola.filter { ActividadesListaReglas.esProxima($0.element) }
        if !deHoy.isEmpty { renglones(protagonista == nil ? "Hoy" : "Siguen hoy", deHoy) }
        if !siguientes.isEmpty { renglones("Próximas", siguientes) }
    }

    private func renglones(_ titulo: String, _ filas: [(offset: Int, element: MyActivityItem)]) -> some View {
        NxSeccionMaqueta(titulo) {
            NxAgrupada(vidrio: true) {
                ForEach(filas, id: \.element.id) { index, a in
                    if a.id != filas.first?.element.id { NxAgrupadaDivisor() }
                    ColaFila(
                        a: a,
                        index: index,
                        total: open.count,
                        highlighted: highlightId == a.id,
                        canReorder: canReorder && !buscando && !filtrando,
                        // La acción llena siempre fue de la #1: si otra va corriendo (la protagonista), la #1 la conserva aquí.
                        // Con el detalle al lado, la acción vive allá.
                        conAccion: anchoDePaneles == nil && ActividadesPremiumReglas.muestraAccionEnFila(
                            index: index,
                            id: a.id,
                            protagonistaId: protagonista?.id
                        ),
                        iniciando: iniciandoId == a.id,
                        iniciarError: iniciarErrorId == a.id ? iniciarError : nil,
                        onOpen: { tab in onOpenActivity(a.id, tab) },
                        onIniciar: { tab in Task { await iniciar(a, tab: tab) } },
                        onRepartir: { if let myId { onOpenPerson(myId) } },
                        onMove: { from, to in pedirMover(a, from: from, to: to) }
                    )
                }
            }
        }
        .padding(.top, NxSpacing.xs)
    }

    private func pedirMover(_ a: MyActivityItem, from: Int, to: Int) {
        if open.indices.contains(to) && to != from {
            pendingMove = PendingMove(item: a, from: from, to: to)
        }
    }

    private func hecha(_ a: MyActivityItem) -> some View {
        Button { onOpenActivity(a.id, nil) } label: {
            NxFilaMaqueta(
                .dibujo("aprobaciones"),
                titulo: a.displayTitle,
                subtitulo: ActividadesPremiumReglas.clienteYFolio(a)
            ) {
                // El estado con el vocabulario único si no hay hora de cierre.
                Text(a.fechaFinalizacion != nil
                     ? ActividadesTexto.hora(a.fechaFinalizacion)
                     : CoreStatusUI.estatus(a.estatus).label)
                    .font(NxV2Type.secundarioFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.brandText)
                    .fixedSize()
            }
        }
        .buttonStyle(NxPressableStyle())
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
            EvidenciaApertura.pedirCamara(a.id)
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
            cargadoEn = NxClock.now
            error = nil
        } catch {
            if !Task.isCancelled {
                self.error = error.toUserMessage(fallback: "No se pudieron cargar tus actividades")
            }
        }
        loading = false
    }
}

// MARK: - Una fila de la cola

/// Renglón de la cola (maqueta v4): dibujo de su vertiente, título y «10:30 · IPADE Santa Fe», con una palabra de color por
/// delante SOLO si algo pide atención. A la derecha, el chevron, el menú «···» del orden (encargados) o, en la #1 cuando otra va
/// corriendo, su botón chico. Tocar el renglón abre el detalle.
private struct ColaFila: View {
    let a: MyActivityItem
    /// Su lugar REAL en la cola (0 = la primera), aunque la búsqueda o los filtros escondan a las de antes.
    let index: Int
    let total: Int
    let highlighted: Bool
    let canReorder: Bool
    /// Pinta el botón de la actividad (solo la #1 cuando no es la protagonista).
    let conAccion: Bool
    let iniciando: Bool
    let iniciarError: String?
    let onOpen: (String?) -> Void
    let onIniciar: (String?) -> Void
    let onRepartir: () -> Void
    let onMove: (Int, Int) -> Void

    @Environment(\.openURL) private var openURL

    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(a) }
    private var mostrarOrden: Bool { canReorder && ActividadesPremiumReglas.hayMovimientos(index: index, total: total) }
    private var boton: String? { conAccion ? ActividadesListaReglas.botonDeFila(accion.kind) : nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                Button { onOpen(nil) } label: { contenido }
                    .buttonStyle(NxPressableStyle())
                    .nxRenglonAbierto(a.id)
                    .accessibilityElement(children: .combine)
                    .accessibilityHint("Abre el detalle de la actividad")
                    .accessibilityIdentifier("actividad-detalle")
                if let boton {
                    NxBotonDeFila(titulo: boton, habilitado: !iniciando, accion: alPulsar)
                        .padding(.trailing, mostrarOrden ? 0 : 14)
                }
                if mostrarOrden {
                    ActividadesOrdenMenu(index: index, total: total, onMove: onMove)
                }
            }
            if let iniciarError {
                Text(iniciarError).nxSeVe(iniciarError)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 14)
                    .padding(.bottom, 10)
            }
        }
        .background(highlighted ? NxColors.brandSoft : Color.clear)
        // Quien no ve el menú «···» (VoiceOver) igual puede repartir una que le toca repartir.
        .accessibilityAction(named: Text("Repartir")) {
            if accion.kind == .repartir { onRepartir() }
        }
        // «Cómo llegar» con una pulsación larga: la lista solo trae el nombre del cliente o del proyecto (la dirección y
        // las coordenadas vienen en el detalle), así que Maps busca por ese nombre, igual que el Inicio del técnico.
        .contextMenu {
            if let ruta = InicioTecnicoV2Rules.urlComoLlegar(ActividadesPremiumReglas.lugar(a)) {
                Button {
                    openURL(ruta)
                } label: {
                    Label("Cómo llegar", systemImage: "map")
                }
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

    private var contenido: some View {
        HStack(spacing: 12) {
            NxIconoTintado(clave: ActividadesPremiumReglas.dibujo(a))
            VStack(alignment: .leading, spacing: 1) {
                Text(a.displayTitle)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                detalle
                    .font(NxV2Type.secundario)
                    .monospacedDigit()
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !mostrarOrden && boton == nil { NxChevronMaqueta() }
        }
        .padding(.leading, 14)
        .padding(.trailing, mostrarOrden || boton != nil ? 8 : 14)
        .padding(.vertical, 10)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }

    private var detalle: Text {
        let base = Text(ActividadesListaReglas.detalle(a)).foregroundStyle(NxColors.muted)
        guard let alerta = ActividadesPremiumReglas.alerta(a) else { return base }
        let palabra = Text(alerta.texto).fontWeight(.semibold).foregroundStyle(alerta.gravedad.color)
        return palabra + Text(" · ").foregroundStyle(NxColors.muted) + base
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
                    Text(error).nxSeVe(error)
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
