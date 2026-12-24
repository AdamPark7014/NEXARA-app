import SwiftUI

private typealias Reglas = TerminosCotizacionRules

/// «Términos y condiciones»: cada uno con su texto, y «Restablecer» en los reescritos. Android: `TerminosCotizacion.kt`.
struct HojaTerminos: View {
    let cotizacionId: Int
    let cotizacion: CotizacionDetalle
    let onCerrar: () -> Void
    let onHecha: () -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var lista: [TerminosCotizacionRules.Termino]
    @State private var incluidos: Bool
    @State private var saliendo = false

    init(cotizacionId: Int, cotizacion: CotizacionDetalle, onCerrar: @escaping () -> Void, onHecha: @escaping () -> Void) {
        self.cotizacionId = cotizacionId
        self.cotizacion = cotizacion
        self.onCerrar = onCerrar
        self.onHecha = onHecha
        _lista = State(initialValue: TerminosCotizacionRules.terminos(cotizacion))
        _incluidos = State(initialValue: TerminosCotizacionRules.incluidos(cotizacion))
    }

    var body: some View {
        let cuerpo = Reglas.cuerpo(cotizacion, lista, incluidos: incluidos)
        NxSheet(
            title: "Términos y condiciones",
            actionLabel: "Guardar",
            actionEnabled: cuerpo != nil && !envio.ocupado,
            actionLoading: envio.ocupado,
            disabledReason: cuerpo == nil ? "Todavía no cambias nada" : nil,
            size: .completa,
            dismissDisabled: envio.ocupado,
            swipeDisabled: cuerpo != nil,
            onCancel: { if cuerpo == nil { onCerrar() } else { saliendo = true } },
            onAction: {
                guard let cuerpo else { return }
                envio.enviar("No se pudieron guardar los términos") {
                    try await CotizacionesRepository.shared.editar(id: cotizacionId, cuerpo: cuerpo)
                    onHecha()
                }
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Toggle(isOn: $incluidos) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Incluir los términos en el PDF").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                        Text("La forma de pago, la entrega, la garantía y la vigencia salen siempre")
                            .font(NxType.bodySmall).foregroundStyle(NxColors.fg2)
                    }
                }
                .tint(NxColors.brand)
                .disabled(envio.ocupado)
                ForEach(Reglas.visibles(lista, incluidos: incluidos)) { t in renglon(t) }
                Text("Un término vacío no se imprime.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                if let e = envio.error { ErrorEnHoja(texto: e) }
            }
        }
        .alert("¿Salir sin guardar?", isPresented: $saliendo) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir editando", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func renglon(_ t: TerminosCotizacionRules.Termino) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            CampoDelineado(
                etiqueta: t.titulo,
                texto: Binding(get: { t.texto }, set: { poner(t.clave, $0) }),
                multilinea: true,
                minLineas: 2,
                habilitado: !envio.ocupado
            )
            if Reglas.mencionaAnticipo(cotizacion, t) {
                Text(Reglas.avisoAnticipo)
                    .font(NxType.bodySmall).foregroundStyle(NxColors.warningText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if t.editado { NxTextButton("Restablecer") { poner(t.clave, t.base) } }
        }
    }

    private func poner(_ clave: String, _ texto: String) {
        guard let i = lista.firstIndex(where: { $0.clave == clave }) else { return }
        lista[i].texto = texto
    }
}
