import SwiftUI

// El cliente en una reunión: invitarlo a la videollamada y mandarle el resumen corto. Paridad con la web
// (`ResumenParaCliente.tsx`, «Invitar cliente» de Reuniones) y con Android (`ClienteEnReunion.kt`).

/// «Invitar cliente»: solo salen los clientes que quien mira puede invitar, siempre por su cuenta principal. Al
/// invitarlo, la reunión se vuelve videollamada y le llega el enlace a su portal y a su correo.
struct HojaInvitarCliente: View {
    let reunionId: Int
    let clientes: [ClienteInvitableDto]
    let onCancelar: () -> Void
    let onInvitado: (ClienteInvitadoDto) -> Void

    @State private var buscar = ""
    @State private var elegido: Int64?
    @State private var enviando = false
    @State private var fallo: String?
    @ObservedObject private var red = NetworkMonitor.shared

    private static let maximo = 30

    private var enLinea: Bool { red.isOnline || DemoMode.isActive }
    private var cliente: ClienteInvitableDto? { clientes.first { $0.clienteId == elegido } }

    var body: some View {
        let lista = Array(LlamadaTextos.filtrarClientes(clientes, buscar: buscar).prefix(Self.maximo))
        NxSheet(
            title: "Invitar cliente",
            actionLabel: cliente.map { "Invitar a \($0.nombre ?? "")" } ?? "Elige al cliente",
            actionEnabled: cliente != nil && enLinea && !enviando,
            actionLoading: enviando,
            disabledReason: enLinea ? nil : "Sin señal: conéctate para invitarlo.",
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCancelar,
            onAction: { Task { await invitar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Se invita a su cuenta principal. Entra sin sala de espera desde su portal.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxSearchField(text: $buscar, placeholder: "Buscar cliente")
                if let fallo { ErrorDeHoja(texto: fallo) }
                if lista.isEmpty {
                    Text("Ningún cliente tuyo con ese nombre.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .padding(.vertical, 16)
                }
                VStack(spacing: 2) {
                    ForEach(lista) { fila($0) }
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("reunion-hoja-cliente")
    }

    private func fila(_ c: ClienteInvitableDto) -> some View {
        let esEl = c.clienteId == elegido
        return Button {
            elegido = c.clienteId
            NxHaptics.tick()
        } label: {
            HStack(spacing: 12) {
                NxAvatar(nombre: c.nombre ?? "", size: 40, estilo: .persona)
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.nombre ?? "")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Text([c.contacto?.nilSiVacio, LlamadaTextos.comoLlegaInvitacion(c)].compactMap { $0 }.joined(separator: " · "))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if esEl {
                    Image(systemName: "checkmark")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .accessibilityHidden(true)
                }
            }
            .padding(8)
            .frame(minHeight: 56)
            .background(esEl ? NxColors.infoSoft : Color.clear, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(enviando)
        .accessibilityAddTraits(esEl ? AccessibilityTraits.isSelected : [])
    }

    private func invitar() async {
        guard let cliente, !enviando else { return }
        enviando = true
        fallo = nil
        defer { enviando = false }
        do {
            let invitado = try await LlamadasRepository.shared.invitarClienteAReunion(Int64(reunionId), clienteId: cliente.clienteId)
            NxHaptics.exito()
            onInvitado(invitado)
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo invitar")
            NxHaptics.rechazo()
        }
    }
}

/// En la reunión de una llamada de cliente: el resumen corto que se le manda a su sala, o que ya se le mandó.
struct ResumenClienteBloque: View {
    let resumen: ResumenClienteDto
    let carril: String?
    let onRevisar: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text("Resumen para el cliente")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
            if let mandado = ResumenClienteRules.yaSeMando(enviadoAt: resumen.enviadoAt, carril: carril) {
                Text(mandado)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
            } else {
                Text(ResumenClienteRules.explicacion(resumen.minuta))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let borrador = resumen.borrador?.trimmingCharacters(in: .whitespacesAndNewlines).nilSiVacio {
                    Text(borrador)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(4)
                }
                NxPrimaryButton("Revisar y mandar", action: onRevisar)
                    .accessibilityIdentifier("reunion-resumen-cliente")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }
}

/// Revisar, corregir y mandar. Si el guardia ve algo delicado, avisa y pide confirmar antes de que le llegue al cliente.
struct HojaResumenCliente: View {
    let resumen: ResumenClienteDto
    let onCancelar: () -> Void
    let onMandado: (ResumenEnviadoDto) -> Void

    @State private var texto: String
    @State private var guardia: String?
    @State private var enviando = false
    @State private var fallo: String?
    @ObservedObject private var red = NetworkMonitor.shared

    init(resumen: ResumenClienteDto, onCancelar: @escaping () -> Void, onMandado: @escaping (ResumenEnviadoDto) -> Void) {
        self.resumen = resumen
        self.onCancelar = onCancelar
        self.onMandado = onMandado
        _texto = State(initialValue: resumen.borrador ?? "")
    }

    private var enLinea: Bool { red.isOnline || DemoMode.isActive }

    private var motivo: String? {
        if !enLinea { return "Sin señal: conéctate para mandarlo." }
        return ResumenClienteRules.sePuedeMandar(texto) ? nil : "Escribe el resumen que va a leer el cliente."
    }

    var body: some View {
        NxSheet(
            title: "Resumen para el cliente",
            // Con el aviso del guardia a la vista se decide ahí: «Corregirlo» o «Mandarlo así».
            actionLabel: guardia == nil ? "Mandar al cliente" : nil,
            actionEnabled: motivo == nil && !enviando,
            actionLoading: enviando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: onCancelar,
            onAction: { Task { await mandar(confirmar: false) } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(ResumenClienteRules.explicacion(resumen.minuta))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                // Arriba del texto: con el teclado abierto o un resumen largo, abajo no se vería.
                if let guardia { avisoDelGuardia(guardia) }
                if let fallo { ErrorDeHoja(texto: fallo) }
                NxOutlinedCampo(label: "Lo que va a leer el cliente", text: $texto, multiline: true, minLines: 10, fondoEtiqueta: NxColors.elevada)
                    .disabled(enviando)
                    .onChange(of: texto) { _, nuevo in
                        if nuevo.count > ResumenClienteRules.maximo { texto = String(nuevo.prefix(ResumenClienteRules.maximo)) }
                    }
            }
        }
    }

    private func avisoDelGuardia(_ aviso: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(aviso)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                NxSecondaryButton("Corregirlo", enabled: !enviando, fullWidth: true) { guardia = nil }
                NxPrimaryButton("Mandarlo así", loading: enviando, enabled: enLinea) { Task { await mandar(confirmar: true) } }
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(NxColors.warning.opacity(0.35), lineWidth: 1))
    }

    private func mandar(confirmar: Bool) async {
        guard let llamadaId = resumen.llamadaId, !enviando else { return }
        enviando = true
        fallo = nil
        defer { enviando = false }
        do {
            let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
            let enviado = try await LlamadasRepository.shared.enviarResumen(llamadaId, texto: limpio, confirmarGuardia: confirmar)
            NxHaptics.exito()
            onMandado(enviado)
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo mandar")
            var codigo: Int?
            if case .http(let c, _)? = error as? ApiError { codigo = c }
            if ResumenClienteRules.esGuardia(codigo, mensaje) { guardia = mensaje } else { fallo = mensaje }
            NxHaptics.rechazo()
        }
    }
}
