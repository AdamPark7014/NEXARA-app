import SwiftUI

// iPad y pantallas anchas (Adam, 16-12-2026: «que se deforme muy acorde a la web… en tabletas o en pantallas»).
// Mismos cortes que Android (hilo «Llevar la app Android a 10», 87b3a026 y 37ca5fd):
//  - menos de 600 pt y en vertical: barra inferior (el iPhone de siempre);
//  - desde 600 pt, o cualquier pantalla acostada: riel de íconos con el nombre debajo.
// Sin barra lateral de 264 pt: Adam aprobó el 16-12 las maquetas nuevas sin ella (Inicio en cajitas, pestañas por
// módulo, chat en burbuja), y Android la quitó igual. El contenido llega hasta `NxColumna.anchoContenido` (1000)
// y se centra.

enum NxAcomodo: Equatable {
    /// `escritorio` (16-12-2026, igual que Android 12854462): desde 740 × 500 pt, sin riel ni barra inferior; arriba la
    /// barra de la web (logo, buscar, Asignar, chat, tema, campana y tu foto) e Inicio en cuadros grandes con cifras.
    case barraInferior, riel, escritorio

    static let anchoEscritorio: CGFloat = 740
    static let altoEscritorio: CGFloat = 500

    static func para(ancho: CGFloat, alto: CGFloat) -> NxAcomodo {
        if ancho >= anchoEscritorio && alto >= altoEscritorio { return .escritorio }
        if ancho >= 600 || ancho > alto { return .riel }
        return .barraInferior
    }
}

/// El riel de pantallas anchas: los mismos destinos que la barra inferior, a la izquierda.
struct NxBarraLateral: View {
    let items: [NxBottomBarItem]
    let selectedId: String
    let onSelect: (String) -> Void

    static let anchoRiel: CGFloat = 88

    var body: some View {
        riel
            .frame(maxHeight: .infinity, alignment: .top)
            .background {
                Rectangle()
                    .fill(.ultraThinMaterial)
                    .overlay(NxColors.card.opacity(0.72))
                    .overlay(alignment: .trailing) {
                        Rectangle().fill(NxColors.border).frame(width: 1)
                    }
                    .ignoresSafeArea()
            }
            .accessibilityElement(children: .contain)
    }

    private func marcada(_ item: NxBottomBarItem) -> Bool { item.id == selectedId }

    private func elegir(_ item: NxBottomBarItem) {
        guard !marcada(item) else { return }
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        onSelect(item.id)
    }

    // MARK: Riel

    private var riel: some View {
        VStack(spacing: 6) {
            logo.padding(.vertical, NxSpacing.m)
            ForEach(items) { item in
                NxRielBoton(item: item, selected: marcada(item)) { elegir(item) }
            }
            Spacer(minLength: 0)
        }
        .frame(width: Self.anchoRiel)
    }

    /// El logo lleva «NEXARA» en blanco: va en su baldosa oscura, como en el inicio de sesión.
    private var logo: some View {
        Image("LogoNexara")
            .resizable()
            .scaledToFit()
            .frame(width: 34, height: 34)
            .frame(width: 44, height: 44)
            .background(NxTokens.Dark.bg, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .accessibilityLabel("NEXARA")
    }
}

private struct NxRielBoton: View {
    let item: NxBottomBarItem
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: selected ? item.selectedSystemImage : item.systemImage)
                    .font(.system(size: 20, weight: .medium))
                    .foregroundStyle(selected ? NxColors.fg : NxColors.muted)
                    .frame(width: 56, height: 32)
                    .background(selected ? NxColors.seleccion : Color.clear, in: Capsule())
                    .overlay(alignment: .topTrailing) {
                        if item.badge > 0 {
                            NxCountBadge(count: item.badge, neutra: item.badgeNeutra, aro: NxColors.card)
                                .fixedSize()
                                .offset(x: 6, y: -4)
                        }
                    }
                Text(item.title)
                    .font(NxFont.fijo(size: 12, weight: selected ? .semibold : .medium))
                    .foregroundStyle(selected ? NxColors.fg : NxColors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .frame(width: NxBarraLateral.anchoRiel - 8, height: 64)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.badge > 0 ? "\(item.title), \(item.badge) \(item.badgeNoun)" : item.title)
        .accessibilityAddTraits(selected ? AccessibilityTraits.isSelected : [])
        .accessibilityIdentifier("tab-\(item.id)")
    }
}
