import Foundation

// Geocerca de actividades: quien inicia una actividad (foto de entrada con GPS)
// se mide contra un radio alrededor de ese punto. Si la salida tiene que coincidir
// con el inicio lo decide el API por tipo de actividad (`exigeMismaUbicacion`):
// servicio, proyecto, obra y tarea sí —menos recolección, entrega y compra de
// material—; comercial no.
// Espejo de `apps/api/src/activities/geofence/geocerca.ts` y de lo que devuelve
// `GET activity-evidence/:id/geocerca`.

enum ActivityGeofence {
    /// Radio de la zona alrededor del punto de inicio (`RADIO_ACTIVIDAD_M`): el de la empresa
    /// (`actividades.radio_geocerca_m` en `me/navigation`) o, si no llegó, 500 m y no 100: un sitio grande (un
    /// Walmart) no cabe en 100 m.
    static var radioM: Int { ParametrosEmpresa.actual.radioGeocercaM }

    private static let radioTierraM = 6_371_000.0

    private static func rad(_ grados: Double) -> Double { grados * .pi / 180 }

    /// Distancia sobre la superficie (haversine), en metros enteros, igual que el API.
    static func distanciaM(lat1: Double, lng1: Double, lat2: Double, lng2: Double) -> Int {
        let dLat = rad(lat2 - lat1)
        let dLng = rad(lng2 - lng1)
        let h = pow(sin(dLat / 2), 2) + cos(rad(lat1)) * cos(rad(lat2)) * pow(sin(dLng / 2), 2)
        let metros = 2 * radioTierraM * asin(min(1, sqrt(h)))
        return Int(metros.rounded())
    }

    /// Coordenada usable: finita, en rango y distinta del (0,0) de un teléfono sin permiso.
    static func esPuntoReal(latitude: Double?, longitude: Double?) -> Bool {
        guard let latitude, let longitude, latitude.isFinite, longitude.isFinite else { return false }
        if latitude == 0 && longitude == 0 { return false }
        return abs(latitude) <= 90 && abs(longitude) <= 180
    }

    /// Distancia al punto de inicio, o `nil` si alguno de los dos puntos no es real.
    static func distanciaAlOrigen(
        origenLat: Double?,
        origenLng: Double?,
        latitude: Double?,
        longitude: Double?
    ) -> Int? {
        guard esPuntoReal(latitude: origenLat, longitude: origenLng),
              esPuntoReal(latitude: latitude, longitude: longitude),
              let origenLat, let origenLng, let latitude, let longitude else { return nil }
        return distanciaM(lat1: origenLat, lng1: origenLng, lat2: latitude, lng2: longitude)
    }

    static func fueraDeZona(_ distancia: Int, radioM: Int = ActivityGeofence.radioM) -> Bool {
        distancia > radioM
    }

    /// Mismo texto con el que el API rechaza la foto de salida (`mensajeSalidaFueraDeZona`).
    static func mensajeSalidaFueraDeZona(distancia: Int, radioM: Int = ActivityGeofence.radioM) -> String {
        "La salida se registra donde iniciaste la actividad: estás a \(distancia) m y el máximo es \(radioM) m; regresa al punto de inicio o justifica tu salida de zona para tomar la foto de salida."
    }

    /// Distancia de un punto al inicio de la geocerca, o `nil` si no hay contra qué
    /// medir (Android `ActivityGeofence.distanciaAlInicio`). Como el API, descarta el
    /// (0,0) de un teléfono sin permiso.
    static func distanciaAlInicio(_ state: ActivityGeofenceState?, latitude: Double?, longitude: Double?) -> Int? {
        guard let origen = state?.origen else { return nil }
        return distanciaAlOrigen(
            origenLat: origen.latitude,
            origenLng: origen.longitude,
            latitude: latitude,
            longitude: longitude
        )
    }

    /// Texto del chip de una salida, el mismo que la web (Android `ActivityGeofence.estadoAlerta`).
    static func estadoAlerta(status: String, revision: String?) -> String {
        if revision == "objetada" { return "Objetada" }
        guard status.uppercased() == "JUSTIFICADA" else { return "Sin justificar" }
        switch revision {
        case "aceptada": return "Justificada · aceptada"
        case "pendiente": return "Justificada · por revisar"
        default: return "Justificada"
        }
    }

    /// Ya la justificó y nadie la ha revisado: el jefe puede aceptarla u objetarla.
    static func porRevisar(status: String, revision: String?) -> Bool {
        status.uppercased() == "JUSTIFICADA" && (revision == nil || revision == "pendiente")
    }

    /// Mínimo de letras de la nota al objetar (lo mismo que pide la API).
    static func notaObjecionLista(_ nota: String) -> Bool {
        nota.trimmingCharacters(in: .whitespacesAndNewlines).count >= 5
    }

