import SwiftUI

/// Proyectos (`/erp/proyectos`) en iPhone — Android `ProyectosScreen`.
///
/// Tarjeta compacta (ronda 1 del capataz, 03-12): nombre y UN chip de estado, cliente, barra de
/// avance con su porcentaje y una sola línea con el plazo y el próximo hito. El vacío y el error
/// caben en una frase. La lista sigue poniendo arriba lo que va tarde, y no lo explica.
struct ProyectosView: View {
    /// El proyecto que abrió un aviso: va primero, aunque el filtro lo esconda.
    /// Verlo arriba y marcado evita buscarlo en la lista.
    var resaltarId: Int?
    @State private var estado = CoreExtrasEstado<[ProyectoResumenFila]>()
    @State private var filtro: ProyectosRules.Filtro = .vigentes
    @State private var consulta = ""
    /// Las cotizaciones de Proyectos (Adam, 30-12-2026: cada sala, las suyas).
    @State private var verCotizaciones = false
    /// 0: la lista de proyectos; 1: los clientes de proyecto (como la web); 2: tiempos de obra.
    @State private var vista = 0
    /// El cliente elegido en «Clientes de proyecto»: la lista queda solo con lo suyo.
    @State private var cliente: ProyectosRules.ClienteDeProyecto?
    /// Reestructura 2.3/2.7: actuales, programados y anteriores los decide la API (`proyectos/clientes/situacion`).
    @State private var situacion: [Int: SituacionClienteApi] = [:]
    /// nil = el primer grupo con alguien (`grupoInicial`).
    @State private var verGrupo: ProyectosRules.GrupoDeCliente?
    @State private var nuevo = false
    @State private var vueltaDeObra = 0
    /// El proyecto con su ficha abierta: el que se tocó o el recién creado (para sumarle etapas, equipo y alcance).
    @State private var abierto: Int?

    /// Lo mismo que pide `POST proyectos`; si no lo tiene, ni se ofrece.
    private var puedeCrear: Bool {
        guard let u = SessionStore.shared.currentUser else { return false }
        return QuienMueveProyectosReglas.abreNuevos(esSuperAdmin: u.isSuperAdmin, permisos: u.permissions, rol: u.roleKey)
    }

    /// «Obra» (tiempos de obra) solo para quien la abre en la web.
    private var veObra: Bool {
        guard let u = SessionStore.shared.currentUser else { return false }
        let rol = RolePanelMatrix.canonicalRoleKey(roleKey: u.roleKey, orgRoleKey: u.orgRoleKey, roleDisplayName: u.role)
        return ObraReglas.laVe(esDireccion: CoreOrg.esDireccion(email: u.email, roleKey: u.roleKey), rol: rol)
    }

    private var todos: [ProyectoResumenFila] { estado.datos ?? [] }

