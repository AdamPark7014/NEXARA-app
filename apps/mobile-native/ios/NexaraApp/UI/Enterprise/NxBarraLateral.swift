import SwiftUI

/// Menú lateral para iPad y pantallas anchas (Adam, 16-12-2026: «que se deforme muy acorde a la web… en tabletas o en
/// pantallas»). Como en la web de escritorio: los mismos destinos de la barra inferior, en una columna a la izquierda
/// con su nombre completo y su insignia; el contenido queda a la derecha. En el iPhone en vertical no aparece: ahí sigue
/// la barra inferior. Mismo criterio que Android (riel lateral en pantallas anchas, contenido centrado con tope).
struct NxBarraLateral: View {
    let items: [NxBottomBarItem]
    let selectedId: String
    let onSelect: (String) -> Void

    static let ancho: CGFloat = 248

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            // El logo lleva «NEXARA» en blanco: va en su baldosa oscura, como en el inicio de sesión.
            Image("LogoNexara")
                .resizable()
                .scaledToFit()
                .frame(width: 34, height: 34)
                .frame(width: 44, height: 44)
                .background(NxTokens.Dark.bg, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .padding(.horizontal, 12)
                .padding(.top, NxSpacing.m)
                .padding(.bottom, NxSpacing.l)
                .accessibilityLabel("NEXARA")
            ForEach(items) { item in
                NxBarraLateralBoton(item: item, selected: item.id == selectedId) {
                    guard item.id != selectedId else { return }
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    onSelect(item.id)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .frame(width: Self.ancho)
        .frame(maxHeight: .infinity, alignment: .top)
        .background {
            NxColors.card
                .overlay(alignment: .trailing) {
                    Rectangle().fill(NxColors.border).frame(width: 1)
                }
                .ignoresSafeArea()
        }
        .accessibilityElement(children: .contain)
    }
}

private struct NxBarraLateralBoton: View {
    let item: NxBottomBarItem
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: selected ? item.selectedSystemImage : item.systemImage)
                    .font(.system(size: 18, weight: .medium))
                    .foregroundStyle(selected ? NxColors.brand : NxColors.muted)
                    .frame(width: 24)
                Text(item.title)
                    .font(.system(size: 15, weight: selected ? .semibold : .medium))
                    .foregroundStyle(selected ? NxColors.brandText : NxColors.fg)
                    .lineLimit(1)
                Spacer(minLength: 0)
                if item.badge > 0 {
                    NxCountBadge(count: item.badge, neutra: item.badgeNeutra).fixedSize()
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 44)
            .background(selected ? NxColors.brandSoft : Color.clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .contentShape(Rectangle())
            .animation(.easeOut(duration: 0.2), value: selected)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.badge > 0 ? "\(item.title), \(item.badge) \(item.badgeNoun)" : item.title)
        .accessibilityAddTraits(selected ? AccessibilityTraits.isSelected : [])
        .accessibilityIdentifier("tab-\(item.id)")
    }
}
