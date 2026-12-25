import Foundation

/// Las reglas de la cola sin conexión, sin red ni disco (gemelo de `ReglasDeCola.kt`).
///
/// Lo que alguien hizo sin señal no se borra solo: antes, un rechazo del servidor o el octavo intento fallido lo sacaban de la
/// cola con todo y fotos, y nadie se enteraba.
enum ReglasDeCola {
    /// Cada cuánto se vuelve a intentar mientras quede algo por enviar y haya señal.
    static let revisarCadaSeg: UInt64 = 30

    /// 2 s, 4 s, 8 s… hasta 5 minutos entre un intento y otro.
    static func espera(intentos: Int) -> Double {
        intentos <= 0 ? 0 : min(300, pow(2, Double(min(intentos, 9))))
    }

    static func leToca(intentos: Int, ultimo: Double?, ahora: Double) -> Bool {
        guard let ultimo else { return true }
        return ahora - ultimo >= espera(intentos: intentos)
    }

    /// De qué trata un envío, para no adelantar uno a otro: las fotos de una actividad no salen antes que su foto de entrada, ni
    /// la salida de la jornada antes que la entrada. Es la ruta hasta el primer número; sin número, el módulo.
    static func asunto(_ url: String) -> String {
        var ruta = String(url.prefix { $0 != "?" && $0 != "#" })
        if let api = ruta.range(of: "/api/") { ruta = String(ruta[api.upperBound...]) }
        let partes = ruta.split(separator: "/").map(String.init)
        if let n = partes.firstIndex(where: { !$0.isEmpty && $0.allSatisfy { "0123456789".contains($0) } }) {
            return partes[...n].joined(separator: "/")
        }
        return partes.first ?? ""
    }

    /// Las notas del Historial tienen su propio aviso y devuelven el texto a su campo: esas sí salen de la cola.
    static func avisaPorSuCuenta(_ url: String) -> Bool {
        let ruta = String(url.prefix { $0 != "?" })
        return ruta.range(of: #"/expediente/[^/?#]+/\d+/notas/?$"#, options: .regularExpression) != nil
    }

    /// Por qué no se pudo, con las palabras del servidor si las mandó.
    static func motivo(estado: Int, cuerpo: Data?) -> String {
        if let cuerpo, let objeto = (try? JSONSerialization.jsonObject(with: cuerpo)) as? [String: Any] {
            let dicho = ((objeto["message"] as? String) ?? (objeto["message"] as? [String])?.first ?? "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if !dicho.isEmpty, !dicho.hasPrefix("Cannot "), !["Forbidden", "Not Found", "Bad Request"].contains(dicho) {
                return String(dicho.prefix(240))
            }
        }
        switch estado {
        case 401: return "Tu sesión venció. Entra de nuevo y vuelve a intentarlo."
        case 403: return "Ya no tienes permiso para hacer este cambio."
        case 404, 410: return "Lo que cambiaste ya no existe."
        case 409: return "Alguien lo cambió antes de que saliera."
        default: return "El servidor no aceptó este cambio."
        }
    }
}
