import SwiftUI

/// La mesa de viáticos y vehículos de la gestora (`/erp/gestion-viaticos` de la web, 13-12-2026) en el iPhone:
/// la bandeja ordenada por urgencia y los tickets por revisar, con aprobar y rechazar a la mano. «Por facturar»
/// (subir XML y PDF) se queda en la computadora de la contadora. Espejo de Android `MesaViaticosRules`.
enum MesaViaticosRules {
    /// Las vistas de la web, menos «Por facturar».
    enum Vista: String, CaseIterable, Identifiable {
        case bandeja, tickets, reporte

        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .bandeja: return "Bandeja"
            case .tickets: return "Tickets por revisar"
            case .reporte: return "Reporte"
            }
        }
    }

    /// Lo que se puede hacer con una fila desde el teléfono.
    enum Accion: Equatable { case autorizarViatico, revisarTicket, ninguna }

    /// Las mismas palabras que la web (`ETIQUETA` de la página).
    static func etiqueta(_ urgencia: String) -> String {
        switch urgencia {
        case "ticket_hoy": return "Vence hoy"
        case "comprobacion": return "Comprobación"
        case "viatico": return "Viático"
        case "vehiculo": return "Vehículo"
        case "multa": return "Multa"
        case "mantenimiento": return "Mantenimiento"
        case "sin_responsable": return "Falta responsable"
        default: return urgencia.isEmpty ? "Pendiente" : urgencia
        }
    }

    static func filas(_ items: [FilaMesa], _ vista: Vista) -> [FilaMesa] {
        switch vista {
        case .bandeja: return items
        case .tickets: return items.filter { $0.clave.hasPrefix("ticket_") }
        case .reporte: return []
        }
    }

    static func accion(_ fila: FilaMesa) -> Accion {
        if fila.urgencia == "viatico" && fila.puedeRevisar { return .autorizarViatico }
        if fila.clave.hasPrefix("ticket_pend") { return .revisarTicket }
        return .ninguna
    }

    static func textoAprobar(_ fila: FilaMesa) -> String {
        switch accion(fila) {
        case .autorizarViatico:
            let t = fila.accion.trimmingCharacters(in: .whitespaces)
            return t.isEmpty ? "Autorizar" : t
        case .revisarTicket: return "Aprobar ticket"
        case .ninguna: return ""
        }
    }

    static func textoRechazar(_ fila: FilaMesa) -> String {
        accion(fila) == .revisarTicket ? "Rechazar ticket" : "Rechazar"
    }

    static func avisoAprobado(_ fila: FilaMesa) -> String {
        if accion(fila) == .revisarTicket { return "Ticket aprobado; pasó a la contadora." }
        return fila.accion.contains("Christian") ? "Enviado a Christian." : "Viático autorizado."
    }

    static func avisoRechazado(_ fila: FilaMesa) -> String {
        accion(fila) == .revisarTicket ? "Ticket rechazado." : "Viático rechazado."
    }

    /// Las filas de un viático (`via:` y `comp:`) lo abren; las de ticket traen el id del ticket, no el del viático.
    static func abreViatico(_ fila: FilaMesa) -> Bool {
        fila.entidadId > 0 && (fila.clave.hasPrefix("via:") || fila.clave.hasPrefix("comp:"))
    }

    static let limite = "Asignar anticipos y registrar facturas (XML y PDF) se hace desde la computadora."
}

/// La pestaña «Mesa» de Viáticos. Se carga sola; un 403 avisa con `onSinAcceso` para esconder la pestaña.
struct MesaViaticosView: View {
    let onAbrirViatico: (Int) -> Void
    let onSinAcceso: () -> Void
    @Binding var mensaje: String?

    @State private var filas: [FilaMesa] = []
    @State private var cargando = true
    @State private var error: String?
    @State private var vista = MesaViaticosRules.Vista.bandeja
    @State private var ocupada: String?
    @State private var rechazando: FilaMesa?

    private var pastillas: some View {
        FilaDePastillasDeConsulta(
            pastillas: MesaViaticosRules.Vista.allCases.map { v in
                PastillaDeConsulta(
                    etiqueta: v.etiqueta,
                    conteo: v == .reporte ? nil : MesaViaticosRules.filas(filas, v).count,
                    seleccionada: v == vista,
                    onClick: { vista = v }
                )
            },
            alBorde: true
        )
    }

    var body: some View {
        if vista == .reporte {
            // Solicitado contra comprobado, por mes o fechas y por persona (Adam, 18-12-2026).
            ReporteViaticosView { pastillas }
        } else {
            bandeja
        }
    }

