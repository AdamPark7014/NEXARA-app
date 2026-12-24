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
/// - Con gente a su cargo: pestañas «Mis actividades» / «Mi equipo» / «Traslados» (se recuerda la última).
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
    @State private var ruta: ActividadesRuta?

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    /// En demo la persona ve «Mis actividades» y «Mi equipo» (no solo la pizarra de dirección).
    /// Dirección, o una externa con equipo (Tere supervisa a todos «tipo Christian», Adam 18-12; web
    /// `pestanasDePizarra`): solo el tablero, sin «Mis actividades» ni auto-asignarse.
    private var isCeo: Bool {
        guard !DemoMode.isActive, let u = session.currentUser else { return false }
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

    /// Las vistas de esta persona, en el orden de Android.
    private var vistas: [(clave: String, nombre: String)] {
        var out: [(clave: String, nombre: String)] = isCeo ? [] : [(Self.vistaMias, "Mis actividades")]
        out.append((Self.vistaEquipo, "Mi equipo"))
        out.append((Self.vistaTraslados, "Traslados"))
        return out
    }

    private var vistaIndice: Int { vistas.firstIndex { $0.clave == vista } ?? 0 }

    var body: some View {
        VStack(spacing: 0) {
            // Cumpleaños y aniversarios de hoy: una línea; sin nada que celebrar no ocupa lugar (igual que Android).
            CelebracionesBanner()
            if conPestanas || isCeo {
                NxSegmented(
                    options: vistas.map(\.nombre),
                    selectedIndex: vistaIndice,
                    onSelect: { vista = vistas[$0].clave }
                )
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, 4)
                .padding(.bottom, 8)
            }
            contenido
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                // Deja sitio al botón flotante: nunca tapa la última fila.
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if asigna { Color.clear.frame(height: 72).allowsHitTesting(false) }
                }
        }
        .background(NxColors.surface)
        // La acción principal de quien reparte, abajo a la derecha y al alcance del pulgar, igual que en Android.
        .overlay(alignment: .bottomTrailing) {
            if asigna { botonAsignar }
        }
        // La cabecera de la pestaña: «Asignar con IA» (solo su chispa), la campana y la foto.
        .nxRaizGrande("Actividades") {
            AsignarConIaBoton(enBarra: true, onCreada: { Task { await cargarPizarra() } })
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
        .navigationDestination(item: $ruta) { destino in
            destino.destino(myId: myId)
        }
    }

    private var botonAsignar: some View {
        Button {
            NxHaptics.tick()
            ruta = .formatos
        } label: {
            Label("Asignar actividad", systemImage: "plus")
                .font(NxType.labelLarge)
                .foregroundStyle(.white)
                .padding(.horizontal, 20)
                .frame(height: 56)
                .background(NxColors.brand, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .shadow(color: .black.opacity(0.18), radius: 4, y: 2)
        }
        .buttonStyle(NxPressableStyle())
        .padding(.trailing, NxSpacing.screenH)
        .padding(.bottom, NxSpacing.screenH)
        .accessibilityIdentifier("add-button")
    }

    @ViewBuilder
    private var contenido: some View {
        if cargandoEquipo && equipoElegido {
            // Solo quien volvió a «Mi equipo» espera a la pizarra.
            ScrollView {
                NxSkeletonList(itemCount: 4, itemHeight: 96)
                    .padding(16)
            }
        } else if viendoTraslados {
            TrasladosEquipoDestino()
        } else if verMias {
            MisActividadesView(
                onOpenActivity: { id, tab in ruta = .actividad(id: id, tab: tab) },
                onOpenPerson: { id in ruta = .persona(id: id, nombre: nombre(de: id)) },
                onOpenAnteriores: { ruta = .anteriores },
                onOpenRuta: { ruta = .rutaDelDia }
            )
        } else {
            TeamBoardView(
                users: users,
                meId: myId,
                loading: boardLoading,
                error: boardError,
                rango: $rango,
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
        asignadasPorMi = (try? await CoreRepository.shared.boardAsignadasPorMi(desde: desde, hasta: hasta)) ?? []
        porRevisar = (try? await CoreRepository.shared.revisionesPendientes()) ?? []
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

/// Android `TeamBoardContent`: rango (segmentado a todo el ancho) y la tira de cifras, que a la vez
/// es el filtro (tocar una cifra filtra; tocarla otra vez vuelve a todos: ya no hay una segunda fila de
/// chips que repita los mismos números), «Por atender hoy» (solo con «Hoy»), rejilla de personas y
/// «Asignadas por mí». La cabecera fija es solo barra y pestañas: todo lo demás se desplaza.
struct TeamBoardView: View {
    let users: [TeamBoardUser]
    let meId: Int?
    let loading: Bool
    let error: String?
    @Binding var rango: ActividadesRango
    let asignadasPorMi: [BoardAsignadaPorMi]
    var porRevisar: [RevisionPendiente] = []
    let onRefresh: () async -> Void
    let onOpenPerson: (TeamBoardUser) -> Void
    let onOpenActivity: (Int) -> Void
    var onReview: (Int) -> Void = { _ in }
    /// Abre «Qué hace cada quien» (solo con «Hoy» y para quien la API le contesta).
    var onEnCurso: (() -> Void)? = nil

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

    private var rangoIndice: Int { ActividadesRango.allCases.firstIndex(of: rango) ?? 0 }

    var body: some View {
        ScrollView {
            // Los cumpleaños y aniversarios los pone `ActividadesHomeView` abajo, sin mover esta lista.
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                // Periodo y cifras juntos (12 entre sí); lo demás, a 24.
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    NxSegmented(
                        options: ActividadesRango.allCases.map(\.etiqueta),
                        selectedIndex: rangoIndice,
                        onSelect: { i in rango = ActividadesRango.allCases[i] }
                    )
                    resumen
                }
                cuerpo
                enEsperaDeRevision
                asignadas
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, 12)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .refreshable { await onRefresh() }
    }

    /// La tira de cifras (también filtra). Con la pizarra cargando, vacía o en error no se pinta.
    @ViewBuilder
    private var resumen: some View {
        if estado == .contenido {
            // Una fila de pastillas con su cuenta (también filtra): antes era un bloque de cuatro cifras en 2×2.
            FilaDePastillasDeConsulta(
                pastillas: ActividadesEquipo.metricas(users).map { metrica in
                    PastillaDeConsulta(
                        etiqueta: metrica.etiqueta,
                        conteo: Int(metrica.valor),
                        seleccionada: filtro?.clave == metrica.clave,
                        onClick: {
                            let aro = ActividadesAro.allCases.first { $0.clave == metrica.clave }
                            filtro = filtro == aro ? nil : aro
                        }
                    )
                },
                alBorde: true
            )
        }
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
            // «Desde hace cuánto» es de hoy: con otros rangos el panel no aplica (web).
            if rango == .hoy {
                AtencionEquipoPanel(users: users, onOpenPerson: onOpenPerson)
                if let onEnCurso {
                    NxAgrupada {
                        NxFila(
                            titulo: "Qué hace cada quien",
                            subtitulo: "Quién tiene una actividad corriendo ahora y si ya se pasó del tiempo",
                            chevron: true,
                            onClick: onEnCurso
                        )
                    }
                    .accessibilityIdentifier("equipo-en-curso")
                }
            }
            if ActividadesFiltro.muestraBuscador(total: users.count, consulta: busqueda) {
                NxSearchField(text: $busqueda, placeholder: "Buscar persona")
            }
            personas
        }
    }

    /// Las personas, una tarjeta por cada una (el aro de la foto dice su estado).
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
                    onAction: { filtro = nil; clase = .todas }
                )
            }
        } else {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // Sin la cuenta: «de 10 en el equipo» ya está en la tira de cifras.
                NxDenseSectionHeader(
                    title: "Personas",
                    hint: pistaDeFiltros
                ) {
                    HStack(spacing: NxSpacing.s) {
                        selectorDeClase
                        if filtro != nil {
                            Button("Ver a todos") { filtro = nil }
                                .font(NxType.labelLarge)
                                .foregroundStyle(NxColors.brandText)
                                .nxTapTarget()
                        }
                    }
                }
                NxAgrupadaLista(visibles) { user in
                    VStack(alignment: .leading, spacing: 0) {
                        HStack(alignment: .top, spacing: 0) {
                            Button { onOpenPerson(user) } label: {
                                PersonBoardCard(user: user, meId: meId)
                            }
                            .buttonStyle(NxPressableStyle())
                            // «Escribir» a un toque, igual que en Android.
                            EquipoEscribirIcono(userId: user.id, nombre: user.nombre)
                                .padding(.top, 12)
                                .padding(.trailing, 4)
                        }
                        // Pulsación larga: escribirle o llamarle sin abrir su día.
                        .equipoContactoMenu(userId: user.id, telefono: user.telefono)
                        if let abierta = user.openActivities?.first {
                            LigarDesdeElEquipo(actividad: abierta) { Task { await onRefresh() } }
                        }
                    }
                }
            }
        }
    }

    private var pistaDeFiltros: String? {
        let partes = [filtro.map { $0.etiqueta.lowercased() }, clase == .todas ? nil : clase.etiqueta.lowercased()]
            .compactMap { $0 }
        return partes.isEmpty ? nil : "Solo: " + partes.joined(separator: " · ")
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
                HStack(spacing: 4) {
                    Text(clase.etiqueta)
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold))
                }
                .font(NxType.labelLarge)
                .foregroundStyle(NxColors.brandText)
                .nxTapTarget()
            }
            .accessibilityLabel("Qué actividades ver: \(clase.etiqueta)")
        }
    }

    /// «En espera de revisión» (web, 28-10): lo que espera mi visto bueno.
    @ViewBuilder
    private var enEsperaDeRevision: some View {
        if !porRevisar.isEmpty {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // El número va en el título una sola vez (sin otra cifra suelta en el encabezado).
                NxDenseSectionHeader(
                    title: "En espera de revisión · \(porRevisar.count)",
                    hint: "Lo enviado ya cuenta como cumplido: revisarlo no tiene plazo."
                )
                NxAgrupada {
                    ForEach(Array(porRevisar.prefix(EnEsperaRevision.maximo).enumerated()), id: \.element.id) { i, r in
                        if i > 0 { NxInsetDivider() }
                        Button { onReview(r.activityId) } label: {
                            PorRevisarRow(r: r)
                        }
                        .buttonStyle(.plain)
                    }
                    if porRevisar.count > EnEsperaRevision.maximo {
                        NxInsetDivider()
                        Text("Y \(porRevisar.count - EnEsperaRevision.maximo) más: revísalas en la web.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .padding(.horizontal, NxSpacing.screenH)
                            .padding(.vertical, 12)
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
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxDenseSectionHeader(
                    title: "Asignadas por mí · \(asignadasPorMi.count)",
                    hint: "Lo que repartiste \(Self.primeraMinuscula(ActividadesRango.descripcion(rango)))."
                )
                // Una sola superficie con filas separadas por una línea: no doce tarjetas.
                NxAgrupada {
                    ForEach(Array(asignadasPorMi.enumerated()), id: \.element.id) { i, a in
                        if i > 0 { NxInsetDivider() }
                        Button { onOpenActivity(a.id) } label: {
                            AsignadaPorMiRow(a: a)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
    }

    private static func primeraMinuscula(_ texto: String) -> String {
        texto.prefix(1).lowercased() + texto.dropFirst()
    }
}

/// Una evidencia por revisar: actividad, quién la envió y desde cuándo espera.
private struct PorRevisarRow: View {
    let r: RevisionPendiente

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(EnEsperaRevision.titulo(r))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                Text(EnEsperaRevision.detalle(r))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text("Revisar")
                .font(NxType.bodySmall.weight(.semibold))
                .foregroundStyle(NxColors.brandText)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(minHeight: NxMetrics.minTap)
        .contentShape(Rectangle())
    }
}

/// Una actividad que yo repartí: a quién, cómo va y su semáforo.
private struct AsignadaPorMiRow: View {
    let a: BoardAsignadaPorMi

    private var titulo: String {
        ActividadesTexto.limpio(a.titulo) ?? "Actividad"
    }

    /// «Javier Morales · AN-0145»: a quién se la di y, después, el folio (secundario, nunca de título).
    private var secundaria: String {
        [
            ActividadesTexto.limpio(a.quien?.nombre).map { CoreFormat.shortName($0) },
            ActividadesTexto.limpio(a.anNumber),
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    private var planReal: String? {
        ActividadesSemaforo.planRealTexto(plan: a.minutosPlan?.value, real: a.minutosReales?.value)
    }

    private var sinIniciar: Bool {
        ActividadesSemaforo.sinIniciar(aceptacion: a.aceptacion, inicioRealAt: a.inicioRealAt, estatus: a.estatus)
    }

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 6) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                if !secundaria.isEmpty {
                    Text(secundaria)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                // Un chip de estado («Sin iniciar» si aún no empieza) y, solo si hay alerta, la luz.
                ActividadesFlow(horizontal: 6, vertical: 6) {
                    if sinIniciar {
                        NxStatusChip(text: ActividadesSemaforo.chipSinIniciar, tone: .warning)
                    } else {
                        NxStatusChip(text: CoreStatusUI.estatus(a.estatus).label, tone: ActividadesUx.tonoEstatus(a.estatus))
                    }
                    if let luz = ActividadesSemaforo.luz(a.semaforo, fechaMaxima: a.fechaMaxima), luz.pideAccion {
                        NxStatusChip(text: luz.etiqueta, tone: luz.tono)
                    }
                }
                if let planReal {
                    Text(planReal)
                        .font(NxType.bodySmall)
                        .foregroundStyle(a.excedida == true ? NxColors.dangerText : NxColors.muted)
                        .lineLimit(1)
                }
                if ActividadesSemaforo.fueRechazada(a.aceptacion) {
                    Text(ActividadesSemaforo.rechazadaTexto(a.motivoRechazo))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }
}

// MARK: - Por atender hoy (web `AtencionEquipo`, Android `ParaAtenderHoy`)

/// Debajo de la tira de cifras y solo con «Hoy»: a quién hay que ir a ver y por qué.
/// Tres grupos que se apilan —atrasados con su actividad y el motivo, a quién dejaron
/// sin actividad (desde cuándo y qué fue lo último que terminó) y quién no ha
/// registrado entrada—, cada uno en la misma superficie con filas que «Asignadas por mí»
/// y con cinco renglones antes de «Ver N más». Un grupo vacío no se pinta; si nadie
/// pide atención, la sección tampoco. Tocar un renglón abre a la persona (de ahí el chevron).
/// El número de cada grupo NO se repite aquí: ya está en la tira de cifras.
private struct AtencionEquipoPanel: View {
    let users: [TeamBoardUser]
    let onOpenPerson: (TeamBoardUser) -> Void

    var body: some View {
        let grupos = AtencionGrupoDatos.de(ActividadesEquipo.atencion(users))
        if !grupos.isEmpty {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxDenseSectionHeader(title: "Por atender hoy")
                NxAgrupada {
                    ForEach(Array(grupos.enumerated()), id: \.element.id) { indice, grupo in
                        if indice > 0 { NxAgrupadaDivisor() }
                        AtencionGrupo(grupo: grupo, onOpenPerson: onOpenPerson)
                    }
                }
            }
        }
    }
}

/// Un renglón del panel, ya dicho en palabras y en una línea por dato (máximo dos renglones
/// de pantalla cada uno).
private struct AtencionRenglon: Identifiable {
    let persona: TeamBoardUser
    let principal: String
    /// nil = tinta normal.
    var principalTono: NxTone? = nil
    var secundaria: String? = nil
    /// nil = el gris de siempre.
    var secundariaTono: NxTone? = nil
    /// Dato corto a la derecha del nombre («hace 2 días»).
    var meta: String? = nil

    var id: Int { persona.id }
}

/// Un grupo del panel: título, su tono (nil = gris) y sus renglones.
private struct AtencionGrupoDatos: Identifiable {
    let clave: String
    let titulo: String
    let tono: NxTone?
    let renglones: [AtencionRenglon]

    var id: String { clave }

    /// Atrasados (lo suyo y el atraso en rojo), sin nada asignado (su jornada en ámbar
    /// y lo último que terminó) y sin entrada hoy (lo último y hace cuánto). Los vacíos
    /// no salen.
    static func de(_ a: ActividadesEquipo.Atencion) -> [AtencionGrupoDatos] {
        let atrasados = a.atrasados.map { x -> AtencionRenglon in
            AtencionRenglon(
                persona: x.persona,
                principal: x.actividad.isEmpty ? "Actividad sin datos" : ActividadesEquipo.enUnaLinea(x.actividad),
                secundaria: x.detalle,
                secundariaTono: .danger
            )
        }
        let sinNada = a.sinNada.map { x -> AtencionRenglon in
            if let jornada = ActividadesEquipo.lineaSinNada(x) {
                return AtencionRenglon(
                    persona: x.persona,
                    principal: jornada,
                    principalTono: .warning,
                    secundaria: ActividadesEquipo.enUnaLinea(x.ultima)
                )
            }
            // API vieja: no se sabe desde cuándo; queda lo último que terminó.
            return AtencionRenglon(persona: x.persona, principal: ActividadesEquipo.enUnaLinea(x.ultima))
        }
        let sinEntrada = a.sinEntrada.map { x -> AtencionRenglon in
            AtencionRenglon(
                persona: x.persona,
                principal: ActividadesEquipo.enUnaLinea(x.ultima),
                // «hoy» ya lo dice el renglón («hoy 21:01»): no se repite a la derecha.
                meta: x.haceCuanto == "hoy" ? nil : x.haceCuanto
            )
        }
        return [
            AtencionGrupoDatos(clave: "atrasados", titulo: "Atrasados", tono: .danger, renglones: atrasados),
            AtencionGrupoDatos(clave: "sin-nada", titulo: "Sin actividad", tono: .warning, renglones: sinNada),
            AtencionGrupoDatos(clave: "sin-entrada", titulo: "Sin entrada hoy", tono: nil, renglones: sinEntrada),
        ].filter { !$0.renglones.isEmpty }
    }
}

/// Un grupo: punto y palabra («Atrasados»), sus renglones separados por una línea con el mismo
/// sangrado de 16 y «Ver N más» / «Ver menos».
private struct AtencionGrupo: View {
    let grupo: AtencionGrupoDatos
    let onOpenPerson: (TeamBoardUser) -> Void

    @State private var todos = false
    private static let visibles = 5

    var body: some View {
        let vista = todos ? grupo.renglones : Array(grupo.renglones.prefix(Self.visibles))
        let resto = grupo.renglones.count - Self.visibles
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 8) {
                Circle()
                    .fill((grupo.tono ?? NxTone.neutral).solid)
                    .frame(width: 8, height: 8)
                    .accessibilityHidden(true)
                Text(grupo.titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(grupo.tono?.fg ?? NxColors.fg)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            ForEach(vista) { renglon in
                NxInsetDivider()
                Button { onOpenPerson(renglon.persona) } label: {
                    AtencionFila(renglon: renglon)
                }
                .buttonStyle(.plain)
            }
            if resto > 0 {
                NxInsetDivider()
                Button {
                    withAnimation(.easeInOut(duration: 0.2)) { todos.toggle() }
                } label: {
                    Text(todos ? "Ver menos" : "Ver \(resto) más")
                        .font(NxType.bodySmall.weight(.semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }
}

/// Un renglón del grupo: foto, nombre, lo que pasa en una o dos líneas y chevron (toda la fila se toca).
private struct AtencionFila: View {
    let renglon: AtencionRenglon

    var body: some View {
        let p = renglon.persona
        HStack(alignment: .center, spacing: 10) {
            NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(p.nombre.isEmpty ? "—" : p.nombre)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let meta = renglon.meta {
                        Text(meta)
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                    }
                }
                Text(renglon.principal)
                    .font(.system(size: 13, weight: renglon.principalTono != nil ? .semibold : .regular))
                    .foregroundStyle(renglon.principalTono?.fg ?? NxColors.fg2)
                    .lineLimit(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)
                if let secundaria = renglon.secundaria {
                    Text(secundaria)
                        .font(.system(size: 13, weight: renglon.secundariaTono != nil ? .semibold : .regular))
                        .foregroundStyle(renglon.secundariaTono?.fg ?? NxColors.muted)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                        .multilineTextAlignment(.leading)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Abre el día de \(CoreFormat.shortName(p.nombre))")
    }
}

/// Una persona en la pizarra como RENGLÓN de la lista agrupada: el aro de color de la foto dice el estado y a la derecha
/// se lee qué está haciendo y en qué situación está (antes era una tarjeta en una rejilla de dos columnas).
private struct PersonBoardCard: View {
    let user: TeamBoardUser
    let meId: Int?

    private var aro: ActividadesAro { ActividadesEquipo.aro(user.status) }
    private var esYo: Bool { meId != nil && user.id == meId }
    private var marcas: [ActividadesEquipo.Marca] { ActividadesEquipo.marcas(user, meId: meId) }

    /// Un dato por renglón; solo el último (el estado) se tiñe de rojo si va atrasado.
    private var lineasContexto: [String] {
        ActividadesEquipo.contexto(user)
            .split(separator: "\n")
            .map { String($0) }
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            // El aro ES el estado: no hace falta además un punto, una pastilla y una leyenda.
            NxAvatar(nombre: user.nombre, url: user.avatarUrl, size: 44)
                .padding(3)
                .overlay(Circle().strokeBorder(aro.color, lineWidth: 3))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(user.nombre.isEmpty ? "—" : user.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if let puesto = ActividadesTexto.limpio(user.puesto) {
                    Text(puesto)
                        .font(NxType.labelMedium)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
                Text(ActividadesEquipo.queHace(user))
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                // 16-12: «De campo» o «Administrativa», y de qué es (Proyecto, Servicio, Traslado, Tarea), como la web.
                let etiquetas = ActividadesEquipo.etiquetas(user)
                if !etiquetas.isEmpty {
                    HStack(spacing: 6) {
                        ForEach(etiquetas, id: \.self) { etiqueta in
                            Text(etiqueta)
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(NxColors.neutralText)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(NxColors.neutralText.opacity(0.1), in: Capsule())
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
                // 6.2 y 6.3: dónde vive esa actividad («Proyecto IPADE», «Servicio de TaskUs», «Traslado del proyecto X»).
                // Si ya se sabe de qué cliente es, lo dice el renglón de abajo, que se toca para cambiarlo.
                if LigarRules.deQuien(cliente: user.openActivities?.first?.cliente, proyecto: user.openActivities?.first?.proyecto) == nil,
                   let lugar = ActividadesEquipo.lugar(user) {
                    Text(lugar)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
                // Folio, encargo y atraso, o la entrada y el «sin nada hace»: uno por renglón.
                ForEach(Array(lineasContexto.enumerated()), id: \.offset) { indice, linea in
                    let tarde = aro == .atrasado && indice == lineasContexto.count - 1
                    Text(linea)
                        .font(.system(size: 13, weight: tarde ? .semibold : .regular))
                        .foregroundStyle(tarde ? NxColors.dangerText : NxColors.muted)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // Sin nada abierto: folio y hora de lo último, cada uno en su renglón.
                if let ultima = ActividadesEquipo.ultimaEnTarjeta(user) {
                    Text(ultima)
                        .font(.system(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // El avance de lo que trae entre manos: es dato, no adorno.
                if let pct = user.openActivities?.first?.progressPct {
                    ActBarraAvance(pct: pct)
                        .padding(.top, 2)
                }
                if !marcas.isEmpty {
                    HStack(spacing: 8) {
                        ForEach(marcas, id: \.texto) { marca in
                            NxStatusDot(text: marca.texto, color: marca.color, fontSize: 12)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .multilineTextAlignment(.leading)
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 8)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Abre el día de \(esYo ? "ti" : CoreFormat.shortName(user.nombre))")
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
        .background(NxColors.surface)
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
                        .font(.system(size: 13, weight: .semibold))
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
                historial(p)
                if !isSelf {
                    NxPrimaryButton("Asignar actividad") { asignando = true }
                }
                Color.clear.frame(height: NxSpacing.sectionGap)
            }
            .padding(NxSpacing.screenH)
        }
        .refreshable { await load() }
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
                    NxChip(text: ActividadesTexto.estadoTexto(p), color: ActividadesTexto.colorPizarra(p.status), dot: true)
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
        let tiles = ActividadesKpis.tiles(p.kpis)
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
            ActPersonStat(
                label: "Tiempo en sitio",
                value: ActividadesTexto.minutosPizarra(p.workedMinutes),
                hint: "Desde la entrada"
            )
            ActPersonStat(
                label: "En actividad",
                value: ActividadesTexto.minutosPizarra(p.activityElapsedMinutes),
                hint: p.activityStartedAt != nil ? "Desde \(ActividadesTexto.hora(p.activityStartedAt))" : "Sin actividad"
            )
        }
    }

    private func enCurso(_ p: TeamBoardUser) -> some View {
        NxPanelShell(spacing: 6) {
            NxSectionHeader(title: "Actividad en curso")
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
                        .font(.system(size: 13, weight: .semibold))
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
            async let memberTask = CoreRepository.shared.teamBoardUser(userId: userId, desde: desde, hasta: hasta)
            async let historyTask = CoreRepository.shared.teamBoardHistory(userId: userId, desde: desde, hasta: hasta)
            member = try await memberTask
            // Si el historial falla en un refresco, se queda el que ya se veía.
            if let nuevo = try? await historyTask {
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
                        .font(.system(size: 12, weight: .semibold))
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
                .font(.system(size: 22, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(tile.color)
                .lineLimit(1)
            Text(tile.pie)
                .font(.system(size: 12))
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
                .font(.system(size: 12))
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
                            .font(.system(size: 13))
                            .foregroundStyle(NxColors.fg)
                    }
                } else {
                    Text("Sin evidencia de esta persona.")
                        .font(.system(size: 13))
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
                .font(.system(size: fontSize))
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
            .font(.system(size: 13))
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
