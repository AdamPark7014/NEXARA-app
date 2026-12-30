import SwiftUI

/// Servicios en el iPhone (reestructura 14-12) — Android `ServiciosScreen`. Los tickets de los clientes de servicio
/// para quien va al sitio: lo urgente arriba; un toque abre el ticket con un solo botón grande (entrar o salir), las
/// fotos de antes y después con la cámara, y «dejar resuelto» cuando ya están las dos.
///
/// Quien gestiona hace además lo mismo que en la web (24-12): levanta y asigna tickets, da el visto bueno, reabre o cancela, y lleva los
/// clientes con sus sucursales, accesos y viáticos (`ClienteServicioView`).
struct ServiciosView: View {
    @State private var mios: [ServicioTicketFila]?
    @State private var abiertos: [ServicioTicketFila]?
    @State private var terminados: [ServicioTicketFila]?
    @State private var clientes: [ServiciosPanel.ClienteDelPanel] = []
    @State private var cuantosArchivados = 0
    @State private var archivados: [ServicioArchivado]?
    @State private var resumen: ServiciosResumen?
    @State private var personas: [ServicioPersona] = []
    /// No se pudieron leer y no hay de antes.
    @State private var personasNoCargaron = false
    @State private var gestion = false
    @State private var vista: ServiciosRules.Vista = .mios
    /// Quien gestiona y no atiende ninguno abre en «Abiertos»: «Míos» le salía siempre vacío.
    @State private var vistaTocada = false
    @State private var cifra: ServiciosGestionRules.Cifra?
    @State private var consulta = ""
    @State private var cargando = true
    @State private var error: String?
    @State private var aviso: String?
    @State private var alta: Alta?
    @State private var destino: Destino?

    private enum Alta: String, Identifiable {
        case ticket, cliente
        var id: String { rawValue }
    }

    /// A dónde lleva lo que se acaba de crear.
    private enum Destino: Hashable, Identifiable {
        case ticket(Int), cliente(Int), cotizaciones
        var id: Self { self }
    }

    private var lista: [ServicioTicketFila]? {
        switch vista {
        case .mios: return mios
        case .abiertos: return abiertos
        case .terminados: return terminados
        case .clientes: return nil
        }
    }