    /// Hora de la empresa: la jornada y las salidas de zona se leen en Puebla, no en
    /// el huso del teléfono.
    static let zona: TimeZone = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static let horaFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = ActivityGeofence.zona
        f.dateFormat = "HH:mm"
        return f
    }()

    /// «14:05» en America/Mexico_City; «—» si no hay hora (Android `horaDe`).
    static func horaDe(_ iso: String?) -> String {
        guard let fecha = CoreFormat.date(iso) else { return "—" }
        return horaFormatter.string(from: fecha)
    }
}

// MARK: - Decodificación tolerante

/// Los números pueden llegar como número o como texto (`Decimal` de Prisma) y
/// una fila con un campo raro no debe tumbar la pantalla entera.
private extension KeyedDecodingContainer {
    func geofenceDouble(_ key: Key) -> Double? {
        if let value = try? decode(Double.self, forKey: key) { return value }
        if let text = try? decode(String.self, forKey: key) {
            return Double(text.trimmingCharacters(in: .whitespaces))
        }
        return nil
    }

    func geofenceInt(_ key: Key) -> Int? {
        if let value = try? decode(Int.self, forKey: key) { return value }
        if let value = geofenceDouble(key), value.isFinite { return Int(value.rounded()) }
        return nil
    }

    func geofenceString(_ key: Key) -> String? {
        try? decode(String.self, forKey: key)
    }

    func geofenceBool(_ key: Key) -> Bool? {
        try? decode(Bool.self, forKey: key)
    }
}

// MARK: - Modelos

/// Punto donde inició la actividad (foto de entrada).
struct ActivityGeofenceOrigin: Codable, Hashable {
    let latitude: Double?
    let longitude: Double?
    let at: String?

    private enum CodingKeys: String, CodingKey {
        case latitude, longitude, at
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        latitude = c.geofenceDouble(.latitude)
        longitude = c.geofenceDouble(.longitude)
        at = c.geofenceString(.at)
    }
}

/// Lectura GPS del recorrido con su distancia al punto de inicio.
struct ActivityGeofencePoint: Codable, Hashable {
    let latitude: Double?
    let longitude: Double?
    let at: String?
    let distanciaM: Int?

    private enum CodingKeys: String, CodingKey {
        case latitude, longitude, at, distanciaM
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        latitude = c.geofenceDouble(.latitude)
        longitude = c.geofenceDouble(.longitude)
        at = c.geofenceString(.at)
        distanciaM = c.geofenceInt(.distanciaM)
    }

    func isInside(radioM: Int = ActivityGeofence.radioM) -> Bool? {
        distanciaM.map { $0 <= radioM }
    }
}

/// Salida de la zona. `abierta` = sigue fuera; `status` dice si ya la justificó.
struct ActivityGeofenceAlert: Codable, Identifiable, Hashable {
    static let statusAbierta = "ABIERTA"
    static let statusJustificada = "JUSTIFICADA"

    let id: Int
    let detectedAt: String?
    let returnedAt: String?
    let distanciaM: Int
    let maxDistanciaM: Int
    let radioM: Int
    /// ABIERTA | JUSTIFICADA
    let status: String
    let abierta: Bool
    let justificacion: String?
    let fotoUrl: String?
    let justificadaAt: String?
    /// Revisión del jefe: `pendiente` | `aceptada` | `objetada`; `nil` si aún no justifica (o es de antes).
    let revision: String?
    let notaRevision: String?
    let latitude: Double?
    let longitude: Double?

    private enum CodingKeys: String, CodingKey {
        case id, detectedAt, returnedAt, distanciaM, maxDistanciaM, radioM, status, abierta
        case justificacion, fotoUrl, justificadaAt, revision, notaRevision, latitude, longitude
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.geofenceInt(.id) ?? 0
        detectedAt = c.geofenceString(.detectedAt)
        let regreso = c.geofenceString(.returnedAt)
        returnedAt = regreso
        let distancia = c.geofenceInt(.distanciaM) ?? 0
        distanciaM = distancia
        maxDistanciaM = max(c.geofenceInt(.maxDistanciaM) ?? distancia, distancia)
        radioM = c.geofenceInt(.radioM) ?? ActivityGeofence.radioM
        status = c.geofenceString(.status) ?? ActivityGeofenceAlert.statusAbierta
        abierta = c.geofenceBool(.abierta) ?? (regreso == nil)
        justificacion = c.geofenceString(.justificacion)
        fotoUrl = c.geofenceString(.fotoUrl)
        justificadaAt = c.geofenceString(.justificadaAt)
        revision = c.geofenceString(.revision)
        notaRevision = c.geofenceString(.notaRevision)
        latitude = c.geofenceDouble(.latitude)
        longitude = c.geofenceDouble(.longitude)
    }

