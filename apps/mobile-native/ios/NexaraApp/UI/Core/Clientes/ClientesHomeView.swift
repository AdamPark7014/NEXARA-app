import SwiftUI

/// Textos e iconos del padrón como en Android (`ClientSector.shortLabel` y su
/// glifo): «Proyectos», «Corporativos», «Comerciales» (los tres en plural); carpeta, edificio y maletín.
extension ClientSector {
    var padronEtiqueta: String {
        switch self {
        case .proyecto: return "Proyectos"
        case .corporativo: return "Corporativos"
        case .comercial: return "Comerciales"
        }
    }

    var padronSimbolo: String {
        switch self {
        case .proyecto: return "folder"
        case .corporativo: return "building.2"
        case .comercial: return "briefcase"
        }
    }
}

/// Clientes de Core (`/erp/clientes`) — como `ClientsListScreen` de Android, con el sistema de las apps
/// (rondas 1 y 2 del capataz): cabecera fija con la barra y los sectores como PESTAÑAS con subrayado (si ves
/// más de uno: cada sector es otra lista, no un filtro), buscador, «Clientes · N» con la ayuda del sector,
/// filas-tarjeta con su RFC rotulado y SIEMPRE su chip de estado («Activo» / «Inactivo»; el encargado ya no
/// se disfraza de chip, va en su renglón) y el «+» de la barra («Nuevo cliente») solo con `puedeAgregar`.
///
/// La barra teal con «Clientes» la pone quien abre la pantalla; la ficha
/// («Cliente») y el alta («Nuevo cliente») llevan la suya desde aquí.
struct ClientesHomeView: View {
    /// Deep link `/erp/clientes/:id`.
    var initialClientId: Int? = nil
    /// `?sector=proyecto|corporativo|comercial`.
    var initialSectorSlug: String? = nil

    @EnvironmentObject var session: SessionStore
    @State private var sector: ClientSector?
    @State private var items: [CoreSalesClient] = []
    @State private var loading = true
    @State private var error: String?
    @State private var query = ""
    @State private var openClientId: Int?
    @State private var showNuevo = false
    @State private var didApplyInitial = false
    /// Hasta confirmar con el API nadie ve «Nuevo cliente».
    @State private var permisos = CoreClientPermissions.ninguno

    private var allowed: [ClientSector] { ClientSector.sectors(for: session.currentUser?.email) }

    /// Solo dirección general y super admin ven de quién es cada cliente.
    private var showOwner: Bool {
        CoreOrg.isCeo(session.currentUser?.email)
            || session.currentUser?.isSuperAdmin == true
    }

