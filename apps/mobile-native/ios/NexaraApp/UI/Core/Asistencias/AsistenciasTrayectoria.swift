import SwiftUI
import MapKit

/// «Trayectoria» (Android `TrayectoriaTab`): «GPS del equipo» —quién comparte su ubicación ahora, con
/// cuánto hace que se actualizó y «Ver mapa»— y «Mi trayecto» con el recorrido dibujado y «Ver recorrido en
/// Maps». Solo dirección (el API contesta 403 a los demás). Nunca se escriben coordenadas crudas: el lugar
/// se ve en el mapa.
struct AsistenciasTrayectoriaSection: View {
    @ObservedObject var vm: AttendanceVM
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if vm.trajectoryLoading && vm.teamGps.isEmpty && vm.trajectory.isEmpty {
                NxSkeletonList(itemCount: 4, itemHeight: 56)
            } else {
                if let error = vm.trajectoryError {
                    NxErrorBlock(message: error) { Task { await vm.loadTrajectory() } }
                }

                NxSectionHeader(title: "GPS del equipo", subtitle: "Personas con jornada abierta.")
                if vm.teamGps.isEmpty {
                    SinGpsEquipo()
                } else {
                    equipo
                }

                NxSectionHeader(
                    title: vm.trajectory.isEmpty ? "Mi trayecto" : "Mi trayecto · \(vm.trajectory.count) puntos",
                    subtitle: "Tu recorrido del día que estás viendo."
                )
                .padding(.top, NxSpacing.listGap)
                if vm.trajectory.isEmpty {
                    NxEmptyState(
                        title: vm.isToday ? "Sin recorrido hoy" : "Sin recorrido ese día",
                        subtitle: vm.isToday
                            ? "Aparece cuando registras tu entrada y compartes tu ubicación."
                            : "No hay ubicación registrada de tu jornada ese día.",
                        systemImage: "location.slash"
                    )
                } else {
                    let puntos = vm.routePoints
                    if puntos.count > 1 {
                        // El recorrido dibujado, como la vista previa de la web.
                        TrajectoryMap(points: puntos)
                    }
                    if let url = AttendanceClock.routeUrl(vm.trajectoryRoute) {
                        NxSecondaryButton("Ver recorrido en Maps", systemImage: "map", fullWidth: true) {
                            openURL(url)
                        }
                    }
                }
            }
            Spacer(minLength: NxSpacing.xl)
        }
    }

    /// Una superficie con filas separadas por una línea: nombre, hace cuánto se actualizó y «Ver mapa».
    private var equipo: some View {
        VStack(spacing: 0) {
            ForEach(Array(vm.teamGps.enumerated()), id: \.offset) { index, punto in
                if index > 0 { NxRowDivider() }
                GpsEquipoRow(punto: punto) { url in openURL(url) }
            }
        }
        .nxCard(padding: 0)
    }
}

/// Nadie comparte su ubicación: una línea con icono, no un estado vacío grande (la pantalla ya tiene otro).
private struct SinGpsEquipo: View {
    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: "location.slash")
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(NxColors.fg2)
                .frame(width: 36, height: 36)
                .background(NxColors.sunken, in: Circle())
                .accessibilityHidden(true)
            Text("Nadie comparte su ubicación ahora.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .nxCard(padding: NxSpacing.screenH)
    }
}

private struct GpsEquipoRow: View {
    let punto: GpsTeamLocation
    let onAbrir: (URL) -> Void

    private var url: URL? { AttendanceClock.mapUrl(lat: punto.latitude, lng: punto.longitude) }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(punto.nombre.isEmpty ? "Usuario #\(punto.usuarioId)" : punto.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let url {
                Button { onAbrir(url) } label: {
                    Label("Ver mapa", systemImage: "map")
                }
                .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
    }

    /// «Actualizó hace 5 minutos · en movimiento (28 km/h)» o «… · sin moverse». Sin coordenadas.
    private var detalle: String {
        var partes: [String] = []
        if let cuando = AttendanceClock.parse(punto.updatedAt) {
            partes.append("Actualizó \(NxFormat.relative(cuando))")
        }
        if let kmh = punto.speedKmh, kmh.isFinite {
            partes.append(kmh >= 5 ? "en movimiento (\(Int(kmh.rounded())) km/h)" : "sin moverse")
        }
        if partes.isEmpty { return url == nil ? "Sin ubicación" : "Ubicación compartida" }
        return partes.joined(separator: " · ")
    }
}

/// Mapa del recorrido: línea del día con inicio y fin marcados.
private struct TrajectoryMap: View {
    let points: [(lat: Double, lng: Double)]

    var body: some View {
        let coords = points.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng) }
        Map(initialPosition: .automatic) {
            if coords.count > 1 {
                MapPolyline(coordinates: coords)
                    .stroke(NxColors.info, lineWidth: 4)
            }
            if let first = coords.first {
                Marker("Inicio", coordinate: first).tint(NxColors.success)
            }
            if coords.count > 1, let last = coords.last {
                Marker("Fin", coordinate: last).tint(NxColors.danger)
            }
        }
        .frame(height: 220)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
        // `initialPosition` solo encuadra al construirse: si cambia el día, el
        // mapa se rehace para que el encuadre siga al recorrido nuevo.
        .id(coords.count)
    }
}
