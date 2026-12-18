import SwiftUI

/// Una reunión: cuándo, quién estuvo (de la empresa y de fuera), la agenda, los acuerdos y su acta en PDF.
/// Android `ReunionDetalleScreen`.
struct ReunionDetalleView: View {
    let reunionId: Int
    @State private var reunion: ReunionDetalle?
    @State private var cargando = true
    @State private var error: String?
    @State private var acta: Data?
    @State private var bajandoActa = false
    @State private var avisoActa: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let r = reunion {
                    contenido(r)
                } else if cargando {
                    NxSkeletonList(itemCount: 3, itemHeight: 96)
                } else {
                    NxErrorState(message: error ?? "No se pudo abrir la reunión", retry: { Task { await cargar() } })
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if reunion == nil { await cargar() } }
        .navigationDestination(isPresented: Binding(get: { acta != nil }, set: { if !$0 { acta = nil } })) {
            if let acta { PDFViewerScreen(title: "Acta de la reunión", data: acta) }
        }
    }

    @ViewBuilder
    private func contenido(_ r: ReunionDetalle) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text(ReunionesRules.titulo(tipo: r.tipo, titulo: r.titulo))
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            Text(ReunionesRules.cuando(r.fecha, hora: r.horaInicio))
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
            NxStatusChip(
                text: ReunionesRules.estado[r.estado ?? ""] ?? "—",
                tone: r.estado == "REALIZADA" ? .success : (r.estado == "PROGRAMADA" ? .info : .neutral)
            )
            Text("De qué es: \(ReunionesRules.deQueEsDetalle(r.deQueEs))").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            if let quien = r.facilitador?.nombre {
                Text("Conduce: \(quien)").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)

        if r.videollamada == true, r.estado != "REALIZADA", r.estado != "CANCELADA" {
            Button {
                LlamadasCentro.shared.entrarReunion(Int64(r.id))
            } label: {
                Label("Entrar a la videollamada", systemImage: "video.fill")
            }
            .buttonStyle(NxPrimaryButtonStyle())
            .accessibilityIdentifier("reunion-videollamada")
        }
        if r.estado == "REALIZADA" {
            Button { Task { await verActa() } } label: {
                if bajandoActa { ProgressView().tint(.white) } else { Label("Ver el acta (PDF)", systemImage: "doc.richtext") }
            }
            .buttonStyle(NxPrimaryButtonStyle())
            .disabled(bajandoActa)
            .accessibilityIdentifier("reunion-acta")
            if let avisoActa {
                Text(avisoActa).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
            }
        }

        if let agenda = r.agenda?.trimmingCharacters(in: .whitespacesAndNewlines), !agenda.isEmpty {
            MoreCabecera(titulo: "Agenda")
            Text(agenda)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxCard(padding: NxSpacing.screenH)
        }

        let personas: [String] = (r.asistentes ?? []).compactMap { a in
            guard let n = a.user?.nombre else { return nil }
            return (a.asistio == false && r.estado == "REALIZADA") ? "\(n) (no asistió)" : n
        }
        let externos: [String] = (r.invitadosExternos ?? []).compactMap { i in
            guard let n = i.nombre else { return nil }
            let empresa = i.empresa?.trimmingCharacters(in: .whitespaces) ?? ""
            return empresa.isEmpty ? n : "\(n) · \(empresa)"
        }
        if !personas.isEmpty || !externos.isEmpty {
            MoreCabecera(titulo: "Participantes", trailing: "\(personas.count + externos.count)")
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                ForEach(personas, id: \.self) { Text($0).font(NxType.bodyMedium).foregroundStyle(NxColors.fg) }
                if !externos.isEmpty {
                    Text("Invitados de fuera").font(NxType.labelMedium).foregroundStyle(NxColors.muted)
                    ForEach(externos, id: \.self) { Text($0).font(NxType.bodyMedium).foregroundStyle(NxColors.fg) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCard(padding: NxSpacing.screenH)
        }

        let acuerdos = ReunionesRules.ordenarAcuerdos(r.acuerdos ?? [])
        if !acuerdos.isEmpty {
            MoreCabecera(titulo: "Acuerdos", trailing: "\(acuerdos.count)")
            ForEach(acuerdos) { TarjetaDeAcuerdo(acuerdo: $0, conResponsable: true) }
        }
    }

    private func cargar() async {
        cargando = true
        do {
            reunion = try await ReunionesRepository.shared.reunion(id: reunionId)
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir la reunión")
        }
        cargando = false
    }

    private func verActa() async {
        guard !bajandoActa else { return }
        bajandoActa = true
        avisoActa = nil
        defer { bajandoActa = false }
        do {
            acta = try await ReunionesRepository.shared.acta(id: reunionId)
        } catch {
            avisoActa = error.toUserMessage(fallback: "No se pudo abrir el acta")
        }
    }
}