    /// Búsqueda por nombre, razón social, RFC o encargado (la de la web).
    private var visible: [CoreSalesClient] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return items }
        return items.filter { c in
            c.name.lowercased().contains(q)
                || (c.legalName ?? "").lowercased().contains(q)
                || (c.taxId ?? "").lowercased().contains(q)
                || (c.owner?.nombre ?? "").lowercased().contains(q)
        }
    }

    var body: some View {
        Group {
            if allowed.isEmpty {
                ScrollView {
                    NxEmptyState(
                        title: "Sin acceso a Clientes",
                        subtitle: "Tu cuenta no tiene sectores de clientes asignados.",
                        systemImage: "lock"
                    )
                }
            } else {
                VStack(spacing: 0) {
                    // Cabecera fija: solo los sectores (el buscador, el encabezado y la lista se desplazan).
                    if allowed.count > 1 {
                        NxUnderlineTabs(
                            tabs: allowed.map { NxUnderlineTab(id: $0, title: $0.padronEtiqueta) },
                            selection: sectorElegido
                        )
                    }
                    lista
                }
            }
        }
        .nxScreenBackground()
        // Crear: el «+» de la barra superior (en iOS ya no hay botón flotante que tape la última fila).
        .nxAddButton("Nuevo cliente", visible: !allowed.isEmpty && permisos.puedeAgregar) {
            showNuevo = true
        }
        .nxDetalle(item: $openClientId, id: { $0 }, vacio: "Elige un cliente", "Aquí ves su ficha sin perder la lista.") { id in
            ClienteDetailView(clientId: id) {
                Task { await load(refresh: true) }
            }
            .nxBrandNavBar(title: "Cliente")
        }
        .navigationDestination(isPresented: $showNuevo) {
            ClienteNuevoView(presetSector: sector) { createdId in
                // Como la web y Android: del alta se sale a la ficha recién creada.
                showNuevo = false
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                    openClientId = createdId
                }
                Task { await load(refresh: true) }
            }
            .nxBrandNavBar(title: "Nuevo cliente")
        }
        .task {
            if !didApplyInitial {
                didApplyInitial = true
                if let initialClientId, initialClientId > 0 { openClientId = initialClientId }
                let slug = (initialSectorSlug ?? "").lowercased()
                let preset = allowed.first { $0.slug == slug || $0.rawValue.lowercased() == slug }
                let first = preset ?? allowed.first
                if sector != first {
                    sector = first
                    return
                }
            }
            await load()
        }
        .task { await loadPermisos() }
        .onChange(of: sector) { _, _ in
            Task { await load() }
        }
    }

    /// El sector de la pestaña elegida (`sector` es opcional hasta que se aplica el enlace inicial).
    private var sectorElegido: Binding<ClientSector> {
        Binding(
            get: { sector ?? allowed.first ?? .proyecto },
            set: { nuevo in
                if sector != nuevo { sector = nuevo }
            }
        )
    }

    private func loadPermisos() async {
        // Un fallo aquí no tumba la lista: se queda lo que ya había.
        if let fresh = try? await ClientesRepository.shared.permissions() {
            permisos = fresh
        }
    }

    // MARK: Lista

    private var lista: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $query, placeholder: "Buscar nombre, RFC o razón social")

                if let sector {
                    // La cuenta va dentro del título («Clientes · 4»), no suelta a la derecha.
                    NxSectionHeader(title: loading ? "Clientes" : "Clientes · \(visible.count)", subtitle: sector.help)
                }

                if let error {
                    if items.isEmpty {
                        NxErrorState(message: error, retry: { Task { await load() } })
                    } else {
                        NxRefreshErrorBanner(message: error, onRetry: { Task { await load(refresh: true) } })
                    }
                }

                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.screenH)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .scrollDismissesKeyboard(.interactively)
        .nxRecargable {
            await loadPermisos()
            await load(refresh: true)
        }
    }

    @ViewBuilder
    private var contenido: some View {
        if loading {
            NxSkeletonList()
        } else if error != nil && items.isEmpty {
            EmptyView()
        } else if !items.isEmpty && visible.isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ningún cliente de este sector coincide con «\(query.trimmingCharacters(in: .whitespacesAndNewlines))».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { query = "" }
            )
        } else if visible.isEmpty {
            if permisos.puedeAgregar {
                // Aquí «Crear el primero» ES la acción de la pantalla: va primaria.
                NxEmptyState(
                    title: "Nadie en este sector todavía",
                    subtitle: "Da de alta el primer cliente del sector.",
                    systemImage: "building.2",
                    actionLabel: "Crear el primero",
                    onAction: { showNuevo = true }
                )
            } else {
                NxEmptyState(
                    title: "Nadie en este sector todavía",
                    subtitle: "Aún no hay clientes dados de alta en este sector.",
                    systemImage: "building.2"
                )
            }
        } else {
            NxAgrupadaLista(visible) { c in fila(c) }
                .nxAbrirPrimero(visible.first?.id) { openClientId = $0 }
        }
    }

    private func fila(_ c: CoreSalesClient) -> some View {
        let nombre = c.name.trimmingCharacters(in: .whitespaces)
        let rfc = (c.taxId ?? "").trimmingCharacters(in: .whitespaces)
        let razon = (c.legalName ?? "").trimmingCharacters(in: .whitespaces)
        // «RFC DEM010101AB1» con su etiqueta (un código suelto no dice qué es) y la razón social debajo
        // solo si dice algo distinto al nombre.
        var fiscal: [String] = []
        if !rfc.isEmpty { fiscal.append("RFC \(rfc)") }
        if !razon.isEmpty, razon.caseInsensitiveCompare(nombre) != .orderedSame { fiscal.append(razon) }
        let ownerName = (c.owner?.nombre ?? "")
            .split(whereSeparator: { $0.isWhitespace })
            .prefix(2)
            .joined(separator: " ")
        let encargado = ownerName.isEmpty ? "Sin encargado" : ownerName
        // Los sectores que el cliente tiene ADEMÁS del de la pestaña (repetir el de la pestaña en cada fila
        // no dice nada) y, para quien ve de quién es, su encargado.
        let tambien = c.clientSectors.filter { $0 != sector }.map(\.padronEtiqueta)
        let meta = [
            tambien.isEmpty ? "" : "También en \(tambien.joined(separator: " y ").lowercased())",
            showOwner ? "Encargado: \(encargado)" : "",
        ]
            .filter { !$0.isEmpty }
            .joined(separator: "\n")
        return NxListRow(
            title: nombre.isEmpty ? "Sin nombre" : nombre,
            subtitle: fiscal.isEmpty ? "Sin datos fiscales" : fiscal.joined(separator: "\n"),
            meta: meta.isEmpty ? nil : meta,
            // Solo se marca la excepción: «Activo» en cada renglón era ruido.
            chipText: c.isInactive ? "Inactivo" : nil,
            chipTone: .warning,
            monograma: nombre.isEmpty ? nil : nombre,
            onClick: { openClientId = c.id }
        ) {
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .nxRenglonAbierto(c.id)
        .accessibilityHint("Abre la ficha del cliente")
    }

    // MARK: Datos

    /// `refresh`: deslizar o volver de la ficha. La lista se queda a la vista
    /// mientras llega la nueva y, si falla, no se borra.
    private func load(refresh: Bool = false) async {
        guard let requested = sector else {
            loading = false
            items = []
            return
        }
        if !refresh { loading = true }
        error = nil
        do {
            let rows = try await ClientesRepository.shared.list(sector: requested)
            guard sector == requested else { return }
            items = rows
        } catch {
            guard sector == requested else { return }
            if !refresh { items = [] }
            self.error = error.toUserMessage(fallback: "No se pudieron cargar los clientes")
        }
        loading = false
    }
}
