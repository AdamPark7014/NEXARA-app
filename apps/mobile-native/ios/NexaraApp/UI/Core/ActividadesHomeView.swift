import SwiftUI

/// Última vista elegida en Actividades (misma clave que la web).
let coreActividadesVistaKey = "nx-actividades-vista"

/// A dónde lleva un toque dentro de Actividades. Se empuja en la misma pila y
/// quien empuja le pone la barra teal (`nxBrandNavBar`).
enum ActividadesRuta: Hashable {
    case actividad(id: Int, tab: String?)
    case persona(id: Int, nombre: String)
    case formatos
    /// Los traslados de hoy del equipo (maqueta «Traslados en vivo», 16-12-2026).
    case traslados
    /// Lo que ya cerré en los últimos 30 días (tanda 2 de «funciones que faltan», 20-12-2026).
    case anteriores
    /// El mapa del día con mis actividades abiertas que tienen lugar (Actividades «Obra», 21-12-2026).
    case rutaDelDia
    /// «Qué hace cada quien»: quién tiene el reloj corriendo ahora (web `/erp/actividades/ahora`).
    case enCurso

    /// Su renglón en la lista del iPad. Las personas llevan su id en negativo para no chocar con el de una actividad.
    var idEnLista: Int? {
        switch self {
        case .actividad(let id, _): return id
        case .persona(let id, _): return -id
        default: return nil
        }
    }

    @MainActor @ViewBuilder
    func destino(myId: Int?) -> some View {
        switch self {
        case .actividad(let id, let tab):
            ActivityCoreDetailView(activityId: id, initialTab: tab)
                .nxBrandNavBar()
        case .persona(let id, let nombre):
            TeamMemberDetailView(userId: id, nombre: nombre, isSelf: id == myId)
                .nxBrandNavBar()
        case .formatos:
            FormatosView()
                .nxBrandNavBar(title: "Asignar actividad")
        case .traslados:
            TrasladosEquipoDestino()
                .nxBrandNavBar(title: "Traslados de hoy")
        case .anteriores:
            AnterioresActividadesView(myId: myId)
                .nxBrandNavBar(title: "Anteriores")
        case .rutaDelDia:
            ActividadesRutaDelDiaView()
                .nxBrandNavBar(title: ActividadesPremiumReglas.tituloRuta)
        case .enCurso:
            QueHaceCadaQuienEnRuta()
                .nxBrandNavBar(title: "Qué hace cada quien")
        }
    }
}

/// «Actividades» (Android `ActividadesScreen`):
/// - CEO: la pizarra del equipo y los traslados (asigna, no ejecuta).
/// - Con gente a su cargo: chips «Mías» / «Mi equipo» / «Semana» / «Mes» / «Traslados» (se recuerda la última).
/// - Los demás: su lista directo, sin esperar a la pizarra.
/// Arriba, los cumpleaños y aniversarios del día.
struct ActividadesHomeView: View {
    static let vistaMias = "mias"
    static let vistaEquipo = "equipo"
    static let vistaTraslados = "traslados"

    @ObservedObject private var session = SessionStore.shared
    @AppStorage(coreActividadesVistaKey) private var vista: String = ActividadesHomeView.vistaMias
    @State private var board: TeamBoardResponse?
    @State private var boardError: String?
    @State private var boardLoading = true
    /// Contrato C: Hoy · Semana · Mes para la pizarra y para «Asignadas por mí».
    @State private var rango: ActividadesRango = .hoy
    @State private var asignadasPorMi: [BoardAsignadaPorMi] = []
    /// «En espera de revisión»: no depende del rango, es todo lo enviado sin aprobar ni devolver.
    @State private var porRevisar: [RevisionPendiente] = []
    /// De qué rango son `asignadasPorMi`: las de «Hoy» no se quedan puestas en «Mes».
    @State private var rangoLeido: ActividadesRango = .hoy
    @State private var ruta: ActividadesRuta?

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    /// En demo la persona ve «Mis actividades» y «Mi equipo», salvo con el Inicio de dirección.
    /// Dirección, o una externa con equipo (Tere supervisa a todos «tipo Christian», Adam 18-12; web
    /// `pestanasDePizarra`): solo el tablero, sin «Mis actividades» ni auto-asignarse.
    private var isCeo: Bool {
        if DemoMode.isActive { return DemoMode.inicioDireccion }
        guard let u = session.currentUser else { return false }
        if CoreOrg.esDireccion(email: u.email, roleKey: u.roleKey) { return true }
        return CoreOrg.esExterna(email: u.email, roleKey: u.roleKey) && (board?.users ?? []).contains { $0.id != myId }
    }

    /// Uno mismo primero.
    private var users: [TeamBoardUser] {
        let list = board?.users ?? []
        guard let myId else { return list }
        return list.filter { $0.id == myId } + list.filter { $0.id != myId }
    }

    private var equipoElegido: Bool { vista == Self.vistaEquipo }
    private var conPestanas: Bool { !isCeo && users.contains { $0.id != myId } }
    private var cargandoEquipo: Bool { !isCeo && board == nil && boardError == nil }
    /// Operativo › Traslados (10.8): solo quien ve la pizarra de su equipo.
    private var viendoTraslados: Bool { vista == Self.vistaTraslados && (isCeo || conPestanas) }
    private var viendoEquipo: Bool { (isCeo && !viendoTraslados) || (conPestanas && equipoElegido) }
    private var verMias: Bool { !isCeo && !viendoTraslados && (!conPestanas || !equipoElegido) }
    private var asigna: Bool { FormatosRules.visible(session.currentUser) }

