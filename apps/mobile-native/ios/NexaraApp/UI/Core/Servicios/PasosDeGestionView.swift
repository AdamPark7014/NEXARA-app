import SwiftUI

/// Asignar, visto bueno, reabrir, cancelar y pedir viático — Android `PasosDeGestion.kt`. Los pasos que valen salen del estado; quién
/// puede lo decide la API.
struct PasosDeGestionView: View {
    let ticket: ServicioTicket
    /// La acción en curso del ticket: apaga todo para no repetirla.
    let ocupado: String?
    /// (clave, texto si falla, qué hacer, qué hacer al terminar)
    let correr: (String, String, @escaping () async throws -> Void, @escaping () -> Void) -> Void

    private enum Forma { case asignar, reabrir, cancelar, viatico }

    @State private var forma: Forma?
    @State private var persona: Int?
    @State private var motivo = ""
    @State private var viatico = CamposDeViatico.Datos()
    @State private var personas: [ServicioPersona] = []
    @State private var personasNoCargaron = false

    private var libre: Bool { ocupado == nil }

    var body: some View {
        if ticket.puedeGestionar == true {
            contenido
                .task { if personas.isEmpty { await cargarPersonas() } }
                // Al cambiar el estado, el formulario que quedaba abierto ya no aplica.
                .onChange(of: ticket.estado) { _, _ in cerrar() }
        }
    }

    private func abrir(_ f: Forma) {
        persona = ticket.atiende?.id
        motivo = ""
        viatico = CamposDeViatico.Datos(usuarioId: ticket.atiende?.id)
        forma = f
    }

    private func cerrar() { forma = nil }

    @MainActor
    private func cargarPersonas() async {
        let leidas = await leerDeApoyo { try await ServiciosRepository.shared.personas() }
        personasNoCargaron = leidas == nil
        if let leidas { personas = leidas }
    }

    private var avisoDePersonas: some View {
        NxAvisoDeApoyo(personasNoCargaron ? [ListaDeApoyoRules.personas] : []) { Task { await cargarPersonas() } }
    }

    @ViewBuilder
    private var contenido: some View {
        switch forma {
        case .asignar:
            let accion = ticket.atiende == nil ? "Asignar" : "Reasignar"
            formulario(accion, accion: accion, listo: persona != nil && persona != ticket.atiende?.id, cargando: ocupado == "asignar") {
                guard let persona else { return }
                correr("asignar", "No se pudo asignar el ticket", { try await ServiciosRepository.shared.asignar(ticket.id, a: persona) }, cerrar)
            } campos: {
                avisoDePersonas
                ElegirPersonaDeServicio(
                    etiqueta: "¿Quién lo atiende?", vacio: "Elige a la persona", personas: personas.filter { $0.atiende != false }, elegida: $persona, conNadie: false
                )
            }
        case .reabrir:
            formulario("Reabrir ticket", accion: "Reabrir", listo: motivo.nilSiVacio != nil, cargando: ocupado == "reabrir") {
                let texto = motivo.nilSiVacio ?? ""
                correr("reabrir", "No se pudo reabrir el ticket", { try await ServiciosRepository.shared.reabrir(ticket.id, motivo: texto) }, cerrar)
            } campos: {
                CampoDelineado(etiqueta: "¿Por qué se reabre?", texto: $motivo, multilinea: true, minLineas: 2, fondo: NxColors.card, maxLargo: 600)
            }
        case .cancelar:
            formulario("Cancelar ticket", accion: "Cancelar el ticket", listo: motivo.nilSiVacio != nil, cargando: ocupado == "cancelar", peligro: true) {
                let texto = motivo.nilSiVacio ?? ""
                correr("cancelar", "No se pudo cancelar el ticket", { try await ServiciosRepository.shared.cancelar(ticket.id, motivo: texto) }, cerrar)
            } campos: {
                CampoDelineado(etiqueta: "¿Por qué se cancela?", texto: $motivo, multilinea: true, minLineas: 2, fondo: NxColors.card, maxLargo: 600)
            }
        case .viatico:
            formulario(
                "Pedir viático", accion: "Pedir viático", listo: ServiciosGestionRules.faltaViatico(viatico.monto) == nil, cargando: ocupado == "viatico"
            ) {
                guard let body = CamposDeViatico.cuerpo(viatico, ticketId: ticket.id) else { return }
                correr("viatico", "No se pudo pedir el viático", { try await ServiciosRepository.shared.crearViatico(body) }, cerrar)
            } campos: {
                avisoDePersonas
                CamposDeViatico(personas: personas, datos: $viatico)
            }
        case nil:
            botones
        }
    }

