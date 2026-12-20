import SwiftUI

/// «Llamar» a una persona del equipo (tanda 2 de «funciones que faltan», 20-12-2026): abre el marcador del teléfono con
/// el número que manda el API (`telefono`, solo a quien ya puede ver a esa persona). Es hermano de `EscribirBoton`: la
/// misma píldora de contorno de las fichas y el mismo botón compacto de 44 pt de las filas desplegables (`contorno`).
///
/// Se esconde solo si no hay un teléfono que se pueda marcar (`ContactoRules.urlLlamar`: 7 dígitos como mínimo), así que
/// con una API anterior —que no manda `telefono`— no se dibuja nada ni queda un hueco.
struct LlamarBoton: View {
    let telefono: String?
    var titulo: String = "Llamar"
    var contorno = false

    @Environment(\.openURL) private var openURL

    var body: some View {
        if let url = ContactoRules.urlLlamar(telefono) {
            Group {
                if contorno {
                    Button { llamar(url) } label: { etiquetaContorno }
                        .buttonStyle(.plain)
                } else {
                    Button { llamar(url) } label: { etiquetaPildora }
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
                }
            }
            .accessibilityLabel(titulo)
            .accessibilityIdentifier("llamar-boton")
        }
    }

    private var etiquetaPildora: some View {
        HStack(spacing: 6) {
            Image(systemName: "phone")
                .font(.system(size: 15, weight: .semibold))
                .accessibilityHidden(true)
            Text(titulo)
        }
    }

    private var etiquetaContorno: some View {
        Text(titulo)
            .font(NxType.labelLarge)
            .foregroundStyle(NxColors.brandText)
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(minHeight: NxMetrics.minTap)
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }

    private func llamar(_ url: URL) {
        NxHaptics.tick()
        openURL(url)
    }
}
