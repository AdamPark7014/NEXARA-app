import SwiftUI
import UIKit

// MARK: - Barra inferior flotante (maqueta v4 aprobada por Adam el 21-12, puesta el 24-12-2026)
//
// La barra de la maqueta: una pieza de vidrio con esquinas redondas que flota sobre el contenido, con el dibujo de color de
// cada destino y una pastilla verde muy suave detrás del elegido. Espejo de `NxBottomTabBar` de Android.
//
// La barra NATIVA del `TabView` sigue ahí, invisible: es la que aparta el lugar (área segura) para que la última fila de
// cada pantalla quede encima, y la que se esconde sola en las pantallas de detalle. `NxBarraNativaInvisible` la vacía y le
// suma el poco alto que le falta para que quepa la flotante.

enum NxBarraFlotanteMedidas {
    static let alto: CGFloat = 66
    static let radio: CGFloat = 26
    static let lado: CGFloat = 12
    /// Lo que se levanta del borde de la pantalla: 16 con indicador de inicio (iPhone de cara completa), 8 sin él.
    static func abajo(areaSegura: CGFloat) -> CGFloat { areaSegura > 0 ? 16 : 8 }
    /// Aire entre la última fila y la barra.
    static let aire: CGFloat = 10

    /// El alto que hay que sumarle al área segura de las pestañas para que la barra flotante no tape nada: la nativa mide
    /// `altoNativa` (con su área segura incluida).
    static func extra(altoNativa: CGFloat, areaSegura: CGFloat) -> CGFloat {
        max(0, alto + abajo(areaSegura: areaSegura) + aire - altoNativa)
    }
}

struct NxBarraFlotante: View {
    let items: [NxBottomBarItem]
    let selectedId: String
    let areaSegura: CGFloat
    let onSelect: (String) -> Void

    @Environment(\.colorScheme) private var esquema

    var body: some View {
        let forma = RoundedRectangle(cornerRadius: NxBarraFlotanteMedidas.radio, style: .continuous)
        HStack(spacing: 0) {
            ForEach(items) { item in
                NxBarraFlotanteBoton(item: item, elegida: item.id == selectedId) {
                    guard item.id != selectedId else { return }
                    NxHaptics.tick()
                    onSelect(item.id)
                }
            }
        }
        .padding(.horizontal, 6)
        .frame(height: NxBarraFlotanteMedidas.alto)
        .background {
            forma
                .fill(.ultraThinMaterial)
                .overlay(forma.fill(NxColors.card.opacity(0.80)))
                .overlay(forma.strokeBorder(NxColors.border, lineWidth: 1))
                .shadow(
                    color: esquema == .dark ? Color.black.opacity(0.55) : NxColors.rgb(0x0F172A, alpha: 0.16),
                    radius: 16,
                    x: 0,
                    y: 8
                )
        }
        .padding(.horizontal, NxBarraFlotanteMedidas.lado)
        .padding(.bottom, NxBarraFlotanteMedidas.abajo(areaSegura: areaSegura))
        .background(alignment: .bottom) {
            // El contenido se desvanece al pasar por debajo, como en la maqueta: ninguna letra asoma cortada.
            LinearGradient(
                // Opaco antes del filo de abajo: entre la barra y el borde del teléfono asomaba media letra.
                stops: [
                    .init(color: NxColors.surface.opacity(0), location: 0),
                    .init(color: NxColors.surface.opacity(0.9), location: 0.6),
                    .init(color: NxColors.surface, location: 0.82)
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .frame(height: 104)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
        // Cinco destinos de ~70 pt: la letra crece hasta donde cabe; el nombre completo lo lee VoiceOver.
        .dynamicTypeSize(...DynamicTypeSize.large)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("barra-inferior")
    }
}

private struct NxBarraFlotanteBoton: View {
    let item: NxBottomBarItem
    let elegida: Bool
    let accion: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reducir

    var body: some View {
        Button(action: accion) {
            VStack(spacing: 3) {
                dibujo
                    .frame(width: 52, height: 33)
                    .background(
                        elegida ? NxColors.brandSoft : Color.clear,
                        in: RoundedRectangle(cornerRadius: 13, style: .continuous)
                    )
                    .overlay(alignment: .topTrailing) {
                        if item.badge > 0 {
                            Text(item.badge > 99 ? "99+" : "\(item.badge)")
                                .font(NxFont.fijo(size: 10, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(Color.white)
                                .padding(.horizontal, 4)
                                .frame(minWidth: 17, minHeight: 17)
                                .background(NxColors.insignia, in: Capsule())
                                .overlay(Capsule().strokeBorder(NxColors.card, lineWidth: 1.5).padding(-1.5))
                                .fixedSize()
                                .offset(x: 1, y: -4)
                        }
                    }
                Text(item.title)
                    .font(NxFont.fijo(size: 11, weight: .semibold))
                    .foregroundStyle(elegida ? NxColors.fg : NxColors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            .animation(reducir ? nil : .snappy(duration: 0.22), value: elegida)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(item.badge > 0 ? "\(item.title), \(item.badge) \(item.badgeNoun)" : item.title)
        .accessibilityAddTraits(elegida ? [.isButton, .isSelected] : .isButton)
        .accessibilityIdentifier("tab-\(item.id)")
    }

    @ViewBuilder
    private var dibujo: some View {
        if let clave = item.dibujo, NxIconoColor.tiene(clave) {
            NxIconoColorDibujo(clave: clave, lado: 26)
        } else {
            Image(systemName: elegida ? item.selectedSystemImage : item.systemImage)
                .font(.system(size: 20, weight: .medium))
                .foregroundStyle(elegida ? NxColors.fg : NxColors.muted)
        }
    }
}

/// Deja invisible la barra del sistema (también para VoiceOver: los destinos los dice la flotante) y le suma a cada pestaña
/// el alto que le falta a su área segura. Va como fondo de una pestaña: desde ahí encuentra el `UITabBarController`.
struct NxBarraNativaInvisible: UIViewControllerRepresentable {
    /// La flotante está a la vista: aparta su lugar. En los detalles, no.
    let apartaLugar: Bool

    func makeUIViewController(context: Context) -> Buscador { Buscador() }

    func updateUIViewController(_ controlador: Buscador, context: Context) {
        controlador.apartaLugar = apartaLugar
        controlador.aplicar()
    }

    final class Buscador: UIViewController {
        var apartaLugar = true

        override func viewDidLoad() {
            super.viewDidLoad()
            view.isUserInteractionEnabled = false
            view.backgroundColor = .clear
        }

        override func didMove(toParent parent: UIViewController?) {
            super.didMove(toParent: parent)
            aplicar()
        }

        override func viewDidLayoutSubviews() {
            super.viewDidLayoutSubviews()
            aplicar()
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            aplicar()
        }

        func aplicar() {
            guard let pestanas = tabBarController else { return }
            let barra = pestanas.tabBar
            if barra.alpha != 0 { barra.alpha = 0 }
            barra.accessibilityElementsHidden = true
            barra.isUserInteractionEnabled = false
            guard let ventana = view.window else { return }
            let extra = apartaLugar
                ? NxBarraFlotanteMedidas.extra(altoNativa: barra.frame.height, areaSegura: ventana.safeAreaInsets.bottom)
                : 0
            for hija in pestanas.viewControllers ?? [] where hija.additionalSafeAreaInsets.bottom != extra {
                hija.additionalSafeAreaInsets.bottom = extra
            }
        }
    }
}
