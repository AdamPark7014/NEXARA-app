import SwiftUI

/// Los tickets que revisa la gestora, en el iPhone: aprobar y rechazar a la mano. Los que factura la contadora van en
/// `PorFacturarView`; vehículos y multas se atienden en su módulo. Espejo de Android `MesaViaticosRules`.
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
            return t.isEmpty ? "Aprobar" : AprobacionesRules.nombreLegible(t)
        case .revisarTicket: return "Aprobar ticket"
        case .ninguna: return ""
        }
    }

    static func textoRechazar(_ fila: FilaMesa) -> String {
        accion(fila) == .revisarTicket ? "Rechazar ticket" : "Rechazar"
    }

    static func avisoAprobado(_ fila: FilaMesa) -> String {
        if accion(fila) == .revisarTicket { return "Ticket aprobado; pasó a la contadora." }
        return fila.accion.contains("Christian") ? "Enviado a Christian." : "Viático aprobado."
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
        NxSeccionMaqueta("Tickets por revisar") {
            NxAgrupada(vidrio: true) {
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, fila in
                    if i > 0 { NxAgrupadaDivisor() }
                    tarjeta(fila)
                }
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

    /// Un ticket en su renglón: qué es, de quién y cuánto; abajo, verlo, rechazarlo o aprobarlo.
    private func tarjeta(_ fila: FilaMesa) -> some View {
        let accion = MesaViaticosRules.accion(fila)
        return VStack(alignment: .leading, spacing: 2) {
            Button {
                if let viaticoId = MesaViaticosRules.viaticoDe(fila) { onAbrirViatico(viaticoId) }
            } label: {
                HStack(alignment: .center, spacing: 12) {
                    NxIconoTintado(clave: "viaticos")
                    VStack(alignment: .leading, spacing: 1) {
                        Text(fila.titulo.isEmpty ? MesaViaticosRules.etiqueta(fila.urgencia) : fila.titulo)
                            .font(NxFont.fijo(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                        if !fila.resumen.isEmpty {
                            Text(fila.resumen)
                                .font(NxFont.fijo(size: 13))
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(3)
                        }
                        Text(MesaViaticosRules.etiqueta(fila.urgencia))
                            .font(NxFont.fijo(size: 12, weight: .semibold))
                            .foregroundStyle(fila.venceHoy ? NxColors.dangerText : NxColors.muted)
                    }
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if let monto = fila.monto, monto > 0 {
                        NxDinero.texto(
                            Dinero.pesos(Dinero.deApi(monto)),
                            fuente: .system(size: 15, weight: .bold),
                            centavos: .system(size: 12, weight: .bold)
                        )
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(MesaViaticosRules.viaticoDe(fila) == nil)
            HStack(spacing: 8) {
                if !fila.archivos.isEmpty {
                    NxBotonDeFila(titulo: MesaViaticosRules.textoPapeles(fila.archivos.count)) { viendoPapeles = fila }
                }
                Spacer(minLength: 0)
                if accion != .ninguna {
                    Button(MesaViaticosRules.textoRechazar(fila)) { rechazando = fila }
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.dangerText)
                        .padding(.horizontal, 8)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                        .buttonStyle(.plain)
                        .disabled(modelo.ocupada != nil)
                    NxBotonDeFila(titulo: MesaViaticosRules.textoAprobar(fila), habilitado: modelo.ocupada == nil) {
                        resolver(fila, aprobar: true)
                    }
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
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
