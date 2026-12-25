import Foundation

/// La entrada o salida de hoy que espera señal en el teléfono. Se lee de la cola, no de la memoria: si la app se cerró, al volver a abrirla
/// sigue diciendo «Entrada por enviar» y no ofrece checar otra vez. Gemela de `ChecadaEnCola.kt`.
enum ChecadaEnCola {
    /// «entrada», «salida» o nil. `hoy` = `AAAA-MM-DD` en México: lo de ayer que siga en la cola no apaga el botón de hoy.
    static func de(_ cola: [QueuedMutation], hoy: String) -> String? {
        cola.compactMap { m -> (tipo: String, cuando: Date)? in
            guard m.rechazo == nil, m.method.uppercased() == "POST", esChecada(m.url),
                  let datos = m.body?.data(using: .utf8),
                  let cuerpo = (try? JSONSerialization.jsonObject(with: datos)) as? [String: Any],
                  let tipo = cuerpo["type"] as? String, tipo == "entrada" || tipo == "salida",
                  let cuando = fecha(cuerpo["capturedAt"] as? String), dia(cuando) == hoy
            else { return nil }
            return (tipo, cuando)
        }
        .max { $0.cuando < $1.cuando }?.tipo
    }

    /// Lo que dice el botón de checar.
    static func letrero(_ tipo: String, registrando: Bool, enCola: Bool) -> String {
        if registrando { return "Registrando…" }
        if enCola { return tipo == "entrada" ? "Entrada por enviar" : "Salida por enviar" }
        return tipo == "entrada" ? "Registrar entrada" : "Terminar jornada"
    }

    private static func esChecada(_ url: String) -> Bool {
        let ruta = url.split(separator: "?", maxSplits: 1).first.map(String.init) ?? url
        return ruta.hasSuffix("/attendance") || ruta.hasSuffix("/attendance/") || ruta == "attendance"
    }

    private static func fecha(_ iso: String?) -> Date? {
        guard let iso else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    private static func dia(_ d: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }
}
