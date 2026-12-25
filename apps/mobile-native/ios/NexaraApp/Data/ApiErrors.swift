import Foundation

extension ApiError {
    /// Traduce el error a un mensaje que una persona pueda leer.
    /// Nunca muestra crudo «HTTP 502».
    func toUserMessage(fallback: String = "No se pudo completar la operación") -> String {
        switch self {
        case .invalidURL:
            return "URL inválida"
        case .http(let code, let body):
            if let body, body.localizedCaseInsensitiveContains("MFA_REQUIRED") {
                return "Se requiere verificación MFA, completa el segundo factor en la web o contacta a soporte."
            }
            let server = Self.parseServerErrorBody(body)
            switch code {
            case 401:
                // Un rechazo con motivo explícito (cuenta bloqueada por intentos
                // fallidos, p. ej.) se muestra tal cual: decirle «Sesión expirada»
                // a quien está bloqueado lo manda a reintentar en vano.
                if let server, server.localizedCaseInsensitiveContains("bloqueada") {
                    return server
                }
                // «Sesión expirada» es solo para el 401 de una sesión ya abierta; los
                // errores del login (sin sesión) los traduce `LoginView` por su cuenta.
                return "Sesión expirada, inicia sesión de nuevo."
            case 403:
                return server ?? "Sin permisos para esta acción."
            case 404:
                return server ?? "Recurso no encontrado."
            case 500...599:
                return "Error del servidor, intenta más tarde."
            case 400:
                return server ?? "Datos inválidos, revisa el formulario."
            case 409:
                if let body, body.contains(JornadaCandado.codigo) {
                    JornadaCandado.notifyBlocked()
                    return server ?? JornadaCandado.mensaje
                }
                return server ?? "El registro cambió mientras lo editabas, vuelve a intentarlo."
            default:
                return server ?? fallback
            }
        case .transport:
            // Sin red, timeout o servidor inalcanzable: nunca es «sesión expirada».
            return Self.noConnectionMessage
        case .decoding(let e):
            return e.toUserMessage(fallback: fallback)
        }
    }

    /// Texto único para «no llegué al servidor» (sin red, timeout, DNS, TLS).
    static let noConnectionMessage = "Sin conexión con el servidor, revisa tu internet e inténtalo de nuevo."

    static let guardadoSinSenal = "Sin señal: quedó guardado en tu teléfono y se envía solo al volver la conexión."

    var isSessionExpired: Bool {
        if case .http(401, _) = self { return true }
        return false
    }

    /// Extrae mensaje legible del cuerpo NestJS / proxy.
    static func parseServerErrorBody(_ body: String?) -> String? {
        guard let body else { return nil }
        let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return nil }
        if trimmed.hasPrefix("<") { return nil }
        if !trimmed.hasPrefix("{") {
            return (1...300).contains(trimmed.count) ? trimmed : nil
        }
        if let obj = try? JSONSerialization.jsonObject(with: Data(trimmed.utf8)) as? [String: Any] {
            for key in ["message", "error"] {
                if let s = obj[key] as? String, !s.isEmpty { return s }
                if let arr = obj[key] as? [String] {
                    let joined = arr.filter { !$0.isEmpty }.joined(separator: ". ")
                    if !joined.isEmpty { return joined }
                }
            }
        }
        return nil
    }
}

extension Error {
    func toUserMessage(fallback: String = "No se pudo completar la operación") -> String {
        if let api = self as? ApiError {
            return api.toUserMessage(fallback: fallback)
        }
        // El detalle técnico no le sirve a nadie en pantalla. Si lo que no se entendió fue la respuesta de la cola, el cambio sí quedó.
        if self is DecodingError || self is EncodingError {
            return ApiClient.acabaDeGuardarSinSenal ? ApiError.guardadoSinSenal : fallback
        }
        let ns = self as NSError
        if ns.domain == NSURLErrorDomain {
            return ApiError.noConnectionMessage
        }
        let msg = localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        return msg.isEmpty ? fallback : msg
    }
}
// MARK: - Candado de jornada

enum JornadaCandado {
    static let codigo = "JORNADA_NO_ABIERTA"
    static let mensaje = "Registra tu entrada para empezar a trabajar"
    static var onBlocked: (() -> Void)?
    static func notifyBlocked() { onBlocked?() }
}

extension ApiError {
    var isJornadaNoAbierta: Bool {
        guard case let .http(code, body) = self, code == 409 else { return false }
        return (body ?? "").contains(JornadaCandado.codigo)
    }
}

extension Error {
    var isJornadaNoAbierta: Bool {
        if let api = self as? ApiError { return api.isJornadaNoAbierta }
        return false
    }
}

struct EstadoJornada: Decodable {
    let debeChecar: Bool?
    let jornadaAbierta: Bool?
    let pideBarrera: Bool?
    let webCheckinAbierta: Bool?
    let webCheckinHasta: String?
    let mensaje: String?
    var debeAbrirBarrera: Bool { pideBarrera == true }
}

extension JornadaCandado {
    /// GET attendance/estado-jornada: abre la barrera al entrar, no solo tras 409.
    static func sincronizarAlAbrir(client: ApiClient) async {
        do {
            let data = try await client.get("attendance/estado-jornada")
            let estado = try JSONDecoder().decode(EstadoJornada.self, from: data)
            if estado.debeAbrirBarrera {
                await MainActor.run { notifyBlocked() }
            }
        } catch {
            // Si falla la consulta, el 409 al operar sigue abriendo la barrera.
        }
    }
}
