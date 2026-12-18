import SwiftUI
import MapKit

/// «Trayectoria» (Android `TrayectoriaTab`): «GPS del equipo» —quién comparte su ubicación ahora, con
/// cuánto hace que se actualizó— y «Mi trayecto» con el recorrido dibujado y «Ver recorrido en Maps». Solo
/// dirección (el API contesta 403 a los demás). Nunca se escriben coordenadas crudas: el lugar se ve en el mapa.
///
/// Cada persona es UNA fila tocable (abre su ubicación en Maps), no una fila con su botón «Ver mapa»: cinco
/// botones iguales apilados eran ruido. El mapa del recorrido solo se dibuja si hay un recorrido que trazar; sin él
/// va el estado vacío «Sin recorrido hoy», no un mapa en blanco.
struct AsistenciasTrayectoriaSection: View {
    @ObservedObject var vm: AttendanceVM
    /// «Mi trayecto» solo a quien checa y manda su GPS (`AsistenciasAccess.canSeeOwnTrajectory`).
    var miTrayecto: Bool = true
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
                    // Recorrido del día dentro de la app (web accd032). En la demostración no hay losetas de mapa.
                    let personas = MapaEquipoRules.personas(vm.teamGps)
                    if !DemoMode.isActive && !personas.isEmpty {
                        MapaEquipoView(personas: personas, fecha: vm.dateString)
                    }
                    equipo
                }

                if miTrayecto {
                    NxSectionHeader(
                        title: vm.trajectory.isEmpty ? "Mi trayecto" : "Mi trayecto · \(vm.trajectory.count) puntos"
                    )
                    .padding(.top, NxSpacing.listGap)
                    let puntos = vm.routePoints
                    if vm.trajectory.isEmpty || puntos.count < 2 {
                        NxEmptyState(
                            title: vm.isToday ? "Sin recorrido hoy" : "Sin recorrido ese día",
                            subtitle: vm.isToday
                                ? "Aparece cuando registras tu entrada y compartes tu ubicación."
                                : "No hay ubicación registrada de tu jornada ese día.",
                            systemImage: "location.slash"
                        )
                    } else {
                        // El recorrido dibujado, como la vista previa de la web.
                        TrajectoryMap(points: puntos)
                        if let url = AttendanceClock.routeUrl(vm.trajectoryRoute) {
                            NxSecondaryButton("Ver recorrido en Maps", systemImage: "map", fullWidth: true) {
                                openURL(url)
                            }
                        }
                    }
                }
            }
            Spacer(minLength: NxSpacing.xl)
        }
    }

    /// Una superficie con filas separadas por una línea: nombre, hace cuánto se actualizó y, al tocarla, su mapa.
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

/// Una persona con ubicación compartida. Toda la fila se toca y abre su lugar en Maps (sin «Ver mapa» por fila).
private struct GpsEquipoRow: View {
    let punto: GpsTeamLocation
    let onAbrir: (URL) -> Void

    private var url: URL? { AttendanceClock.mapUrl(lat: punto.latitude, lng: punto.longitude) }

    var body: some View {
        if let url {
            Button { onAbrir(url) } label: { contenido(conMapa: true) }
                .buttonStyle(.plain)
                .accessibilityHint("Abre su ubicación en el mapa")
        } else {
            contenido(conMapa: false)
        }
    }

    private func contenido(conMapa: Bool) -> some View {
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
            if conMapa {
                Image(systemName: "map")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
    }

    /// «Actualizó hace 5 min · en movimiento (28 km/h)» o «… · sin moverse». Sin coordenadas.
    private var detalle: String {
        var partes: [String] = []
        if let cuando = AttendanceClock.parse(punto.updatedAt) {
            partes.append("Actualizó \(AttendanceClock.haceCuanto(cuando))")
        }
        if let kmh = punto.speedKmh, kmh.isFinite {
            partes.append(kmh >= 5 ? "en movimiento (\(Int(kmh.rounded())) km/h)" : "sin moverse")
        }
        if partes.isEmpty { return url == nil ? "Sin ubicación" : "Ubicación compartida" }
        return partes.joined(separator: " · ")
    }
}

/// El recorrido del día. En el modo demostración (sin red, el mapa no baja sus losetas y quedaba un cuadro beige)
/// se dibuja el trazo esquemático; con la sesión real, el mapa de Apple con la línea del día.
private struct TrajectoryMap: View {
    let points: [(lat: Double, lng: Double)]

    var body: some View {
        if DemoMode.isActive {
            TrazoDelRecorrido(points: points)
        } else {
            mapa
        }
    }

    private var mapa: some View {
        let coords = points.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng) }
        return Map(initialPosition: .automatic) {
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
        .id(points.count)
    }
}

/// Trazo del recorrido sin mapa de fondo: la línea del día en una tarjeta lisa, con el inicio (verde) y el fin
/// (rojo). Se escala al área disponible, con el norte arriba como en el mapa.
private struct TrazoDelRecorrido: View {
    let points: [(lat: Double, lng: Double)]

    private static let alto: CGFloat = 200
    private static let margen: CGFloat = 28

