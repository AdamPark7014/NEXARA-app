import SwiftUI

/// El jefe revisa la justificación de una salida de zona, como en la web: aceptar es un toque; objetar pide por qué, la
/// salida vuelve a quedar abierta y la persona recibe la nota. Si no le toca, el servidor lo dice y se lee aquí.
/// Android: `RevisarSalidaDeZona`.
struct RevisarSalidaDeZona: View {
    let activityId: Int
    let alerta: ActivityGeofenceAlert
    let onHecho: (String) -> Void

    @State private var guardando = false
    @State private var objetando = false
    @State private var nota = ""
    @State private var error: String?

    private static let notaMaxima = 500

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                NxPrimaryButton("Aceptar", loading: guardando && !objetando, enabled: !guardando) { decidir(nil) }
                NxSecondaryButton("Objetar", enabled: !guardando, fullWidth: true) {
                    error = nil
                    objetando = true
                }
            }
            if !objetando { ErrorEnHoja(texto: error) }
        }
        .sheet(isPresented: $objetando) { hoja }
    }

    private var hoja: some View {
        NxSheet(
            title: "Objetar justificación",
            actionLabel: "Objetar",
            actionEnabled: ActivityGeofence.notaObjecionLista(nota),
            actionLoading: guardando,
            disabledReason: "Escribe por qué, en al menos 5 letras.",
            size: .corta,
            dismissDisabled: guardando,
            onCancel: { objetando = false },
            onAction: { decidir(nota) }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                Text("La salida vuelve a quedar abierta y la persona recibe tu nota.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                CampoDelineado(
                    etiqueta: "Por qué la objetas",
                    texto: $nota,
                    multilinea: true,
                    minLineas: 3,
                    maxLargo: Self.notaMaxima
                )
                ErrorEnHoja(texto: error)
            }
        }
    }

    private func decidir(_ notaObjecion: String?) {
        guard !guardando else { return }
        guardando = true
        error = nil
        Task { @MainActor in
            do {
                try await ActivityGeofenceRepository.shared.revisar(
                    activityId: activityId,
                    alertId: alerta.id,
                    notaObjecion: notaObjecion
                )
                guardando = false
                objetando = false
                onHecho(notaObjecion == nil ? "Justificación aceptada" : "Justificación objetada: ya le avisamos")
            } catch {
                guardando = false
                self.error = error.toUserMessage(fallback: "No se pudo guardar tu revisión")
            }
        }
    }
}
