import SwiftUI

/// Ficha de un cliente de servicio — Android `ClienteServicioScreen`: lo mismo que `/erp/servicios/:id` en la web, en cuatro secciones y
/// con el «+» de cada una. Cada guardado vuelve a leer la ficha: lo que se ve es lo que quedó en el servidor.
struct ClienteServicioView: View {
    let clienteId: Int
    let personas: [ServicioPersona]
    var alCambiar: () -> Void = {}
    /// Presente si las personas no se pudieron leer: las hojas de viático, estancia y datos las necesitan.
    var releerPersonas: (() -> Void)?

    private enum Seccion: String, CaseIterable { case tickets = "Tickets", sucursales = "Sucursales", viaticos = "Viáticos", datos = "Datos" }

    private enum Hoja: Identifiable {
        case viatico, estancia, datos
        /// Con la sucursal ya elegida si se levanta desde la suya.
        case ticket(Int?)
        case sucursal(ServicioSucursalFicha?)
        case acceso(ServicioSucursalFicha?)

        var id: String {
            switch self {
            case .ticket(let s): return "ticket-\(s ?? 0)"
            case .viatico: return "viatico"
            case .estancia: return "estancia"
            case .datos: return "datos"
            case .sucursal(let s): return "sucursal-\(s?.id ?? 0)"
            case .acceso(let s): return "acceso-\(s?.id ?? 0)"
            }
        }
    }