    private var bandeja: some View {
        let visibles = MesaViaticosRules.filas(filas, vista)
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                pastillas
                if let error {
                    NxAlertBanner(
                        alert: NxAlert(
                            id: "mesa-error",
                            title: error,
                            subtitle: filas.isEmpty ? nil : "Abajo sigue lo último que se pudo leer.",
                            tone: .danger
                        ),
                        actionLabel: "Reintentar",
                        onAction: { Task { await cargar() } }
                    )
                }
                if cargando && filas.isEmpty {
                    NxSkeletonList(itemCount: 3, itemHeight: 120)
                } else if visibles.isEmpty && error == nil {
                    NxEmptyState(
                        title: "No hay nada pendiente en esta vista",
                        subtitle: "Lo que llegue aparecerá aquí, primero lo que vence hoy.",
                        systemImage: "checkmark.circle"
                    )
                }
                ForEach(visibles) { fila in
                    tarjeta(fila)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .refreshable { await cargar() }
        .task { await cargar() }
        .sheet(item: $rechazando) { fila in
            HojaRechazoMesa(fila: fila, onCancelar: { rechazando = nil }) { motivo in
                rechazando = nil
                Task { await resolver(fila, aprobar: false, motivo: motivo) }
            }
        }
    }

    @ViewBuilder
    private func tarjeta(_ fila: FilaMesa) -> some View {
        let accion = MesaViaticosRules.accion(fila)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(fila.titulo.isEmpty ? MesaViaticosRules.etiqueta(fila.urgencia) : fila.titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: MesaViaticosRules.etiqueta(fila.urgencia), tone: fila.venceHoy ? .danger : .neutral)
                    .fixedSize()
            }
            if !fila.resumen.isEmpty {
                Text(fila.resumen)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(3)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let monto = fila.monto, monto > 0 {
                Text(Dinero.pesos(Dinero.deApi(monto)))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
            }
            if MesaViaticosRules.abreViatico(fila) {
                Button("Abrir viático") { onAbrirViatico(fila.entidadId) }
                    .font(NxType.bodySmall.weight(.semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: 44)
            }
            if accion != .ninguna {
                HStack(spacing: NxSpacing.s) {
                    NxSecondaryButton(
                        MesaViaticosRules.textoRechazar(fila),
                        enabled: ocupada == nil,
                        fullWidth: true,
                        tint: NxColors.dangerText
                    ) { rechazando = fila }
                    NxPrimaryButton(
                        MesaViaticosRules.textoAprobar(fila),
                        loading: ocupada == fila.clave,
                        enabled: ocupada == nil
                    ) { Task { await resolver(fila, aprobar: true, motivo: nil) } }
                }
            }
        }
        .nxCard(padding: NxSpacing.screenH)
    }

    private func cargar() async {
        cargando = true
        defer { cargando = false }
        do {
            filas = try await ViaticosRepository.shared.mesa()
            error = nil
        } catch ApiError.http(403, _) {
            onSinAcceso()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar la mesa")
        }
    }

    private func resolver(_ fila: FilaMesa, aprobar: Bool, motivo: String?) async {
        guard ocupada == nil else { return }
        ocupada = fila.clave
        defer { ocupada = nil }
        do {
            switch MesaViaticosRules.accion(fila) {
            case .autorizarViatico:
                if aprobar {
                    try await ViaticosRepository.shared.aprobar(id: fila.entidadId, centavosAprobados: nil, nota: nil)
                } else {
                    try await ViaticosRepository.shared.rechazar(id: fila.entidadId, nota: motivo)
                }
            case .revisarTicket:
                try await ViaticosRepository.shared.revisarTicket(id: fila.entidadId, aprobar: aprobar, motivo: motivo)
            case .ninguna:
                return
            }
            mensaje = aprobar ? MesaViaticosRules.avisoAprobado(fila) : MesaViaticosRules.avisoRechazado(fila)
            filas.removeAll { $0.clave == fila.clave }
            await cargar()
        } catch {
            mensaje = error.toUserMessage(fallback: "No se pudo guardar")
        }
    }
}

/// Rechazar desde la mesa: el motivo le llega a quien lo pidió.
private struct HojaRechazoMesa: View {
    let fila: FilaMesa
    let onCancelar: () -> Void
    let onConfirmar: (String) -> Void

    @State private var motivo = ""

    var body: some View {
        NxSheet(
            title: MesaViaticosRules.textoRechazar(fila),
            actionLabel: MesaViaticosRules.textoRechazar(fila),
            actionEnabled: true,
            disabledReason: nil,
            onCancel: onCancelar,
            onAction: { onConfirmar(motivo) }
        ) {
            NxOutlinedCampo(
                label: "Motivo del rechazo",
                text: $motivo,
                multiline: true,
                minLines: 2,
                fondoEtiqueta: NxColors.surface
            )
        }
    }
}