    /// Cuánta gente tiene a su cargo (sin contarse).
    private var delEquipo: Int { users.filter { $0.id != myId }.count }

    /// UNA sola fila de chips (maqueta v4): en lo mío van mis listas y, al final, el equipo; en el equipo, «Mías» y el periodo.
    private var chipsDeEquipo: [PastillaDeConsulta] {
        [
            PastillaDeConsulta(etiqueta: "Mi equipo", conteo: delEquipo, seleccionada: false, onClick: { abrirEquipo(.hoy) }),
            PastillaDeConsulta(etiqueta: "Traslados", seleccionada: false, onClick: { vista = Self.vistaTraslados }),
        ]
    }

    private var chipsDelTablero: [PastillaDeConsulta] {
        var out: [PastillaDeConsulta] = []
        if !isCeo {
            out.append(PastillaDeConsulta(etiqueta: "Mías", seleccionada: false, onClick: { vista = Self.vistaMias }))
        }
        let enEquipo = !viendoTraslados
        out.append(PastillaDeConsulta(
            etiqueta: "Mi equipo",
            conteo: delEquipo > 0 ? delEquipo : nil,
            seleccionada: enEquipo && rango == .hoy,
            onClick: { abrirEquipo(.hoy) }
        ))
        for r in [ActividadesRango.semana, .mes] {
            out.append(PastillaDeConsulta(etiqueta: r.etiqueta, seleccionada: enEquipo && rango == r, onClick: { abrirEquipo(r) }))
        }
        out.append(PastillaDeConsulta(etiqueta: "Traslados", seleccionada: viendoTraslados, onClick: { vista = Self.vistaTraslados }))
        return out
    }

    private func abrirEquipo(_ nuevo: ActividadesRango) {
        rango = nuevo
        vista = Self.vistaEquipo
    }

    var body: some View {
        VStack(spacing: 0) {
            // Cumpleaños y aniversarios de hoy: una línea; sin nada que celebrar no ocupa lugar (igual que Android).
            CelebracionesBanner()
            contenido
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(NxFondoProfundo().ignoresSafeArea())
        // Maqueta v4: título y «Asignar» en tinta. La campana y la foto viven en Inicio.
        .nxRaizGrande("Actividades", conPerfil: false) {
            ActividadesAsignarBoton(
                asigna: asigna,
                onFormatos: { ruta = .formatos },
                onCreada: { Task { await cargarPizarra() } }
            )
        }
        .task(id: rango) { await cargarPizarra() }
        // Se deshizo una asignación desde el aviso de abajo: la pizarra se vuelve a leer.
        .onReceive(NotificationCenter.default.publisher(for: DeshacerCentro.deshecho)) { nota in
            if nota.object as? String == DeshacerCentro.tipoActividad { Task { await cargarPizarra() } }
        }
        // La pizarra se actualiza sola cada 30 s mientras se está viendo, en el rango elegido.
        .task(id: viendoEquipo ? rango.rawValue : "") {
            guard viendoEquipo else { return }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000)
                if Task.isCancelled { break }
                await refrescarPizarra()
            }
        }
        .nxDetalle(item: $ruta, id: { $0.idEnLista }, activo: !(verMias && miasVacias), vacio: "Elige una actividad", "Aquí ves su detalle sin perder la lista.") { destino in
            destino.destino(myId: myId)
        }
    }

    /// En iPad, sin ninguna actividad no hay qué elegir: la lista usa todo el ancho.
    @State private var miasVacias = false

    @ViewBuilder
    private var contenido: some View {
        if cargandoEquipo && equipoElegido {
            // Solo quien volvió a «Mi equipo» espera a la pizarra.
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    FilaDePastillasDeConsulta(pastillas: chipsDelTablero, alBorde: true)
                    NxSkeletonList(itemCount: 4, itemHeight: 64)
                }
                .padding(.horizontal, NxSpacing.screenH)
            }
        } else if viendoTraslados {
            VStack(spacing: 0) {
                FilaDePastillasDeConsulta(pastillas: chipsDelTablero)
                    .padding(.horizontal, NxSpacing.screenH)
                TrasladosEquipoDestino()
            }
        } else if verMias {
            MisActividadesView(
                chipsDeEquipo: conPestanas ? chipsDeEquipo : [],
                onOpenActivity: { id, tab in ruta = .actividad(id: id, tab: tab) },
                onOpenPerson: { id in ruta = .persona(id: id, nombre: nombre(de: id)) },
                onOpenAnteriores: { ruta = .anteriores },
                onOpenRuta: { ruta = .rutaDelDia },
                onVacia: { miasVacias = $0 }
            )
        } else {
            TeamBoardView(
                users: users,
                meId: myId,
                loading: boardLoading,
                error: boardError,
                rango: rango,
                chips: chipsDelTablero,
                asignadasPorMi: asignadasPorMi,
                porRevisar: porRevisar,
                onRefresh: { await cargarPizarra() },
                onOpenPerson: { user in ruta = .persona(id: user.id, nombre: user.nombre) },
                onOpenActivity: { id in ruta = .actividad(id: id, tab: nil) },
                // «Revisar» abre Evidencias, donde se aprueba o devuelve.
                onReview: { id in ruta = .actividad(id: id, tab: ActividadesUx.tabEvidencias) },
                onEnCurso: veEnCurso ? { ruta = .enCurso } : nil
            )
        }
    }

    /// Solo a quien la API le contesta (`actividades-panel/en-curso`): dirección, Luis y Tere.
    private var veEnCurso: Bool {
        guard !DemoMode.isActive, let u = session.currentUser else { return false }
        return QueHaceCadaQuienRules.ve(roleKey: u.roleKey, isSuperAdmin: u.isSuperAdmin)
    }

    private func nombre(de id: Int) -> String {
        users.first { $0.id == id }?.nombre ?? session.currentUser?.nombre ?? ""
    }

    @MainActor
    private func cargarPizarra() async {
        boardLoading = true
        let (desde, hasta) = ActividadesRango.fechas(rango)
        do {
            board = try await CoreRepository.shared.teamBoard(desde: desde, hasta: hasta)
            boardError = nil
        } catch {
            if Task.isCancelled { return }
            boardError = error.toUserMessage(fallback: "No se pudo cargar Actividades")
        }
        boardLoading = false
        // El endpoint puede no existir todavía: sin lista, la sección no aparece.
        // Si no se pudo leer se queda lo que ya se veía: desaparecer diría que ya no hay nada.
        let repartidas = await leerDeApoyo { try await CoreRepository.shared.boardAsignadasPorMi(desde: desde, hasta: hasta) }
        if repartidas != nil || rangoLeido != rango { asignadasPorMi = repartidas ?? [] }
        rangoLeido = rango
        if let pendientes = await leerDeApoyo({ try await CoreRepository.shared.revisionesPendientes() }) { porRevisar = pendientes }
    }

    /// Refresco silencioso: sin red se queda la última pizarra.
    @MainActor
    private func refrescarPizarra() async {
        let (desde, hasta) = ActividadesRango.fechas(rango)
        if let nuevo = try? await CoreRepository.shared.teamBoard(desde: desde, hasta: hasta) {
            board = nuevo
        }
    }
}