    @Environment(\.dismiss) private var dismiss
    @State private var cliente: ServicioClienteFicha?
    @State private var tickets: [ServicioTicketFila]?
    @State private var viaticos: ServicioViaticos?
    @State private var seccion: Seccion = .tickets
    @State private var hoja: Hoja?
    @State private var error: String?
    @State private var aviso: String?
    @State private var hecho: String?
    @State private var errorAccion: String?
    @State private var ocupado = false
    @State private var confirmar = false
    @State private var ticketNuevo: Int?
    @State private var buscaSucursal = ""
    @State private var topeSucursales = ServiciosGestionRules.sucursalesPorTanda

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let releerPersonas { NxAvisoDeApoyo([ListaDeApoyoRules.personas], onReintentar: releerPersonas) }
                if let cliente {
                    contenido(cliente)
                } else if let error {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 72)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .nxRecargable { await cargar() }
        .task { if cliente == nil { await cargar() } }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let cliente, cliente.archivadoEn == nil, seccion != .datos {
                    Button { hoja = nueva } label: { Image(systemName: "plus") }
                        .accessibilityLabel(etiquetaDeNuevo)
                        .accessibilityIdentifier("servicio-cliente-nuevo")
                }
            }
        }
        .navigationDestination(item: $ticketNuevo) { id in
            ServicioTicketView(ticketId: id, alCambiar: recargar).nxBrandNavBar(title: "Ticket", modulo: CoreExtraModule.servicios.rawValue)
        }
        .sheet(item: $hoja) { h in hojaAbierta(h) }
    }

    private var nueva: Hoja {
        switch seccion {
        case .tickets: return .ticket(nil)
        case .sucursales: return .sucursal(nil)
        case .viaticos, .datos: return .viatico
        }
    }

    private var etiquetaDeNuevo: String {
        switch seccion {
        case .tickets: return "Nuevo ticket"
        case .sucursales: return "Nueva sucursal"
        case .viaticos, .datos: return "Pedir viático"
        }
    }

    @ViewBuilder
    private func hojaAbierta(_ h: Hoja) -> some View {
        switch h {
        case .ticket(let s):
            NuevoTicketDeServicioView(clienteFijo: clienteId, nombreDelFijo: cliente?.nombre, sucursalInicial: s, personas: personas) { id in
                ticketNuevo = id
                recargar()
            }
        case .viatico: ViaticoDeServicioView(clienteId: clienteId, personas: personas, onHecho: guardado)
        case .estancia: EstanciaDeServicioView(clienteId: clienteId, personas: personas, onHecho: guardado)
        case .datos: ClienteDeServicioForm(existente: cliente, personas: personas) { _ in guardado("Datos guardados.") }
        case .sucursal(let s): 
            SucursalDeServicioForm(
                clienteId: clienteId, existente: s,
                onAcceso: s != nil && cliente?.administraAccesos == true ? { hoja = .acceso(s) } : nil,
                onTicket: s != nil && cliente?.archivadoEn == nil ? { hoja = .ticket(s?.id) } : nil, onHecho: guardado
            )
        case .acceso(let s):
            let acceso = s == nil ? cliente?.acceso : s?.acceso
            AccesoAlPortalView(
                clienteId: clienteId, sucursalId: s?.id, deQuien: s?.nombre ?? cliente?.nombre ?? "El cliente",
                correoActual: acceso?.activo == true ? acceso?.correo : nil, onHecho: guardado
            )
        }
    }

    private func guardado(_ texto: String) {
        hecho = texto
        recargar()
    }

    private func recargar() {
        Task { await cargar() }
        alCambiar()
    }

    private func cargar() async {
        let repo = ServiciosRepository.shared
        let ficha = Task { try await repo.cliente(clienteId) }
        let lista = Task { try await repo.ticketsDe(cliente: clienteId) }
        let dinero = Task { try await repo.viaticos(cliente: clienteId) }
        var falla: String?
        do { cliente = try await ficha.value } catch { falla = error.toUserMessage(fallback: "No se pudo cargar el cliente") }
        do { tickets = try await lista.value } catch { falla = falla ?? error.toUserMessage(fallback: "No se pudieron cargar los tickets") }
        do { viaticos = try await dinero.value } catch { falla = falla ?? error.toUserMessage(fallback: "No se pudieron cargar los viáticos") }
        error = cliente == nil ? falla : nil
        aviso = cliente == nil ? nil : falla
    }

    /// Lo que no lleva hoja: archivar, reactivar, borrar y abrir la sala.
    private func hacer(_ porDefecto: String, _ accion: @escaping () async throws -> Void) {
        guard !ocupado else { return }
        ocupado = true
        errorAccion = nil
        hecho = nil
        Task { @MainActor in
            do { try await accion() } catch { errorAccion = error.toUserMessage(fallback: porDefecto) }
            ocupado = false
        }
    }

    private func encabezado(_ c: ServicioClienteFicha) -> some View {
        HStack(alignment: .top, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 2) {
                Text(c.nombre ?? "Cliente").font(NxType.titleLarge).foregroundStyle(NxColors.fg)
                Text([c.prefijo, c.encargado?.nombre?.nilSiVacio.map { "lo lleva \($0)" }].compactMap { $0 }.joined(separator: " · "))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if c.archivadoEn != nil { NxStatusChip(text: "Archivado", tone: .neutral).fixedSize() }
        }
    }

    @ViewBuilder
    private func contenido(_ c: ServicioClienteFicha) -> some View {
        // Al buscar una sucursal el nombre se quita, como el título de iPhone: con el teclado abierto caben más.
        if seccion != .sucursales || buscaSucursal.isEmpty { encabezado(c) }
        if let hecho { Text(hecho).font(NxType.bodyMedium).foregroundStyle(NxColors.successText) }
        if let aviso { MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil } }
        NxEncabezadoDeModulo(
            pastillas: Seccion.allCases.map { s in
                let n = s == .tickets ? tickets?.count : s == .sucursales ? c.sucursales?.count : nil
                return PastillaDeConsulta(etiqueta: s.rawValue, conteo: (n ?? 0) > 0 ? n : nil, seleccionada: s == seccion, onClick: { seccion = s })
            }
        )
        switch seccion {
        case .tickets: seccionTickets
        case .sucursales: seccionSucursales(c)
        case .viaticos: seccionViaticos(c)
        case .datos: seccionDatos(c)
        }
    }

    @ViewBuilder
    private var seccionTickets: some View {
        let lista = ServiciosGestionRules.ordenarTerminados(ServiciosRules.ordenar(tickets ?? []))
        if tickets != nil, lista.isEmpty {
            NxEmptyState(
                title: "Sin tickets", subtitle: "Aquí queda cada servicio que pide este cliente.", systemImage: CoreExtraModule.servicios.systemImage,
                actionLabel: cliente?.archivadoEn == nil ? etiquetaDeNuevo : nil, onAction: { hoja = nueva }
            )
        }
        ForEach(lista) { t in
            NavigationLink {
                ServicioTicketView(ticketId: t.id, alCambiar: recargar)
                    .nxBrandNavBar(title: t.folio ?? "Ticket", modulo: CoreExtraModule.servicios.rawValue)
            } label: {
                TarjetaDeTicket(ticket: t)
            }
            .buttonStyle(NxPressableStyle())
        }
    }

    @ViewBuilder
    private func seccionSucursales(_ c: ServicioClienteFicha) -> some View {
        let lista = c.sucursales ?? []
        let halladas = ServiciosGestionRules.buscarSucursales(lista, buscaSucursal)
        if ServiciosGestionRules.conBuscador(lista.count) {
            NxSearchField(text: $buscaSucursal, placeholder: "Número o nombre")
                .onChange(of: buscaSucursal) { topeSucursales = ServiciosGestionRules.sucursalesPorTanda }
        }
        if lista.isEmpty {
            NxEmptyState(
                title: "Sin sucursales", subtitle: "Con su dirección, el técnico llega sin preguntar.", systemImage: CoreExtraModule.servicios.systemImage,
                actionLabel: cliente?.archivadoEn == nil ? etiquetaDeNuevo : nil, onAction: { hoja = nueva }
            )
        } else if halladas.isEmpty {
            NxEmptyState(
                title: "Ninguna sucursal coincide", subtitle: "Prueba con su número o parte del nombre.", systemImage: CoreExtraModule.servicios.systemImage,
                actionLabel: "Ver todas", onAction: { buscaSucursal = "" }
            )
        } else {
            NxAgrupada(pie: c.administraAccesos == true ? "Toca una sucursal para levantar un ticket, llamar, corregirla o darle acceso al portal." : "Toca una sucursal para levantar un ticket, llamar o corregirla.") {
                ForEach(Array(halladas.prefix(topeSucursales).enumerated()), id: \.element.id) { i, s in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: ServiciosGestionRules.nombre(s),
                        subtitulo: ServiciosGestionRules.datos(s), chevron: true, onClick: { hoja = .sucursal(s) },
                        trailing: { chipDeSucursal(s) }
                    )
                    // Solo si ya entra al portal: darlo de nuevo está dentro de la sucursal y no repetido en cada renglón.
                    if c.administraAccesos == true, s.acceso?.activo == true {
                        NxTextButton(ServiciosGestionRules.estadoDeAcceso(s.acceso, ahora: NxClock.now)) { hoja = .acceso(s) }
                        .padding(.leading, 4)
                    }
                }
            }
            if halladas.count > topeSucursales {
                NxTextButton("Ver más (\(halladas.count - topeSucursales))") { topeSucursales += ServiciosGestionRules.sucursalesPorTanda }
            }
        }
    }

    @ViewBuilder
    private func chipDeSucursal(_ s: ServicioSucursalFicha) -> some View {
        let n = s.abiertos ?? 0
        if s.activa == false {
            NxStatusChip(text: "Sin servicio", tone: .neutral).fixedSize()
        } else if n > 0 {
            NxStatusChip(text: n == 1 ? "1 abierto" : "\(n) abiertos", tone: .info).fixedSize()
        }
    }

    @ViewBuilder
    private func seccionViaticos(_ c: ServicioClienteFicha) -> some View {
        if let viaticos {
            let pedidos = viaticos.viaticos ?? [], estancias = viaticos.estancias ?? []
            if pedidos.isEmpty, estancias.isEmpty {
                NxEmptyState(
                    title: "Sin viáticos", subtitle: "Aquí se juntan los de sus visitas.", systemImage: CoreExtraModule.servicios.systemImage,
                    actionLabel: cliente?.archivadoEn == nil ? etiquetaDeNuevo : nil, onAction: { hoja = nueva }
                )
            }
            if !pedidos.isEmpty {
                NxAgrupada(titulo: "Viáticos", pie: "\(ServiciosGestionRules.pesos(pedidos.reduce(0) { $0 + ($1.monto ?? 0) })) pedidos") {
                    ForEach(Array(pedidos.enumerated()), id: \.element.id) { i, v in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxAbreFicha(ficha: .viatico(v.id)) { abre in
                            NxFila(
                                titulo: ServiciosGestionRules.conceptoDeViatico(v.categoria),
                                subtitulo: [v.persona?.nilSiVacio, v.ticket?.folio, v.estatus?.nilSiVacio, v.motivo?.nilSiVacio].compactMap { $0 }.joined(separator: " · "),
                                chevron: abre,
                                trailing: {
                                    Text(ServiciosGestionRules.pesos(v.aprobado ?? v.monto ?? 0)).font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                                }
                            )
                        }
                    }
                }
            }
            if !estancias.isEmpty {
                NxAgrupada(titulo: "Estancias") {
                    ForEach(Array(estancias.enumerated()), id: \.element.id) { i, e in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(titulo: e.nombre?.nilSiVacio ?? e.ciudad?.nilSiVacio ?? "Estancia", subtitulo: lineaDeEstancia(e))
                    }
                }
            }
            if c.archivadoEn == nil { NxSecondaryButton("Nueva estancia", fullWidth: true) { hoja = .estancia } }
        } else {
            NxSkeletonList(itemCount: 3, itemHeight: 64)
        }
    }

    private func lineaDeEstancia(_ e: ServicioEstancia) -> String {
        [
            ServiciosGestionRules.rango(e.desde, e.hasta),
            (e.personas ?? []).compactMap(\.nombre).joined(separator: ", ").nilSiVacio,
            "\(ServiciosGestionRules.pesos(e.porPersona ?? 0)) por persona",
        ].compactMap { $0 }.joined(separator: " · ")
    }

    @ViewBuilder
    private func seccionDatos(_ c: ServicioClienteFicha) -> some View {
        let datos = datosConValor(c)
        NxAgrupada(titulo: "Datos", pie: "Folios \(c.prefijo ?? ""), van \(c.ultimoFolio ?? 0).") {
            if datos.isEmpty { NxFila(titulo: "Sin datos de contacto todavía.", tituloColor: NxColors.muted) }
            ForEach(Array(datos.enumerated()), id: \.offset) { i, d in
                if i > 0 { NxAgrupadaDivisor() }
                NxFila(titulo: d.valor, subtitulo: d.etiqueta)
            }
        }
        NxSecondaryButton("Corregir datos", enabled: !ocupado, fullWidth: true) { hoja = .datos }
        let puede = c.administraAccesos == true
        NxAgrupada(titulo: "Portal del cliente") {
            NxFila(
                titulo: ServiciosGestionRules.estadoDeAcceso(c.acceso, ahora: NxClock.now),
                subtitulo: puede ? "Toca para dar, cambiar o quitar el acceso." : "Lo dan dirección y sistemas.",
                chevron: puede, onClick: puede ? { hoja = .acceso(nil) } : nil
            )
        }
        CajaDelTicketView(clienteId: clienteId, sucursalId: nil)
        NxSecondaryButton("Sala del cliente", enabled: !ocupado, fullWidth: true) { abrirSala() }
        if let errorAccion { Text(errorAccion).nxSeVe(errorAccion).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText) }
        if puede { archivarOBorrar(c) }
    }

    private func datosConValor(_ c: ServicioClienteFicha) -> [(etiqueta: String, valor: String)] {
        let todos: [(String, String?)] = [
            ("Encargado", c.encargado?.nombre), ("Contacto", c.contactoNombre), ("Teléfono", c.contactoTelefono), ("Correo", c.contactoCorreo),
            ("Razón social", c.razonSocial), ("RFC", c.rfc),
        ]
        var out: [(etiqueta: String, valor: String)] = []
        for (etiqueta, valor) in todos {
            if let valor = valor?.nilSiVacio { out.append((etiqueta: etiqueta, valor: valor)) }
        }
        return out
    }

    /// Sin movimientos es un alta equivocada y se borra; con historia se archiva. Solo quien administra accesos.
    @ViewBuilder
    private func archivarOBorrar(_ c: ServicioClienteFicha) -> some View {
        if c.archivadoEn != nil {
            NxSecondaryButton("Reactivar cliente", enabled: !ocupado, fullWidth: true) {
                hacer("No se pudo reactivar") {
                    try await ServiciosRepository.shared.reactivar(clienteId)
                    guardado("Cliente activo otra vez. Si usaba el portal, dale acceso de nuevo.")
                }
            }
        } else {
            let vacio = ServiciosGestionRules.sePuedeBorrar(c, viaticos)
            let verbo = vacio ? "Borrar cliente" : "Archivar cliente"
            NxTextButton(confirmar ? "Confirmar: \(verbo.lowercased())" : verbo, tint: NxColors.dangerText) {
                guard confirmar else {
                    confirmar = true
                    return
                }
                confirmar = false
                if vacio { borrar() } else { archivar() }
            }
            .disabled(ocupado)
            if confirmar {
                NotaDeVentas(texto: vacio ? "Se borra con sus sucursales y no se puede deshacer." : "Sale de la lista y su portal se cierra. Se puede reactivar.")
            }
        }
    }

    private func archivar() {
        hacer("No se pudo archivar") {
            try await ServiciosRepository.shared.archivar(clienteId)
            guardado("Cliente archivado. Lo encuentras en «Archivados».")
        }
    }

    private func borrar() {
        hacer("No se pudo borrar") {
            try await ServiciosRepository.shared.borrarCliente(clienteId)
            alCambiar()
            dismiss()
        }
    }

    private func abrirSala() {
        hacer("No se pudo abrir la sala") {
            guard let canal = try await ServiciosRepository.shared.sala(cliente: clienteId), canal > 0 else {
                errorAccion = "No se pudo abrir la sala."
                return
            }
            DeepLinkCoordinator.shared.ingest(destination: .core(CoreLink(module: .chat, chatChannelId: canal)))
        }
    }
}
