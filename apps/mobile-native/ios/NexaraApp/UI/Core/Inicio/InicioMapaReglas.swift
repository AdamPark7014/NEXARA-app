import CoreGraphics
import Foundation

/// Reglas del mapa de Inicio (A1 «Obra», que Adam eligió el 20-12-2026: «me gusta mucho por el tema de la
/// geolocalización del mapa embebido»), sin pantalla y sin MapKit: se prueban en `InicioMapaReglasTests`.
///
/// Dos mapas, un mismo contrato con Android (`InicioMapaReglas.kt`):
///  · «Ahora» del técnico: el lugar de la actividad (su `destino {direccion, lat, lng}` del DETALLE
///    `GET activities/:id`; `GET me/activities` no trae coordenadas) y, si la app ya tiene permiso de ubicación, la
///    posición propia. Sin coordenadas válidas no hay mapa y la tarjeta queda como siempre.
///  · Dirección: el equipo en campo (`GET gps/team`, solo dirección; el API contesta 403 a los demás).
///
/// La regla de negocio vive en el API; aquí solo se decide qué punto es válido y cómo se encuadra el mapa.
enum InicioMapaReglas {

    // MARK: Medidas

    enum Medidas {
        /// Alto del mapa «A dónde vas» del técnico.
        static let altoMapa: CGFloat = 170
        /// Alto del mini mapa del equipo en el Inicio de dirección.
        static let altoMapaEquipo: CGFloat = 178
        /// Con solo el lugar (sin posición propia) el mapa abarca ~700 m.
        static let metrosSoloLugar: Double = 700
        /// Con el equipo el mapa nunca abarca menos que esto (zoom mínimo de calle).
        static let metrosMinimosEquipo: Double = 900
        /// Una posición propia más vieja que esto ya no dice dónde está la persona.
        static let edadMaximaPosicionMs = 15 * 60 * 1000
    }

    // MARK: Puntos

    struct Punto: Equatable {
        let lat: Double
        let lng: Double
    }

    /// El lugar de una actividad: dónde es y, si el API la trae, su dirección.
    struct Destino: Equatable {
        let punto: Punto
        let direccion: String?
    }

    /// Cuadro que enseña el mapa: el centro y cuánto abarca, en grados.
    struct Encuadre: Equatable {
        let centroLat: Double
        let centroLng: Double
        let deltaLat: Double
        let deltaLng: Double
    }

    /// Punto válido = lat y lng finitos, |lat| ≤ 90, |lng| ≤ 180 y no el (0, 0) (el «no hay dato» de un GPS vacío).
    static func punto(lat: Double?, lng: Double?) -> Punto? {
        guard let lat, let lng, lat.isFinite, lng.isFinite else { return nil }
        guard abs(lat) <= 90, abs(lng) <= 180, !(lat == 0 && lng == 0) else { return nil }
        return Punto(lat: lat, lng: lng)
    }

    /// `destino` del detalle de la actividad (`GET activities/:id`): `{direccion, lat, lng}`. Tolera números como texto.
    /// nil sin `destino` o sin coordenadas válidas: la tarjeta queda sin mapa.
    static func destino(desde detalle: [String: Any]) -> Destino? {
        guard let crudo = detalle["destino"] as? [String: Any] else { return nil }
        guard let valido = Self.punto(lat: StockParse.dbl(crudo["lat"]), lng: StockParse.dbl(crudo["lng"])) else { return nil }
        let direccion = StockParse.str(crudo["direccion"]).trimmingCharacters(in: .whitespacesAndNewlines)
        return Destino(punto: valido, direccion: direccion.isEmpty ? nil : direccion)
    }

    /// La posición propia que se puede enseñar: con coordenadas válidas, que no la haya producido software (simulada) y no
    /// más vieja que `edadMaximaPosicionMs`. Una medición sin antigüedad conocida se acepta.
    static func posicionPropia(_ coords: DeviceCoords?, edadMaximaMs: Int = Medidas.edadMaximaPosicionMs) -> Punto? {
        guard let coords, !coords.mock else { return nil }
        if let edad = coords.fixAgeMs, edad > edadMaximaMs { return nil }
        return Self.punto(lat: coords.latitude, lng: coords.longitude)
    }

    // MARK: Encuadre

    private static let metrosPorGrado = 111_320.0

