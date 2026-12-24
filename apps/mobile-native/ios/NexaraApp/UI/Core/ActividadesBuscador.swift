import SwiftUI

/// El buscador con el mapa del día a un lado (maqueta v4). «Filtros» sale cuando la lista es larga (`ActividadesFiltro.muestraBuscador`)
/// o ya hay alguno puesto.
struct ActividadesBuscador: View {
    @Binding var texto: String
    let conFiltros: Bool
    let filtrosPuestos: Int
    let onFiltros: () -> Void
    let onRuta: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            NxSearchField(text: $texto, placeholder: "Actividad, cliente o folio")
            if conFiltros {
                botonCuadrado(
                    systemImage: "slider.horizontal.3",
                    etiqueta: filtrosPuestos > 0 ? "Filtros, \(filtrosPuestos) puestos" : "Filtros",
                    conPunto: filtrosPuestos > 0,
                    identificador: "actividades-filtros",
                    accion: onFiltros
                )
            }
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
                .frame(width: 44, height: 44)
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
