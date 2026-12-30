import SwiftUI

/// Justificación que se va a quitar, con el nombre para la pregunta.
struct QuitarFaltaPedida: Identifiable {
    let id: Int
    let nombre: String
}

/// Uniforme en la foto de entrada, como en la web: de aquí sale el KPI «cumplimiento con uniforme». Tocar el que ya
/// está marcado lo regresa a «sin revisar». Quién puede lo decide el servidor (sus jefes, dirección o RH).
struct UniformeControl: View {
    let valor: Bool?
    /// Guarda y devuelve el error legible, o `nil`.
    let marcar: (Bool?) async -> String?

    @State private var guardando = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Text("Uniforme")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                opcion("Sí", ok: true)
                opcion("No", ok: false)
                if valor == nil {
                    Text("Sin revisar")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            ErrorEnHoja(texto: error)
        }
    }

    private func opcion(_ titulo: String, ok: Bool) -> some View {
        let elegido = valor == ok
        return Button { tocar(ok) } label: {
            Text(titulo)
                .font(NxType.labelLarge)
                .foregroundStyle(elegido ? NxColors.brandText : NxColors.fg2)
                .frame(minWidth: 52, minHeight: 44)
                .background(
                    elegido ? NxColors.brandSoft : NxColors.card,
                    in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                )
                // Con contorno se ve que es un botón: sobre el fondo hundido de la fila abierta parecían dos palabras sueltas.
                .overlay {
                    RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                        .strokeBorder(elegido ? NxColors.brandText : NxColors.border, lineWidth: 1)
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(guardando)
        .accessibilityLabel(ok ? "Con uniforme" : "Sin uniforme")
        .accessibilityAddTraits(elegido ? .isSelected : [])
    }

    private func tocar(_ ok: Bool) {
        guard !guardando else { return }
        let nuevo: Bool? = valor == ok ? nil : ok
        guardando = true
        error = nil
        Task { @MainActor in
            error = await marcar(nuevo)
            guardando = false
        }
    }
}
