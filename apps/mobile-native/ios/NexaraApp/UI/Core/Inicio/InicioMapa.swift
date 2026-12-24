import SwiftUI
import MapKit

// MARK: - Mapas de Inicio (A1 «Obra», Adam, 20-12-2026)
//
// «Me gusta mucho por el tema de la geolocalización del mapa embebido». Dos mapas de MapKit nativo, SIN interacción
// (la pantalla sigue desplazándose con el dedo encima) y con el tema del sistema (oscuro en tema oscuro):
//  · `InicioMapaAhora`: la franja de arriba de la tarjeta «Ahora» del técnico: el pin del lugar, el punto azul de la
//    posición propia si la app YA tiene permiso (nunca pide uno nuevo), cuatro chips de vidrio encima y «Cómo llegar»
//    (Mapas con indicaciones en coche).
//  · `InicioMapaEquipo`: el mini mapa del Inicio de dirección con el equipo en campo (`GET gps/team`).
// Las reglas (punto válido, encuadre) viven en `InicioMapaReglas`; aquí solo se pinta. Espejo de `InicioMapa.kt`.

extension InicioMapaReglas.Encuadre {
    var region: MKCoordinateRegion {
        MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: centroLat, longitude: centroLng),
            span: MKCoordinateSpan(latitudeDelta: deltaLat, longitudeDelta: deltaLng)
        )
    }
}

extension InicioMapaReglas.Punto {
    var coordenada: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: lat, longitude: lng) }
}

/// Abre Apple Maps con indicaciones en coche hasta el lugar, con su nombre.
enum InicioMapaIndicaciones {
    static func abrir(punto: InicioMapaReglas.Punto, nombre: String?) {
        let destino = MKMapItem(placemark: MKPlacemark(coordinate: punto.coordenada))
        let limpio = (nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        destino.name = limpio.isEmpty ? "Destino" : limpio
        destino.openInMaps(launchOptions: [MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDriving])
    }
}

/// El chip de vidrio sobre el mapa: cápsula con el material del sistema y el velo de la tarjeta (letra legible sea
/// cual sea el mapa de atrás).
private struct InicioMapaChip<Contenido: View>: View {
    let contenido: Contenido

    init(@ViewBuilder _ contenido: () -> Contenido) {
        self.contenido = contenido()
    }

    var body: some View {
        contenido
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background { NxVidrioFondo(forma: Capsule()) }
    }
}

// MARK: - «Ahora»: la franja de mapa del técnico

/// La franja de mapa de la tarjeta «Ahora»: ancho completo, esquinas superiores del radio de la tarjeta, ~112 pt. Arriba,
/// el estado («Ahora · En curso») y el semáforo, que siguen abriendo la actividad; abajo, el lugar y «Cómo llegar».
/// Tocar el mapa también abre las indicaciones. El borde de 1 pt de la tarjeta queda a la vista (la franja va 1 pt hacia
/// adentro) y el mapa se funde con la tarjeta por abajo, como en la maqueta.
struct InicioMapaAhora: View {
    let destino: InicioMapaReglas.Destino
    /// El cliente o proyecto de la actividad («Clínica Santa Elena»); si falta, la dirección del destino.
    let lugar: String?
    let estadoTexto: String
    let estadoTono: NxTone
    let semaforoTexto: String?
    let semaforoColor: Color?
    let onDetalle: () -> Void

    @State private var propia: InicioMapaReglas.Punto?
    @State private var camara: MapCameraPosition
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    init(
        destino: InicioMapaReglas.Destino,
        lugar: String?,
        estadoTexto: String,
        estadoTono: NxTone,
        semaforoTexto: String?,
        semaforoColor: Color?,
        onDetalle: @escaping () -> Void
    ) {
        self.destino = destino
        self.lugar = lugar
        self.estadoTexto = estadoTexto
        self.estadoTono = estadoTono
        self.semaforoTexto = semaforoTexto
        self.semaforoColor = semaforoColor
        self.onDetalle = onDetalle
        _camara = State(
            initialValue: .region(InicioMapaReglas.encuadreAhora(lugar: destino.punto, propia: nil).region)
        )
    }

    private var encuadre: InicioMapaReglas.Encuadre {
        InicioMapaReglas.encuadreAhora(lugar: destino.punto, propia: propia)
    }