    var body: some View {
        let visibles: [ProyectoResumenFila] = ProyectosRules.conResaltado(
            ProyectosRules.aplicar(todos, filtro: filtro, consulta: consulta, clienteId: cliente?.id),
            todos: todos,
            id: resaltarId
        )
        let conteos = ProyectosRules.conteos(cliente.map { c in todos.filter { $0.client?.id == c.id } } ?? todos)
        let clientes = ProyectosRules.clientes(todos, situacion: situacion)
        let grupoVisto = verGrupo ?? ProyectosRules.grupoInicial(clientes)
        let grupo = ProyectosRules.delGrupo(clientes, grupo: grupoVisto)
        let pastillasDeGrupo = ProyectosRules.gruposConPastilla(clientes)
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // Una sola fila, igual que en Android: el cliente elegido, los estados con su conteo y las otras vistas.
                NxEncabezadoDeModulo(
                    pastillas: pastillasDeCliente + pastillasDeEstado(conteos) + pastillasDeVista(clientes.count),
                    consulta: vista == 0 && todos.count > 6 ? $consulta : nil,
                    placeholder: "Proyecto, cliente o responsable"
                )
                if vista == 2 {
                    TiemposDeObraView(proyectos: todos, vuelta: vueltaDeObra)
                } else if vista == 1 {
                    MoreCabecera(titulo: "Clientes de proyecto")
                    if clientes.isEmpty {
                        Text("Todavía no hay clientes con proyecto.")
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                    }
                    if pastillasDeGrupo.count > 1 {
                        NxEncabezadoDeModulo(
                            pastillas: pastillasDeGrupo.map { g in
                                PastillaDeConsulta(etiqueta: g.titulo, conteo: ProyectosRules.delGrupo(clientes, grupo: g).count,
                                                   seleccionada: g == grupoVisto, onClick: { verGrupo = g })
                            }
                        )
                    }
                    NxAgrupadaLista(grupo) { c in
                        Button {
                            cliente = c
                            filtro = .vigentes
                            vista = 0
                        } label: {
                            TarjetaDeCliente(cliente: c)
                        }
                        .buttonStyle(NxPressableStyle())
                    }
                } else {
                if let aviso = estado.avisoDesactualizado {
                    MoreAvisoDesactualizado(mensaje: aviso) { estado.avisoDesactualizado = nil }
                }

                if estado.mostrandoEsqueleto {
                    NxSkeletonList(itemCount: 4, itemHeight: 120)
                }

                if let error = estado.error, !estado.hayDatos {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                }

                if estado.hayDatos {
                    if visibles.isEmpty {
                        vacio
                    } else {
                        // Ola 1 (19-12-2026): sin encabezado que repita el chip del filtro elegido (ya dice «Vigentes» y su
                        // cuenta) y sin buscador dentro del scroll (es el del sistema, bajo el título): la primera fila sube.
                        NxAgrupadaLista(visibles) { proyecto in
                            Button { abierto = proyecto.id } label: {
                                TarjetaDeProyecto(proyecto: proyecto, resaltado: proyecto.id == resaltarId)
                            }
                            .buttonStyle(NxPressableStyle())
                            .nxRenglonAbierto(proyecto.id)
                            .accessibilityIdentifier("proyecto-tarjeta")
                        }
                        .nxAbrirPrimero(visibles.first?.id) { abierto = $0 }
                    }
                }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.s)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable {
            vueltaDeObra += 1
            await cargar()
        }
        .task { if !estado.hayDatos { await cargar() } }
        .nxAddButton("Nuevo proyecto", visible: puedeCrear) { nuevo = true }
        .sheet(isPresented: $nuevo) {
            NuevoProyectoView(clienteServicioId: cliente?.id) { id in
                abierto = id
                Task { await cargar() }
            }
        }
        .nxDetalle(item: $abierto, id: { $0 }, vacio: "Elige un proyecto", "Aquí ves su ficha sin perder la lista.") { id in
            ProyectoDetalleView(proyectoId: id, onPasado: { Task { await cargar() } }).nxBrandNavBar(title: "Proyecto")
        }
        .navigationDestination(isPresented: $verCotizaciones) {
            CotizacionesView(sala: .proyecto).nxBrandNavBar(title: "Cotizaciones", modulo: CoreExtraModule.proyectos.rawValue)
        }
        // Lo vencido vive en su archivo: se ve y se reactiva (Adam, 18-12-2026).
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink {
                    ArchivoView(tipo: .proyectos).nxBrandNavBar(title: "Archivo de proyectos")
                } label: {
                    Image(systemName: "archivebox")
                }
                .accessibilityLabel("Archivo")
                .accessibilityIdentifier("proyectos-archivo")
            }
        }
    }

    /// El cliente elegido en «Clientes», primero en la fila y con cómo quitarlo.
    private var pastillasDeCliente: [PastillaDeConsulta] {
        guard let cliente else { return [] }
        return [PastillaDeConsulta(etiqueta: "\(cliente.nombre) · Quitar", seleccionada: vista == 0, onClick: { self.cliente = nil })]
    }

    private func pastillasDeEstado(_ conteos: [ProyectosRules.Filtro: Int]) -> [PastillaDeConsulta] {
        ProyectosRules.filtrosConAlgo(conteos, elegido: filtro).map { opcion in
            PastillaDeConsulta(etiqueta: opcion.etiqueta, conteo: conteos[opcion], seleccionada: vista == 0 && opcion == filtro) {
                filtro = opcion
                vista = 0
            }
        }
    }

    /// Sus cotizaciones, los clientes de proyecto y «Obra» (tiempos de obra, solo para quien la abre en la web).
    private func pastillasDeVista(_ clientes: Int) -> [PastillaDeConsulta] {
        var lista: [PastillaDeConsulta] = []
        if CoreNavigation.canOpenExtra(SessionStore.shared.currentUser, .cotizaciones) {
            lista.append(PastillaDeConsulta(etiqueta: "Cotizaciones", seleccionada: false) { verCotizaciones = true })
        }
        if clientes > 0 {
            lista.append(PastillaDeConsulta(etiqueta: "Clientes", conteo: clientes, seleccionada: vista == 1) { vista = 1 })
        }
        if veObra { lista.append(PastillaDeConsulta(etiqueta: "Obra", seleccionada: vista == 2) { vista = 2 }) }
        return lista
    }

    @ViewBuilder
    private var vacio: some View {
        if todos.isEmpty {
            NxEmptyState(
                title: "Sin proyectos",
                subtitle: "Cuando haya proyectos con tu equipo, aquí ves su avance.",
                systemImage: "folder",
                actionLabel: puedeCrear ? "Nuevo proyecto" : nil,
                onAction: { nuevo = true }
            )
        } else if !consulta.trimmingCharacters(in: .whitespaces).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ningún proyecto coincide con «\(consulta.trimmingCharacters(in: .whitespaces))».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else {
            NxEmptyState(
                title: "Nada en «\(filtro.etiqueta.lowercased())»",
                subtitle: "Ningún proyecto cumple este filtro por ahora.",
                systemImage: "folder",
                actionLabel: "Ver todos",
                onAction: { filtro = .todos }
            )
        }
    }

    private func cargar() async {
        estado.empezar()
        do {
            // La situación de los clientes va en paralelo y no tumba la lista si falla (API vieja o sin permiso).
            let situacionTarea = Task { () -> [SituacionClienteApi] in
                (try? await CoreExtrasRepository.shared.situacionDeClientes()) ?? []
            }
            estado.exito(try await CoreExtrasRepository.shared.proyectos())
            situacion = ProyectosRules.situaciones(await situacionTarea.value)
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudieron cargar los proyectos"))
        }
    }
}

