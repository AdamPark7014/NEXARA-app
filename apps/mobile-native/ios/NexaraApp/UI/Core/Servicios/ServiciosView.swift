import SwiftUI

/// Servicios en el iPhone (reestructura 14-12) — Android `ServiciosScreen`. Los tickets de los clientes de servicio
/// para quien va al sitio: lo urgente arriba; un toque abre el ticket con un solo botón grande (entrar o salir), las
/// fotos de antes y después con la cámara, y «dejar resuelto» cuando ya están las dos.
struct ServiciosView: View {
    @State private var mios: [ServicioTicketFila]?
    @State private var abiertos: [ServicioTicketFila]?
    @State private var gestion = false
    @State private var vista: ServiciosRules.Vista = .mios
    @State private var cargando = true
    @State private var error: String?
    @State private var aviso: String?

    var body: some View {
        let lista = vista == .mios ? mios : abiertos
        let visibles = ServiciosRules.ordenar(lista ?? [])
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if gestion {
                    FilaDePastillasDeConsulta(
                        pastillas: ServiciosRules.Vista.allCases.map { v in
                            let n = (v == .mios ? mios : abiertos)?.count ?? 0
                            return PastillaDeConsulta(etiqueta: v.rawValue, conteo: n > 0 ? n : nil, seleccionada: v == vista, onClick: { vista = v })
                        },
                        alBorde: true
                    )
                }
                if let aviso {
                    MoreAvisoDesactualizado(mensaje: aviso) { self.aviso = nil }
                }
                if cargando && mios == nil {
                    NxSkeletonList(itemCount: 5, itemHeight: 84)
                } else if let error, mios == nil {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else if visibles.isEmpty {
                    NxEmptyState(
                        title: vista == .mios ? "No tienes tickets abiertos" : "Sin tickets abiertos",
                        subtitle: vista == .mios ? "Cuando te asignen uno, aparece aquí." : "",
                        systemImage: CoreExtraModule.servicios.systemImage
                    )
                } else {
                    MoreCabecera(titulo: "Abiertos", trailing: "\(visibles.count)")
                    ForEach(visibles) { t in
                        NavigationLink {
                            ServicioTicketView(ticketId: t.id, alCambiar: { Task { await cargar() } })
                                .nxBrandNavBar(title: t.folio ?? "Ticket", modulo: CoreExtraModule.servicios.rawValue)
                        } label: {
                            TarjetaDeTicket(ticket: t)
                        }
                        .buttonStyle(NxPressableStyle())
                        .accessibilityIdentifier("servicio-ticket")
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if mios == nil { await cargar() } }
    }

    private func cargar() async {
        cargando = true
        do {
            let panel = try await ServiciosRepository.shared.panel()
            gestion = panel.nivel == "gestion"
            mios = panel.misTickets ?? []
            if gestion { abiertos = try? await ServiciosRepository.shared.abiertos() }
            error = nil
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar los tickets")
            if mios == nil { self.error = mensaje } else { aviso = mensaje }
        }
        cargando = false
    }
}

private struct TarjetaDeTicket: View {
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
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// El ticket abierto: un botón grande (entrar o salir), las fotos y lo que reportaron.
struct ServicioTicketView: View {
    let ticketId: Int
    var alCambiar: () -> Void = {}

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
        .refreshable { await cargar() }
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
                Text(lugar).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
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
            Text(errorAccion).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText)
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
                            AuthenticatedImage(url: u)
                                .frame(width: 72, height: 72)
                                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                .accessibilityLabel("Foto de \(etiqueta.lowercased())")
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
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                    )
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
    private func correr(_ clave: String, porDefecto: String, _ accion: @escaping () async throws -> Void) {
        guard ocupado == nil else { return }
        ocupado = clave
        errorAccion = nil
        Task { @MainActor in
            do {
                try await accion()
                NxHaptics.tick()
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
