import SwiftUI
import MapKit

// MARK: - «Tu equipo en el mapa» a pantalla completa
//
// Adam, 24-12-2026: «tiene que ser una forma en la que embebido en la aplicación te muestre la ubicación de todos y su
// trayectoria, si la picas, algo más dinámico». Se abre al tocar el mapa de Inicio (antes mandaba a Actividades): el mapa se
// mueve y se acerca, cada persona es su foto, y al tocarla (en el mapa o en la tira de abajo) se dibuja su recorrido de hoy
// con su línea de tiempo. Android: `MapaEquipoPantalla.kt`, con las mismas piezas y textos.

/// Las fotos de los pines, ya bajadas. Van aparte de `NxAvatar` porque dentro de un `Annotation` de MapKit la carga perezosa
/// del avatar no siempre arranca y el pin se quedaba en iniciales.
@MainActor
final class MapaFotosModelo: ObservableObject {
    @Published private(set) var fotos: [String: UIImage] = [:]

    func foto(_ url: String?) -> UIImage? { url.flatMap { fotos[$0] } }

    func cargar(_ urls: [String]) async {
        let faltan = Set(urls).filter { !$0.isEmpty && fotos[$0] == nil }
        await withTaskGroup(of: (String, Data?).self) { grupo in
            for url in faltan {
                grupo.addTask { (url, try? await AuthenticatedAssetLoader.shared.data(for: url)) }
            }
            for await (url, datos) in grupo {
                if let datos, let imagen = UIImage(data: datos) { fotos[url] = imagen }
            }
        }
    }
}

struct MapaEquipoPantalla: View {
    let miUsuarioId: Int?
    let alcance: String?
    let atencion: [Int: InicioMapaReglas.Atencion]
    let onCerrar: () -> Void
    /// «Ver su día»: la ficha de la persona.
    let onPersona: (Int) -> Void

    @State private var personas: [MapaEquipoRules.Persona]
    @State private var camara: MapCameraPosition
    @State private var elegido: Int?
    /// Ya se acercó a un grupo: cada quien sale con su foto. Antes, quienes están juntos son uno con su número.
    @State private var separados = false
    @State private var intento = 0
    /// nil = cargando.
    @State private var paradas: [MapaEquipoRules.Parada]?
    @State private var error: String?
    @State private var aviso: String?
    @StateObject private var fotos = MapaFotosModelo()
    @Environment(\.scenePhase) private var fase
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    init(
        personas: [MapaEquipoRules.Persona],
        miUsuarioId: Int?,
        alcance: String?,
        atencion: [Int: InicioMapaReglas.Atencion],
        onCerrar: @escaping () -> Void,
        onPersona: @escaping (Int) -> Void
    ) {
        self.miUsuarioId = miUsuarioId
        self.alcance = alcance
        self.atencion = atencion
        self.onCerrar = onCerrar
        self.onPersona = onPersona
        _personas = State(initialValue: personas)
        _camara = State(initialValue: .region((InicioMapaReglas.encuadreEquipo(personas) ?? InicioMapaReglas.encuadrePorOmision).region))
    }

    private struct Pedido: Equatable {
        let persona: Int?
        let intento: Int
    }

    private var persona: MapaEquipoRules.Persona? { personas.first { $0.id == elegido } }

    var body: some View {
        mapa
            .safeAreaInset(edge: .top, spacing: 0) { cabecera }
            .safeAreaInset(edge: .bottom, spacing: 0) { panel }
            .background(NxColors.surface.ignoresSafeArea())
            // Contenedor: sin esto, este nombre le ganaba al del botón de cerrar y al de cada persona.
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("mapa-equipo-pantalla")
            // Con la app al frente, las posiciones se vuelven a pedir cada 30 s. Sin señal se queda lo último y se dice.
            .task(id: fase) {
                guard fase == .active else { return }
                while !Task.isCancelled {
                    await refrescar()
                    try? await Task.sleep(nanoseconds: MapaEquipoRules.refrescoNs)
                }
            }
            .task(id: personas.compactMap(\.avatarUrl)) { await fotos.cargar(personas.compactMap(\.avatarUrl)) }
            .task(id: Pedido(persona: elegido, intento: intento)) { await cargarRecorrido() }
    }

    // MARK: Mapa

