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

// MARK: - «A dónde vas»: el mapa del técnico

/// El lugar de la actividad de ahora y tu punto. Abajo, el nombre del lugar y «Cómo llegar»; tocar el mapa también abre las
/// indicaciones. Hasta el 24-12-2026 era una franja dentro de la tarjeta «Ahora» y empujaba sus botones fuera de la vista.
struct InicioMapaAhora: View {
    let destino: InicioMapaReglas.Destino
    /// El cliente o proyecto de la actividad («Clínica Santa Elena»); si falta, la dirección del destino.
    let lugar: String?

    @State private var propia: InicioMapaReglas.Punto?
    @State private var camara: MapCameraPosition
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    init(
        destino: InicioMapaReglas.Destino,
        lugar: String?
    ) {
        self.destino = destino
        self.lugar = lugar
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
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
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
    /// Falso = no se sabe cómo van: sale sin leyenda en vez de decir que nadie va atrasado.
    let seSabe: Bool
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
        atencion: [Int: InicioMapaReglas.Atencion]?,
        alcance: String? = nil,
        miUsuarioId: Int? = nil,
        onPersona: @escaping (Int) -> Void
    ) {
        self.personas = personas
        self.atencion = atencion ?? [:]
        seSabe = atencion != nil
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

    /// Una persona sola es su retrato; varias en el mismo lugar, un círculo de marca con cuántas son.
    @ViewBuilder
    private func pin(_ grupo: InicioMapaReglas.Grupo) -> some View {
        let color = InicioMapaReglas.atencionDe(grupo, atencion: atencion)?.color
        if grupo.personas.count == 1 {
            let persona = grupo.personas[0]
            NxAvatar(
                nombre: persona.nombre,
                url: persona.avatarUrl,
                size: 30,
                estilo: .persona,
                borde: Color.white,
                punto: color,
                imagen: fotos.foto(persona.avatarUrl)
            )
        } else {
            Text("\(grupo.personas.count)")
                .font(NxFont.fijo(size: 14, weight: .bold))
                .foregroundStyle(Color.white)
                .frame(width: 34, height: 34)
                .background(NxColors.brand, in: Circle())
                .overlay(Circle().strokeBorder(Color.white, lineWidth: 2))
                .overlay(alignment: .bottomTrailing) {
                    if let color {
                        Circle().fill(color).frame(width: 10, height: 10)
                            .overlay(Circle().strokeBorder(Color.white, lineWidth: 1.5))
                    }
                }
        }
    }

    var body: some View {
        Button {
            NxHaptics.tick()
            abierto = true
        } label: {
            VStack(spacing: 0) {
            if personas.isEmpty {
                // Sin nadie, una línea: un mapa vacío ocupaba media pantalla para no decir nada.
                NxFilaMaqueta(.dibujo("operativo"), titulo: InicioMapaReglas.chipMapa(0, alcance: alcance), subtitulo: "Aparecen aquí al registrar su entrada") {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                }
                .background(NxColors.card)
            } else {
            ZStack(alignment: .topLeading) {
                Map(position: $camara, interactionModes: []) {
                    ForEach(InicioMapaReglas.grupos(personas)) { grupo in
                        Annotation("", coordinate: CLLocationCoordinate2D(latitude: grupo.personas[0].lat, longitude: grupo.personas[0].lng), anchor: .center) {
                            pin(grupo)
                        }
                    }
                }
                .mapStyle(.standard)
                // El chip de arriba tapaba a quien andaba más al norte: el equipo se encuadra en lo que queda libre.
                .safeAreaPadding(EdgeInsets(top: 40, leading: 8, bottom: 6, trailing: 8))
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
            let leyenda = seSabe ? InicioMapaReglas.leyenda(personas, atencion: atencion) : []
            if !leyenda.isEmpty {
                let renglones = ForEach(leyenda, id: \.clave) { item in
                    HStack(spacing: 6) {
                        Circle().fill(colorDeLeyenda(item.clave)).frame(width: 8, height: 8)
                        Text("\(item.cantidad)").font(NxFont.fijo(size: 12, weight: .bold)).foregroundStyle(NxColors.fg)
                        Text(item.texto).font(NxFont.fijo(size: 12, weight: .medium)).foregroundStyle(NxColors.muted).lineLimit(1)
                    }
                }
                // Las tres juntas no caben en un teléfono: bajan una por renglón en vez de cortarse.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 14) { renglones }
                    VStack(alignment: .leading, spacing: 4) { renglones }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity)
                .background(NxColors.card)
            }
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
            .nxConFichaDePersona(enHoja: true)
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
    /// Quién va atrasado o sin actividad, de la pizarra; `nil` = no se pudo leer.
    @Published private(set) var atencion: [Int: InicioMapaReglas.Atencion]?

    /// Para quien no es dirección: su Inicio no trae la pizarra y el mapa decía que todos iban bien.
    func cargarAtencion() async {
        guard permitido, let equipo = try? await CoreRepository.shared.teamBoard().users, !equipo.isEmpty else { return }
        atencion = InicioMapaReglas.atencion(InicioV2Rules.equipoPorExcepcion(equipo).excepciones)
    }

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
    /// «Ver actividades»: la pizarra.
    let onAbrir: () -> Void
    let onPersona: (Int) -> Void

    @StateObject private var modelo = InicioMapaEquipoModelo()

    var body: some View {
        VStack(spacing: 0) {
            Color.clear
                .frame(height: 0)
                .accessibilityHidden(true)
                .task(id: refreshToken) {
                    await modelo.cargar(excluyendo: miUsuarioId)
                    await modelo.cargarAtencion()
                }
            if modelo.permitido {
                NxSeccionMaqueta("Tu equipo en el mapa", accion: "Ver actividades", identificador: "inicio-mapa-equipo",
                                 onAccion: onAbrir) {
                    InicioMapaEquipo(personas: modelo.personas, atencion: modelo.atencion, alcance: alcance, miUsuarioId: miUsuarioId, onPersona: onPersona)
                }
            }
        }
        // Sin mapa la vista mide cero, pero su separación con la siguiente se quedaba como un hueco.
        .padding(.bottom, modelo.permitido ? 0 : -NxSpacing.sectionGap)
    }
}
