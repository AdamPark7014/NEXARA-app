import SwiftUI

/// «Editar contacto» de un cliente (tanda 2 de «funciones que faltan», 20-12-2026): corrige el teléfono, el correo y la
/// dirección fiscal con `PATCH ventas/clientes/:id` (solo esos tres campos, y solo los que cambiaron). Lo ofrece la ficha
/// cuando el API dice `puedeEditarContacto` y, para el vendedor, solo en los clientes de su cartera.
///
/// Es una `NxSheet`: «Cancelar» arriba a la izquierda y «Guardar» arriba a la derecha, que dice por qué está apagado. Nunca
/// se encola sin conexión. El 400 o el 403 del servidor se enseñan con sus palabras dentro de la hoja.
struct HojaEditarContactoCliente: View {
    let clienteId: Int
    let nombre: String
    let original: ContactoDatos
    /// Se guardó: la ficha vuelve a pedir el cliente y la lista se entera.
    let onGuardado: () -> Void
    let onCerrar: () -> Void

    @State private var telefono: String
    @State private var correo: String
    @State private var direccion: String
    @State private var enviando = false
    @State private var errorDeGuardado: String?

    init(clienteId: Int, nombre: String, original: ContactoDatos, onGuardado: @escaping () -> Void, onCerrar: @escaping () -> Void) {
        self.clienteId = clienteId
        self.nombre = nombre
        self.original = original
        self.onGuardado = onGuardado
        self.onCerrar = onCerrar
        _telefono = State(initialValue: original.telefono ?? "")
        _correo = State(initialValue: original.correo ?? "")
        _direccion = State(initialValue: original.direccion ?? "")
    }

    private var falta: String? {
        ClienteContactoRules.falta(original: original, telefono: telefono, correo: correo, direccion: direccion)
    }

    var body: some View {
        NxSheet(
            title: "Editar contacto",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                Text(nombre)
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)

                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    CampoDelineado(
                        etiqueta: "Teléfono",
                        texto: $telefono,
                        error: ClienteContactoRules.errorTelefono(telefono),
                        teclado: .phonePad,
                        habilitado: !enviando,
                        maxLargo: ClienteContactoRules.maximoTelefono
                    )
                    CampoDelineado(
                        etiqueta: "Correo",
                        texto: $correo,
                        error: ClienteContactoRules.errorCorreo(correo),
                        teclado: .emailAddress,
                        habilitado: !enviando,
                        maxLargo: ClienteContactoRules.maximoCorreo
                    )
                    CampoDelineado(
                        etiqueta: "Dirección fiscal",
                        texto: $direccion,
                        multilinea: true,
                        minLineas: 2,
                        habilitado: !enviando,
                        maxLargo: ClienteContactoRules.maximoDireccion
                    )
                }

                if let errorDeGuardado {
                    NxStatusDot(text: errorDeGuardado, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
                }

                Text(ClienteContactoRules.pieDeLaHoja)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func guardar() {
        guard falta == nil, !enviando else { return }
        let cambios = ClienteContactoRules.cambios(original: original, telefono: telefono, correo: correo, direccion: direccion)
        guard !cambios.estaVacio else { return }
        enviando = true
        errorDeGuardado = nil
        Task { @MainActor in
            do {
                try await ClientesRepository.shared.actualizarContacto(id: clienteId, cambios: cambios)
                enviando = false
                onGuardado()
            } catch {
                enviando = false
                errorDeGuardado = error.toUserMessage(fallback: "No se pudo guardar el contacto")
            }
        }
    }
}
