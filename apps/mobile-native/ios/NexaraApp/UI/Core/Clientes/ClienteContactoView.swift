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
    /// Lo fiscal tal como está guardado; `nil` para quien solo corrige el contacto (el vendedor).
    let fiscalesAntes: DatosFiscales?
    /// Se guardó: la ficha vuelve a pedir el cliente y la lista se entera.
    let onGuardado: () -> Void
    let onCerrar: () -> Void

    @State private var telefono: String
    @State private var correo: String
    @State private var direccion: String
    @State private var fiscales: DatosFiscales
    @State private var enviando = false
    @State private var errorDeGuardado: String?

    init(clienteId: Int, nombre: String, original: ContactoDatos, fiscalesAntes: DatosFiscales?, onGuardado: @escaping () -> Void, onCerrar: @escaping () -> Void) {
        self.clienteId = clienteId
        self.nombre = nombre
        self.original = original
        self.fiscalesAntes = fiscalesAntes
        _fiscales = State(initialValue: fiscalesAntes ?? DatosFiscales())
        self.onGuardado = onGuardado
        self.onCerrar = onCerrar
        _telefono = State(initialValue: original.telefono ?? "")
        _correo = State(initialValue: original.correo ?? "")
        _direccion = State(initialValue: original.direccion ?? "")
    }

    private var paraMandar: (antes: DatosFiscales, ahora: DatosFiscales)? { fiscalesAntes.map { (antes: $0, ahora: fiscales) } }

    private var falta: String? {
        ClienteContactoRules.falta(original: original, telefono: telefono, correo: correo, direccion: direccion, fiscales: paraMandar)
    }

    var body: some View {
        NxSheet(
            title: fiscalesAntes == nil ? "Editar contacto" : "Editar datos",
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

                if let antes = fiscalesAntes { camposFiscales(antes) }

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

                Text(fiscalesAntes == nil ? ClienteContactoRules.pieDeLaHoja : (DatosFiscalesReglas.faltaParaFacturar(fiscales) ?? "Un dato que dejes vacío se borra."))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func camposFiscales(_ antes: DatosFiscales) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            CampoDelineado(
                etiqueta: "Nombre del cliente",
                texto: $fiscales.nombre,
                error: DatosFiscalesReglas.errorDeNombre(original: antes, fiscales),
                habilitado: !enviando,
                maxLargo: DatosFiscalesReglas.nombreMaximo
            )
            CampoDelineado(
                etiqueta: "Razón social",
                texto: $fiscales.razonSocial,
                habilitado: !enviando,
                maxLargo: DatosFiscalesReglas.nombreMaximo
            )
            CampoDelineado(
                etiqueta: "RFC",
                texto: $fiscales.rfc,
                error: DatosFiscalesReglas.errorDeRfc(original: antes, fiscales),
                mayusculas: true,
                habilitado: !enviando,
                maxLargo: DatosFiscalesReglas.rfcMaximo
            )
            ElegirEnMenu(etiqueta: "Régimen fiscal", valor: DatosFiscalesReglas.etiqueta(fiscales.regimen), vacio: "Elige el régimen") {
                ForEach(DatosFiscalesReglas.regimenesPara(fiscales.rfc), id: \.self) { clave in
                    Button(DatosFiscalesReglas.etiqueta(clave) ?? clave) { fiscales.regimen = clave }
                }
            }
            .disabled(enviando)
            CampoDelineado(
                etiqueta: "Código postal fiscal",
                texto: $fiscales.codigoPostal,
                error: DatosFiscalesReglas.errorDeCodigoPostal(original: antes, fiscales),
                teclado: .numberPad,
                habilitado: !enviando,
                maxLargo: 5
            )
        }
    }

    private func guardar() {
        guard falta == nil, !enviando else { return }
        let cambios = ClienteContactoRules.cambios(original: original, telefono: telefono, correo: correo, direccion: direccion, fiscales: paraMandar)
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
