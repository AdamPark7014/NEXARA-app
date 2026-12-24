import SwiftUI
import MapKit

// «Recorrido del día» de dirección dentro de la app (Adam 17-12-2026: «no muestra realmente el recorrido del día…
// debe estar embebido»; web accd032). Cada persona es su foto en un cuadro blanco con aro (verde: comparte ahora).
// Al tocarla se dibuja su recorrido de ese día (`gps/trajectory?userId=&date=`) en el mismo mapa, los demás se
// atenúan y abajo queda su línea de tiempo; cada hora acerca el mapa en vez de abrir otra app.

enum MapaEquipoRules {
    struct Persona: Identifiable, Equatable {
        let id: Int
        let nombre: String
        let avatarUrl: String?
        let lat: Double
        let lng: Double
        let activo: Bool
        /// Cuándo se supo su posición por última vez (ISO de la API).
        var actualizado: String? = nil
    }

    /// Solo quien tiene punto; una vez por persona (la fila más reciente del API manda).
    static func personas(_ filas: [GpsTeamLocation]) -> [Persona] {
        var vistos = Set<Int>()
        var out: [Persona] = []
        for f in filas {
            guard let lat = f.latitude, let lng = f.longitude, lat.isFinite, lng.isFinite,
                  abs(lat) <= 90, abs(lng) <= 180, !(lat == 0 && lng == 0) else { continue }
            let id = f.usuarioId
            guard id > 0, !vistos.contains(id) else { continue }
            vistos.insert(id)
            out.append(Persona(id: id, nombre: f.nombre.isEmpty ? "Usuario #\(id)" : f.nombre,
                               avatarUrl: f.avatarUrl, lat: lat, lng: lng, activo: f.isActive,
                               actualizado: f.updatedAt.isEmpty ? nil : f.updatedAt))
        }
        return out
    }

    struct Parada: Identifiable, Equatable {
        let id: Int
        let hora: String
        let titulo: String
        let lat: Double
        let lng: Double
    }

    /// La línea de tiempo: primer punto «Inicio», último «Último punto», y entre ellos un renglón por punto.
    static func paradas(_ puntos: [GpsTrajectoryPoint]) -> [Parada] {
        let validos = puntos.compactMap { p -> (GpsTrajectoryPoint, Double, Double)? in
            guard let lat = p.latitude, let lng = p.longitude, lat.isFinite, lng.isFinite else { return nil }
            return (p, lat, lng)
        }
        return validos.enumerated().map { i, t in
            let titulo: String
            if i == 0 { titulo = "Inicio" } else if i == validos.count - 1 { titulo = "Último punto" } else { titulo = "Punto \(i + 1)" }
            return Parada(id: i, hora: AttendanceClock.shortTime(t.0.updatedAt), titulo: titulo, lat: t.1, lng: t.2)
        }
    }

    // MARK: Mapa grande (`MapaEquipoPantalla`; Android `MapaEquipoRules.kt`)

    /// Cada cuánto se vuelven a pedir las posiciones con el mapa abierto.
    static let refrescoNs: UInt64 = 30_000_000_000
    static let maxParadas = 12
    static let pista = "Toca a alguien para ver su recorrido de hoy."
    static let nadie = "Nadie comparte su ubicación ahora"
    static let nadieDetalle = "Aquí sale cada persona al registrar su entrada con la ubicación encendida."
    static let sinPuntos = "Todavía no hay puntos de su recorrido de hoy."

    /// Hasta 12 renglones: el inicio, el último y los intermedios repartidos.
    static func visibles(_ paradas: [Parada]) -> [Parada] {
        guard paradas.count > maxParadas else { return paradas }
        let paso = Double(paradas.count - 1) / Double(maxParadas - 1)
        return (0..<maxParadas).map { paradas[Int((Double($0) * paso).rounded())] }
    }

    /// «Última señal 14:32 · 18 puntos hoy»; sin hora o sin puntos, solo lo que se sabe.
    static func detalle(_ actualizado: String?, puntos: Int?) -> String {
        var partes: [String] = []
        if let actualizado, !actualizado.isEmpty { partes.append("Última señal \(AttendanceClock.shortTime(actualizado))") }
        if let puntos, puntos > 0 { partes.append(puntos == 1 ? "1 punto hoy" : "\(puntos) puntos hoy") }
        return partes.isEmpty ? "Sin señal reciente" : partes.joined(separator: " · ")
    }
}

struct MapaEquipoView: View {
    let personas: [MapaEquipoRules.Persona]
    let fecha: String
    /// Alto del mapa: «Trayectoria» lo pide grande (Asistencia «Obra», 20-12-2026).
    var altura: CGFloat = 340

