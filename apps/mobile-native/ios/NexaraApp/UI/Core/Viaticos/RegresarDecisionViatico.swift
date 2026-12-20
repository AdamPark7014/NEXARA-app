import SwiftUI

/// Regresar la decisión de un viático (plan a 10, correcciones sin código; Adam 20-12-2026): autorizado o rechazado
/// vuelve a «Pendiente» con su cadena; pagado vuelve a «Aprobado» con contrapóliza, y eso solo el dueño. La regla vive
/// en la API (`puedeRegresar` en `GET viatics/:id`); la app solo enseña el botón cuando la API dice que sí.
/// Espejo de Android `RegresarDecisionRules`.
enum RegresarDecisionRules {
    static let minimoMotivo = 10

    static func puede(_ v: Viatico?) -> Bool { v?.puedeRegresar?.regresar == true }

    static func esReabrirPago(_ v: Viatico?) -> Bool { v?.puedeRegresar?.reabrirPago == true }

    static func boton(reabrirPago: Bool) -> String { reabrirPago ? "Reabrir el pago" : "Regresar la decisión" }

    /// `sujeto`: «El viático» o «El gasto».
    static func descripcion(reabrirPago: Bool, sujeto: String = "El viático") -> String {
        reabrirPago
            ? "\(sujeto) vuelve a «Aprobado» y se revierte su póliza de pago. Queda en la bitácora con tu nombre."
            : "\(sujeto) vuelve a «Pendiente» y se decide otra vez. Queda en la bitácora con tu nombre."
    }

    static func confirmar(reabrirPago: Bool) -> String { reabrirPago ? "Reabrir pago" : "Regresar a pendiente" }

    static func aviso(reabrirPago: Bool) -> String { reabrirPago ? "Pago reabierto" : "Decisión regresada" }

    static func motivoValido(_ motivo: String) -> Bool {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines).count >= minimoMotivo
    }

    /// Cuántas letras faltan, para decirlo bajo el campo en vez de un botón apagado sin explicación.
    static func faltan(_ motivo: String) -> Int {
        max(0, minimoMotivo - motivo.trimmingCharacters(in: .whitespacesAndNewlines).count)
    }
}

/// La hoja con el motivo obligatorio. Recibe la llamada al API y avisa al terminar.
struct HojaRegresarDecision: View {
    let reabrirPago: Bool
    var sujeto: String = "El viático"
    let onConfirmar: (String) async throws -> Void
    let onListo: () -> Void
    let onCerrar: () -> Void

    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    var body: some View {
        NxSheet(
            title: RegresarDecisionRules.boton(reabrirPago: reabrirPago),
            cancelLabel: "No regresar",
            actionLabel: RegresarDecisionRules.confirmar(reabrirPago: reabrirPago),
            actionEnabled: !enviando && RegresarDecisionRules.motivoValido(motivo),
            actionLoading: enviando,
            size: .ajustada,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: confirmar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                Text(RegresarDecisionRules.descripcion(reabrirPago: reabrirPago, sujeto: sujeto))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)

                FinanzasCampoContorno(
                    etiqueta: "Motivo",
                    texto: $motivo,
                    ayuda: RegresarDecisionRules.faltan(motivo) > 0
                        ? "Escribe el motivo (faltan \(RegresarDecisionRules.faltan(motivo)) letras)."
                        : "Lo ve la persona y queda en la bitácora.",
                    multilinea: true,
                    lineasMinimas: 3,
                    habilitado: !enviando,
                    fondo: NxColors.surface
                )

                if let error {
                    NxStatusDot(text: error, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
                }
            }
        }
        .accessibilityIdentifier("hoja-regresar-decision")
    }

    private func confirmar() {
        guard !enviando, RegresarDecisionRules.motivoValido(motivo) else { return }
        enviando = true
        error = nil
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            do {
                try await onConfirmar(limpio)
                enviando = false
                NxHaptics.exito()
                onListo()
            } catch {
                enviando = false
                self.error = SolicitudPropiaRules.mensajeDeError(error, fallback: "No se pudo regresar la decisión")
            }
        }
    }
}