    /// El cuadro que contiene todos los `puntos` con `margen` alrededor y que nunca abarca menos de `minimoMetros`.
    /// nil sin puntos. Los grados de longitud se corrigen por la latitud; el tope evita regiones que MapKit rechaza.
    static func encuadre(_ puntos: [Punto], minimoMetros: Double, margen: Double = 1.8) -> Encuadre? {
        guard let minLat = puntos.map({ $0.lat }).min(), let maxLat = puntos.map({ $0.lat }).max(),
              let minLng = puntos.map({ $0.lng }).min(), let maxLng = puntos.map({ $0.lng }).max() else { return nil }
        let centroLat = (minLat + maxLat) / 2
        let centroLng = (minLng + maxLng) / 2
        let pisoLat = minimoMetros / metrosPorGrado
        let coseno = max(0.05, cos(centroLat * Double.pi / 180))
        let pisoLng = minimoMetros / (metrosPorGrado * coseno)
        let deltaLat = min(max((maxLat - minLat) * margen, pisoLat), 120)
        let deltaLng = min(max((maxLng - minLng) * margen, pisoLng), 300)
        return Encuadre(centroLat: centroLat, centroLng: centroLng, deltaLat: deltaLat, deltaLng: deltaLng)
    }

    /// Distancia en metros entre dos puntos (haversine).
    static func distanciaM(_ a: Punto, _ b: Punto) -> Double {
        let radioTierra = 6_371_000.0
        let f1 = a.lat * Double.pi / 180
        let f2 = b.lat * Double.pi / 180
        let df = (b.lat - a.lat) * Double.pi / 180
        let dl = (b.lng - a.lng) * Double.pi / 180
        let h = sin(df / 2) * sin(df / 2) + cos(f1) * cos(f2) * sin(dl / 2) * sin(dl / 2)
        return 2 * radioTierra * asin(min(1, sqrt(h)))
    }

    /// Ya está en el sitio: a menos de 80 m del lugar. Entonces el mapa muestra solo el lugar a zoom de calle (con dos pines
    /// casi encimados no se distingue nada).
    static func enElSitio(lugar: Punto, propia: Punto?, radioM: Double = 80) -> Bool {
        guard let propia else { return false }
        return distanciaM(lugar, propia) < radioM
    }

    /// «Ahora»: el lugar y, si hay, la posición propia, con margen; solo el lugar, ~700 m.
    static func encuadreAhora(lugar: Punto, propia: Punto?) -> Encuadre {
        let propia = enElSitio(lugar: lugar, propia: propia) ? nil : propia
        let puntos = [lugar] + (propia.map { [$0] } ?? [])
        // `puntos` nunca está vacío: siempre trae el lugar.
        return encuadre(puntos, minimoMetros: Medidas.metrosSoloLugar)
            ?? Encuadre(centroLat: lugar.lat, centroLng: lugar.lng, deltaLat: 0.01, deltaLng: 0.01)
    }

    /// Dirección: todo el equipo en campo, con margen y zoom mínimo de calle. nil sin nadie.
    static func encuadreEquipo(_ personas: [MapaEquipoRules.Persona]) -> Encuadre? {
        encuadre(personas.map { Punto(lat: $0.lat, lng: $0.lng) }, minimoMetros: Medidas.metrosMinimosEquipo, margen: 1.5)
    }

    // MARK: Equipo en campo (dirección)

    /// Lo que pide atención en un pin: solo se pinta rojo o ámbar si el dato de atraso ya está a mano.
    enum Atencion: Equatable {
        case normal
        case atrasada
        case sinActividad
    }

    /// Las personas del equipo con punto válido (una vez cada una), sin quien consulta.
    static func equipoEnCampo(_ filas: [GpsTeamLocation], excluyendo yo: Int?) -> [MapaEquipoRules.Persona] {
        MapaEquipoRules.personas(filas).filter { $0.id != yo }
    }

    /// Qué pin lleva punto de color: la excepción que el Inicio de dirección YA calculó (`equipoPorExcepcion`): atrasada
    /// → rojo, sin actividad → ámbar. «Sin entrada» y los demás, sin punto. No se recalcula nada aquí.
    static func atencion(_ excepciones: [InicioV2Rules.Excepcion]) -> [Int: Atencion] {
        var salida: [Int: Atencion] = [:]
        for excepcion in excepciones {
            switch excepcion.motivo {
            case .atrasada: salida[excepcion.persona.id] = .atrasada
            case .sinActividad: salida[excepcion.persona.id] = .sinActividad
            case .sinEntrada: break
            }
        }
        return salida
    }

