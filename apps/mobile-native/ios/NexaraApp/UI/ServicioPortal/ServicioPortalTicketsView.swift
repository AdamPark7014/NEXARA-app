import SwiftUI

/// Aviso verde de arriba («Listo. Tu folio es…», «Gracias. El ticket quedó cerrado.»): «Cerrar» lo quita.
struct ServicioPortalAviso: View {
    let texto: String?
    let quitar: () -> Void

    var body: some View {
        if let texto {
            NxAlertBanner(alert: NxAlert(id: "portal-aviso", title: texto, tone: .success), actionLabel: "Cerrar", onAction: quitar)
                .accessibilityIdentifier("portal-aviso")
        }
    }
}

// MARK: - Lista

/// Pestaña Tickets: lo abierto (incluye lo resuelto, que espera el visto bueno) y lo cerrado, y el botón de levantar uno.
struct ServicioPortalTicketsLista: View {
    @ObservedObject var modelo: ServicioPortalModel
    let abrir: (Int) -> Void
    let nuevo: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ServicioPortalAviso(texto: modelo.aviso) { modelo.aviso = nil }
                NxPrimaryButton("Levantar ticket", systemImage: "plus", action: nuevo)
                    .accessibilityIdentifier("portal-levantar")
                NxSegmented(
                    options: ["Abiertos", "Cerrados"],
                    selectedIndex: modelo.verCerrados ? 1 : 0,
                    onSelect: { modelo.cambiarVista(cerrados: $0 == 1) }
                )
                if !modelo.verCerrados,
                   let aviso = ServicioPortalRules.avisoPorRevisar(ServicioPortalRules.porRevisar(modelo.tickets ?? [])) {
                    NxAlertBanner(alert: NxAlert(id: "por-revisar", title: aviso, tone: .warning))
                }
                contenido
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.m)
        }
        .nxRecargable { await modelo.cargarTickets() }
        .nxScreenBackground()
        .accessibilityIdentifier("portal-tickets")
    }

    @ViewBuilder
    private var contenido: some View {
        if let filas = modelo.tickets {
            if filas.isEmpty {
                NxEmptyState(
                    title: modelo.verCerrados ? "Aún no hay tickets cerrados" : "No tienes tickets abiertos",
                    subtitle: "Si algo falla, levanta un ticket y te asignamos un técnico.",
                    systemImage: "ticket"
                )
            } else {
                if let e = modelo.errorTickets {
                    NxRefreshErrorBanner(message: e, onRetry: { Task { await modelo.cargarTickets() } })
                }
                NxAgrupada {
                    ForEach(Array(filas.enumerated()), id: \.element.id) { i, f in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(
                            titulo: f.titulo?.nilSiVacio ?? "Sin título",
                            subtitulo: subtitulo(f),
                            chevron: true,
                            onClick: { abrir(f.id) }
                        )
                        .accessibilityIdentifier("portal-ticket-\(f.id)")
                    }
                }
            }
        } else if let e = modelo.errorTickets {
            NxErrorState(message: e, retry: { Task { await modelo.cargarTickets() } })
        } else {
            NxSkeletonList(itemCount: 4)
        }
    }

    /// Primero cómo va (en palabras del cliente) y luego folio, sucursal (solo la cuenta del cliente) y fecha.
    private func subtitulo(_ f: ServicioPortalTicket) -> String {
        let detalle = [
            f.folio?.nilSiVacio,
            modelo.esSucursal ? nil : ServicioPortalRules.sucursalCorta(f.sucursal),
            f.creado.map { PortalFormat.dateTime($0) },
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
        return [ServicioPortalRules.estado(f.estado), detalle]
            .filter { !$0.isEmpty }
            .joined(separator: "\n")
    }
}

// MARK: - Levantar ticket

struct ServicioPortalNuevoView: View {
    @ObservedObject var modelo: ServicioPortalModel
    let alCrear: (Int) -> Void

    @State private var sucursalId: Int?
    @State private var titulo = ""
    @State private var detalle = ""
    @State private var quien = ""

