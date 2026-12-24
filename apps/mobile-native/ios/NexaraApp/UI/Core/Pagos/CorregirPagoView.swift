import SwiftUI

/// «Corregir pago»: se abre al tocar la fila. Abajo, «Anular pago» con su confirmación. Espejo de `CorregirPagoHoja.kt`.
struct CorregirPagoView: View {
    typealias Reglas = CorregirPagoReglas

    let pago: PagoEmpleado
    /// Lo que se dice al volver a la lista, ya con la respuesta del servidor.
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var b: Reglas.Borrador
    @State private var comprobante: ComprobanteAdjunto?
    @State private var camara = false
    @State private var anulando = false
    @State private var enviando = false
    @State private var error: String?

    init(pago: PagoEmpleado, onListo: @escaping (String) -> Void) {
        self.pago = pago
        self.onListo = onListo
        _b = State(initialValue: Reglas.borrador(pago))
    }

    var body: some View {
        let conImporte = Reglas.cambiaImporte(pago)
        let falta = Reglas.falta(pago, b, conComprobante: comprobante != nil)
        NxSheet(
            title: "Corregir pago",
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup {
                    NxFila(titulo: PagosRules.empleadoTexto(pago), subtitulo: PagosRules.montoTexto(pago))
                }
                if conImporte {
                    CampoImporte(titulo: "¿Cuánto?", crudo: $b.importe, ayuda: nil, error: nil, habilitado: !enviando)
                }
                CampoDelineado(etiqueta: "Concepto", texto: $b.concepto, habilitado: !enviando, maxLargo: 255)
                if conImporte {
                    NxFechaCampo(label: "Periodo desde", value: $b.desde)
                    NxFechaCampo(label: "Periodo hasta", value: $b.hasta)
                } else {
                    Text("Ya está pagado y en contabilidad: si el importe o el periodo están mal, anúlalo y regístralo otra vez.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                CampoDelineado(
                    etiqueta: "Nota (opcional)", texto: $b.nota, multilinea: true, minLineas: 2, habilitado: !enviando, maxLargo: 500
                )
                ComprobanteCampo(
                    titulo: "Agregar comprobante (opcional)",
                    pista: "Se suma a los que ya tenga.",
                    adjunto: $comprobante,
                    habilitado: !enviando,
                    onTomarFoto: { camara = true }
                )
                ErrorEnHoja(texto: error)
                NxTextButton("Anular pago", tint: NxColors.dangerText) { anulando = true }
                    .disabled(enviando)
            }
        }
        .alert("¿Anular este pago?", isPresented: $anulando) {
            Button("Mejor no", role: .cancel) {}
            Button("Sí, anular", role: .destructive, action: anular)
        } message: {
            Text(Reglas.mensajeAnular(pago))
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Comprobante",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { foto in
                    comprobante = ComprobanteReglas.desde(foto: foto)
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    private func guardar() {
        guard let id = pago.id else { return }
        let cambios = Reglas.cambios(pago, b)
        let foto = comprobante
        mandar(hecho: "Pago corregido.", falla: "No se pudo corregir el pago") {
            try await PagosEmpleadosRepository.shared.corregir(id: id, cambios: cambios, comprobante: foto)
        }
    }

    private func anular() {
        guard let id = pago.id else { return }
        mandar(hecho: "Pago anulado.", falla: "No se pudo anular el pago") {
            try await PagosEmpleadosRepository.shared.anular(id: id)
        }
    }

    /// Nada optimista: la hoja se cierra cuando el servidor confirma; si falla, se queda con su mensaje.
    private func mandar(hecho: String, falla: String, _ accion: @escaping () async throws -> Void) {
        guard !enviando else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                try await accion()
                enviando = false
                dismiss()
                onListo(hecho)
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: falla)
            }
        }
    }
}