    @State private var posicion: MapCameraPosition = .automatic
    @State private var elegido: Int?
    @State private var paradas: [MapaEquipoRules.Parada] = []
    @State private var cargando = false
    @State private var error: String?

    private var nombreElegido: String? { personas.first { $0.id == elegido }?.nombre }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            mapa
            if let nombreElegido {
                lineaDeTiempo(nombreElegido)
            } else {
                Text("Toca a alguien para ver su recorrido del día.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
            }
        }
        .onChange(of: fecha) { _, _ in elegir(nil) }
    }

    private var mapa: some View {
        let coords = paradas.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng) }
        return Map(position: $posicion) {
            if coords.count > 1 {
                MapPolyline(coordinates: coords).stroke(NxColors.info, lineWidth: 4)
            }
            if let primero = coords.first, elegido != nil {
                Marker("Inicio", coordinate: primero).tint(NxColors.success)
            }
            ForEach(personas) { p in
                Annotation(p.nombre, coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lng), anchor: .bottom) {
                    Button { elegir(p.id == elegido ? nil : p.id) } label: { marcador(p) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Ver el recorrido de \(p.nombre)")
                }
            }
        }
        .frame(height: altura)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        // «Equipo en vivo» y cuántos comparten su ubicación, encima del mapa y arriba: abajo MapKit pone su logotipo y «Legal».
        // Los chips no reciben toques: los pines de debajo siguen siendo tocables.
        .overlay(alignment: .top) {
            AsistenciaFilaChips {
                AsistenciaChipTexto(
                    texto: fecha == AttendanceClock.today() ? "Equipo en vivo" : "Última posición del equipo",
                    tono: .success
                )
                AsistenciaChipTexto(
                    texto: "\(AsistenciaPremiumReglas.personasTexto(personas.count)) con GPS",
                    systemImage: AsisIcono.gps
                )
            }
            .padding(10)
            .allowsHitTesting(false)
        }
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
        .accessibilityIdentifier("asistencias-mapa-equipo")
    }

    /// Foto en cuadro blanco con aro de color; los que no son la persona elegida se atenúan.
    private func marcador(_ p: MapaEquipoRules.Persona) -> some View {
        NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 34, estilo: .persona)
            .padding(3)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous)
                .strokeBorder(p.activo ? NxColors.success : NxColors.info, lineWidth: p.id == elegido ? 3 : 2))
            .shadow(color: .black.opacity(0.18), radius: 3, y: 1)
            .opacity(elegido == nil || elegido == p.id ? 1 : 0.4)
            .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
    }

    @ViewBuilder
    private func lineaDeTiempo(_ nombre: String) -> some View {
        NxAgrupada(titulo: "Recorrido de \(nombre)", subtitulo: paradas.isEmpty ? nil : "\(paradas.count) puntos") {
            if cargando {
                ProgressView().frame(maxWidth: .infinity).padding(16)
            } else if let error {
                NxErrorBlock(message: error).padding(12)
            } else if paradas.isEmpty {
                Text("Sin puntos de ubicación ese día.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
            } else {
                ForEach(paradasVisibles) { parada in
                    if parada.id != paradasVisibles.first?.id { NxAgrupadaDivisor() }
                    Button { acercar(parada) } label: {
                        HStack(spacing: 12) {
                            Text(parada.hora)
                                .font(NxV2Type.secundarioFuerte)
                                .monospacedDigit()
                                .foregroundStyle(NxColors.fg)
                                .frame(width: 58, alignment: .leading)
                            Text(parada.titulo)
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(NxColors.fg)
                            Spacer(minLength: 0)
                            Image(systemName: "scope")
                                .foregroundStyle(NxColors.muted)
                                .accessibilityHidden(true)
                        }
                        .padding(.horizontal, 16)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Acerca el mapa a ese punto")
                }
            }
        }
    }

    private var paradasVisibles: [MapaEquipoRules.Parada] { MapaEquipoRules.visibles(paradas) }

    private func acercar(_ p: MapaEquipoRules.Parada) {
        NxHaptics.tick()
        withAnimation {
            posicion = .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lng),
                                                  latitudinalMeters: 600, longitudinalMeters: 600))
        }
    }

    private func elegir(_ id: Int?) {
        NxHaptics.tick()
        elegido = id
        paradas = []
        error = nil
        guard let id else {
            withAnimation { posicion = .automatic }
            return
        }
        cargando = true
        Task { @MainActor in
            do {
                let puntos = try await AsistenciasRepository.shared.gpsTrajectory(date: fecha, userId: id)
                guard elegido == id else { return }
                paradas = MapaEquipoRules.paradas(puntos)
                withAnimation { posicion = .automatic }
            } catch {
                guard elegido == id else { return }
                self.error = error.toUserMessage(fallback: "No se pudo cargar su recorrido")
            }
            cargando = false
        }
    }
}