    private var visibles: [ServicioTicketFila] {
        let filtrados = (lista ?? []).filter { t in cifra.map { ServiciosGestionRules.cumple($0, t, ahora: NxClock.now) } ?? true }
        let encontrados = ServiciosGestionRules.buscar(filtrados, consulta)
        return vista == .terminados ? ServiciosGestionRules.ordenarTerminados(encontrados) : ServiciosRules.ordenar(encontrados)
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if gestion { encabezado }
                NxAvisoDeApoyo(personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await cargarPersonas() } }
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil }
                }
                if cargando && mios == nil {
                    NxSkeletonList(itemCount: 5, itemHeight: 84)
                } else if let error, mios == nil {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else if vista == .clientes {
                    seccionClientes
                } else if lista == nil {
                    NxSkeletonList(itemCount: 5, itemHeight: 84)
                } else {
                    seccionTickets(visibles)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task { if mios == nil { await cargar() } }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if gestion {
                    Button { alta = vista == .clientes ? .cliente : .ticket } label: { Image(systemName: "plus") }
                        .accessibilityLabel(vista == .clientes ? "Nuevo cliente" : "Nuevo ticket")
                        .accessibilityIdentifier("servicio-nuevo")
                }
            }
        }
        .sheet(item: $alta) { a in
            switch a {
            case .ticket:
                NuevoTicketDeServicioView(clientes: clientes, personas: personas) { id in
                    destino = id.map(Destino.ticket)
                    recargar()
                }
            case .cliente:
                ClienteDeServicioForm(existente: nil, personas: personas) { id in
                    destino = id.map(Destino.cliente)
                    recargar()
                }
            }
        }
        .navigationDestination(item: $destino) { d in
            switch d {
            case .ticket(let id):
                ServicioTicketView(ticketId: id, alCambiar: recargar, fichaDelCliente: clienteDelTicket).nxBrandNavBar(title: "Ticket", modulo: CoreExtraModule.servicios.rawValue)
            case .cliente(let id): fichaDeCliente(id)
            case .cotizaciones: CotizacionesView(sala: .servicio).nxBrandNavBar(title: "Cotizaciones", modulo: CoreExtraModule.servicios.rawValue)
            }
        }
    }

    /// Solo quien gestiona tiene la ficha del cliente.
    private var clienteDelTicket: ((Int) -> AnyView)? {
        gestion ? { AnyView(fichaDeCliente($0)) } : nil
    }

    private func fichaDeCliente(_ id: Int) -> some View {
        ClienteServicioView(clienteId: id, personas: personas, alCambiar: recargar, releerPersonas: personasNoCargaron ? { Task { await cargarPersonas() } } : nil)
            .nxBrandNavBar(title: "Cliente", modulo: CoreExtraModule.servicios.rawValue)
    }

    private var encabezado: some View {
        NxEncabezadoDeModulo(
            cifras: resumen.map { r in
                ServiciosGestionRules.Cifra.allCases.map { c in
                    NxCifraCompacta(
                        id: c.rawValue, valor: "\(ServiciosGestionRules.valor(c, r))", etiqueta: c.rawValue.lowercased(),
                        color: c == .vencidos ? NxColors.dangerText : c == cifra ? NxColors.brandText : nil, onTap: { elegir(c) }
                    )
                }
            } ?? [],
            pastillas: ServiciosRules.Vista.allCases.map { v in
                PastillaDeConsulta(etiqueta: v.rawValue, conteo: conteo(v), seleccionada: v == vista, onClick: { cambiar(a: v) })
            } + deCotizaciones,
            consulta: $consulta,
            placeholder: vista == .clientes ? "Buscar cliente" : "Folio, cliente, sucursal o persona"
        )
    }

    /// Las cotizaciones de Servicios, junto a sus tickets y clientes.
    private var deCotizaciones: [PastillaDeConsulta] {
        guard CoreNavigation.canOpenExtra(SessionStore.shared.currentUser, .cotizaciones) else { return [] }
        return [PastillaDeConsulta(etiqueta: "Cotizaciones", seleccionada: false) { destino = .cotizaciones }]
    }

    private func conteo(_ v: ServiciosRules.Vista) -> Int? {
        let n: Int
        switch v {
        case .mios: n = mios?.count ?? 0
        case .abiertos: n = abiertos?.count ?? 0
        case .terminados: n = 0
        case .clientes: n = clientes.count
        }
        return n > 0 ? n : nil
    }

    private func cambiar(a v: ServiciosRules.Vista) {
        vistaTocada = true
        vista = v
        cifra = nil
        if v == .terminados, terminados == nil { Task { await cargarTerminados() } }
    }

    /// Tocar una cifra lleva a la lista que cuenta; tocarla otra vez quita el filtro.
    private func elegir(_ c: ServiciosGestionRules.Cifra) {
        guard cifra != c else {
            cifra = nil
            return
        }
        cambiar(a: c == .porCerrar ? .terminados : .abiertos)
        cifra = c
    }

    @ViewBuilder
    private func seccionTickets(_ visibles: [ServicioTicketFila]) -> some View {
        if visibles.isEmpty, cifra != nil || consulta.nilSiVacio != nil {
            NxEmptyState(
                title: "Nada con ese filtro", subtitle: "", systemImage: CoreExtraModule.servicios.systemImage,
                actionLabel: "Ver todos", onAction: { cifra = nil; consulta = "" }
            )
        } else if visibles.isEmpty {
            NxEmptyState(
                title: vista == .mios ? "No tienes tickets abiertos" : vista == .terminados ? "Sin tickets terminados" : "Sin tickets abiertos",
                subtitle: vista == .mios ? "Cuando te asignen uno, aparece aquí." : vista == .terminados ? "Aquí quedan los que se cierran." : "Lo que reporta un cliente llega aquí.",
                systemImage: CoreExtraModule.servicios.systemImage,
                // Sin nada abierto, lo que se busca es lo que ya se atendió.
                actionLabel: vista == .terminados ? nil : "Ver terminados",
                onAction: vista == .terminados ? nil : { cambiar(a: .terminados) }
            )
        } else {
            MoreCabecera(titulo: cifra?.rawValue ?? vista.rawValue, trailing: "\(visibles.count)")
            ForEach(visibles) { t in
                NavigationLink {
                    ServicioTicketView(ticketId: t.id, alCambiar: recargar, fichaDelCliente: clienteDelTicket)
                        .nxBrandNavBar(title: t.folio ?? "Ticket", modulo: CoreExtraModule.servicios.rawValue)
                } label: {
                    TarjetaDeTicket(ticket: t)
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityIdentifier("servicio-ticket")
            }
        }
    }

    @ViewBuilder
    private var seccionClientes: some View {
        let encontrados = ServiciosGestionRules.buscarClientes(clientes, consulta)
        if encontrados.isEmpty {
            NxEmptyState(
                title: consulta.nilSiVacio == nil ? "Sin clientes de servicio" : "Ningún cliente con ese nombre",
                subtitle: consulta.nilSiVacio == nil ? "Da de alta el primero con el «+» de arriba." : "",
                systemImage: CoreExtraModule.servicios.systemImage
            )
        } else {
            NxAgrupada {
                ForEach(Array(encontrados.enumerated()), id: \.offset) { i, c in
                    if i > 0 { NxAgrupadaDivisor() }
                    NavigationLink { fichaDeCliente(c.id ?? 0) } label: {
                        NxFila(titulo: c.nombre ?? "Sin nombre", subtitulo: ServiciosGestionRules.resumen(c), chevron: true, trailing: {
                            if let n = c.urgentes, n > 0 { NxStatusChip(text: n == 1 ? "1 urgente" : "\(n) urgentes", tone: .danger).fixedSize() }
                        })
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityIdentifier("servicio-cliente")
                }
            }
        }
        if cuantosArchivados > 0 {
            NxAgrupada {
                NxFila(
                    titulo: "Archivados", subtitulo: cuantosArchivados == 1 ? "1 cliente" : "\(cuantosArchivados) clientes", chevron: archivados == nil,
                    onClick: alternarArchivados
                )
                ForEach(archivados ?? []) { c in
                    NxAgrupadaDivisor()
                    NavigationLink { fichaDeCliente(c.id) } label: {
                        NxFila(titulo: c.nombre ?? "Sin nombre", subtitulo: c.tickets == 1 ? "1 ticket" : "\(c.tickets ?? 0) tickets", chevron: true)
                    }
                    .buttonStyle(NxPressableStyle())
                }
            }
        }
    }

    private func alternarArchivados() {
        guard archivados == nil else {
            archivados = nil
            return
        }
        Task { await cargarArchivados() }
    }

    private func recargar() { Task { await cargar() } }

    private func cargar() async {
        cargando = true
        do {
            let panel = try await ServiciosRepository.shared.panel()
            gestion = panel.nivel == "gestion"
            mios = panel.misTickets ?? []
            if !vistaTocada, gestion, mios?.isEmpty != false { vista = .abiertos }
            clientes = (panel.clientes ?? []).filter { $0.id != nil }
            cuantosArchivados = panel.archivados ?? 0
            error = nil
            if gestion { await cargarGestion() }
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar los tickets")
            if mios == nil { self.error = mensaje } else { aviso = mensaje }
        }
        cargando = false
    }

    /// Los abiertos avisan si fallan; sin cifras ni personas la lista se sigue viendo.
    private func cargarGestion() async {
        let cifras = Task { try? await ServiciosRepository.shared.resumen() }
        let gente = Task { await cargarPersonas() }
        do {
            abiertos = try await ServiciosRepository.shared.abiertos()
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudieron cargar los tickets abiertos")
            if abiertos == nil { abiertos = [] }
        }
        if let r = await cifras.value { resumen = r }
        await gente.value
        if terminados != nil || vista == .terminados { await cargarTerminados() }
    }

    @MainActor
    private func cargarPersonas() async {
        let leidas = await leerDeApoyo { try await ServiciosRepository.shared.personas() }
        if let leidas { personas = leidas }
        personasNoCargaron = leidas == nil && personas.isEmpty
    }

    private func cargarTerminados() async {
        do {
            terminados = try await ServiciosRepository.shared.terminados()
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudieron cargar los tickets terminados")
            if terminados == nil { terminados = [] }
        }
    }

    private func cargarArchivados() async {
        do {
            archivados = try await ServiciosRepository.shared.archivados()
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudieron cargar los clientes archivados")
        }
    }
}

struct TarjetaDeTicket: View {
    let ticket: ServicioTicketFila

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(ticket.titulo?.nilSiVacio ?? "Sin título")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                // Ya pasó su tiempo límite: «Va tarde» dice más que la prioridad (no caben tres chips en el renglón).
                if ticket.vencido == true {
                    NxStatusChip(text: "Va tarde", tone: .danger).fixedSize()
                } else if let p = ServiciosRules.marcaPrioridad(ticket.prioridad) {
                    NxStatusChip(text: p.texto, tone: p.tono).fixedSize()
                }
                NxStatusChip(text: ServiciosRules.etiquetaEstado(ticket.estado), tone: ServiciosRules.tonoEstado(ticket.estado)).fixedSize()
            }
            let lugar = ServiciosRules.lugar(ticket)
            Text([ticket.folio, lugar.isEmpty ? nil : lugar].compactMap { $0 }.joined(separator: " · "))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .lineLimit(1)
            // Quién lo atiende y cuándo vence, como en la web; lo que ya dice el estado no se repite.
            let plazo = ["ASIGNADO", "EN_SITIO", "RESUELTO"].contains(ticket.estado ?? "")
                ? ServiciosGestionRules.plazo(estado: ticket.estado, limite: ticket.limite, vencido: ticket.vencido, ahora: NxClock.now) : nil
            let quien = [ticket.atiende?.nombre?.nilSiVacio, plazo?.texto].compactMap { $0 }.joined(separator: " · ")
            if !quien.isEmpty {
                Text(quien)
                    .font(NxType.bodySmall)
                    .foregroundStyle(plazo?.tono == .danger ? NxColors.dangerText : NxColors.muted)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// El ticket abierto: un botón grande (entrar o salir), las fotos y lo que reportaron.
struct ServicioTicketView: View {
    let ticketId: Int
    var alCambiar: () -> Void = {}
    /// Lo que abre el nombre del cliente. nil: sin permiso, o ya se viene de su ficha.
    var fichaDelCliente: ((Int) -> AnyView)? = nil

    @Environment(\.openURL) private var openURL
    @State private var ticket: ServicioTicket?
    @State private var error: String?
    @State private var errorAccion: String?
    @State private var ocupado: String?
    @State private var camara: String?
    /// «salida» o «resolver»: el renglón de nota abierto.
    @State private var formulario: String?
    @State private var nota = ""

    private var miId: Int? { SessionStore.shared.currentUser.flatMap { Int($0.id) } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.l) {
                if let ticket {
                    contenido(ticket)
                } else if let error {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 72)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task { if ticket == nil { await cargar() } }
        .fullScreenCover(item: Binding(get: { camara.map(MomentoFoto.init) }, set: { camara = $0?.id })) { m in
            GeoPhotoCaptureView(
                title: m.id == "ANTES" ? "Foto de antes" : "Foto de después",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                subtitulo: "Encuadra el equipo o el área de trabajo.",
                onConfirm: { foto in
                    camara = nil
                    correr("foto-\(m.id)", porDefecto: "No se pudo subir la foto") {
                        try await ServiciosRepository.shared.foto(ticketId, momento: m.id, jpeg: foto.jpeg)
                    }
                    return nil
                },
                onCancel: { camara = nil }
            )
        }
    }

    @ViewBuilder
    private func contenido(_ t: ServicioTicket) -> some View {
        let fotos = ServiciosRules.fotos(t)
        let accion = ServiciosRules.accion(t, miId: miId)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text(t.titulo?.nilSiVacio ?? "Sin título")
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
            let lugar = ServiciosRules.lugar(cliente: t.cliente?.nombre, sucursal: t.sucursal?.nombre, clave: t.sucursal?.clave)
            if !lugar.isEmpty {
                if let fichaDelCliente, let clienteId = t.cliente?.id {
                    NavigationLink {
                        fichaDelCliente(clienteId)
                    } label: {
                        HStack(spacing: NxSpacing.s) {
                            Text(lugar)
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.fg)
                                .multilineTextAlignment(.leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            NxChevronMaqueta()
                        }
                        .frame(minHeight: 44)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Abre la ficha del cliente")
                } else {
                    Text(lugar).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                }
            }
            HStack(spacing: NxSpacing.s) {
                NxStatusChip(text: ServiciosRules.etiquetaEstado(t.estado), tone: ServiciosRules.tonoEstado(t.estado)).fixedSize()
                if let p = ServiciosRules.marcaPrioridad(t.prioridad) {
                    NxStatusChip(text: p.texto, tone: p.tono).fixedSize()
                }
                if t.vencido == true {
                    NxStatusChip(text: "Va tarde", tone: .danger).fixedSize()
                }
            }
        }

        if let errorAccion {
            Text(errorAccion).nxSeVe(errorAccion).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText)
        }

        switch accion {
        case .entrada:
            NxPrimaryButton("Registrar entrada", systemImage: "arrow.right.to.line", loading: ocupado == "entrada", enabled: ocupado == nil) {
                correr("entrada", porDefecto: "No se pudo registrar tu entrada") { try await ServiciosRepository.shared.entrada(ticketId) }
            }
            .accessibilityIdentifier("servicio-entrada")
        case .salida:
            if formulario == nil {
                NxPrimaryButton("Registrar salida", systemImage: "arrow.left.to.line", enabled: ocupado == nil) { formulario = "salida" }
                    .accessibilityIdentifier("servicio-salida")
            }
        case .ninguna:
            EmptyView()
        }

        PasosDeGestionView(ticket: t, ocupado: ocupado) { clave, porDefecto, accion, alTerminar in
            correr(clave, porDefecto: porDefecto, accion, alTerminar: alTerminar)
        }

        if ServiciosRules.puedeSubirFotos(t) {
            NxAgrupada(titulo: "Fotos") {
                filaDeFotos(t, momento: "ANTES", etiqueta: "Antes", cuantas: fotos.antes)
                NxAgrupadaDivisor()
                filaDeFotos(t, momento: "DESPUES", etiqueta: "Después", cuantas: fotos.despues)
            }
        }

        if let formulario {
            formularioDeCierre(salida: formulario == "salida", falta: ServiciosRules.faltaParaResolver(fotos))
        } else if ServiciosRules.puedeResolver(t), accion != .salida, t.atiende?.id == miId || t.puedeGestionar == true {
            NxSecondaryButton("Dejar resuelto", enabled: ocupado == nil, fullWidth: true) { formulario = "resolver" }
        }

        CorregirBoton(
            modulo: .ticket,
            registro: String(ticketId),
            version: "\(t.estado ?? "")-\((t.visitas ?? []).count)-\((t.visitas ?? []).filter { $0.salida == nil }.count)",
            onHecho: {
                formulario = nil
                Task {
                    await cargar()
                    alCambiar()
                }
            }
        )

        if let descripcion = t.descripcion?.nilSiVacio {
            NxAgrupada(titulo: "Qué reportaron") {
                Text(descripcion)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(NxSpacing.screenH)
            }
        }
        if let direccion = t.sucursal?.direccion?.nilSiVacio {
            NxAgrupada(titulo: "Dónde") {
                NxFila(titulo: direccion, subtitulo: t.sucursal?.ciudad, chevron: true, onClick: {
                    let q = [direccion, t.sucursal?.ciudad].compactMap { $0 }.joined(separator: ", ")
                    if let url = URL(string: "http://maps.apple.com/?q=\(q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")") {
                        openURL(url)
                    }
                })
            }
        }
        ComoQuedoView(ticket: t)
        if let clienteId = t.cliente?.id {
            CajaDelTicketView(clienteId: clienteId, sucursalId: t.sucursal?.id)
        }
        let visitas = t.visitas ?? []
        if !visitas.isEmpty {
            NxAgrupada(titulo: "Visitas", pie: ServiciosRules.duracion(t.minutosEnSitio).map { "\($0) en sitio" }) {
                ForEach(Array(visitas.enumerated()), id: \.element.id) { i, v in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: v.persona?.nilSiVacio ?? "Visita",
                        subtitulo: [v.salida == nil ? "En sitio ahora" : ServiciosRules.duracion(v.minutos), v.nota?.nilSiVacio]
                            .compactMap { $0 }.joined(separator: " · ")
                    )
                }
            }
        }
        DineroEHistoriaView(ticket: t)
    }

    private func filaDeFotos(_ t: ServicioTicket, momento: String, etiqueta: String, cuantas: Int) -> some View {
        let urls = (t.evidencias ?? []).filter { $0.momento == momento }.compactMap { $0.url }
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(spacing: NxSpacing.m) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(etiqueta).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    Text(ServiciosRules.cuantas(cuantas))
                        .font(NxType.bodySmall)
                        .foregroundStyle(cuantas == 0 ? NxColors.warningText : NxColors.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxSecondaryButton(
                    cuantas == 0 ? "Tomar foto" : "Otra",
                    systemImage: "camera",
                    loading: ocupado == "foto-\(momento)",
                    enabled: ocupado == nil
                ) { camara = momento }
                .accessibilityIdentifier("servicio-foto-\(momento.lowercased())")
            }
            if !urls.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: NxSpacing.s) {
                        ForEach(urls, id: \.self) { u in
                            NxFotoQueAbre(url: u, titulo: etiqueta) {
                                AuthenticatedImage(url: u)
                                    .frame(width: 72, height: 72)
                                    .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                    .accessibilityLabel("Foto de \(etiqueta.lowercased())")
                            }
                        }
                    }
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
    }

    private func formularioDeCierre(salida: Bool, falta: String?) -> some View {
        NxAgrupada(titulo: salida ? "Registrar salida" : "Dejar resuelto") {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                TextField("Qué se hizo", text: $nota, axis: .vertical)
                    .lineLimit(3...6)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .padding(12)
                    .modifier(NxFondoDeCampo())
                    .onChange(of: nota) { _, v in if v.count > 600 { nota = String(v.prefix(600)) } }
                if let falta {
                    Text(falta).font(NxType.bodySmall).foregroundStyle(NxColors.warningText)
                }
                let listo = ocupado == nil && falta == nil && !nota.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                NxPrimaryButton(salida ? "Salir y dejar resuelto" : "Dejar resuelto", enabled: listo) {
                    let texto = nota
                    formulario = nil
                    if salida {
                        correr("salida", porDefecto: "No se pudo registrar tu salida") {
                            try await ServiciosRepository.shared.salida(ticketId, nota: texto, resuelto: true)
                        }
                    } else {
                        correr("resolver", porDefecto: "No se pudo dejar resuelto") {
                            try await ServiciosRepository.shared.resolver(ticketId, nota: texto)
                        }
                    }
                }
                if salida {
                    NxSecondaryButton("Salir, sigue pendiente", enabled: ocupado == nil, fullWidth: true) {
                        let texto = nota
                        formulario = nil
                        correr("salida", porDefecto: "No se pudo registrar tu salida") {
                            try await ServiciosRepository.shared.salida(ticketId, nota: texto, resuelto: false)
                        }
                    }
                }
                NxSecondaryButton("Cancelar", enabled: ocupado == nil, fullWidth: true) { formulario = nil }
            }
            .padding(NxSpacing.screenH)
        }
    }

    private func cargar() async {
        do {
            ticket = try await ServiciosRepository.shared.ticket(ticketId)
            error = nil
        } catch {
            if ticket == nil { self.error = error.toUserMessage(fallback: "No se pudo abrir el ticket") }
        }
    }

    /// Una acción a la vez: se apagan los botones para no repetirla con un doble toque.
    private func correr(_ clave: String, porDefecto: String, _ accion: @escaping () async throws -> Void, alTerminar: @escaping () -> Void = {}) {
        guard ocupado == nil else { return }
        ocupado = clave
        errorAccion = nil
        Task { @MainActor in
            do {
                try await accion()
                NxHaptics.tick()
                alTerminar()
                if clave == "salida" || clave == "resolver" { nota = "" }
                await cargar()
                alCambiar()
            } catch {
                errorAccion = error.toUserMessage(fallback: porDefecto)
            }
            ocupado = nil
        }
    }
}

/// Envoltura para abrir la cámara con `fullScreenCover(item:)`.
private struct MomentoFoto: Identifiable {
    let id: String
}