// MARK: - Pizarra del equipo

/// El tablero del equipo (maqueta v4, Android `TeamBoardContent`): una fila de chips, la tira de cifras que también filtra y,
/// con «Mi equipo», tres listas de renglones: «Necesitan algo», «Trabajando» y «Los demás». Con una cifra, una búsqueda u otro
/// periodo, una sola lista. Abajo, lo que espera revisión y lo que repartí.
struct TeamBoardView: View {
    let users: [TeamBoardUser]
    let meId: Int?
    let loading: Bool
    let error: String?
    let rango: ActividadesRango
    let chips: [PastillaDeConsulta]
    let asignadasPorMi: [BoardAsignadaPorMi]
    var porRevisar: [RevisionPendiente] = []
    let onRefresh: () async -> Void
    let onOpenPerson: (TeamBoardUser) -> Void
    let onOpenActivity: (Int) -> Void
    var onReview: (Int) -> Void = { _ in }
    /// Abre «Qué hace cada quien» (solo con «Hoy» y para quien la API le contesta).
    var onEnCurso: (() -> Void)? = nil

    /// «Esperan tu revisión» enseña las primeras; con «Ver las N», todas.
    @State private var todasPorRevisar = false
    /// Aro elegido en la barra; nil = todos.
    @State private var filtro: ActividadesAro?
    /// «Qué actividades ver» (reestructura 6.2 y 6.3).
    @State private var clase: ClaseDeActividad = .todas
    /// Lo escrito en el buscador de personas (nombre, puesto o correo).
    @State private var busqueda = ""

    private var estado: ActividadesPantalla {
        .de(cargando: loading, error: error, hayDatos: !users.isEmpty)
    }

    private var visibles: [TeamBoardUser] {
        ActividadesFiltro.buscar(ActividadesEquipo.filtrar(ActividadesEquipo.filtrar(users, filtro), clase: clase), busqueda)
    }

    private var buscando: Bool { !ActividadesFiltro.palabras(busqueda).isEmpty }

