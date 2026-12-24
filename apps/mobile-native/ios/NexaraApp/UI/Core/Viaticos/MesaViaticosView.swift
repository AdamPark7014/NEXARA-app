import SwiftUI

/// Los tickets que revisa la gestora y los que factura la contadora, en el iPhone: aprobar y rechazar a la mano. Subir el XML y el
/// PDF se queda en la computadora; vehículos y multas se atienden en su módulo. Espejo de Android `MesaViaticosRules`.
enum MesaViaticosRules {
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

    /// Los que esperan revisión: se aprueban en el paso «Tickets por revisar».
    static func porRevisar(_ items: [FilaMesa]) -> [FilaMesa] { items.filter { accion($0) == .revisarTicket } }

    /// Los ya aprobados que hay que facturar hoy (pestaña «Por facturar», como en la web).
    static func porFacturar(_ items: [FilaMesa]) -> [FilaMesa] { items.filter { $0.clave.hasPrefix("ticket_hoy") } }

    static func buscar(_ items: [FilaMesa], _ consulta: String) -> [FilaMesa] {
        guard !consulta.isEmpty else { return items }
        return items.filter { "\($0.titulo) \($0.resumen)".localizedCaseInsensitiveContains(consulta) }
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

    /// Las filas de un viático (`via:` y `comp:`) lo abren; las de ticket traen el id del ticket: abren el viático que la
    /// API diga en `viaticoId`.
    static func abreViatico(_ fila: FilaMesa) -> Bool { viaticoDe(fila) != nil }

    static func viaticoDe(_ fila: FilaMesa) -> Int? {
        var candidato: Int?
        if fila.clave.hasPrefix("via:") || fila.clave.hasPrefix("comp:") { candidato = fila.entidadId }
        if fila.clave.hasPrefix("ticket_") { candidato = fila.viaticoId }
        return candidato.flatMap { $0 > 0 ? $0 : nil }
    }

    static func textoPapeles(_ cuantos: Int) -> String { cuantos == 1 ? "Ver ticket" : "Ver los \(cuantos) papeles" }

    static let limite = "El XML y el PDF de la factura se suben desde la computadora."
}

/// Las filas de la mesa y lo que se hace con ellas. Vive en `ViaticosView`, porque de aquí salen el paso «Tickets por revisar» y
/// la pestaña «Por facturar». Un 403 marca `sinAcceso` y ninguna de las dos sale.
@MainActor
final class MesaViaticosModelo: ObservableObject {
    @Published private(set) var filas: [FilaMesa] = []
    @Published private(set) var cargando = false
    @Published private(set) var error: String?
    @Published private(set) var sinAcceso = false
    @Published private(set) var ocupada: String?
    /// Al aprobar un ticket del mismo importe que otro ya aprobado: ¿es el mismo gasto o son dos?
    @Published var preguntaDe: FilaMesa?
    @Published private(set) var textoPregunta = ""
    /// Lo que se dice abajo cuando algo quedó hecho (o no se pudo).
    @Published var mensaje: String?

    func cargar() async {
        cargando = true
        defer { cargando = false }
        do {
            filas = try await ViaticosRepository.shared.mesa()
            error = nil
        } catch ApiError.http(403, _) {
            filas = []
            sinAcceso = true
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron leer los tickets por revisar")
        }
    }

    /// El ticket de la fila queda como respaldo del otro y no se suma.
    func juntar(_ fila: FilaMesa) async {
        guard ocupada == nil else { return }
        ocupada = fila.clave
        defer { ocupada = nil }
        do {
            let cambio = CambioDeTicket.mismoGasto(id: fila.entidadId, otroId: nil)
            _ = try await ComprobacionTicketsRepository.shared.cambiar(cambio)
            mensaje = cambio.hecho
            await cargar()
        } catch {
            mensaje = error.toUserMessage(fallback: "No se pudo guardar")
        }
    }

