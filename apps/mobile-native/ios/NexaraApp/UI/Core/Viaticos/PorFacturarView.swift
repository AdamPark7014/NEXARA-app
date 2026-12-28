import SwiftUI
import UniformTypeIdentifiers

@MainActor
final class PorFacturarModelo: ObservableObject {
    @Published private(set) var tickets: [TicketPorFacturar] = []
    @Published private(set) var puede = false
    /// El ticket que se está facturando.
    @Published private(set) var ocupado: Int?
    @Published var mensaje: String?

    /// Si no carga (o su rol no la ve), se queda lo último leído: la pestaña solo sale cuando hay algo que facturar.
    func cargar() async {
        guard let r = try? await ViaticosRepository.shared.porFacturar() else { return }
        tickets = r.items ?? []
        puede = r.puedeFacturarTickets == true
    }

    func noFacturable(_ id: Int) async {
        await correr(id, hecho: "Marcado como no facturable.") { try await ViaticosRepository.shared.facturar(id: id, archivos: []) }
    }

    /// El XML, el PDF o los dos. Lo que no sea factura se dice por su nombre y no se manda nada.
    func facturar(_ id: Int, _ urls: [URL]) async {
        await correr(id, hecho: "Ticket facturado.") {
            var archivos: [ActivityAdjuntoArchivo] = []
            for url in urls {
                let archivo = try await ActivityAdjuntosRepository.shared.leer(url, rechazo: FacturarTicketRules.rechazo)
                if archivos.contains(where: { FacturarTicketRules.ext($0.nombre) == FacturarTicketRules.ext(archivo.nombre) }) {
                    throw CoreError.message("Elige un solo XML y un solo PDF por ticket.")
                }
                archivos.append(archivo)
            }
            try await ViaticosRepository.shared.facturar(id: id, archivos: archivos)
        }
    }

    private func correr(_ id: Int, hecho: String, _ accion: () async throws -> Void) async {
        guard ocupado == nil else { return }
        ocupado = id
        defer { ocupado = nil }
        do {
            try await accion()
            tickets.removeAll { $0.id == id }
            mensaje = hecho
            await cargar()
        } catch {
            mensaje = error.toUserMessage(fallback: "No se pudo guardar")
        }
    }
}

/// Los tickets aprobados sin factura, primero los que vencen (Android `PorFacturar`).
struct PorFacturarView: View {
    @ObservedObject var modelo: PorFacturarModelo
    let onAbrirViatico: (Int) -> Void

    @State private var consulta = ""
    @State private var papeles: TicketPorFacturar?
    @State private var eligiendo = false
    @State private var elegido: Int?
    /// «No facturable» no se deshace: se confirma.
    @State private var confirmando: TicketPorFacturar?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            NxEncabezadoDeModulo(consulta: $consulta, placeholder: "Comercio, persona o monto")
            if modelo.puede {
                Text("Puedes elegir el XML y el PDF juntos; con uno basta.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            ForEach(FacturarTicketRules.buscar(modelo.tickets, consulta)) { t in
                tarjeta(t)
            }
        }
        .sheet(item: $papeles) { t in
            VisorDeComprobantes(archivos: t.archivos, titulo: FacturarTicketRules.titulo(t))
        }
        .fileImporter(isPresented: $eligiendo, allowedContentTypes: [.xml, .pdf], allowsMultipleSelection: true) { resultado in
            guard let id = elegido else { return }
            elegido = nil
            switch resultado {
            case .success(let urls):
                if !urls.isEmpty { Task { await modelo.facturar(id, urls) } }
            case .failure:
                modelo.mensaje = "No se pudo abrir el archivo."
            }
        }
        .confirmationDialog(
            "¿Marcarlo como no facturable?",
            isPresented: Binding(get: { confirmando != nil }, set: { if !$0 { confirmando = nil } }),
            titleVisibility: .visible,
            presenting: confirmando
        ) { t in
            Button("No facturable", role: .destructive) { Task { await modelo.noFacturable(t.id) } }
            Button("Cancelar", role: .cancel) { confirmando = nil }
        } message: { _ in
            Text("Sale de la lista y no se puede deshacer.")
        }
    }

    @ViewBuilder
    private func tarjeta(_ t: TicketPorFacturar) -> some View {
        let hoy = NxHoraMexico.hoy()
        let quien = [t.persona, t.motivo].filter { !$0.isEmpty }.joined(separator: " · ")
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(FacturarTicketRules.titulo(t))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let plazo = FacturarTicketRules.plazo(t, hoy: hoy, corta: { HerramientasReglas.fechaCorta($0) }) {
                    NxStatusChip(text: plazo, tone: FacturarTicketRules.urge(t, hoy: hoy) ? .danger : .neutral)
                        .fixedSize()
                }
            }
            if !quien.isEmpty {
                Text(quien)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(3)
            }
            if let monto = t.monto {
                Text(Dinero.pesos(Dinero.deApi(monto)))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
            }
            HStack(spacing: NxSpacing.m) {
                if !t.archivos.isEmpty {
                    NxTextButton(MesaViaticosRules.textoPapeles(t.archivos.count)) { papeles = t }
                }
                if let viaticoId = t.viaticoId {
                    NxTextButton("Abrir viático") { onAbrirViatico(viaticoId) }
                }
            }
            if modelo.puede {
                HStack(spacing: NxSpacing.s) {
                    NxSecondaryButton("No facturable", enabled: modelo.ocupado == nil, fullWidth: true) { confirmando = t }
                    NxPrimaryButton("Subir factura", loading: modelo.ocupado == t.id, enabled: modelo.ocupado == nil) {
                        elegido = t.id
                        eligiendo = true
                    }
                }
            }
        }
        .nxCard(padding: NxSpacing.screenH)
        // Toda la tarjeta abre su viático, como en Android; los botones de adentro siguen con lo suyo.
        .contentShape(Rectangle())
        .onTapGesture { if let viaticoId = t.viaticoId { onAbrirViatico(viaticoId) } }
    }
}