    private var sucursales: [ServicioSucursal] { modelo.yo?.sucursales ?? [] }
    private var pide: Bool { ServicioPortalRules.pideSucursal(esSucursal: modelo.esSucursal, sucursales: sucursales) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxPanelShell(padding: 14, spacing: NxSpacing.s) {
                    if pide { campoSucursal }
                    PortalOutlinedField(label: "¿Qué falla?", text: $titulo)
                    Text("Por ejemplo: La caja 2 no enciende.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .padding(.horizontal, 4)
                    PortalOutlinedField(label: "Detalles (opcional)", text: $detalle, minLines: 4, multiline: true)
                    PortalOutlinedField(label: "Tu nombre (opcional)", text: $quien, capitalization: .words)
                }
                if let e = modelo.errorAccion {
                    Text(e)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                NxPrimaryButton(
                    "Levantar ticket",
                    loading: modelo.ocupado,
                    enabled: ServicioPortalRules.puedeLevantar(titulo: titulo, pideSucursal: pide, sucursalId: sucursalId)
                ) {
                    Task {
                        if let id = await modelo.levantar(
                            titulo: titulo,
                            descripcion: detalle,
                            quien: quien,
                            sucursalId: pide ? sucursalId : nil
                        ) {
                            alCrear(id)
                        }
                    }
                }
                .accessibilityIdentifier("portal-enviar-ticket")
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.m)
        }
        .scrollDismissesKeyboard(.interactively)
        .nxScreenBackground()
        .onAppear {
            modelo.aviso = nil
            modelo.errorAccion = nil
        }
        .onChange(of: titulo) { _, v in
            if v.count > ServicioPortalRules.tituloMax { titulo = String(v.prefix(ServicioPortalRules.tituloMax)) }
        }
        .onChange(of: detalle) { _, v in
            if v.count > ServicioPortalRules.detalleMax { detalle = String(v.prefix(ServicioPortalRules.detalleMax)) }
        }
        .onChange(of: quien) { _, v in
            if v.count > ServicioPortalRules.quienMax { quien = String(v.prefix(ServicioPortalRules.quienMax)) }
        }
        .accessibilityIdentifier("portal-nuevo")
    }

    /// La cuenta del cliente con sucursales elige una; la sucursal no elige (es la suya).
    private var campoSucursal: some View {
        let opciones = sucursales.compactMap { s -> PortalMenuOption? in
            guard let id = s.id else { return nil }
            return PortalMenuOption(id: String(id), title: ServicioPortalRules.sucursalLarga(s))
        }
        var elegida: String?
        if let elegido = sucursalId, let s = sucursales.first(where: { $0.id == elegido }) {
            elegida = ServicioPortalRules.sucursalLarga(s)
        }
        return PortalDropdownField(
            label: "Sucursal",
            value: elegida ?? "Elige la sucursal",
            options: opciones,
            onSelect: { sucursalId = Int($0) }
        )
        .accessibilityIdentifier("portal-sucursal")
    }
}

// MARK: - Ficha del ticket

struct ServicioPortalTicketView: View {
    @ObservedObject var modelo: ServicioPortalModel
    let id: Int

    private var actual: ServicioPortalTicket? {
        guard let t = modelo.ticket, t.id == id else { return nil }
        return t
    }

    var body: some View {
        Group {
            if let t = actual {
                ficha(t)
            } else if let e = modelo.errorTicket {
                ScrollView { NxErrorState(message: e, retry: { Task { await modelo.abrirTicket(id) } }) }
            } else {
                ScrollView { NxSkeletonList(itemCount: 4).padding(NxSpacing.screenH) }
            }
        }
        .nxScreenBackground()
        .portalChrome(actual?.folio?.nilSiVacio ?? "Ticket")
        .task(id: id) { await modelo.abrirTicket(id) }
    }

    private func ficha(_ t: ServicioPortalTicket) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ServicioPortalAviso(texto: modelo.aviso) { modelo.aviso = nil }
                Text(ServicioPortalRules.encabezadoFicha(t))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Text(t.titulo?.nilSiVacio ?? "Sin título")
                    .font(NxType.titleLarge)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                NxStatusChip(text: ServicioPortalRules.estado(t.estado), tone: ServicioPortalRules.tono(t.estado))
                if let d = t.descripcion?.nilSiVacio {
                    Text(d)
                        .font(NxType.bodyLarge)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let quien = t.atiende?.nombre?.nilSiVacio {
                    Text("Lo atiende \(quien).")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                }
                if let e = modelo.errorAccion {
                    Text(e)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if t.estado == "RESUELTO" {
                    ServicioPortalVistoBueno(modelo: modelo, ticket: t)
                        .id(t.id)
                } else if let r = t.resolucion?.nilSiVacio {
                    NxAgrupada(titulo: "Qué se hizo", pie: pieCalificacion(t)) {
                        Text(r)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(NxSpacing.screenH)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }

                fotos(t)
                seguimiento(t)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.m)
        }
        .nxRecargable { await modelo.abrirTicket(id) }
        .accessibilityIdentifier("portal-ficha")
    }

