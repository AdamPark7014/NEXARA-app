import SwiftUI

/// Reuniones en el iPhone (Adam, 12-12-2026) — Android `ReunionesScreen`. Dos pestañas: las reuniones
/// (próximas arriba, luego las anteriores) y «Mis acuerdos», donde cada quien avanza lo suyo con un toque.
/// Grabar y redactar el acta sigue en la web; aquí se consulta, se abre el acta y se cumplen los acuerdos.
struct ReunionesView: View {
    @State private var pestana = 0
    @State private var reuniones: [ReunionFila]?
    @State private var mios: MisAcuerdos?
    @State private var cargando = true
    @State private var error: String?
    @State private var guardando: Int?
    @State private var avisoAccion: String?

    private var hayDatos: Bool { reuniones != nil || mios != nil }

    var body: some View {
        let partes = ReunionesRules.partir(reuniones ?? [])
        let acuerdos = ReunionesRules.ordenarAcuerdos(mios?.acuerdos ?? [])
        let abiertos = acuerdos.filter { !ReunionesRules.cerrado($0) }.count
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSegmented(
                    options: [
                        partes.proximas.isEmpty ? "Reuniones" : "Reuniones · \(partes.proximas.count)",
                        abiertos == 0 ? "Mis acuerdos" : "Mis acuerdos · \(abiertos)",
                    ],
                    selection: $pestana
                )

                if let avisoAccion {
                    MoreAvisoDesactualizado(mensaje: avisoAccion) { self.avisoAccion = nil }
                }

                if cargando && !hayDatos {
                    NxSkeletonList(itemCount: 4, itemHeight: 88)
                } else if let error, !hayDatos {
                    NxErrorState(message: error, retry: { Task { await cargar() } })
                } else if pestana == 0 {
                    if (reuniones ?? []).isEmpty {
                        NxEmptyState(
                            title: "Todavía no hay reuniones",
                            subtitle: "Se programan y se graban desde la web; aquí ves las tuyas y su acta.",
                            systemImage: CoreExtraModule.reuniones.systemImage
                        )
                    } else {
                        if !partes.proximas.isEmpty {
                            MoreCabecera(titulo: "Próximas", trailing: "\(partes.proximas.count)")
                            ForEach(partes.proximas) { fila($0) }
                        }
                        if !partes.pasadas.isEmpty {
                            MoreCabecera(titulo: "Anteriores", trailing: "\(partes.pasadas.count)")
                            ForEach(partes.pasadas) { fila($0) }
                        }
                    }
                } else if acuerdos.isEmpty {
                    NxEmptyState(
                        title: "No tienes acuerdos",
                        subtitle: "Lo que te toque en una reunión aparece aquí.",
                        systemImage: CoreExtraModule.reuniones.systemImage
                    )
                } else {
                    let vencidos = mios?.vencidos ?? 0
                    MoreCabecera(
                        titulo: "Lo que me toca",
                        subtitulo: vencidos > 0 ? "\(vencidos) fuera de fecha" : nil,
                        trailing: "\(abiertos)"
                    )
                    ForEach(acuerdos) { a in
                        TarjetaDeAcuerdo(
                            acuerdo: a,
                            guardando: guardando == a.id,
                            ocupado: guardando != nil,
                            onAvanzar: { Task { await avanzar(a) } }
                        )
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if !hayDatos { await cargar() } }
    }

    private func fila(_ r: ReunionFila) -> some View {
        NavigationLink {
            ReunionDetalleView(reunionId: r.id)
                .nxBrandNavBar(title: "Reunión")
        } label: {
            TarjetaDeReunion(reunion: r)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("reunion-tarjeta")
    }

    private func cargar() async {
        cargando = true
        async let lista = try? await ReunionesRepository.shared.reuniones()
        async let mis = try? await ReunionesRepository.shared.misAcuerdos()
        let (l, m) = await (lista, mis)
        if l == nil && m == nil {
            if !hayDatos { error = "No se pudieron cargar las reuniones" } else { avisoAccion = "No se pudo actualizar; ves lo último que cargó." }
        } else {
            if let l { reuniones = l }
            if let m { mios = m }
            error = nil
        }
        cargando = false
    }

    private func avanzar(_ a: AcuerdoReunion) async {
        guard guardando == nil, let siguiente = ReunionesRules.siguienteEstado(a) else { return }
        guardando = a.id
        defer { guardando = nil }
        do {
            let nuevo = try await ReunionesRepository.shared.cambiarMiAcuerdo(id: a.id, estado: siguiente.estado)
            if var m = mios, var lista = m.acuerdos, let i = lista.firstIndex(where: { $0.id == a.id }) {
                var actualizado = lista[i]
                actualizado.estado = nuevo.estado ?? siguiente.estado
                actualizado.vencido = nuevo.vencido ?? actualizado.vencido
                lista[i] = actualizado
                m.acuerdos = lista
                mios = m
            }
        } catch {
            avisoAccion = error.toUserMessage(fallback: "No se pudo guardar el acuerdo")
        }
    }
}

private func tono(_ estado: String?) -> NxTone {
    switch estado {
    case "PROGRAMADA": return .info
    case "REALIZADA", "CUMPLIDO": return .success
    case "EN_PROCESO": return .warning
    default: return .neutral
    }
}

private struct TarjetaDeReunion: View {
    let reunion: ReunionFila

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(ReunionesRules.titulo(tipo: reunion.tipo, titulo: reunion.titulo))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: ReunionesRules.estado[reunion.estado ?? ""] ?? "—", tone: tono(reunion.estado))
                    .fixedSize()
            }
            Text(ReunionesRules.cuando(reunion.fecha, hora: reunion.horaInicio))
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
            let resumen = ReunionesRules.resumen(reunion)
            if !resumen.isEmpty {
                Text(resumen)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// Un acuerdo: qué se acordó, su estado y plazo; con `onAvanzar`, el botón de su siguiente paso.
struct TarjetaDeAcuerdo: View {
    let acuerdo: AcuerdoReunion
    var guardando = false
    var ocupado = false
    var conResponsable = false
    var onAvanzar: (() -> Void)?

    var body: some View {
        let vencido = ReunionesRules.vencido(acuerdo)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(acuerdo.descripcion?.nilSiVacio ?? "Acuerdo sin descripción")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(4)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(
                    text: ReunionesRules.estadoAcuerdo[acuerdo.estado ?? ""] ?? "—",
                    tone: vencido ? .danger : tono(acuerdo.estado)
                )
                .fixedSize()
            }
            let linea = [conResponsable ? acuerdo.responsable?.nombre : nil, ReunionesRules.plazo(acuerdo)]
                .compactMap { $0 }.joined(separator: " · ")
            Text(linea)
                .font(NxType.labelMedium)
                .foregroundStyle(vencido ? NxColors.dangerText : NxColors.muted)
            if let titulo = acuerdo.meeting?.titulo, !conResponsable {
                Text("De: \(titulo) · \(ReunionesRules.cuando(acuerdo.meeting?.fecha, hora: nil))")
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
            }
            if let onAvanzar, let siguiente = ReunionesRules.siguienteEstado(acuerdo) {
                Button(action: onAvanzar) {
                    if guardando { ProgressView() } else { Text(siguiente.boton) }
                }
                .buttonStyle(NxSecondaryButtonStyle())
                .disabled(ocupado)
                .accessibilityIdentifier("acuerdo-avanzar")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}