    private var nombreDelLugar: String? {
        let cliente = (lugar ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !cliente.isEmpty { return cliente }
        return destino.direccion
    }

    var body: some View {
        ZStack {
            mapa
            // Tocar el mapa abre las indicaciones. La capa va aparte porque el mapa no recibe toques; para VoiceOver y
            // las pruebas de interfaz el camino es el botón «Cómo llegar».
            Rectangle()
                .fill(Color.clear)
                .contentShape(Rectangle())
                .onTapGesture { abrirIndicaciones() }
                .accessibilityHidden(true)
            VStack(spacing: 0) {
                HStack(alignment: .top, spacing: 8) {
                    chipEstado
                    Spacer(minLength: 8)
                    chipSemaforo
                }
                Spacer(minLength: 0)
                HStack(alignment: .bottom, spacing: 8) {
                    chipLugar
                    Spacer(minLength: 8)
                    botonComoLlegar
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
        }
        .frame(maxWidth: .infinity)
        .frame(height: InicioMapaReglas.Medidas.altoMapa)
        .clipShape(
            UnevenRoundedRectangle(
                topLeadingRadius: NxRadius.l - 1,
                bottomLeadingRadius: 0,
                bottomTrailingRadius: 0,
                topTrailingRadius: NxRadius.l - 1,
                style: .continuous
            )
        )
        .padding(.top, 1)
        .padding(.horizontal, 1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-ahora-mapa")
        .task { await seguirPosicion() }
        .onChange(of: encuadre) { _, nuevo in moverCamara(nuevo) }
    }

    // MARK: Mapa

    private var mapa: some View {
        Map(position: $camara, interactionModes: []) {
            Annotation("", coordinate: destino.punto.coordenada, anchor: .center) { pinLugar }
            // Ya en el sitio (<80 m): solo el pin del lugar, como en Android (dos pines encimados no dicen nada).
            if let propia, !InicioMapaReglas.enElSitio(lugar: destino.punto, propia: propia) {
                Annotation("", coordinate: propia.coordenada, anchor: .center) { puntoPropio }
            }
        }
        .mapStyle(.standard)
        // El mapa se funde con la tarjeta por abajo (la maqueta); los chips de abajo van encima, sin máscara.
        .mask(
            LinearGradient(
                stops: [
                    Gradient.Stop(color: Color.black, location: 0.58),
                    Gradient.Stop(color: Color.clear, location: 1),
                ],
                startPoint: .top,
                endPoint: .bottom
            )
        )
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// El lugar: el verde de marca con aro blanco y un halo.
    private var pinLugar: some View {
        ZStack {
            Circle().fill(NxColors.brand.opacity(0.18)).frame(width: 46, height: 46)
            Circle().strokeBorder(NxColors.brand.opacity(0.4), lineWidth: 1).frame(width: 46, height: 46)
            Circle()
                .fill(NxColors.brand)
                .frame(width: 22, height: 22)
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 3))
        }
    }

    /// Tú: el punto azul «cielo» del anillo de evidencia.
    private var puntoPropio: some View {
        ZStack {
            Circle().fill(NxColors.rgb(NxAnilloMedidas.cielo, alpha: 0.25)).frame(width: 30, height: 30)
            Circle()
                .fill(NxColors.rgb(NxAnilloMedidas.cielo))
                .frame(width: 14, height: 14)
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 3))
        }
    }

    // MARK: Chips

    private var chipEstado: some View {
        Button(action: onDetalle) {
            InicioMapaChip {
                HStack(spacing: 6) {
                    Circle().fill(estadoTono.solid).frame(width: 8, height: 8)
                    Text(estadoTexto)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                }
            }
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        // La cabecera de la tarjeta (título) lleva estado, semáforo y lugar para VoiceOver y abre lo mismo.
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var chipSemaforo: some View {
        if let semaforoTexto {
            Button(action: onDetalle) {
                InicioMapaChip {
                    HStack(spacing: 6) {
                        Circle().fill(semaforoColor ?? NxColors.muted).frame(width: 8, height: 8)
                        Text(semaforoTexto)
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .padding(.vertical, 4)
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var chipLugar: some View {
        if let nombre = nombreDelLugar {
            InicioMapaChip {
                HStack(spacing: 6) {
                    Image(systemName: "mappin.and.ellipse")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                    Text(nombre)
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
            }
            .accessibilityHidden(true)
        }
    }

    private var botonComoLlegar: some View {
        Button {
            abrirIndicaciones()
        } label: {
            InicioMapaChip {
                HStack(spacing: 6) {
                    Image(systemName: "location.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .accessibilityHidden(true)
                    Text(InicioMapaReglas.tituloComoLlegar)
                        .font(NxV2Type.notaFuerte)
                        .lineLimit(1)
                }
                .foregroundStyle(NxColors.brandText)
            }
            .fixedSize()
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(InicioMapaReglas.etiquetaComoLlegar(lugar: nombreDelLugar))
        .accessibilityHint("Abre Mapas con las indicaciones")
        .accessibilityIdentifier("inicio-ahora-como-llegar")
    }

    // MARK: Acciones

    private func abrirIndicaciones() {
        NxHaptics.tick()
        InicioMapaIndicaciones.abrir(punto: destino.punto, nombre: nombreDelLugar)
    }

    private func moverCamara(_ nuevo: InicioMapaReglas.Encuadre) {
        if reducirMovimiento {
            camara = .region(nuevo.region)
        } else {
            withAnimation(.easeInOut(duration: 0.4)) { camara = .region(nuevo.region) }
        }
    }

    /// El punto azul: la última posición que el sistema guardó (sin pedir permiso), al abrir y cada minuto.
    @MainActor
    private func seguirPosicion() async {
        while !Task.isCancelled {
            let nueva = InicioMapaReglas.posicionPropia(DeviceLocation.shared.ultimaConocida())
            if nueva != propia { propia = nueva }
            try? await Task.sleep(nanoseconds: 60_000_000_000)
        }
    }
}

// MARK: - Dirección: el equipo en campo

/// Mini mapa del Inicio de dirección: el equipo en campo (`GET gps/team`), un pin por persona (su foto o iniciales; punto
/// rojo si va atrasada y ámbar si no tiene actividad, solo cuando ese dato ya está a mano), la cámara encuadra a todos
/// con zoom mínimo de calle y arriba a la izquierda «N en campo». Tocarlo abre el mapa grande (`MapaEquipoPantalla`); «Ver
/// a todos» abre la pizarra. Sin ubicaciones no se pinta nada: quien lo usa decide.
struct InicioMapaEquipo: View {
    let personas: [MapaEquipoRules.Persona]
    let atencion: [Int: InicioMapaReglas.Atencion]
    /// «todos» (dirección, RH) o «tu equipo» (supervisión): va en el chip de arriba.
    var alcance: String? = nil
    var miUsuarioId: Int? = nil
    /// «Ver su día», desde el mapa grande.
    let onPersona: (Int) -> Void

    @State private var abierto = false
    /// A quién abrir cuando el mapa grande termine de cerrarse (dos cubiertas a la vez se pisan).
    @State private var personaPendiente: Int?
    @StateObject private var fotos = MapaFotosModelo()
    @State private var camara: MapCameraPosition
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    init(
        personas: [MapaEquipoRules.Persona],
        atencion: [Int: InicioMapaReglas.Atencion],
        alcance: String? = nil,
        miUsuarioId: Int? = nil,
        onPersona: @escaping (Int) -> Void
    ) {
        self.personas = personas
        self.atencion = atencion
        self.alcance = alcance
        self.miUsuarioId = miUsuarioId
        self.onPersona = onPersona
        let encuadre = InicioMapaReglas.encuadreEquipo(personas) ?? InicioMapaReglas.encuadrePorOmision
        _camara = State(initialValue: .region(encuadre.region))
    }

    private func colorDeLeyenda(_ clave: String) -> Color {
        switch clave {
        case "tarde": return NxColors.danger
        case "sin": return NxColors.warning
        default: return NxColors.success
        }
    }

    private var encuadre: InicioMapaReglas.Encuadre? { InicioMapaReglas.encuadreEquipo(personas) }

    var body: some View {
        Button {
            NxHaptics.tick()
            abierto = true
        } label: {
            VStack(spacing: 0) {
            ZStack(alignment: .topLeading) {
                Map(position: $camara, interactionModes: []) {
                    ForEach(personas) { persona in
                        Annotation("", coordinate: CLLocationCoordinate2D(latitude: persona.lat, longitude: persona.lng), anchor: .center) {
                            NxAvatar(
                                nombre: persona.nombre,
                                url: persona.avatarUrl,
                                size: 30,
                                estilo: .persona,
                                borde: Color.white,
                                punto: atencion[persona.id]?.color,
                                imagen: fotos.foto(persona.avatarUrl)
                            )
                        }
                    }
                }
                .mapStyle(.standard)
                .allowsHitTesting(false)
                InicioMapaChip {
                    HStack(spacing: 6) {
                        Circle().fill(personas.isEmpty ? NxColors.muted : NxColors.success).frame(width: 8, height: 8)
                        Text(InicioMapaReglas.chipMapa(personas.count, alcance: alcance))
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                    }
                }
                .padding(10)
                Image(systemName: "arrow.up.left.and.arrow.down.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .frame(width: 30, height: 30)
                    .background { NxVidrioFondo(forma: RoundedRectangle(cornerRadius: 10, style: .continuous)) }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .topTrailing)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity)
            .frame(height: InicioMapaReglas.Medidas.altoMapaEquipo)
            .clipped()
            let leyenda = InicioMapaReglas.leyenda(personas, atencion: atencion)
            if !leyenda.isEmpty {
                HStack(spacing: 14) {
                    ForEach(leyenda, id: \.clave) { item in
                        HStack(spacing: 6) {
                            Circle().fill(colorDeLeyenda(item.clave)).frame(width: 8, height: 8)
                            Text("\(item.cantidad)").font(.system(size: 12, weight: .bold)).foregroundStyle(NxColors.fg)
                            Text(item.texto).font(.system(size: 12, weight: .medium)).foregroundStyle(NxColors.muted)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity)
                .background(NxColors.card)
            }
            }
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .strokeBorder(NxColors.border, lineWidth: 1)
                    .allowsHitTesting(false)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(InicioMapaReglas.etiquetaMapaEquipo(personas.count))
        .accessibilityHint("Abre el mapa grande")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("inicio-director-mapa-equipo")
        .task(id: personas.compactMap(\.avatarUrl)) { await fotos.cargar(personas.compactMap(\.avatarUrl)) }
        .fullScreenCover(isPresented: $abierto, onDismiss: {
            guard let id = personaPendiente else { return }
            personaPendiente = nil
            onPersona(id)
        }) {
            MapaEquipoPantalla(
                personas: personas,
                miUsuarioId: miUsuarioId,
                alcance: alcance,
                atencion: atencion,
                onCerrar: { abierto = false },
                onPersona: { id in
                    personaPendiente = id
                    abierto = false
                }
            )
        }
        .onChange(of: encuadre) { _, nuevo in
            guard let nuevo else { return }
            if reducirMovimiento {
                camara = .region(nuevo.region)
            } else {
                withAnimation(.easeInOut(duration: 0.4)) { camara = .region(nuevo.region) }
            }
        }
    }
}

// MARK: - Dirección: modelo del mini mapa

/// Lo que sabe el mini mapa del equipo: las personas con punto de `GET gps/team`. Cada falla lo deja sin mapa: el 403 (la
/// regla es solo dirección con GPS) y un error sin datos previos no pintan nada; un error con datos previos conserva
/// lo último.
@MainActor
final class InicioMapaEquipoModelo: ObservableObject {
    @Published private(set) var personas: [MapaEquipoRules.Persona] = []
    /// El rol ve el GPS del equipo y ya contestó: el mapa sale aunque nadie esté en campo. Un 403 lo quita.
    @Published private(set) var permitido = false

    func cargar(excluyendo yo: Int?) async {
        do {
            let filas = try await AsistenciasRepository.shared.gpsTeam()
            personas = InicioMapaReglas.equipoEnCampo(filas, excluyendo: yo)
            permitido = true
        } catch {
            if let api = error as? ApiError, case .http(403, _) = api {
                personas = []
                permitido = false
            }
        }
    }
}

/// «Tu equipo en el mapa» para quien no es dirección (maqueta 21-12): supervisión ve a su equipo, Tere a todos. Solo sale si
/// el rol lee `gps/team` (el API decide a quién trae); un 403 lo quita sin ruido. Con nadie en campo sale centrado en Puebla.
struct InicioMapaDelEquipo: View {
    let refreshToken: Int
    let miUsuarioId: Int?
    /// «todos» (RH) o «tu equipo» (supervisión).
    let alcance: String
    /// «Ver a todos»: la pizarra.
    let onAbrir: () -> Void
    let onPersona: (Int) -> Void

    @StateObject private var modelo = InicioMapaEquipoModelo()

    var body: some View {
        VStack(spacing: 0) {
            Color.clear
                .frame(height: 0)
                .accessibilityHidden(true)
                .task(id: refreshToken) { await modelo.cargar(excluyendo: miUsuarioId) }
            if modelo.permitido {
                NxSeccionMaqueta("Tu equipo en el mapa", accion: "Ver a todos", identificador: "inicio-mapa-equipo",
                                 onAccion: onAbrir) {
                    InicioMapaEquipo(personas: modelo.personas, atencion: [:], alcance: alcance, miUsuarioId: miUsuarioId, onPersona: onPersona)
                }
            }
        }
    }
}