    private func pieCalificacion(_ t: ServicioPortalTicket) -> String? {
        guard let c = t.calificacion else { return nil }
        return "Tu calificación: " + String(repeating: "★", count: ServicioPortalRules.estrellas(c))
    }

    @ViewBuilder
    private func fotos(_ t: ServicioPortalTicket) -> some View {
        let lista = (t.evidencias ?? []).filter { !($0.url ?? "").isEmpty }
        if !lista.isEmpty {
            NxSectionHeader(title: "Fotos")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Array(lista.enumerated()), id: \.offset) { _, f in
                        let etiqueta = f.momento == "ANTES" ? "Antes" : "Después"
                        VStack(spacing: 4) {
                            AuthenticatedImage(url: f.url, contentMode: .fill)
                                .frame(width: 120, height: 120)
                                .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                                .accessibilityLabel("Foto de \(etiqueta.lowercased())")
                            Text(etiqueta)
                                .font(NxType.labelMedium)
                                .foregroundStyle(NxColors.muted)
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func seguimiento(_ t: ServicioPortalTicket) -> some View {
        let eventos = ServicioPortalRules.seguimiento(t.eventos)
        if !eventos.isEmpty {
            NxAgrupada(titulo: "Seguimiento") {
                ForEach(Array(eventos.enumerated()), id: \.offset) { i, e in
                    if i > 0 { NxAgrupadaDivisor() }
                    NxFila(
                        titulo: ServicioPortalRules.evento(e.tipo),
                        subtitulo: [e.fecha.map { PortalFormat.dateTime($0) }, ServicioPortalRules.detalleVisible(e)]
                            .compactMap { $0 }
                            .joined(separator: "\n")
                    )
                }
            }
        }
    }
}

// MARK: - Visto bueno

/// «¿Quedó bien?»: de 1 a 5 estrellas con un comentario opcional, o «No, sigue fallando» con el motivo (obligatorio).
private struct ServicioPortalVistoBueno: View {
    @ObservedObject var modelo: ServicioPortalModel
    let ticket: ServicioPortalTicket

    @State private var estrellas = 5
    @State private var comentario = ""
    @State private var regresar = false

    var body: some View {
        NxAgrupada(titulo: "¿Quedó bien?") {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                if let r = ticket.resolucion?.nilSiVacio {
                    Text(r)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if regresar { regreso } else { conforme }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityIdentifier("portal-visto-bueno")
        .onChange(of: comentario) { _, v in
            if v.count > ServicioPortalRules.comentarioMax { comentario = String(v.prefix(ServicioPortalRules.comentarioMax)) }
        }
    }

    private var conforme: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(spacing: 0) {
                ForEach(1...5, id: \.self) { n in
                    Button {
                        estrellas = n
                        NxHaptics.tick()
                    } label: {
                        Image(systemName: n <= estrellas ? "star.fill" : "star")
                            .font(.system(size: 28))
                            .foregroundStyle(n <= estrellas ? NxColors.warning : NxColors.muted)
                            .frame(width: 48, height: 48)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(n) de 5")
                    .accessibilityAddTraits(n == estrellas ? .isSelected : [])
                }
            }
            .frame(maxWidth: .infinity)
            PortalOutlinedField(label: "Comentario (opcional)", text: $comentario, multiline: true)
            NxPrimaryButton("Sí, dar visto bueno", loading: modelo.ocupado) {
                Task {
                    if await modelo.responder(id: ticket.id, conforme: true, estrellas: estrellas, comentario: comentario) {
                        comentario = ""
                    }
                }
            }
            .accessibilityIdentifier("portal-conforme")
            NxSecondaryButton("No, sigue fallando", enabled: !modelo.ocupado, fullWidth: true) {
                regresar = true
            }
        }
    }

    private var regreso: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            PortalOutlinedField(label: "¿Qué sigue mal?", text: $comentario, minLines: 3, multiline: true)
                .accessibilityIdentifier("portal-que-sigue-mal")
            NxPrimaryButton(
                "Regresar al técnico",
                loading: modelo.ocupado,
                enabled: !comentario.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                tint: NxColors.danger
            ) {
                Task {
                    if await modelo.responder(id: ticket.id, conforme: false, estrellas: estrellas, comentario: comentario) {
                        regresar = false
                        comentario = ""
                    }
                }
            }
            NxSecondaryButton("Atrás", enabled: !modelo.ocupado, fullWidth: true) {
                regresar = false
            }
        }
    }
}