    /// Las tres listas solo hablan de hoy y de todos: con un filtro puesto se ve una.
    private var porGrupos: Bool { rango == .hoy && filtro == nil && clase == .todas && !buscando }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    FilaDePastillasDeConsulta(pastillas: chips, alBorde: true)
                    // Con la pizarra cargando, vacía o en error no se pinta.
                    if estado == .contenido {
                        ActividadesTiraDeCifras(
                            items: ActividadesEquipo.metricas(users),
                            seleccion: filtro?.clave,
                            pie: ActividadesEquipo.pieDeCifras(users),
                            onSelect: { clave in
                                let aro = ActividadesAro.allCases.first { $0.clave == clave }
                                withAnimation(.snappy) { filtro = filtro == aro ? nil : aro }
                            }
                        )
                    }
                }
                cuerpo
                enEsperaDeRevision
                asignadas
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        // El renglón de una persona se marca con su id en negativo.
        .nxAbrirPrimero(porGrupos ? primera.map { -$0.id } : nil) { _ in
            if let primera { onOpenPerson(primera) }
        }
        .nxRecargable { await onRefresh() }
    }

    @ViewBuilder
    private var cuerpo: some View {
        switch estado {
        case .cargando:
            NxSkeletonList(itemCount: 4, itemHeight: 96)
        case .error:
            NxErrorBlock(message: error) { Task { await onRefresh() } }
        case .vacio:
            NxEmptyState(
                title: "Nadie en tu equipo por ahora",
                subtitle: "Cuando alguien quede a tu cargo aparecerá aquí.",
                systemImage: "person.2",
                actionLabel: "Actualizar",
                onAction: { Task { await onRefresh() } }
            )
        case .contenido:
            if ActividadesFiltro.muestraBuscador(total: users.count, consulta: busqueda) {
                HStack(spacing: 8) {
                    NxSearchField(text: $busqueda, placeholder: "Buscar persona")
                    selectorDeClase
                }
            }
            if porGrupos {
                grupos
            } else {
                personas
            }
        }
    }

    private var primera: TeamBoardUser? {
        let g = ActividadesListaReglas.grupos(users)
        return g.necesitan.first ?? g.trabajando.first ?? g.porEmpezar.first ?? g.demas.first
    }

    @ViewBuilder
    private var grupos: some View {
        let g = ActividadesListaReglas.grupos(users)
        if !g.necesitan.isEmpty {
            NxSeccionMaqueta("Necesitan algo", identificador: "equipo-necesitan") { lista(g.necesitan) }
        }
        if !g.trabajando.isEmpty {
            NxSeccionMaqueta(
                "Trabajando",
                accion: onEnCurso == nil ? nil : "Ver tiempos",
                identificador: "equipo-en-curso",
                onAccion: onEnCurso
            ) { lista(g.trabajando) }
        }
        if !g.porEmpezar.isEmpty {
            NxSeccionMaqueta("Por empezar", identificador: "equipo-por-empezar") { lista(g.porEmpezar) }
        }
        if !g.demas.isEmpty {
            NxSeccionMaqueta("Los demás") { lista(g.demas) }
        }
    }

    private func lista(_ gente: [TeamBoardUser]) -> some View {
        ActividadesListaCorta(gente) { user in
            EquipoPersonaFila(user: user, meId: meId, onOpen: { onOpenPerson(user) }, onRefresh: onRefresh)
        }
    }

    /// Una sola lista: la de la cifra elegida, la búsqueda o el periodo.
    @ViewBuilder
    private var personas: some View {
        if visibles.isEmpty {
            if buscando {
                NxEmptyState(
                    title: "Sin resultados",
                    subtitle: "Nadie de tu equipo coincide con lo que escribiste.",
                    systemImage: "magnifyingglass",
                    actionLabel: "Borrar búsqueda",
                    onAction: { busqueda = "" }
                )
            } else {
                NxEmptyState(
                    title: clase == .todas ? "Nadie en «\(filtro?.etiqueta ?? "")»" : "Nadie con actividades «\(clase.etiqueta.lowercased())»",
                    subtitle: clase == .todas ? "Nadie de tu equipo está en ese estado ahora." : "Nadie de tu equipo tiene abierta una actividad de ese tipo.",
                    systemImage: "person.2",
                    actionLabel: "Ver a todos",
                    onAction: quitarFiltros
                )
            }
        } else {
            let filtrando = filtro != nil || clase != .todas
            NxSeccionMaqueta(
                filtro?.etiqueta ?? (clase == .todas ? "Personas" : clase.etiqueta),
                accion: filtrando ? "Ver a todos" : nil,
                onAccion: filtrando ? { quitarFiltros() } : nil
            ) {
                NxAgrupadaLista(visibles, vidrio: true) { user in
                    EquipoPersonaFila(user: user, meId: meId, onOpen: { onOpenPerson(user) }, onRefresh: onRefresh)
                }
            }
        }
    }

    private func quitarFiltros() {
        filtro = nil
        clase = .todas
    }

    /// «Qué actividades ver»: un menú con la cuenta de cada clase. Con una API vieja (sin `clase`) no sale.
    @ViewBuilder
    private var selectorDeClase: some View {
        let cuentas = ActividadesEquipo.cuentasPorClase(users)
        if !cuentas.isEmpty {
            Menu {
                Picker("Qué actividades ver", selection: $clase) {
                    ForEach(cuentas, id: \.clase) { fila in
                        Text(fila.clase == .todas ? "Todas · \(fila.cuantas)" : "\(fila.clase.etiqueta) · \(fila.cuantas)")
                            .tag(fila.clase)
                    }
                }
            } label: {
                Image(systemName: "slider.horizontal.3")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(clase == .todas ? NxColors.fg2 : NxColors.brandText)
                    .frame(width: 44, height: 44)
                    .background { NxVidrioFondo(forma: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)) }
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("Qué actividades ver: \(clase.etiqueta)")
        }
    }

    /// «En espera de revisión» (web, 28-10): lo que espera mi visto bueno.
    @ViewBuilder
    private var enEsperaDeRevision: some View {
        if !porRevisar.isEmpty {
            NxSeccionMaqueta("Esperan tu revisión") {
                NxAgrupada(vidrio: true) {
                    ForEach(Array(porRevisar.prefix(todasPorRevisar ? porRevisar.count : EnEsperaRevision.maximo).enumerated()), id: \.element.id) { i, r in
                        if i > 0 { NxAgrupadaDivisor() }
                        Button { onReview(r.activityId) } label: {
                            NxFilaMaqueta(
                                .dibujo("aprobaciones"),
                                titulo: ActividadesTexto.limpio(r.titulo) ?? EnEsperaRevision.titulo(r),
                                subtitulo: EnEsperaRevision.detalle(r)
                            ) {
                                Text("Revisar")
                                    .font(NxV2Type.secundarioFuerte)
                                    .foregroundStyle(NxColors.brandText)
                                    .padding(.horizontal, 12)
                                    .frame(height: 32)
                                    .background(NxColors.brandSoft, in: Capsule())
                                    .fixedSize()
                            }
                        }
                        .buttonStyle(NxPressableStyle())
                    }
                    if !todasPorRevisar, porRevisar.count > EnEsperaRevision.maximo {
                        NxAgrupadaDivisor()
                        NxTextButton("Ver las \(porRevisar.count)") { todasPorRevisar = true }
                            .padding(.horizontal, 4)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
        }
    }

    /// Contrato C: lo que yo asigné en el rango, con persona, estado y semáforo.
    @ViewBuilder
    private var asignadas: some View {
        if !asignadasPorMi.isEmpty {
            NxSeccionMaqueta("Las que repartiste") {
                ActividadesListaCorta(asignadasPorMi) { a in
                    Button { onOpenActivity(a.id) } label: { AsignadaPorMiRow(a: a) }
                        .buttonStyle(NxPressableStyle())
                        .nxRenglonAbierto(a.id)
                }
            }
        }
    }
}

/// Una actividad que yo repartí: a quién, cómo va y, en color, lo que pide atención.
private struct AsignadaPorMiRow: View {
    let a: BoardAsignadaPorMi

    /// La palabra que manda: rechazada, el semáforo si alerta, «Sin iniciar» o su estado.
    private var estado: (texto: String, color: Color) {
        if ActividadesSemaforo.fueRechazada(a.aceptacion) {
            return (ActividadesSemaforo.rechazadaTexto(a.motivoRechazo), NxColors.dangerText)
        }
        if let luz = ActividadesSemaforo.luz(a.semaforo, fechaMaxima: a.fechaMaxima), luz.pideAccion {
            return (luz.etiqueta, luz.tono.fg)
        }
        if ActividadesSemaforo.sinIniciar(aceptacion: a.aceptacion, inicioRealAt: a.inicioRealAt, estatus: a.estatus) {
            return (ActividadesSemaforo.chipSinIniciar, NxColors.warningText)
        }
        return (CoreStatusUI.estatus(a.estatus).label, NxColors.muted)
    }

    var body: some View {
        let quien = ActividadesTexto.limpio(a.quien?.nombre).map { CoreFormat.shortName($0) }
        NxFilaMaqueta(
            .dibujo("actividades"),
            titulo: ActividadesTexto.limpio(a.titulo) ?? "Actividad",
            subtitulo: [quien, estado.texto].compactMap { $0 }.joined(separator: " · "),
            colorSubtitulo: estado.color
        )
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Día de una persona (GET me/board/:userId + history)

/// Android `BoardPersonScreen`: cabecera con aro de estado, rango, KPI, tres
/// cifras del día, lo que trae en curso, el reloj de sus actividades, despachos
/// pendientes (uno mismo), historial y «Asignar actividad».
struct TeamMemberDetailView: View {
    let userId: Int
    let nombre: String
    var isSelf: Bool = false

    @ObservedObject private var session = SessionStore.shared
    @State private var member: TeamBoardUser?
    @State private var history: [TeamBoardHistoryItem] = []
    @State private var loading = true
    @State private var error: String?
    @State private var rango: ActividadesRango = .hoy
    @State private var expandedId: Int?
    @State private var avisoPausa: String?
    @State private var notice: String?
    @State private var ruta: ActividadesRuta?
    @State private var asignando = false

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }

    var body: some View {
        Group {
            if let member {
                contenido(member)
            } else if loading {
                ScrollView {
                    NxSkeletonList(itemCount: 4, itemHeight: 96)
                        .padding(NxSpacing.screenH)
                }
            } else {
                NxErrorState(message: error ?? "No se encontró a esta persona.") {
                    Task { await load() }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NxFondoProfundo().ignoresSafeArea())
        .navigationTitle(CoreFormat.shortName(member?.nombre ?? nombre))
        .navigationBarTitleDisplayMode(.inline)
        .task(id: rango) {
            await load()
            // Se actualiza sola cada 30 s mientras está a la vista.
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 30_000_000_000)
                if Task.isCancelled { break }
                await load()
            }
        }
        .navigationDestination(item: $ruta) { destino in
            destino.destino(myId: myId)
        }
        .navigationDestination(isPresented: $asignando) {
            CoreAssignActivityView(userId: userId) { message in
                notice = message
                Task { await load() }
            }
            .nxBrandNavBar()
        }
    }

    private func contenido(_ p: TeamBoardUser) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let error {
                    NxRefreshErrorBanner(
                        message: error,
                        onRetry: { Task { await load() } },
                        onDismiss: { self.error = nil }
                    )
                }
                if let notice {
                    NxIconText(systemName: "checkmark.circle.fill", text: notice, tint: NxColors.successText)
                        .font(NxFont.fijo(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.successText)
                }
                cabecera(p)
                ActRangoSelector(rango: $rango)
                kpis(p)
                cifras(p)
                enCurso(p)
                pausas(p)
                if isSelf {
                    DespachoPendingPanel(
                        managerEmail: session.currentUser?.email ?? p.email,
                        managerUserId: p.id,
                        pending: p.openActivities ?? [],
                        onDone: { Task { await load() } }
                    )
                }
                if !isSelf {
                    NxPrimaryButton("Asignar actividad") { asignando = true }
                }
                historial(p)
                Color.clear.frame(height: NxSpacing.sectionGap)
            }
            .padding(NxSpacing.screenH)
        }
        .nxRecargable { await load() }
        .onReceive(NotificationCenter.default.publisher(for: DeshacerCentro.deshecho)) { nota in
            if nota.object as? String == DeshacerCentro.tipoActividad { Task { await load() } }
        }
    }

    private func cabecera(_ p: TeamBoardUser) -> some View {
        NxPanelShell {
            HStack(alignment: .center, spacing: 16) {
                NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 80)
                VStack(alignment: .leading, spacing: 0) {
                    Text(p.nombre.isEmpty ? "—" : p.nombre)
                        .font(NxType.titleLarge)
                        .foregroundStyle(NxColors.fg)
                    Text(ActividadesTexto.limpio(p.puesto) ?? (p.email ?? ""))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    NxChip(
                        text: ActividadesTexto.estadoTexto(p),
                        color: ActividadesListaReglas.esperaRevision(p) || ActividadesListaReglas.porEmpezar(p)
                            ? NxColors.muted : ActividadesTexto.colorPizarra(p.status),
                        dot: true
                    )
                        .padding(.top, 8)
                    ActEstadoExtras(user: p)
                        .padding(.top, 6)
                    // «Escribir» abre su mensaje directo y «Llamar» el marcador (un solo toque desde su día). Cada uno se
                    // esconde solo; si no caben juntos en esta columna angosta, se apilan.
                    let puedeEscribir = !isSelf && ChatAtajos.puedeEscribir(a: p.id, miId: myId, tieneChat: ChatAtajos.sesionTieneChat(session.currentUser))
                    let puedeLlamar = !isSelf && ContactoRules.urlLlamar(p.telefono) != nil
                    if puedeEscribir || puedeLlamar {
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 8) {
                                if puedeEscribir { EscribirBoton(userId: p.id) }
                                if puedeLlamar { LlamarBoton(telefono: p.telefono) }
                            }
                            VStack(alignment: .leading, spacing: 8) {
                                if puedeEscribir { EscribirBoton(userId: p.id) }
                                if puedeLlamar { LlamarBoton(telefono: p.telefono) }
                            }
                        }
                        .padding(.top, 8)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    /// Contrato C: a tiempo, eficiencia, productividad y cerradas del rango.
    @ViewBuilder
    private func kpis(_ p: TeamBoardUser) -> some View {
        let tiles = ActividadesKpis.conDato(ActividadesKpis.tiles(p.kpis))
        if !tiles.isEmpty {
            LazyVGrid(
                columns: [GridItem(.flexible(), spacing: NxSpacing.listGap), GridItem(.flexible(), spacing: NxSpacing.listGap)],
                spacing: NxSpacing.listGap
            ) {
                ForEach(tiles, id: \.etiqueta) { tile in
                    ActKpiTile(tile: tile)
                }
            }
        }
    }

    private func cifras(_ p: TeamBoardUser) -> some View {
        HStack(alignment: .top, spacing: 8) {
            ActPersonStat(
                label: "Entrada hoy",
                value: p.clockInAt != nil ? ActividadesTexto.hora(p.clockInAt) : "Sin entrada",
                hint: p.clockInAt != nil ? "Entrada registrada" : "Sin registro"
            )
            if p.clockInAt != nil {
                ActPersonStat(
                    label: "En jornada",
                    value: ActividadesTexto.minutosPizarra(p.workedMinutes),
                    hint: "Desde la entrada"
                )
            }
            if p.clockInAt != nil || p.activityStartedAt != nil {
                ActPersonStat(
                    label: "En actividad",
                    value: ActividadesTexto.minutosPizarra(p.activityElapsedMinutes),
                    hint: p.activityStartedAt != nil ? "Desde \(ActividadesTexto.hora(p.activityStartedAt))" : (p.currentActivity != nil ? "Sin iniciar" : "Sin actividad")
                )
            }
        }
    }

    private func enCurso(_ p: TeamBoardUser) -> some View {
        NxPanelShell(spacing: 6) {
            NxSectionHeader(title: p.currentActivity != nil && p.activityStartedAt == nil ? "Siguiente, sin iniciar" : "Actividad en curso")
            if let act = p.currentActivity {
                if let folio = ActividadesTexto.limpio(act.anNumber) {
                    Text(folio)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                }
                Text(act.titulo ?? "")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                if ActividadesTexto.limpio(act.estatus) != nil {
                    NxStatusChip(text: CoreStatusUI.estatus(act.estatus).label, tone: ActividadesUx.tonoEstatus(act.estatus))
                }
                NxSecondaryButton("Abrir actividad", fullWidth: true) { ruta = .actividad(id: act.id, tab: nil) }
                    .padding(.top, 4)
            } else {
                Text("Sin actividad abierta en este momento.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }

    /// Su jefe (o el CEO) le pausa una actividad con el reloj corriendo, con motivo.
    @ViewBuilder
    private func pausas(_ p: TeamBoardUser) -> some View {
        let conReloj = (p.openActivities ?? []).filter { $0.enCurso == true || $0.enPausa == true }
        if !isSelf && p.puedePausar == true && (!conReloj.isEmpty || avisoPausa != nil) {
            NxPanelShell(spacing: 6) {
                if let avisoPausa {
                    Text(avisoPausa)
                        .font(NxFont.fijo(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.successText)
                }
                PausarDeEquipoSection(userId: p.id, nombre: p.nombre, actividades: conReloj) { mensaje in
                    avisoPausa = mensaje
                    Task { await load() }
                }
            }
        }
    }

    @ViewBuilder
    private func historial(_ p: TeamBoardUser) -> some View {
        NxSectionHeader(title: "Historial de actividades", subtitle: ActividadesRango.descripcion(rango))
            .padding(.top, 12)
        if history.isEmpty {
            NxEmptyState(
                title: "Sin historial todavía",
                subtitle: "Aquí aparecen las actividades que esta persona vaya cerrando.",
                systemImage: "clock.arrow.circlepath"
            )
        }
        ForEach(history) { h in
            ActHistorialCard(
                h: h,
                abierta: expandedId == h.id,
                onToggle: { expandedId = expandedId == h.id ? nil : h.id },
                onOpen: { ruta = .actividad(id: h.id, tab: nil) }
            )
        }
    }

    @MainActor
    private func load() async {
        loading = true
        defer { loading = false }
        let (desde, hasta) = ActividadesRango.fechas(rango)
        do {
            let memberTask = Task { try await CoreRepository.shared.teamBoardUser(userId: userId, desde: desde, hasta: hasta) }
            let historyTask = Task { try await CoreRepository.shared.teamBoardHistory(userId: userId, desde: desde, hasta: hasta) }
            member = try await memberTask.value
            // Si el historial falla en un refresco, se queda el que ya se veía.
            if let nuevo = try? await historyTask.value {
                history = nuevo
            }
            error = nil
        } catch {
            if Task.isCancelled { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar el perfil")
        }
    }
}

/// Bajo el estado: a qué hora terminó (libre) y las marcas de corrección y espera
/// (Android `BoardStatusExtras`).
private struct ActEstadoExtras: View {
    let user: TeamBoardUser

    private var fin: TeamBoardLastFinished? { user.status == "libre" ? user.lastFinished : nil }
    private var enCorreccion: Int { user.enCorreccion ?? 0 }
    private var enEspera: Int { user.enEsperaAprobacion ?? 0 }

    var body: some View {
        if fin != nil || enCorreccion > 0 || enEspera > 0 {
            VStack(alignment: .leading, spacing: 6) {
                if let fin {
                    Text(ActividadesTexto.terminoTexto(finishedAt: fin.finishedAt, lateMinutes: fin.lateMinutes))
                        .font(NxFont.fijo(size: 12, weight: .semibold))
                        .foregroundStyle((fin.lateMinutes ?? 0) > 0 ? NxColors.dangerText : NxColors.successText)
                        .lineLimit(2)
                }
                if enCorreccion > 0 || enEspera > 0 {
                    ActividadesFlow(horizontal: 4, vertical: 4) {
                        if enCorreccion > 0 {
                            NxChip(text: "Corrigiendo evidencia", color: NxColors.warningText, systemImage: "arrow.uturn.backward")
                        }
                        if enEspera > 0 {
                            NxChip(text: ActividadesTexto.enEsperaTexto(enEspera), color: NxColors.infoText)
                        }
                    }
                }
            }
        }
    }
}

/// Hoy · Semana · Mes de la pizarra de una persona; lo elegido va como `desde`/`hasta`.
/// Es el segmentado único de la app (`NxSegmented`) con la descripción del rango debajo.
private struct ActRangoSelector: View {
    @Binding var rango: ActividadesRango

    private var indice: Int { ActividadesRango.allCases.firstIndex(of: rango) ?? 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            NxSegmented(
                options: ActividadesRango.allCases.map(\.etiqueta),
                selectedIndex: indice,
                onSelect: { i in rango = ActividadesRango.allCases[i] }
            )
            Text(ActividadesRango.descripcion(rango))
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
        }
    }
}

/// Un número de la tira de KPI (a tiempo, eficiencia, productividad, cerradas). Solo la cifra
/// lleva color (de texto) y solo si dice algo; el borde de la tarjeta es el neutro.
private struct ActKpiTile: View {
    let tile: ActividadesKpis.Tile

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(tile.etiqueta)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
            Text(tile.valor)
                .font(NxFont.fijo(size: 22, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(tile.color)
                .lineLimit(1)
            Text(tile.pie)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .nxCardSurface()
    }
}

private struct ActPersonStat: View {
    let label: String
    let value: String
    let hint: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
            Text(value)
                .font(NxType.titleMedium)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(hint)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .nxCardSurface()
    }
}

/// Una actividad del historial: se toca para ver lo que capturó.
private struct ActHistorialCard: View {
    let h: TeamBoardHistoryItem
    let abierta: Bool
    let onToggle: () -> Void
    let onOpen: () -> Void

    private var titulo: String {
        [h.anNumber, h.titulo].compactMap { ActividadesTexto.limpio($0) }.joined(separator: " · ")
    }

    /// Estado con el vocabulario único («En curso», no «En Proceso»), avance, tipo y encargo.
    private var subtitulo: String {
        let partes: [String?] = [
            ActividadesTexto.limpio(h.estatus).map { CoreStatusUI.estatus($0).label },
            h.evidence?.progressPct.map { "avance \(NxFormat.percent(Int($0.rounded())))" },
            ActividadesTexto.limpio(h.coreKind).map { CoreStatusUI.kind($0, ticketTypeCustom: h.ticketTypeCustom) },
            ActividadesEquipo.cargaTexto(h.assignmentCharge),
        ]
        return partes.compactMap { $0 }.joined(separator: " · ")
    }

    private var planReal: String? {
        ActividadesSemaforo.planRealTexto(plan: h.minutosPlan?.value, real: h.minutosReales?.value)
    }

    private var luz: ActividadesSemaforo.Luz? { ActividadesSemaforo.luz(h.semaforo) }

    private var entradas: [(label: String, value: String)] {
        ActividadesTexto.formEntries(h.evidence?.serviceSheetData, coreKind: h.coreKind)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button(action: onToggle) {
                HStack(alignment: .center, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(titulo.isEmpty ? "Actividad #\(h.id)" : titulo)
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .multilineTextAlignment(.leading)
                        if !subtitulo.isEmpty {
                            Text(subtitulo)
                                .font(NxType.labelMedium)
                                .foregroundStyle(NxColors.muted)
                                .multilineTextAlignment(.leading)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: abierta ? "chevron.up" : "chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            if h.retirado == true || luz != nil || planReal != nil {
                ActividadesFlow(horizontal: 6, vertical: 6) {
                    // Contrato C: sigue en su historial aunque la hayan sacado de la actividad.
                    if h.retirado == true {
                        NxChip(text: "Retirado", color: NxColors.neutralText)
                    }
                    if let luz {
                        NxChip(text: luz.etiqueta, color: luz.color, dot: true)
                    }
                    if let planReal {
                        NxChip(text: planReal, color: ActividadesSemaforo.planRealColor(excedida: h.excedida))
                    }
                }
            }
            if abierta {
                if h.evidence != nil {
                    ForEach(Array(entradas.enumerated()), id: \.offset) { _, entrada in
                        (Text("\(entrada.label): ").bold() + Text(entrada.value))
                            .font(NxFont.fijo(size: 13))
                            .foregroundStyle(NxColors.fg)
                    }
                } else {
                    Text("Sin evidencia de esta persona.")
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.muted)
                }
                Button("Abrir actividad", action: onOpen)
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
    }
}

// MARK: - Piezas compartidas de Actividades

/// Ícono y texto gris de 13 en una línea (Android `NxIconText` de las tarjetas).
struct ActLineaIcono: View {
    let systemName: String
    let text: String
    var color: Color = NxColors.muted
    var fontSize: CGFloat = 13
    var lineLimit: Int? = nil
    /// Tinte propio del ícono (la palomita verde de «Hechas hoy»); nil = el del texto.
    var iconColor: Color? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Image(systemName: systemName)
                .font(.system(size: fontSize))
                .foregroundStyle(iconColor ?? color)
                .accessibilityHidden(true)
            Text(text)
                .font(NxFont.fijo(size: fontSize))
                .foregroundStyle(color)
                .lineLimit(lineLimit)
                .multilineTextAlignment(.leading)
        }
    }
}

/// Texto con una línea vertical a la izquierda: agrupa sin dibujar otra caja.
struct ActNotaConMargen: View {
    let text: String

    var body: some View {
        Text(text)
            .font(NxFont.fijo(size: 13))
            .foregroundStyle(NxColors.fg2)
            .lineSpacing(3)
            .padding(.leading, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .leading) {
                Rectangle().fill(NxColors.borderStrong).frame(width: 2)
            }
    }
}

/// Barra de avance de un solo color con su número («33 %»): la plana de `NxProgressBar`.
struct ActBarraAvance: View {
    let pct: Double

    private var valor: Double { min(max(pct, 0), 100) }

    var body: some View {
        NxProgressBar(valor: valor / 100, tint: valor >= 100 ? NxColors.success : NxColors.brand, altura: 4)
    }
}

/// Fila que salta de renglón (Android `FlowRow`): separación horizontal y
/// vertical por separado, alineada a la izquierda.
struct ActividadesFlow: Layout {
    var horizontal: CGFloat = 14
    var vertical: CGFloat = 4

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        acomodo(ancho: proposal.width ?? .infinity, subviews: subviews).tamano
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let r = acomodo(ancho: bounds.width, subviews: subviews)
        for (indice, subview) in subviews.enumerated() {
            let punto = r.puntos[indice]
            subview.place(
                at: CGPoint(x: bounds.minX + punto.x, y: bounds.minY + punto.y),
                proposal: ProposedViewSize(r.tamanos[indice])
            )
        }
    }

    private func acomodo(ancho maximo: CGFloat, subviews: Subviews) -> (puntos: [CGPoint], tamanos: [CGSize], tamano: CGSize) {
        var puntos: [CGPoint] = []
        var tamanos: [CGSize] = []
        var x: CGFloat = 0
        var y: CGFloat = 0
        var altoFila: CGFloat = 0
        var anchoMax: CGFloat = 0
        for subview in subviews {
            var t = subview.sizeThatFits(ProposedViewSize(width: maximo, height: nil))
            t.width = min(t.width, maximo)
            if x > 0 && x + t.width > maximo {
                x = 0
                y += altoFila + vertical
                altoFila = 0
            }
            puntos.append(CGPoint(x: x, y: y))
            tamanos.append(t)
            anchoMax = max(anchoMax, x + t.width)
            x += t.width + horizontal
            altoFila = max(altoFila, t.height)
        }
        return (puntos, tamanos, CGSize(width: anchoMax, height: y + altoFila))
    }
}

/// Traslados del equipo dentro de la pila de Actividades: «Abrir la actividad» empuja su ficha en la misma pila.
private struct TrasladosEquipoDestino: View {
    @State private var actividad: Int?

    var body: some View {
        TrasladosEquipoView(onOpenActivity: { actividad = $0 })
            .navigationDestination(item: $actividad) { id in
                ActivityCoreDetailView(activityId: id, initialTab: nil)
                    .nxBrandNavBar()
            }
    }
}
