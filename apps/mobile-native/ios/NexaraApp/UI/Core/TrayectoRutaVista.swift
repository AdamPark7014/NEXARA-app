import MapKit
import SwiftUI

/// La ruta de un traslado: el mapa con la línea (si vino de Google), cuánto tarda, cuánto se camina, el pasaje y
/// los pasos («Camina 4 min», «Toma L2 en Paseo Bravo y baja en CAPU»). La misma vista antes de salir y en camino.
struct TrayectoRutaVista: View {
    let resumen: String?
    let pasaje: String?
    let aviso: String?
    let pasos: [PasoRuta]
    let polilinea: String?
    let destino: DestinoRuta?

    private var puntoDestino: CLLocationCoordinate2D? {
        guard let lat = destino?.lat, let lng = destino?.lng else { return nil }
        return CLLocationCoordinate2D(latitude: lat, longitude: lng)
    }

    var body: some View {
        let linea = TrayectoRutaRules.decodificar(polilinea)
            .map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng) }
        return VStack(alignment: .leading, spacing: 8) {
            if linea.count > 1 || puntoDestino != nil {
                mapa(linea)
            }
            if let resumen, !resumen.isEmpty {
                Text(resumen)
                    .font(NxFont.fijo(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
            }
            if let pasaje {
                Text(pasaje)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let aviso {
                Text(aviso)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(Array(pasos.enumerated()), id: \.offset) { _, paso in
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: TrayectoRutaRules.icono(paso))
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(NxColors.brandText)
                        .frame(width: 20)
                        .accessibilityHidden(true)
                    Text(TrayectoRutaRules.textoPaso(paso))
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// `automatic` encuadra solo todo lo dibujado: la línea completa o, con un punto, el destino.
    private func mapa(_ linea: [CLLocationCoordinate2D]) -> some View {
        Map(initialPosition: .automatic) {
            if linea.count > 1 {
                MapPolyline(coordinates: linea).stroke(NxColors.brand, lineWidth: 4)
            }
            if let salida = linea.first {
                Marker("Salida", coordinate: salida).tint(NxColors.success)
            }
            if let puntoDestino {
                Marker(destino?.nombre ?? "Destino", coordinate: puntoDestino).tint(NxColors.brand)
            }
        }
        .frame(height: 200)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .accessibilityLabel("Mapa de la ruta")
    }
}