    private var botones: some View {
        let pasos = ServiciosGestionRules.pasos(ticket)
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            if pasos.contains(.cerrar) {
                if ticket.puedeCerrar != false {
                    NxPrimaryButton("Dar visto bueno", systemImage: "checkmark", loading: ocupado == "cerrar", enabled: libre) {
                        correr("cerrar", "No se pudo dar el visto bueno", { try await ServiciosRepository.shared.cerrarTicket(ticket.id) }, {})
                    }
                    .accessibilityIdentifier("servicio-visto-bueno")
                }
                NotaDeVentas(texto: ServiciosGestionRules.notaDeCierre(ticket))
            }
            if pasos.contains(.asignar) {
                if ticket.atiende == nil {
                    NxPrimaryButton("Asignar", enabled: libre) { abrir(.asignar) }
                } else {
                    NxSecondaryButton("Reasignar", enabled: libre, fullWidth: true) { abrir(.asignar) }
                }
            }
            if pasos.contains(.reabrir) { NxSecondaryButton("Reabrir", enabled: libre, fullWidth: true) { abrir(.reabrir) } }
            if ticket.estado != "CANCELADO" { NxTextButton("Pedir viático") { abrir(.viatico) }.disabled(!libre) }
            if pasos.contains(.cancelar) {
                NxTextButton("Cancelar ticket", tint: NxColors.dangerText) { abrir(.cancelar) }.disabled(!libre)
            }
        }
    }

    private func formulario<Campos: View>(
        _ titulo: String, accion: String, listo: Bool, cargando: Bool, peligro: Bool = false,
        onEnviar: @escaping () -> Void, @ViewBuilder campos: () -> Campos
    ) -> some View {
        NxAgrupada(titulo: titulo) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                campos()
                if peligro {
                    NxSecondaryButton(accion, loading: cargando, enabled: libre && listo, fullWidth: true, tint: NxColors.dangerText, action: onEnviar)
                } else {
                    NxPrimaryButton(accion, loading: cargando, enabled: libre && listo, action: onEnviar)
                }
                NxTextButton("Volver", action: cerrar).disabled(cargando)
            }
            .padding(NxSpacing.screenH)
        }
    }
}

/// Cómo quedó, qué dijo el cliente o por qué se canceló.
struct ComoQuedoView: View {
    let ticket: ServicioTicket

    var body: some View {
        if ticket.estado == "CANCELADO" {
            if let motivo = ticket.canceladoMotivo?.nilSiVacio { bloque("Por qué se canceló", motivo, nil) }
        } else if ticket.estado == "RESUELTO" || ticket.estado == "CERRADO" {
            let pie = ServiciosGestionRules.comoQuedo(ticket, ahora: NxClock.now).nilSiVacio
            let texto = [ticket.resolucion?.nilSiVacio, ticket.comentarioCliente?.nilSiVacio.map { "El cliente dijo: «\($0)»" }]
                .compactMap { $0 }.joined(separator: "\n\n")
            if !texto.isEmpty || pie != nil { bloque("Cómo quedó", texto.nilSiVacio ?? "Sin nota de cierre.", pie) }
        }
    }

    private func bloque(_ titulo: String, _ texto: String, _ pie: String?) -> some View {
        NxAgrupada(titulo: titulo, pie: pie) {
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(NxSpacing.screenH)
        }
    }
}

/// Viáticos del ticket y su historia, lo último arriba.
struct DineroEHistoriaView: View {
    let ticket: ServicioTicket
    @State private var todos = false

    var body: some View {
        if ticket.puedeGestionar == true {
            let viaticos = ticket.viaticos ?? []
            if !viaticos.isEmpty {
                NxAgrupada(titulo: "Viáticos") {
                    ForEach(Array(viaticos.enumerated()), id: \.offset) { i, v in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxAbreFicha(ficha: v.id.map { .viatico($0) }) { abre in
                            NxFila(
                                titulo: ServiciosGestionRules.conceptoDeViatico(v.categoria),
                                subtitulo: [v.persona?.nilSiVacio, v.estatus?.nilSiVacio].compactMap { $0 }.joined(separator: " · "),
                                chevron: abre,
                                trailing: { Text(ServiciosGestionRules.pesos(v.monto ?? 0)).font(NxType.bodyMedium).foregroundStyle(NxColors.fg) }
                            )
                        }
                    }
                }
            }
            let eventos = Array((ticket.eventos ?? []).reversed())
            if !eventos.isEmpty {
                let visibles = todos ? eventos : Array(eventos.prefix(4))
                NxAgrupada(titulo: "Historia") {
                    ForEach(Array(visibles.enumerated()), id: \.offset) { i, e in
                        if i > 0 { NxAgrupadaDivisor() }
                        NxFila(titulo: ServiciosGestionRules.evento(e.tipo, detalle: e.detalle), subtitulo: linea(e))
                    }
                    if !todos, eventos.count > 4 {
                        NxAgrupadaDivisor()
                        NxFila(titulo: "Ver toda la historia", chevron: true, onClick: { todos = true })
                    }
                }
            }
        }
    }

    private func linea(_ e: ServicioEvento) -> String {
        let detalle = ServiciosGestionRules.esAsignacion(e.tipo) ? nil : e.detalle?.nilSiVacio
        return [e.autor?.nilSiVacio, ServiciosGestionRules.cuando(e.fecha, ahora: NxClock.now), detalle].compactMap { $0 }.joined(separator: " · ")
    }
}
