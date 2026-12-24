import Foundation

/// Reglas de la hoja «Corregir». Sin pantalla: se prueban solas (`CorregirReglasTests`). Espejo de `CorregirRules.kt`
/// de Android y de la web.
enum CorregirReglas {
    static let motivoMinimo = 10
    static let motivoMaximo = 500
    static let sinConexion = "Sin conexión. Esta corrección se guarda solo con señal."
    static let nada = "Aquí no hay nada que corregir por ahora."

    struct Dia: Hashable, Identifiable {
        let valor: String
        let etiqueta: String
        var id: String { valor }
    }

    struct Borrador: Equatable {
        var motivo = ""
        var campos: [String: String] = [:]
    }

    /// Hoy y los seis días anteriores, para la jornada y la comida.
    static func dias(hoy: String) -> [Dia] {
        guard let base = AttendanceClock.date(fromDay: hoy) else { return [] }
        let corto = DateFormatter()
        corto.calendar = AttendanceClock.calendar
        corto.locale = Locale(identifier: "es_MX")
        corto.timeZone = AttendanceClock.zone
        corto.dateFormat = "EEE d"
        return (0..<7).compactMap { atras in
            guard let dia = AttendanceClock.calendar.date(byAdding: .day, value: -atras, to: base) else { return nil }
            let etiqueta: String
            switch atras {
            case 0: etiqueta = "Hoy"
            case 1: etiqueta = "Ayer"
            default:
                let texto = corto.string(from: dia).replacingOccurrences(of: ".", with: "")
                etiqueta = texto.prefix(1).uppercased() + texto.dropFirst()
            }
            return Dia(valor: AttendanceClock.dayString(dia), etiqueta: etiqueta)
        }
    }

    /// Opciones que se pueden pintar: sin clave no hay qué mandar.
    static func opciones(_ c: Correcciones?) -> [OpcionCorreccion] {
        (c?.opciones ?? []).filter { !($0.clave ?? "").isEmpty }
    }

    /// Lo que sigue esperando y lo que no se aprobó; lo demás ya no le dice nada a la persona.
    static func solicitudes(_ c: Correcciones?) -> [SolicitudCorreccion] {
        (c?.solicitudes ?? []).filter { $0.estado == "pendiente" || $0.estado == "rechazada" }
    }

    static func hayAlgo(_ c: Correcciones?) -> Bool { !opciones(c).isEmpty || !solicitudes(c).isEmpty }

    /// Con una sola cosa que corregir se abre directo su formulario: un toque menos.
    static func directa(_ c: Correcciones?) -> OpcionCorreccion? {
        let todas = opciones(c)
        return todas.count == 1 && solicitudes(c).isEmpty ? todas[0] : nil
    }

    static func sePide(_ o: OpcionCorreccion) -> Bool { o.modo == "pedir" }

    static func aQuien(_ o: OpcionCorreccion) -> String {
        let nombre = (o.aQuien ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return nombre.isEmpty ? "tu jefe" : nombre
    }

    static func detalle(_ o: OpcionCorreccion) -> String {
        sePide(o) ? "Se lo pides a \(aQuien(o))" : (o.detalle ?? "")
    }

    static func minimo(_ c: Correcciones?) -> Int {
        guard let n = c?.motivoMinimo, n > 0 else { return motivoMinimo }
        return n
    }

    /// Los campos llegan ya llenos con lo registrado: casi siempre solo se corrige un número.
    static func borrador(_ o: OpcionCorreccion) -> Borrador {
        var campos: [String: String] = [:]
        for campo in o.campos ?? [] {
            if let clave = campo.clave { campos[clave] = campo.valor ?? "" }
        }
        return Borrador(campos: campos)
    }

    private static func limpio(_ texto: String?) -> String {
        (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Qué falta para poder mandar; `nil` = listo.
    static func falta(_ o: OpcionCorreccion, _ b: Borrador, minimo: Int) -> String? {
        for campo in o.campos ?? [] where campo.obligatorio == true && limpio(b.campos[campo.clave ?? ""]).isEmpty {
            return campo.tipo == "hora" ? "Pon la hora" : "Pon la fecha"
        }
        if o.pideMotivo == true && limpio(b.motivo).count < minimo {
            return "Cuenta qué pasó en al menos \(minimo) letras"
        }
        return nil
    }

    static func cuerpo(_ o: OpcionCorreccion, _ b: Borrador) -> CorregirCuerpo {
        func valor(_ texto: String?) -> String? {
            let t = limpio(texto)
            return t.isEmpty ? nil : t
        }
        return CorregirCuerpo(
            clave: o.clave ?? "",
            motivo: o.pideMotivo == true ? valor(b.motivo) : nil,
            hora: valor(b.campos["hora"]),
            fecha: valor(b.campos["fecha"]),
            regreso: valor(b.campos["regreso"])
        )
    }

    // MARK: Selectores del sistema

    /// «18:02» en el día de hoy, para el selector de hora.
    static func fecha(deHora hora: String, ahora: Date) -> Date? {
        let partes = hora.split(separator: ":").compactMap { Int($0) }
        guard partes.count >= 2, (0..<24).contains(partes[0]), (0..<60).contains(partes[1]) else { return nil }
        return AttendanceClock.calendar.date(bySettingHour: partes[0], minute: partes[1], second: 0, of: ahora)
    }

    static func hora(_ fecha: Date) -> String {
        let partes = AttendanceClock.calendar.dateComponents([.hour, .minute], from: fecha)
        return String(format: "%02d:%02d", partes.hour ?? 0, partes.minute ?? 0)
    }
}
