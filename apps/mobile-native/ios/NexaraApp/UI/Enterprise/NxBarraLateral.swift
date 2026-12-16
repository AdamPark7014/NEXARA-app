import SwiftUI

// iPad y pantallas anchas (Adam, 16-12-2026: «que se deforme muy acorde a la web… en tabletas o en pantallas»).
// Mismos cortes que Android (hilo «Llevar la app Android a 10», 87b3a026) y que la web:
//  - menos de 600 pt y en vertical: barra inferior (el iPhone de siempre);
//  - de 600 a 899 pt, o cualquier pantalla acostada más angosta: riel de íconos con el nombre debajo;
//  - desde 900 pt de ancho Y 500 de alto (el corte de la web; un teléfono acostado es bajito y se queda con el riel):
//    barra lateral fija de 264 pt con el logo, las pestañas y los módulos
//    agrupados por familia como el hub, cada uno con su cuadrito de color.
// El contenido llega hasta `NxColumna.anchoContenido` (1000) y se centra.

enum NxAcomodo: Equatable {
    case barraInferior, riel, lateral

    static func para(ancho: CGFloat, alto: CGFloat) -> NxAcomodo {
        if ancho >= 900 && alto >= 500 { return .lateral }
        if ancho >= 600 || ancho > alto { return .riel }
        return .barraInferior
    }
}

/// Lo que el menú lateral pide abrir dentro de «Módulos» y lo que ahí está abierto (para marcarlo).
@MainActor
final class ModulosNavegacion: ObservableObject {
    static let shared = ModulosNavegacion()
    @Published var pedido: ModulosDestino?
    /// `clave` del módulo abierto en «Módulos» (`clientes`, `cotizaciones`…); nil = la lanzadera.
    @Published var abierto: String?
    /// «Módulos» tocado en el menú: la lanzadera cierra lo que tenga abierto.
    @Published var volver = false

    static func clave(de destino: ModulosDestino?) -> String? {
        switch destino {
        case .modulo(let m): return m.rawValue
        case .clientes: return "clientes"
        default: return nil
        }
    }
}

struct NxBarraLateral: View {
    let modo: NxAcomodo
    let items: [NxBottomBarItem]
    let selectedId: String
    /// Familias de módulos (solo en `.lateral`).
    var grupos: [ModulosRules.Grupo] = []
    /// El módulo abierto, si «Módulos» es la pestaña activa.
    var moduloAbierto: String? = nil
    let onSelect: (String) -> Void
    var onModulo: (ModulosRules.Modulo) -> Void = { _ in }

    static let ancho: CGFloat = 264
    static let anchoRiel: CGFloat = 88
    /// Id de la pestaña «Módulos» (`CoreShellTab.mas`): no se marca si hay un módulo abierto.
    static let idModulos = "mas"

    var body: some View {
        Group {
            if modo == .riel { riel } else { lateral }
        }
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

    private func marcada(_ item: NxBottomBarItem) -> Bool {
        guard item.id == selectedId else { return false }
        return !(item.id == Self.idModulos && moduloAbierto != nil && modo == .lateral)
    }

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

    // MARK: Lateral

    private var lateral: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 2) {
                logo
                    .padding(.horizontal, 12)
                    .padding(.top, NxSpacing.m)
                    .padding(.bottom, NxSpacing.l)
                ForEach(items) { item in
                    NxLateralFila(
                        titulo: item.title,
                        selected: marcada(item),
                        badge: item.badge,
                        badgeNeutra: item.badgeNeutra,
                        etiquetaAccesible: item.badge > 0 ? "\(item.title), \(item.badge) \(item.badgeNoun)" : item.title,
                        identificador: "tab-\(item.id)",
                        onClick: { elegir(item) }
                    ) {
                        Image(systemName: marcada(item) ? item.selectedSystemImage : item.systemImage)
                            .font(.system(size: 17, weight: .medium))
                            .foregroundStyle(marcada(item) ? NxColors.brand : NxColors.muted)
                    }
                }
                ForEach(grupos) { grupo in
                    Text(grupo.familia.titulo.uppercased())
                        .font(.system(size: 11, weight: .semibold))
                        .tracking(0.6)
                        .foregroundStyle(NxColors.muted)
                        .padding(.horizontal, 12)
                        .padding(.top, NxSpacing.l)
                        .padding(.bottom, 4)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(grupo.modulos) { modulo in
                        let abierto = selectedId == Self.idModulos && moduloAbierto == modulo.clave
                        NxLateralFila(
                            titulo: modulo.etiqueta,
                            selected: abierto,
                            etiquetaAccesible: modulo.etiqueta,
                            identificador: "lateral-\(modulo.clave)",
                            onClick: {
                                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                onModulo(modulo)
                            }
                        ) {
                            // El cuadrito de color del módulo, como en el hub.
                            Image(systemName: modulo.icono)
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(Color.white)
                                .frame(width: 24, height: 24)
                                .background(ModulosRules.tinta(de: modulo).relleno, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.bottom, NxSpacing.l)
        }
        .scrollIndicators(.hidden)
        .frame(width: Self.ancho)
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

private struct NxLateralFila<Icono: View>: View {
    let titulo: String
    let selected: Bool
    var badge: Int = 0
    var badgeNeutra = false
    let etiquetaAccesible: String
    let identificador: String
    let onClick: () -> Void
    @ViewBuilder let icono: () -> Icono

    var body: some View {
        Button(action: onClick) {
            HStack(spacing: 12) {
                icono().frame(width: 24)
                Text(titulo)
                    .font(.system(size: 15, weight: selected ? .semibold : .medium))
                    .foregroundStyle(selected ? NxColors.brandText : NxColors.fg)
                    .lineLimit(1)
                Spacer(minLength: 0)
                if badge > 0 {
                    NxCountBadge(count: badge, neutra: badgeNeutra).fixedSize()
                }
            }
            .padding(.horizontal, 12)
            .frame(minHeight: 44)
            .background(selected ? NxColors.brandSoft : Color.clear, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .contentShape(Rectangle())
            .animation(.easeOut(duration: 0.2), value: selected)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(etiquetaAccesible)
        .accessibilityAddTraits(selected ? AccessibilityTraits.isSelected : [])
        .accessibilityIdentifier(identificador)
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
                    .foregroundStyle(selected ? NxColors.brand : NxColors.muted)
                    .frame(width: 56, height: 32)
                    .background(selected ? NxColors.brandSoft : Color.clear, in: Capsule())
                    .overlay(alignment: .topTrailing) {
                        if item.badge > 0 {
                            NxCountBadge(count: item.badge, neutra: item.badgeNeutra, aro: NxColors.card)
                                .fixedSize()
                                .offset(x: 6, y: -4)
                        }
                    }
                Text(item.title)
                    .font(.system(size: 12, weight: selected ? .semibold : .medium))
                    .foregroundStyle(selected ? NxColors.brandText : NxColors.muted)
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
