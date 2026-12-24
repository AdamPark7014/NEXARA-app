import Foundation

/// Traslados con ruta (Adam, 16-12-2026): cuánto se tarda en camión, cuánto se camina, cuánto cuesta y si se
/// desvía. La API calcula todo (`me/activities/:id/trayectos/ruta` y `/punto`); aquí solo se dice con palabras y
/// se decodifica la línea del mapa. Espejo de `TrayectoRutaRules.kt` de Android, con los mismos textos.
enum TrayectoRutaRules {
    static let transporte = Modo.transporte.rawValue

    enum Modo: String, CaseIterable, Hashable {
        case transporte = "TRANSPORTE"
        case auto = "AUTO"

        var etiqueta: String { self == .transporte ? "Transporte" : "Auto" }
    }

    /// Cada cuánto se manda la ubicación durante el trayecto (la API ignora lo repetido en 30 s).
    static let cadaNanosegundos: UInt64 = 90_000_000_000

    struct Punto: Equatable {
        let lat: Double
        let lng: Double
    }

    /// Decodifica la polilínea de Google (precisión 5), igual que la API. Rota o vacía: lista vacía.
    static func decodificar(_ texto: String?) -> [Punto] {
        let bytes = Array((texto ?? "").utf8).map { Int($0) - 63 }
        var i = 0
        func siguiente() -> Int? {
            var resultado = 0
            var corrimiento = 0
            while true {
                guard i < bytes.count, bytes[i] >= 0 else { return nil }
                let b = bytes[i]
                i += 1
                resultado |= (b & 0x1f) << corrimiento
                corrimiento += 5
                if b < 0x20 { break }
                if corrimiento > 30 { return nil }
            }
            return resultado & 1 != 0 ? ~(resultado >> 1) : resultado >> 1
        }
        var puntos: [Punto] = []
        var lat = 0
        var lng = 0
        while i < bytes.count {
            guard let dLat = siguiente(), let dLng = siguiente() else { return [] }
            lat += dLat
            lng += dLng
            puntos.append(Punto(lat: Double(lat) / 1e5, lng: Double(lng) / 1e5))
        }
        return puntos
    }

    private static func minutos(_ valor: Double?) -> String { ActivityDetailFormat.minutes(valor) }

    /// «4.2 km» o «800 m».
    private static func distancia(metros: Double?) -> String? {
        guard let metros, metros > 0 else { return nil }
        if metros < 1000 { return "\(Int(metros.rounded())) m" }
        return String(format: "%.1f km", locale: Locale(identifier: "en_US_POSIX"), metros / 1000)
    }

    /// «35 min · 4.2 km · caminas 12 min».
    static func resumen(_ ruta: RutaTrayecto) -> String {
        var partes: [String] = []
        if let total = ruta.minutos, total > 0 { partes.append(minutos(total)) }
        if let lejos = distancia(metros: ruta.km.map { $0 * 1000 }) { partes.append(lejos) }
        if ruta.modo == transporte, let caminata = ruta.caminataMin, caminata >= 1 {
            partes.append("caminas \(minutos(caminata))")
        }
        return partes.joined(separator: " · ")
    }

    /// «Pasaje $17 · 2 camiones · tarifa de la empresa»; nil en auto o sin monto.
    static func pasaje(_ ruta: RutaTrayecto) -> String? {
        guard ruta.modo == transporte, let pasaje = ruta.pasaje, let monto = pasaje.monto, monto > 0 else { return nil }
        var partes = ["Pasaje \(OperativoRules.pesos(monto))"]
        if let camiones = pasaje.abordajes, camiones > 0 {
            partes.append(camiones == 1 ? "1 camión" : "\(camiones) camiones")
        }
        switch pasaje.fuente ?? "" {
        case "google": partes.append("tarifa de Google")
        case "tarifa": partes.append("tarifa de la empresa")
        default: partes.append("aproximado")
        }
        return partes.joined(separator: " · ")
    }

    /// El pasaje del tramo abierto: al llegar se manda solo a viáticos.
    static func pasajeEnCamino(_ tramo: ActivityTrayecto) -> String? {
        guard tramo.modo == transporte, let monto = tramo.pasaje, monto > 0 else { return nil }
        return "Pasaje \(OperativoRules.pesos(monto)): se manda a tus viáticos al llegar"
    }

    /// Hay algo que enseñar en camino: pasos o línea.
    static func tieneRuta(_ tramo: ActivityTrayecto) -> Bool {
        !(tramo.pasos ?? []).isEmpty || limpio(tramo.polilinea) != nil
    }

    /// La ruta no vino de Google: no hay pasos de camión ni línea.
    static func avisoAproximada(_ ruta: RutaTrayecto) -> String? {
        guard ruta.aproximada == true else { return nil }
        return "Ruta aproximada: sin pasos de camión por ahora. El tiempo es de calles o en línea recta."
    }

    /// El ícono del paso: caminar, camión o auto.
    static func icono(_ paso: PasoRuta) -> String {
        switch paso.tipo ?? "" {
        case "CAMINAR": return "figure.walk"
        case "CAMION": return "bus"
        default: return "car"
        }
    }

    /// El texto del paso como lo arma la API; si faltara, uno mínimo.
    static func textoPaso(_ paso: PasoRuta) -> String {
        if let texto = limpio(paso.texto) { return texto }
        switch paso.tipo ?? "" {
        case "CAMINAR":
            return "Camina \(minutos(paso.minutos))"
        case "CAMION":
            var partes = ["Toma \(paso.linea ?? "el camión")"]
            if let sube = paso.sube { partes.append("en \(sube)") }
            if let baja = paso.baja { partes.append("y baja en \(baja)") }
            return partes.joined(separator: " ")
        default:
            return "Maneja \(minutos(paso.minutos))"
        }
    }

    /// «Te saliste de la ruta: vas a 420 m de ella.»; nil mientras va en la ruta.
    static func avisoDesvio(_ desvio: DesvioRuta?) -> String? {
        guard let desvio, desvio.fuera == true else { return nil }
        guard let lejos = distancia(metros: desvio.metros) else { return "Te saliste de la ruta." }
        return "Te saliste de la ruta: vas a \(lejos) de ella."
    }

    /// Lo que se agrega al resumen de un tramo cerrado: el pasaje, si se fue a viáticos, y si se desvió.
    static func extrasDeTramo(_ tramo: ActivityTrayecto) -> [String] {
        var extras: [String] = []
        if tramo.modo == transporte, let monto = tramo.pasaje, monto > 0 {
            let base = "Pasaje \(OperativoRules.pesos(monto))"
            extras.append(tramo.viaticoId == nil ? base : base + " · ya está en tus viáticos por comprobar")
        }
        if tramo.desviado == true {
            let lejos = tramo.desvioMaxM.flatMap { $0 > 0 ? " (hasta \(Int($0.rounded())) m)" : nil } ?? ""
            extras.append("Se salió de la ruta" + lejos)
        }
        return extras
    }

    private static func limpio(_ texto: String?) -> String? {
        let recortado = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return recortado.isEmpty ? nil : recortado
    }
}