    /// Varias personas en el mismo lugar: un solo pin con cuántas son.
    struct Grupo: Identifiable {
        let personas: [MapaEquipoRules.Persona]
        var id: Int { personas[0].id }
    }

    /// Junta a quienes quedarían encimados en el mapa chico: nueve personas en la oficina se veían como una sola cara. Cerca
    /// es ~60 m o el 12 % de lo que abarca el mapa, lo que sea mayor. Igual que Android.
    static func grupos(_ personas: [MapaEquipoRules.Persona]) -> [Grupo] {
        let lats = personas.map { $0.lat }
        let lngs = personas.map { $0.lng }
        guard let minLat = lats.min(), let maxLat = lats.max(), let minLng = lngs.min(), let maxLng = lngs.max() else { return [] }
        let cerca = max(0.0006, max(maxLat - minLat, maxLng - minLng) * 0.12)
        var salida: [[MapaEquipoRules.Persona]] = []
        for p in personas {
            if let i = salida.firstIndex(where: { abs($0[0].lat - p.lat) <= cerca && abs($0[0].lng - p.lng) <= cerca }) {
                salida[i].append(p)
            } else {
                salida.append([p])
            }
        }
        return salida.map { Grupo(personas: $0) }
    }

    /// Lo más urgente del grupo manda en su pin.
    static func atencionDe(_ grupo: Grupo, atencion: [Int: Atencion]) -> Atencion? {
        let todas = grupo.personas.compactMap { atencion[$0.id] }
        if todas.contains(.atrasada) { return .atrasada }
        return todas.contains(.sinActividad) ? .sinActividad : nil
    }

    // MARK: Textos

    static let tituloComoLlegar = "Cómo llegar"

    /// «3 en jornada»: el servidor manda a quien tiene la jornada abierta, también a los de oficina.
    static func enCampoTexto(_ cantidad: Int) -> String { "\(cantidad) en jornada" }

    /// Sin nadie en campo (domingo, de noche) el mapa igual sale, centrado en Puebla (maqueta 21-12: el mapa siempre va).
    static let encuadrePorOmision = Encuadre(centroLat: 19.0414, centroLng: -98.2063, deltaLat: 0.09, deltaLng: 0.09)

    /// El chip del mapa: «13 en campo · todos», «8 en campo · tu equipo» o «Nadie en campo ahora».
    static func chipMapa(_ cantidad: Int, alcance: String?) -> String {
        guard cantidad > 0 else { return "Nadie en jornada ahora" }
        guard let alcance, !alcance.isEmpty else { return enCampoTexto(cantidad) }
        return "\(enCampoTexto(cantidad)) · \(alcance)"
    }

    /// La leyenda de abajo del mapa: cuántos van bien, atrasados y sin actividad (solo lo que hay).
    static func leyenda(_ personas: [MapaEquipoRules.Persona], atencion: [Int: Atencion]) -> [(clave: String, cantidad: Int, texto: String)] {
        var bien = 0, tarde = 0, sin = 0
        for p in personas {
            switch atencion[p.id] {
            case .atrasada: tarde += 1
            case .sinActividad: sin += 1
            case .normal, .none: bien += 1
            }
        }
        var salida: [(clave: String, cantidad: Int, texto: String)] = []
        if bien > 0 { salida.append(("bien", bien, "sin actividades atrasadas")) }
        if tarde > 0 { salida.append(("tarde", tarde, "con actividad atrasada")) }
        if sin > 0 { salida.append(("sin", sin, "sin actividad")) }
        return salida
    }

    /// VoiceOver del mini mapa de dirección.
    static func etiquetaMapaEquipo(_ cantidad: Int) -> String {
        "Mapa del equipo: \(enCampoTexto(cantidad))"
    }

    /// VoiceOver de «Cómo llegar»: con el nombre del lugar si lo hay.
    static func etiquetaComoLlegar(lugar: String?) -> String {
        let nombre = (lugar ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return nombre.isEmpty ? tituloComoLlegar : "Cómo llegar a \(nombre)"
    }
}