/// Un proyecto, igual que en Android (lista de la maqueta v4): nombre con su avance a la derecha, el estado en su color con el
/// cliente y el responsable, la barra delgada y una línea con el plazo y el próximo hito. El avance desconocido no se pinta como
/// cero. Si el aviso abrió este proyecto, la fila va marcada.
private struct TarjetaDeProyecto: View {
    let proyecto: ProyectoResumenFila
    var resaltado = false

    private var tinta: Color {
        switch ProyectosRules.salud(proyecto.resumen?.salud) {
        case .retrasado: return NxColors.dangerText
        case .enRiesgo: return NxColors.warningText
        case .enTiempo, .terminado: return NxColors.successText
        // Sin fecha de fin o con datos por llenar no se puede saber cómo va: es algo por hacer, no un dato más.
        case .incompleto, .sinPlan: return NxColors.warningText
        default: return NxColors.muted
        }
    }

    var body: some View {
        let avance = proyecto.resumen?.avance?.porcentaje
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(proyecto.title)
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let avance {
                    Text("\(avance) %")
                        .font(NxFont.fijo(size: 15, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg)
                        .accessibilityLabel("Avance \(avance) %")
                }
            }
            // De quién es, completo; cómo va, abajo junto a sus fechas. En un renglón se cortaba el responsable.
            Text(proyecto.contextoTexto)
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let avance {
                NxProgressBar(valor: Double(avance) / 100, mostrarNumero: false, altura: 4)
                    .padding(.vertical, 3)
                    .accessibilityHidden(true)
            } else {
                Text(proyecto.resumen?.avance?.texto ?? "Sin avance que calcular")
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            (Text(ProyectosRules.etiquetaChip(proyecto)).foregroundColor(tinta).fontWeight(.medium)
                + Text(ProyectosRules.lineaDeFechas(proyecto).map { " · \($0)" } ?? "").foregroundColor(NxColors.muted))
                .font(NxFont.fijo(size: 13))
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(resaltado ? NxColors.brandSoft : Color.clear)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Un cliente de proyecto: nombre, lo que tiene abierto y si algo va en riesgo. Tocarlo filtra la lista.
private struct TarjetaDeCliente: View {
    let cliente: ProyectosRules.ClienteDeProyecto

    var body: some View {
        NxFilaMaqueta(.ninguna, titulo: cliente.nombre, subtitulo: ProyectosRules.resumenCliente(cliente)) {
            if cliente.enRiesgo > 0 { NxStatusChip(text: "En riesgo", tone: .warning).fixedSize() }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Filtros, orden y textos de la tarjeta (Android `ProyectosRules`).
enum ProyectosRules {
    /// `SaludProyecto` del servidor (`apps/api/src/projects/proyecto-salud.ts`).
    enum Salud: String {
        case enRiesgo = "EN_RIESGO"
        case retrasado = "RETRASADO"
        case enTiempo = "EN_TIEMPO"
        case planeado = "PLANEADO"
        case sinPlan = "SIN_PLAN"
        case incompleto = "INCOMPLETO"
        case terminado = "TERMINADO"
        case cancelado = "CANCELADO"
        case desconocida = ""

        var etiqueta: String {
            switch self {
            case .enRiesgo: return "En riesgo"
            case .retrasado: return "Retrasado"
            case .enTiempo: return "En tiempo"
            case .planeado: return "Planeado"
            case .sinPlan: return "Sin fecha de fin"
            case .incompleto: return "Datos por llenar"
            case .terminado: return "Terminado"
            case .cancelado: return "Cancelado"
            case .desconocida: return "Sin clasificar"
            }
        }

        /// Lo que arde primero.
        var peso: Int {
            switch self {
            case .retrasado: return 0
            case .enRiesgo: return 1
            case .sinPlan, .incompleto: return 2
            case .enTiempo: return 3
            case .planeado: return 4
            case .desconocida: return 5
            case .terminado: return 6
            case .cancelado: return 7
            }
        }
    }

    /// Los focos de la web (`/erp/proyectos`, 13-12-2026): «Vigentes» esconde los cancelados, y En riesgo,
    /// Atrasados y Datos por llenar filtran la lista. Terminados y Todos completan los estados.
    enum Filtro: String, CaseIterable, Identifiable, Hashable {
        case vigentes, enRiesgo, atrasados, porLlenar, terminados, todos

        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .vigentes: return "Vigentes"
            case .enRiesgo: return "En riesgo"
            case .atrasados: return "Atrasados"
            case .porLlenar: return "Datos por llenar"
            case .terminados: return "Terminados"
            case .todos: return "Todos"
            }
        }
    }

    static func salud(_ valor: String?) -> Salud {
        let clave = (valor ?? "").trimmingCharacters(in: .whitespaces).uppercased()
        guard !clave.isEmpty, let s = Salud(rawValue: clave) else { return .desconocida }
        return s
    }

    static func tono(_ salud: Salud) -> NxTone {
        switch salud {
        case .retrasado: return .danger
        case .enRiesgo: return .warning
        case .enTiempo, .terminado: return .success
        case .planeado: return .info
        default: return .neutral
        }
    }

    private static func cancelado(_ p: ProyectoResumenFila) -> Bool {
        p.status == "CANCELLED" || salud(p.resumen?.salud) == .cancelado
    }

    /// Como `esIncompleto` de la web: sin ficha completa, o en curso sin plan.
    static func incompleto(_ p: ProyectoResumenFila) -> Bool {
        salud(p.resumen?.salud) == .incompleto || p.resumen?.fichaOk == false
            || (p.status == "ACTIVE" && p.resumen?.planOk == false)
    }

    static func cumple(_ proyecto: ProyectoResumenFila, _ filtro: Filtro) -> Bool {
        let s = salud(proyecto.resumen?.salud)
        switch filtro {
        case .todos: return true
        case .vigentes: return !cancelado(proyecto)
        // La bandera del servidor ya cuenta a los atrasados; la salud cubre una API que no la mande.
        case .enRiesgo:
            return !cancelado(proyecto) && (proyecto.resumen?.enRiesgo == true || s == .retrasado || s == .enRiesgo)
        case .atrasados: return s == .retrasado
        case .porLlenar: return !cancelado(proyecto) && incompleto(proyecto)
        case .terminados: return s == .terminado || proyecto.status == "COMPLETED"
        }
    }

    /// Un cliente de proyecto con lo que tiene abierto (la vista «Clientes de proyecto» de la web).
    struct ClienteDeProyecto: Identifiable, Hashable {
        let id: Int
        let nombre: String
        let abiertos: Int
        let enRiesgo: Int
        /// Reestructura 2.3/2.7: el grupo que le puso la API (sin respuesta, actual).
        var grupo: GrupoDeCliente = .actual
        /// Por qué está en ese grupo, con las palabras de la API («Archivado», «Su proyecto arranca el 5 ene 2027»).
        var porQue: String? = nil

        /// La API lo puso en «Anteriores» (archivado, proyectos terminados, cotización rechazada).
        var anterior: Bool { grupo == .anterior }
    }

    /// Los grupos de «Clientes de proyecto», en el orden de la web: Actuales, Programados, Anteriores.
    /// Programado (16-12-2026): su único proyecto vivo está planeado y no arranca, o tiene una cotización aprobada
    /// sin proyecto.
    enum GrupoDeCliente: String, CaseIterable {
        case actual = "ACTUAL"
        case programado = "PROGRAMADO"
        case anterior = "ANTERIOR"

        var titulo: String {
            switch self {
            case .actual: return "Actuales"
            case .programado: return "Programados"
            case .anterior: return "Anteriores"
            }
        }
    }

    /// `proyectos/clientes/situacion` por id del cliente de los proyectos (`serviceClientId`). Lo que no es una
    /// situación se ignora; sin respuesta todos quedan en actuales, como en la web.
    static func situaciones(_ filas: [SituacionClienteApi]) -> [Int: SituacionClienteApi] {
        var mapa: [Int: SituacionClienteApi] = [:]
        for f in filas {
            guard let id = f.serviceClientId, GrupoDeCliente(rawValue: f.grupo ?? "") != nil else { continue }
            mapa[id] = f
        }
        return mapa
    }

    /// Los clientes de un grupo.
    static func delGrupo(_ clientes: [ClienteDeProyecto], grupo: GrupoDeCliente) -> [ClienteDeProyecto] {
        clientes.filter { $0.grupo == grupo }
    }

    /// Abre en Actuales; sin actuales, en el primer grupo con alguien.
    static func grupoInicial(_ clientes: [ClienteDeProyecto]) -> GrupoDeCliente {
        GrupoDeCliente.allCases.first { !delGrupo(clientes, grupo: $0).isEmpty } ?? .actual
    }

    /// Las pastillas que se ven: Actuales siempre, y Programados o Anteriores solo si tienen a alguien.
    static func gruposConPastilla(_ clientes: [ClienteDeProyecto]) -> [GrupoDeCliente] {
        GrupoDeCliente.allCases.filter { $0 == .actual || !delGrupo(clientes, grupo: $0).isEmpty }
    }

    /// Los clientes que ya tienen proyecto: primero los que tienen algo en riesgo, luego los de más abiertos.
    static func clientes(_ proyectos: [ProyectoResumenFila], situacion: [Int: SituacionClienteApi] = [:]) -> [ClienteDeProyecto] {
        let porCliente = Dictionary(grouping: proyectos.filter { ($0.client?.id ?? 0) > 0 && !cancelado($0) }) { $0.client!.id }
        return porCliente.map { id, lista in
            ClienteDeProyecto(
                id: id,
                nombre: lista.compactMap { $0.client?.name.nilSiVacio }.first ?? "Cliente sin nombre",
                abiertos: lista.filter { salud($0.resumen?.salud) != .terminado && $0.status != "COMPLETED" }.count,
                enRiesgo: lista.filter { cumple($0, .enRiesgo) }.count,
                grupo: GrupoDeCliente(rawValue: situacion[id]?.grupo ?? "") ?? .actual,
                porQue: situacion[id]?.grupo == "ACTUAL" ? nil : situacion[id]?.texto?.nilSiVacio
            )
        }
        .sorted { a, b in
            if a.enRiesgo != b.enRiesgo { return a.enRiesgo > b.enRiesgo }
            if a.abiertos != b.abiertos { return a.abiertos > b.abiertos }
            return a.nombre.lowercased() < b.nombre.lowercased()
        }
    }

    /// «2 abiertos · 1 en riesgo» · «Sin proyectos abiertos».
    static func resumenCliente(_ c: ClienteDeProyecto) -> String {
        if c.anterior, c.abiertos == 0 { return c.porQue ?? "Cliente anterior" }
        // Programado: lo que importa es cuándo arranca («Su proyecto arranca el 5 ene 2027»).
        if c.grupo == .programado { return c.porQue ?? "Proyecto programado" }
        let abiertos: String
        switch c.abiertos {
        case 0: abiertos = "Sin proyectos abiertos"
        case 1: abiertos = "1 abierto"
        default: abiertos = "\(c.abiertos) abiertos"
        }
        let base = c.enRiesgo > 0 ? "\(abiertos) · \(c.enRiesgo) en riesgo" : abiertos
        if c.anterior, let porQue = c.porQue { return "\(base) · \(porQue)" }
        return base
    }

    /// Filtro + búsqueda por título, cliente o responsable, ya ordenado.
    /// El proyecto que abrió un aviso va primero, aunque el filtro lo esconda.
    static func conResaltado(_ visibles: [ProyectoResumenFila], todos: [ProyectoResumenFila], id: Int?) -> [ProyectoResumenFila] {
        guard let id, let elegido = todos.first(where: { $0.id == id }) else { return visibles }
        return [elegido] + visibles.filter { $0.id != id }
    }

    static func aplicar(
        _ proyectos: [ProyectoResumenFila], filtro: Filtro, consulta: String, clienteId: Int? = nil
    ) -> [ProyectoResumenFila] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return proyectos
            .filter { p in
                cumple(p, filtro) && (clienteId == nil || p.client?.id == clienteId) && (q.isEmpty || [p.title, p.client?.name, p.responsable?.nombre]
                    .compactMap { $0?.lowercased() }
                    .contains { $0.contains(q) })
            }
            .sorted { a, b in
                let pa = salud(a.resumen?.salud).peso
                let pb = salud(b.resumen?.salud).peso
                if pa != pb { return pa < pb }
                return a.title.lowercased() < b.title.lowercased()
            }
    }

    /// Los estados en los que hay algo, y el elegido: «En riesgo 0 · Atrasados 0» solo ocupaba la fila.
    static func filtrosConAlgo(_ conteos: [Filtro: Int], elegido: Filtro) -> [Filtro] {
        Filtro.allCases.filter { $0 == .vigentes || $0 == .todos || $0 == elegido || (conteos[$0] ?? 0) > 0 }
    }

    /// Cuántos hay en cada filtro, para el número de la pastilla.
    static func conteos(_ proyectos: [ProyectoResumenFila]) -> [Filtro: Int] {
        var out: [Filtro: Int] = [:]
        for filtro in Filtro.allCases {
            out[filtro] = proyectos.filter { cumple($0, filtro) }.count
        }
        return out
    }

    /// La etiqueta del servidor si viene; si no, la nuestra.
    static func etiquetaSalud(_ proyecto: ProyectoResumenFila) -> String {
        proyecto.resumen?.etiqueta.nilSiVacio ?? salud(proyecto.resumen?.salud).etiqueta
    }

    /// El único texto de estado de la tarjeta: «Retrasado 6 días» (la etiqueta y el atraso juntos, sin
    /// repetirlos en otro renglón) o, en los demás casos, la etiqueta («En riesgo», «En tiempo»…).
    static func etiquetaChip(_ proyecto: ProyectoResumenFila) -> String {
        let etiqueta = etiquetaSalud(proyecto)
        // Cuenta lo mismo que la lista de su ficha («Al plan le faltan 8 cosas»): el motivo solo cuenta los datos de la ficha.
        let faltan = (proyecto.resumen?.faltantes ?? []).map(\.etiqueta)
        let cuantas = Set(faltan).count
        if salud(proyecto.resumen?.salud) == .incompleto, let una = faltan.first {
            let primera = una.prefix(1).lowercased() + una.dropFirst()
            return cuantas == 1 ? "Falta \(primera)" : "Faltan \(cuantas) datos"
        }
        if salud(proyecto.resumen?.salud) == .incompleto { return proyecto.resumen?.motivo.nilSiVacio ?? etiqueta }
        guard salud(proyecto.resumen?.salud) == .retrasado,
              let dias = proyecto.resumen?.diasDeRetraso, dias > 0 else { return etiqueta }
        return "\(etiqueta) \(dias) \(dias == 1 ? "día" : "días")"
    }

    /// La línea de fechas de la tarjeta: «Quedan 9 días · Próximo: Entrega de acabados · 5 dic». Un
    /// proyecto retrasado no repite el atraso (ya va en el chip) y uno cerrado no cuenta plazo. `nil`
    /// si no hay nada que decir.
    static func lineaDeFechas(_ proyecto: ProyectoResumenFila) -> String? {
        let s = salud(proyecto.resumen?.salud)
        let retrasado = (proyecto.resumen?.diasDeRetraso ?? 0) > 0
        let cerrado = s == .terminado || s == .cancelado
        var partes: [String] = [loQueFalta(proyecto)].compactMap { $0 }
        let plazo = plazoTexto(proyecto)
        let yaEnElChip = plazo == etiquetaChip(proyecto) || ((s == .incompleto || s == .sinPlan) && plazo == proyecto.resumen?.motivo)
        if !retrasado && !cerrado && !yaEnElChip { partes.append(plazo) }
        if let hito = proximoHitoTexto(proyecto) { partes.append(hito) }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// «alcance, cronograma y 6 más»: el chip dice cuántos datos faltan; aquí, cuáles. Con uno solo ya lo dice el chip.
    private static func loQueFalta(_ proyecto: ProyectoResumenFila) -> String? {
        guard salud(proyecto.resumen?.salud) == .incompleto else { return nil }
        var faltan: [String] = []
        for etiqueta in (proyecto.resumen?.faltantes ?? []).map(\.etiqueta) {
            let texto = etiqueta.prefix(1).lowercased() + etiqueta.dropFirst()
            if !faltan.contains(texto) { faltan.append(texto) }
        }
        switch faltan.count {
        case 0, 1: return nil
        case 2: return faltan.joined(separator: " y ")
        default: return "\(faltan.prefix(2).joined(separator: ", ")) y \(faltan.count - 2) más"
        }
    }

    /// «Retrasado 6 días» · «Quedan 3 días» · el motivo del servidor.
    static func plazoTexto(_ proyecto: ProyectoResumenFila) -> String {
        guard let r = proyecto.resumen else { return "Sin plan de fechas" }
        if r.diasDeRetraso > 0 {
            return "Retrasado \(r.diasDeRetraso) \(r.diasDeRetraso == 1 ? "día" : "días")"
        }
        if let faltan = r.diasRestantes {
            if faltan <= 0 { return "Vence hoy" }
            if faltan == 1 { return "Queda 1 día" }
            return "Quedan \(faltan) días"
        }
        return r.motivo.nilSiVacio ?? "Sin fecha de fin"
    }

    /// «Próximo: Entrega de equipos · 25 sept» · `nil` si no hay cronograma.
    static func proximoHitoTexto(_ proyecto: ProyectoResumenFila) -> String? {
        guard let hito = proyecto.proximoHito, let nombre = hito.name.nilSiVacio else { return nil }
        guard let fecha = fechaCorta(hito.plannedDate) else { return "Próximo: \(nombre)" }
        return "Próximo: \(nombre) · \(fecha)"
    }

    /// La fecha como en todas partes: «7 dic» y, solo si no es el año en curso, «7 dic 2025»; nunca ISO. El día
    /// de calendario del API (los 10 primeros caracteres, sin mover de zona) contra el reloj de la app
    /// (`NxClock.now`); `nil` si no se puede leer.
    static func fechaLegible(_ iso: String?) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespaces)
        guard texto.count >= 10, let leida = FechaMexico.leer(String(texto.prefix(10))) else { return nil }
        return NxFormat.day(leida.fecha, now: NxClock.now)
    }

    /// «25 sept» del día de calendario del API (los 10 primeros caracteres, sin
    /// mover de zona); `nil` si no se puede leer.
    static func fechaCorta(_ iso: String?) -> String? {
        let texto = (iso ?? "").trimmingCharacters(in: .whitespaces)
        guard texto.count >= 10, let leida = FechaMexico.leer(String(texto.prefix(10))) else { return nil }
        return FechaMexico.diaCorto(leida.fecha)
    }
}
