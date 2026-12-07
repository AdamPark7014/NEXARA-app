import SwiftUI

/// El anillo de «en curso» de la app (revisión estricta 07-12): el mismo en Inicio y en el detalle de la actividad.
/// Avance contra el plan en un degradado de marca (teal → verde); ámbar si ya se pasó. Al aparecer el trazo crece
/// desde cero (nada si «Reducir movimiento» está activo).
struct NxAnilloEnVivo: View {
    let avance: Double
    var excedida: Bool = false
    var tamano: CGFloat = 64
    var grosor: CGFloat = 7
    /// La pista: gris de borde sobre tarjeta clara; blanco tenue sobre una tarjeta oscura.
    var pista: Color = NxColors.border

    @State private var mostrado = false
    @Environment(\.accessibilityReduceMotion) private var reducir

    private var trazo: AnyShapeStyle {
        if excedida { return AnyShapeStyle(NxColors.warning) }
        return AnyShapeStyle(
            AngularGradient(
                colors: [NxSpectrum.teal, NxColors.brand, NxColors.brand],
                center: .center,
                startAngle: .degrees(0),
                endAngle: .degrees(360 * max(0.05, min(1, avance)))
            )
        )
    }

    var body: some View {
        let final = CGFloat(min(1, max(0, avance)))
        ZStack {
            Circle()
                .stroke(pista, lineWidth: grosor)
            Circle()
                .trim(from: 0, to: mostrado || reducir ? final : 0)
                .stroke(trazo, style: StrokeStyle(lineWidth: grosor, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: tamano - grosor, height: tamano - grosor)
        .padding(grosor / 2)
        .onAppear {
            guard !reducir else { return }
            withAnimation(.easeOut(duration: 0.8)) { mostrado = true }
        }
        .accessibilityHidden(true)
    }
}