    /// Cada punto llevado al área 0…1 (x hacia el este, y hacia el sur), con el mismo factor en los dos ejes.
    private var normalizados: [CGPoint] {
        let lats = points.map { $0.lat }
        let lngs = points.map { $0.lng }
        guard let minLat = lats.min(), let maxLat = lats.max(),
              let minLng = lngs.min(), let maxLng = lngs.max() else { return [] }
        let ancho = max(maxLng - minLng, 0.0001)
        let alto = max(maxLat - minLat, 0.0001)
        let lado = max(ancho, alto)
        return points.map { punto in
            CGPoint(
                x: 0.5 + (punto.lng - (minLng + maxLng) / 2) / lado,
                y: 0.5 - (punto.lat - (minLat + maxLat) / 2) / lado
            )
        }
    }

    var body: some View {
        GeometryReader { geo in
            let lado = min(geo.size.width, geo.size.height) - Self.margen * 2
            let origen = CGPoint(x: (geo.size.width - lado) / 2, y: (geo.size.height - lado) / 2)
            let coords = normalizados.map { CGPoint(x: origen.x + $0.x * lado, y: origen.y + $0.y * lado) }
            ZStack {
                FondoDeMapaDemo()
                // Contorno claro bajo la línea: se lee sobre las calles y las manzanas del fondo.
                Path { ruta in
                    guard let primero = coords.first else { return }
                    ruta.move(to: primero)
                    for punto in coords.dropFirst() { ruta.addLine(to: punto) }
                }
                .stroke(Color.white, style: StrokeStyle(lineWidth: 8, lineCap: .round, lineJoin: .round))
                Path { ruta in
                    guard let primero = coords.first else { return }
                    ruta.move(to: primero)
                    for punto in coords.dropFirst() { ruta.addLine(to: punto) }
                }
                .stroke(NxColors.info, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                if let primero = coords.first {
                    Circle().fill(NxColors.success).frame(width: 14, height: 14).position(primero)
                }
                if coords.count > 1, let ultimo = coords.last {
                    Circle().fill(NxColors.danger).frame(width: 14, height: 14).position(ultimo)
                }
            }
        }
        .frame(height: Self.alto)
        .frame(maxWidth: .infinity)
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Recorrido: \(points.count) puntos, del inicio al último punto")
    }
}

/// Fondo de mapa DIBUJADO (manzanas, avenida, parque y río) para el recorrido del demo: sin red ni teselas, así la
/// captura nunca sale con un lienzo en blanco. Solo se usa con el demo activo; la app real pinta el mapa de MapKit.
private struct FondoDeMapaDemo: View {
    @Environment(\.colorScheme) private var esquema

    var body: some View {
        Canvas { ctx, size in
            let oscuro = esquema == .dark
            let tierra = oscuro ? Color(red: 0.10, green: 0.12, blue: 0.14) : Color(red: 0.93, green: 0.94, blue: 0.91)
            let manzana = oscuro ? Color(red: 0.15, green: 0.18, blue: 0.21) : Color.white
            let parque = oscuro ? Color(red: 0.13, green: 0.24, blue: 0.19) : Color(red: 0.80, green: 0.91, blue: 0.78)
            let agua = oscuro ? Color(red: 0.12, green: 0.22, blue: 0.32) : Color(red: 0.72, green: 0.85, blue: 0.95)
            let avenida = oscuro ? Color(red: 0.30, green: 0.34, blue: 0.40) : Color(red: 0.99, green: 0.93, blue: 0.74)
            ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(tierra))

            // Manzanas en filas desfasadas.
            let ancho: CGFloat = 58
            let alto: CGFloat = 44
            let calle: CGFloat = 9
            var y: CGFloat = -10
            var fila = 0
            while y < size.height {
                var x: CGFloat = -24 + CGFloat(fila % 2) * 17
                while x < size.width {
                    let caja = CGRect(x: x + calle / 2, y: y + calle / 2, width: ancho - calle, height: alto - calle)
                    ctx.fill(Path(roundedRect: caja, cornerRadius: 4), with: .color(manzana))
                    x += ancho
                }
                y += alto
                fila += 1
            }

            // Parque en una esquina y río que cruza por abajo.
            let verde = CGRect(x: size.width * 0.62, y: size.height * 0.06, width: size.width * 0.30, height: size.height * 0.30)
            ctx.fill(Path(roundedRect: verde, cornerRadius: 10), with: .color(parque))
            var rio = Path()
            rio.move(to: CGPoint(x: -10, y: size.height * 0.88))
            rio.addCurve(
                to: CGPoint(x: size.width + 10, y: size.height * 0.70),
                control1: CGPoint(x: size.width * 0.35, y: size.height * 1.05),
                control2: CGPoint(x: size.width * 0.65, y: size.height * 0.55)
            )
            ctx.stroke(rio, with: .color(agua), style: StrokeStyle(lineWidth: 14, lineCap: .round))

            // Avenida diagonal.
            var diagonal = Path()
            diagonal.move(to: CGPoint(x: -10, y: size.height * 0.20))
            diagonal.addLine(to: CGPoint(x: size.width + 10, y: size.height * 0.78))
            ctx.stroke(diagonal, with: .color(avenida), style: StrokeStyle(lineWidth: 11, lineCap: .butt))
        }
        .accessibilityHidden(true)
    }
}