    func resolver(_ fila: FilaMesa, aprobar: Bool, motivo: String?, distinto: Bool = false) async {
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
                try await ViaticosRepository.shared.revisarTicket(id: fila.entidadId, aprobar: aprobar, motivo: motivo, distinto: distinto)
            case .ninguna:
                return
            }
            mensaje = aprobar ? MesaViaticosRules.avisoAprobado(fila) : MesaViaticosRules.avisoRechazado(fila)
            filas.removeAll { $0.clave == fila.clave }
            await cargar()
        } catch {
            let texto = error.toUserMessage(fallback: "No se pudo guardar")
            if ComprobacionTicketsReglas.preguntaMismoGasto(error) {
                // Ya hay otro ticket aprobado por lo mismo: se pregunta antes de contar dos veces.
                textoPregunta = texto
                preguntaDe = fila
            } else {
                mensaje = texto
            }
        }
    }
}

/// Las tarjetas de los tickets, con aprobar y rechazar a la mano y sus papeles.
struct TicketsDeMesaView: View {
    @ObservedObject var modelo: MesaViaticosModelo
    let filas: [FilaMesa]
    let onAbrirViatico: (Int) -> Void
    /// Un ticket cambió: la lista de viáticos se vuelve a leer.
    let onCambio: () -> Void

    @State private var rechazando: FilaMesa?
    @State private var viendoPapeles: FilaMesa?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            ForEach(filas) { fila in
                tarjeta(fila)
            }
        }
        .sheet(item: $viendoPapeles) { fila in
            VisorDeComprobantes(archivos: fila.archivos, titulo: fila.titulo.isEmpty ? "Ticket" : fila.titulo)
        }
        .confirmationDialog(
            "¿Es el mismo gasto?",
            isPresented: Binding(get: { modelo.preguntaDe != nil }, set: { if !$0 { modelo.preguntaDe = nil } }),
            titleVisibility: .visible,
            presenting: modelo.preguntaDe
        ) { fila in
            Button("Es el mismo gasto") { Task { await modelo.juntar(fila); onCambio() } }
            Button("Son dos gastos: aprobar") { resolver(fila, aprobar: true, distinto: true) }
            Button("Cancelar", role: .cancel) { modelo.preguntaDe = nil }
        } message: { _ in
            Text(modelo.textoPregunta)
        }
        .sheet(item: $rechazando) { fila in
            HojaRechazoMesa(fila: fila, onCancelar: { rechazando = nil }) { motivo in
                rechazando = nil
                resolver(fila, aprobar: false, motivo: motivo)
            }
        }
    }

    private func resolver(_ fila: FilaMesa, aprobar: Bool, motivo: String? = nil, distinto: Bool = false) {
        Task {
            await modelo.resolver(fila, aprobar: aprobar, motivo: motivo, distinto: distinto)
            onCambio()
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
            if !fila.archivos.isEmpty {
                Button(MesaViaticosRules.textoPapeles(fila.archivos.count)) { viendoPapeles = fila }
                    .font(NxType.bodySmall.weight(.semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: 44)
            }
            if let viaticoId = MesaViaticosRules.viaticoDe(fila) {
                Button("Abrir viático") { onAbrirViatico(viaticoId) }
                    .font(NxType.bodySmall.weight(.semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: 44)
            }
            if accion != .ninguna {
                HStack(spacing: NxSpacing.s) {
                    NxSecondaryButton(
                        MesaViaticosRules.textoRechazar(fila),
                        enabled: modelo.ocupada == nil,
                        fullWidth: true,
                        tint: NxColors.dangerText
                    ) { rechazando = fila }
                    NxPrimaryButton(
                        MesaViaticosRules.textoAprobar(fila),
                        loading: modelo.ocupada == fila.clave,
                        enabled: modelo.ocupada == nil
                    ) { resolver(fila, aprobar: true) }
                }
            }
        }
        .nxCard(padding: NxSpacing.screenH)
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