    private var mapa: some View {
        let linea = (paradas ?? []).map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lng) }
        return Map(position: $camara) {
            if elegido != nil, linea.count > 1 {
                MapPolyline(coordinates: linea).stroke(NxColors.brand, lineWidth: 4)
                Marker("Inicio", coordinate: linea[0]).tint(NxColors.brand)
            }
            if elegido == nil, !separados {
                ForEach(InicioMapaReglas.grupos(personas).filter { $0.personas.count > 1 }) { g in
                    Annotation("", coordinate: CLLocationCoordinate2D(latitude: g.personas[0].lat, longitude: g.personas[0].lng), anchor: .center) {
                        Button {
                            separados = true
                            if let e = InicioMapaReglas.encuadreEquipo(g.personas) { mover(e) }
                        } label: { pinDeGrupo(g.personas.count) }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(g.personas.count) personas juntas")
                            .accessibilityHint("Acerca el mapa")
                    }
                }
            }
            ForEach(sueltas) { p in
                Annotation("", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lng), anchor: .center) {
                    Button { elegir(p.id) } label: { pin(p) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Ver el recorrido de \(p.nombre)")
                }
            }
        }
        .mapStyle(.standard(pointsOfInterest: .excludingAll))
        .mapControlVisibility(.hidden)
    }

    /// Las que se pintan con su foto: todas, menos las que van dentro de un grupo.
    private var sueltas: [MapaEquipoRules.Persona] {
        if elegido != nil || separados { return personas }
        return InicioMapaReglas.grupos(personas).filter { $0.personas.count == 1 }.map { $0.personas[0] }
    }

    private func pinDeGrupo(_ cuantas: Int) -> some View {
        Text("\(cuantas)")
            .font(NxFont.fijo(size: 16, weight: .bold))
            .foregroundStyle(Color.white)
            .frame(width: 44, height: 44)
            .background(NxColors.brand, in: Circle())
            .overlay(Circle().strokeBorder(Color.white, lineWidth: 2))
            .shadow(color: .black.opacity(0.22), radius: 4, y: 2)
            .contentShape(Circle())
    }

    private func pin(_ p: MapaEquipoRules.Persona) -> some View {
        let suyo = p.id == elegido
        return NxAvatar(
            nombre: p.nombre, url: p.avatarUrl, size: suyo ? 52 : 42, estilo: .persona, borde: Color.white,
            punto: atencion[p.id]?.color, imagen: fotos.foto(p.avatarUrl)
        )
        .padding(suyo ? 3 : 0)
        .background(suyo ? NxColors.brand : Color.clear, in: Circle())
        .shadow(color: .black.opacity(0.22), radius: 4, y: 2)
        .opacity(elegido == nil || suyo ? 1 : 0.4)
        .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
        .contentShape(Circle())
    }

    // MARK: Cabecera

    private var cabecera: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Button(action: onCerrar) {
                    Image(systemName: "xmark")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .frame(width: 44, height: 44)
                        .background(NxColors.card.opacity(0.96), in: Circle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityLabel("Cerrar el mapa")
                .accessibilityIdentifier("mapa-equipo-cerrar")
                VStack(alignment: .leading, spacing: 0) {
                    Text("Tu equipo en el mapa")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    Text(InicioMapaReglas.chipMapa(personas.count, alcance: alcance))
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                }
                .lineLimit(1)
                .padding(.horizontal, 16)
                .padding(.vertical, 7)
                .background(NxColors.card.opacity(0.96), in: Capsule())
                Spacer(minLength: 0)
            }
            if let aviso {
                Text(aviso)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.warningText)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(NxColors.card.opacity(0.96), in: Capsule())
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
    }

    // MARK: Panel de abajo

    private var panel: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let persona {
                panelDe(persona)
            } else if personas.isEmpty {
                VStack(spacing: 4) {
                    Text(MapaEquipoRules.nadie).font(NxV2Type.cuerpoFuerte).foregroundStyle(NxColors.fg)
                    Text(MapaEquipoRules.nadieDetalle).font(NxV2Type.secundario).foregroundStyle(NxColors.fg2)
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 24)
                .padding(.vertical, 12)
            } else {
                Text(MapaEquipoRules.pista)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, 16)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 0) {
                        ForEach(personas) { cara($0) }
                    }
                    .padding(.horizontal, 10)
                }
            }
        }
        .padding(.vertical, 14)
        // En iPad el panel no se estira de orilla a orilla.
        .frame(maxWidth: 640)
        .background(
            UnevenRoundedRectangle(topLeadingRadius: 24, topTrailingRadius: 24, style: .continuous)
                .fill(NxColors.card)
                .ignoresSafeArea(edges: .bottom)
        )
        .frame(maxWidth: .infinity)
    }

    private func cara(_ p: MapaEquipoRules.Persona) -> some View {
        Button { elegir(p.id) } label: {
            VStack(spacing: 6) {
                NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 52, estilo: .persona,
                         punto: atencion[p.id]?.color ?? NxColors.success, imagen: fotos.foto(p.avatarUrl))
                Text(ActividadesTexto.primerNombre(p.nombre))
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
            }
            .padding(.vertical, 6)
            .frame(width: 76)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(p.nombre)
        .accessibilityHint("Ver su recorrido")
        .accessibilityIdentifier("mapa-equipo-persona-\(p.id)")
    }

    @ViewBuilder
    private func panelDe(_ p: MapaEquipoRules.Persona) -> some View {
        HStack(spacing: 12) {
            NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 48, estilo: .persona,
                     punto: atencion[p.id]?.color ?? NxColors.success, imagen: fotos.foto(p.avatarUrl)).nxCaraAbre(p.id)
            VStack(alignment: .leading, spacing: 2) {
                Text(p.nombre).font(NxV2Type.cuerpoFuerte).foregroundStyle(NxColors.fg).lineLimit(1)
                Text(MapaEquipoRules.detalle(p.actualizado, puntos: paradas?.count))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { elegir(p.id) } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.fg2)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Ver a todos")
        }
        .padding(.leading, 16)
        .padding(.trailing, 6)

        if let error {
            HStack(spacing: 8) {
                Text(error).font(NxV2Type.secundario).foregroundStyle(NxColors.dangerText)
                Spacer(minLength: 0)
                Button("Reintentar") { intento += 1 }
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: NxMetrics.minTap)
            }
            .padding(.horizontal, 16)
        } else if let paradas {
            if paradas.isEmpty {
                Text(MapaEquipoRules.sinPuntos)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 6)
            } else {
                lineaDeTiempo(MapaEquipoRules.visibles(paradas))
            }
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(16)
        }

        NxSecondaryButton("Ver su día", fullWidth: true) { onPersona(p.id) }
            .padding(.horizontal, 16)
    }

    private func lineaDeTiempo(_ visibles: [MapaEquipoRules.Parada]) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                ForEach(visibles) { parada in
                    if parada.id != visibles.first?.id { NxAgrupadaDivisor() }
                    Button { acercar(parada) } label: {
                        HStack(spacing: 12) {
                            Text(parada.hora)
                                .font(NxV2Type.secundarioFuerte)
                                .monospacedDigit()
                                .frame(minWidth: 58, alignment: .leading)
                            Text(parada.titulo).font(NxV2Type.cuerpo)
                            Spacer(minLength: 0)
                            Image(systemName: "scope").foregroundStyle(NxColors.muted).accessibilityHidden(true)
                        }
                        .foregroundStyle(NxColors.fg)
                        .padding(.horizontal, 16)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Acerca el mapa a ese punto")
                }
            }
        }
        .frame(height: min(168, CGFloat(visibles.count) * (NxMetrics.minTap + 1)))
    }

    // MARK: Acciones

    private func mover(_ encuadre: InicioMapaReglas.Encuadre?) {
        guard let encuadre else { return }
        if reducirMovimiento {
            camara = .region(encuadre.region)
        } else {
            withAnimation(.easeInOut(duration: 0.5)) { camara = .region(encuadre.region) }
        }
    }

    private func encuadre(_ puntos: [InicioMapaReglas.Punto], margen: Double = 1.5) -> InicioMapaReglas.Encuadre? {
        InicioMapaReglas.encuadre(puntos, minimoMetros: 600, margen: margen)
    }

    /// Tocar a la persona la elige; tocarla otra vez regresa a todos.
    private func elegir(_ id: Int) {
        NxHaptics.tick()
        paradas = nil
        error = nil
        elegido = elegido == id ? nil : id
        if let persona {
            mover(encuadre([InicioMapaReglas.Punto(lat: persona.lat, lng: persona.lng)]))
        } else {
            mover(InicioMapaReglas.encuadreEquipo(personas) ?? InicioMapaReglas.encuadrePorOmision)
        }
    }

    private func acercar(_ parada: MapaEquipoRules.Parada) {
        NxHaptics.tick()
        mover(encuadre([InicioMapaReglas.Punto(lat: parada.lat, lng: parada.lng)]))
    }

    /// La cámara no se toca al refrescar: no se le quita a la persona el lugar que estaba mirando.
    @MainActor
    private func refrescar() async {
        do {
            let filas = try await AsistenciasRepository.shared.gpsTeam()
            personas = InicioMapaReglas.equipoEnCampo(filas, excluyendo: miUsuarioId)
            aviso = nil
        } catch {
            guard !Task.isCancelled else { return }
            aviso = error.toUserMessage(fallback: "No se pudo actualizar el mapa")
        }
    }

    @MainActor
    private func cargarRecorrido() async {
        guard let id = elegido else { return }
        error = nil
        paradas = nil
        do {
            let puntos = try await AsistenciasRepository.shared.gpsTrajectory(date: AttendanceClock.today(), userId: id)
            guard elegido == id, !Task.isCancelled else { return }
            let nuevas = MapaEquipoRules.paradas(puntos)
            paradas = nuevas
            if !nuevas.isEmpty, let persona {
                let todos = nuevas.map { InicioMapaReglas.Punto(lat: $0.lat, lng: $0.lng) }
                mover(encuadre(todos + [InicioMapaReglas.Punto(lat: persona.lat, lng: persona.lng)]))
            }
        } catch {
            guard elegido == id, !Task.isCancelled else { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar su recorrido")
        }
    }
}

extension InicioMapaReglas.Atencion {
    /// El punto de color de su foto; nil si va bien.
    var color: Color? {
        switch self {
        case .atrasada: return NxColors.danger
        case .sinActividad: return NxColors.warning
        case .normal: return nil
        }
    }
}
