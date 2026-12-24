import Foundation

/// Un tramo del trayecto (`GET me/activities/:id/trayectos`): ida al sitio o regreso a la
/// oficina, medido aparte del reloj de la actividad. Espejo de `TrayectoDto` de Android y de
/// `trayectoDto` en apps/api/src/activities/trayectos/trayectos.ts.
struct ActivityTrayecto: Decodable, Hashable, Identifiable {
    let id: Int
    let activityId: Int?
    let userId: Int?
    /// IDA | REGRESO
    let tipo: String?
    /// AUTO | TRANSPORTE
    let modo: String?
    let startedAt: String?
    /// nil = sigue en camino.
    let endedAt: String?
    /// LLEGADA | INICIO | SALIDA | NUEVO
    let finMotivo: String?
    let minutos: Double?
    let estimadoMin: Double?
    /// google | osrm | aproximado
    let estimadoFuente: String?
    /// en_tiempo | excedido (ruta + 25 %); nil mientras va en camino o sin estimado.
    let estado: String?
    /// La ruta que se enseñó al salir (16-12-2026). Tramos anteriores: sin pasos ni línea.
    var km: Double? = nil
    var pasos: [PasoRuta]? = nil
    var polilinea: String? = nil
    /// Pasaje del tramo en transporte y de dónde salió (google | tarifa | aproximado).
    var pasaje: Double? = nil
    var pasajeFuente: String? = nil
    var pasajeAbordajes: Int? = nil
    /// Se le avisó al menos una vez que se salió de la ruta, y lo más lejos que estuvo.
    var desviado: Bool? = nil
    var desvioMaxM: Double? = nil
    /// La solicitud de viáticos que nació de su pasaje.
    var viaticoId: Int? = nil
}

/// Un paso de la ruta: «Toma L2 hacia CAPU en Paseo Bravo y baja en CAPU (9 paradas, 15 min)».
struct PasoRuta: Decodable, Hashable {
    /// CAMINAR | CAMION | AUTO
    var tipo: String? = nil
    var minutos: Double? = nil
    var metros: Double? = nil
    var texto: String? = nil
    var linea: String? = nil
    var sube: String? = nil
    var baja: String? = nil
    var paradas: Int? = nil
}

struct PasajeRuta: Decodable, Hashable {
    var monto: Double? = nil
    /// google | tarifa | aproximado
    var fuente: String? = nil
    var abordajes: Int? = nil
}

struct DestinoRuta: Decodable, Hashable {
    var lat: Double? = nil
    var lng: Double? = nil
    var nombre: String? = nil
}

/// `GET me/activities/:id/trayectos/ruta`: la ruta antes de salir. No guarda nada.
struct RutaTrayecto: Decodable, Hashable {
    var tipo: String? = nil
    var modo: String? = nil
    var minutos: Double? = nil
    var km: Double? = nil
    /// google | osrm | aproximado
    var fuente: String? = nil
    /// Sin ruta de Google: tiempo de calles o línea recta, sin pasos ni línea que dibujar.
    var aproximada: Bool? = nil
    var pasos: [PasoRuta]? = nil
    var polilinea: String? = nil
    var pasaje: PasajeRuta? = nil
    var caminataMin: Double? = nil
    var destino: DestinoRuta? = nil
}

/// A cuántos metros va de la ruta y si ya se salió.
struct DesvioRuta: Decodable, Hashable {
    var trayectoId: Int? = nil
    var activityId: Int? = nil
    var metros: Double? = nil
    var fuera: Bool? = nil
    var avisado: Bool? = nil
}

struct PuntoTrayectoRespuesta: Decodable {
    let desvio: DesvioRuta?
}

/// `POST me/activities/:id/trayectos/punto`: dónde va, mientras el tramo sigue abierto.
struct PuntoTrayectoPayload: Encodable {
    let lat: Double
    let lng: Double
}

/// `POST me/activities/:id/trayectos`: «Iniciar trayecto» (IDA) o «Regreso a la oficina»
/// (REGRESO), con el punto de salida si se tiene. Los nil no viajan.
struct IniciarTrayectoPayload: Encodable {
    let tipo: String
    let lat: Double?
    let lng: Double?
    /// AUTO | TRANSPORTE: con cuál se calcula la ruta y si lleva pasaje.
    let modo: String?
}

/// `POST me/activities/:id/trayectos/terminar`: «Llegué».
struct TerminarTrayectoPayload: Encodable {
    let lat: Double?
    let lng: Double?
}