    var isJustified: Bool { status.uppercased() == ActivityGeofenceAlert.statusJustificada }
    var hasJustificationText: Bool {
        !(justificacion ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
    var estadoTexto: String { ActivityGeofence.estadoAlerta(status: status, revision: revision) }
    var porRevisar: Bool { ActivityGeofence.porRevisar(status: status, revision: revision) }
    /// Por qué se la regresaron; sin esto, quien salió no lo sabía.
    var textoObjecion: String? {
        guard revision == "objetada", let nota = notaRevision, !nota.isEmpty else { return nil }
        return "Objetada: «\(nota)». Hay que volver a justificar o regresar al punto."
    }
    var hasPhoto: Bool { !(fotoUrl ?? "").isEmpty }
}

/// `GET activity-evidence/:activityId/geocerca`.
struct ActivityGeofenceState: Codable, Hashable {
    let activityId: Int?
    /// Lo decide el tipo de actividad (servicio, proyecto, obra y tarea sí, salvo
    /// recolección, entrega y compra de material; comercial no). Si falta en el JSON,
    /// el cliente no pre-bloquea la salida.
    let exigeMismaUbicacion: Bool
    let radioM: Int
    let origen: ActivityGeofenceOrigin?
    /// Hay foto de entrada y todavía no hay de salida.
    let seguimientoActivo: Bool
    /// `nil` sin lecturas desde el inicio.
    let dentro: Bool?
    let ultimo: ActivityGeofencePoint?
    /// Del más reciente al más viejo.
    let puntos: [ActivityGeofencePoint]
    let alertas: [ActivityGeofenceAlert]

    private enum CodingKeys: String, CodingKey {
        case activityId, exigeMismaUbicacion, radioM, origen, seguimientoActivo, dentro, ultimo, puntos, alertas
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        activityId = c.geofenceInt(.activityId)
        exigeMismaUbicacion = c.geofenceBool(.exigeMismaUbicacion) ?? false
        radioM = c.geofenceInt(.radioM) ?? ActivityGeofence.radioM
        origen = try? c.decode(ActivityGeofenceOrigin.self, forKey: .origen)
        seguimientoActivo = c.geofenceBool(.seguimientoActivo) ?? false
        dentro = c.geofenceBool(.dentro)
        ultimo = try? c.decode(ActivityGeofencePoint.self, forKey: .ultimo)
        puntos = (try? c.decode([ActivityGeofencePoint].self, forKey: .puntos)) ?? []
        alertas = (try? c.decode([ActivityGeofenceAlert].self, forKey: .alertas)) ?? []
    }

    var pendingAlerts: [ActivityGeofenceAlert] { alertas.filter { !$0.isJustified } }

    /// Salida que sigue abierta y sin justificar: pinta de rojo la tarjeta (Android `abierta`).
    var alertaAbiertaSinJustificar: ActivityGeofenceAlert? {
        alertas.first { $0.abierta && !$0.isJustified }
    }
}

/// Cuerpo de `POST .../geocerca/alertas/:alertId/justificacion`.
struct ActivityGeofenceJustificationPayload: Encodable {
    let motivo: String
    /// Data URL (`data:image/jpeg;base64,…`) o base64 plano; el API acepta ambos.
    let fotoBase64: String?
}

// MARK: - Repositorio

final class ActivityGeofenceRepository {
    static let shared = ActivityGeofenceRepository()
    private let api = ApiClient.shared
    private init() {}

    /// Punto de inicio, recorrido y salidas de zona de quien ejecuta.
    func estado(activityId: Int) async throws -> ActivityGeofenceState {
        let data = try await api.get("activity-evidence/\(activityId)/geocerca")
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        do {
            return try JSONDecoder().decode(ActivityGeofenceState.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Justifica una salida de zona. Devuelve la alerta actualizada o `nil` si
    /// quedó en la cola sin conexión.
    func justificar(activityId: Int, alertId: Int, motivo: String, fotoBase64: String?) async throws -> ActivityGeofenceAlert? {
        let data = try await api.postJSON(
            "activity-evidence/\(activityId)/geocerca/alertas/\(alertId)/justificacion",
            body: ActivityGeofenceJustificationPayload(motivo: motivo, fotoBase64: fotoBase64)
        )
        if CoreRepository.isQueuedOffline(data) { return nil }
        do {
            return try JSONDecoder().decode(ActivityGeofenceAlert.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// El jefe directo (o dirección) acepta u objeta la justificación. `notaObjecion` `nil` = aceptar.
    func revisar(activityId: Int, alertId: Int, notaObjecion: String?) async throws {
        struct Body: Encodable {
            let decision: String
            let nota: String?
        }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON(
            "activity-evidence/\(activityId)/geocerca/alertas/\(alertId)/revision",
            body: Body(
                decision: notaObjecion == nil ? "aceptar" : "objetar",
                nota: notaObjecion?.trimmingCharacters(in: .whitespacesAndNewlines)
            ),
            soloEnLinea: true
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
