import SwiftUI

/// Aviso fijo de la shell mientras `DemoMode.isActive`: dice que los datos son de muestra y da una salida a un
/// toque (`DemoMode.exit()`). Va justo encima de la barra inferior, solo en Inicio, como `safeAreaInset` de esa pestaña
/// (`CoreShellView.flotantes`, Ola 1 del 19-12-2026): ocupa su propio lugar, la lista se detiene encima y nunca tapa una fila.
/// Capataz de apps 06-12: era una franja de lado a lado (~36 pt) que, junto con el mini-reproductor y la barra
/// inferior, tapaba casi un cuarto de cada pantalla (también en las capturas de la tienda). Ahora es una cápsula
/// centrada de 28 pt, como el aviso «En vivo» de las apps de Apple: se lee igual y no se come el contenido.
struct DemoBanner: View {
    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "sparkles")
                .imageScale(.small)
                .accessibilityHidden(true)
            Text("Demostración · datos ficticios")
                .font(NxFont.texto(12, weight: .semibold, relativeTo: .caption))
                .lineLimit(1)
                .minimumScaleFactor(0.85)
            Button {
                DemoMode.exit()
            } label: {
                Text("Salir")
                    .font(NxFont.texto(12, weight: .bold, relativeTo: .caption))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 3)
                    .background(Color.white.opacity(0.22), in: Capsule())
                    // Toque de 44 pt aunque la cápsula se vea chica.
                    .contentShape(Rectangle().inset(by: -10))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Salir del modo demostración")
            .accessibilityIdentifier("demo-exit-button")
        }
        .foregroundColor(.white)
        .padding(.leading, 12)
        .padding(.trailing, 4)
        .frame(height: 28)
        // Solo debajo de la barra de estado: nunca detrás de la hora (Apple rechazó la 1.0 (6) por la regla 2.3.10).
        .background(NxBrand.dark, in: Capsule())
        .frame(maxWidth: .infinity)
        .padding(.top, 4)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("demo-banner")
    }
}
