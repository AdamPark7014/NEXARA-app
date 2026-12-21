import SwiftUI

// MARK: - Cifras y buscador de «Mis actividades» (Actividades «Obra», 21-12-2026)
//
// Las cifras de la lista son fichas de vidrio que filtran (la misma regla de siempre: tocar una deja solo su lista, tocarla
// otra vez las suelta; `ActividadesFiltro`). La ficha activa se pinta con el verde de marca. El buscador lleva a su lado dos
// botones: Filtros (con un punto cuando hay criterios puestos) y Ruta del día.

/// Las cifras de la tira («Por atender 4 · 2 urgentes», «Hechas hoy 1 · hasta ahora»…) como fichas de vidrio.
struct ActividadesCifras: View {
    let items: [NxMetric]
    let seleccion: String?
    let onSelect: (String) -> Void

    @Environment(\.dynamicTypeSize) private var tamanoLetra

    var body: some View {
        if !items.isEmpty {
            // Maqueta aprobada 21-12: chips como los de Chat («Por atender 4», «Hechas hoy 1»…); el elegido en tinta.
            // Con letra de accesibilidad se acomodan en varias filas en vez de salirse.
            if tamanoLetra.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(items) { chip($0) }
                }
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(items) { chip($0) }
                    }
                    .padding(.vertical, 2)
                }
                .scrollClipDisabled()
            }
        }
    }

    private func chip(_ metrica: NxMetric) -> some View {
        let activa = seleccion != nil && seleccion == metrica.clave
        let pista = metrica.pista ?? ""
        let urgente = pista.contains("urgente")
        return Button {
            NxHaptics.tick()
            onSelect(metrica.clave)
        } label: {
            HStack(spacing: 6) {
                Text(metrica.etiqueta)
                    .font(NxType.labelLarge)
                    .lineLimit(1)
                Text(metrica.valor)
                    .font(NxType.labelLarge.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(activa ? NxColors.surface.opacity(0.75) : NxColors.muted)
                if urgente {
                    Circle()
                        .fill(NxColors.danger)
                        .frame(width: 7, height: 7)
                        .accessibilityHidden(true)
                }
            }
            .foregroundStyle(activa ? NxColors.surface : NxColors.fg)
            .padding(.horizontal, 16)
            .frame(height: 40)
            .background(activa ? NxColors.fg : NxColors.card, in: Capsule())
            .overlay(Capsule().strokeBorder(activa ? Color.clear : NxColors.borderSubtle, lineWidth: 1))
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Capsule())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([metrica.etiqueta, metrica.valor, pista].filter { !$0.isEmpty }.joined(separator: ", "))
        .accessibilityHint(activa ? "Toca para ver todo otra vez" : "Deja solo esta lista")
        .accessibilityAddTraits(activa ? [.isButton, .isSelected] : [.isButton])
        .accessibilityIdentifier("actividades-cifra-\(metrica.clave)")
    }
}

/// El buscador con sus dos botones. El campo solo sale cuando la lista es lo bastante larga (`ActividadesFiltro.muestraBuscador`);
/// Filtros y Ruta del día salen siempre que hay actividades.
struct ActividadesBuscador: View {
    @Binding var texto: String
    let conCampo: Bool
    let filtrosPuestos: Int
    let onFiltros: () -> Void
    let onRuta: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            if conCampo {
                NxSearchField(text: $texto, placeholder: "Buscar por actividad, cliente o folio")
            } else {
                Spacer(minLength: 0)
            }
            botonCuadrado(
                systemImage: "slider.horizontal.3",
                etiqueta: filtrosPuestos > 0 ? "Filtros, \(filtrosPuestos) puestos" : "Filtros",
                conPunto: filtrosPuestos > 0,
                identificador: "actividades-filtros",
                accion: onFiltros
            )
            botonCuadrado(
                systemImage: "map",
                etiqueta: ActividadesPremiumReglas.tituloRuta,
                conPunto: false,
                identificador: "actividades-ruta",
                accion: onRuta
            )
        }
    }

    private func botonCuadrado(
        systemImage: String,
        etiqueta: String,
        conPunto: Bool,
        identificador: String,
        accion: @escaping () -> Void
    ) -> some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            Image(systemName: systemImage)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(conPunto ? NxColors.brandText : NxColors.fg2)
                .frame(width: 48, height: 48)
                .background {
                    NxVidrioFondo(forma: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                }
                .overlay(alignment: .topTrailing) {
                    if conPunto {
                        Circle()
                            .fill(NxColors.warning)
                            .frame(width: 10, height: 10)
                            .overlay(Circle().strokeBorder(NxColors.card, lineWidth: 2))
                            .padding(6)
                            .accessibilityHidden(true)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(etiqueta)
        .accessibilityIdentifier(identificador)
    }
}
