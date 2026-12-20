import Foundation

/// Textos y reglas de Guardias — espejo de `GuardiasRules.kt` y de la web (`GuardiasPanel.tsx`). Las fechas son
/// `AAAA-MM-DD` y se calculan en UTC para no depender de la zona del teléfono.
enum GuardiasReglas {
    static let notaMax = 300
    /// Una semana atrás para ver quién no llegó y cinco hacia adelante para programar (igual que la web).
    static let diasAtras = 7
    static let diasAdelante = 35

    private static var calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }()

    private static func formato(_ patron: String, locale: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: locale)
        f.timeZone = TimeZone(identifier: "UTC") ?? .current
        f.dateFormat = patron
        return f
    }

    static func fecha(_ dia: String?) -> Date? {
        formato("yyyy-MM-dd", locale: "en_US_POSIX").date(from: String((dia ?? "").prefix(10)))
    }

    static func texto(_ d: Date) -> String {
        formato("yyyy-MM-dd", locale: "en_US_POSIX").string(from: d)
    }

    static func sumar(_ dia: String, _ n: Int) -> String {
        guard let d = fecha(dia), let r = calendario.date(byAdding: .day, value: n, to: d) else { return dia }
        return texto(r)
    }

    /// 1 = domingo … 7 = sábado.
    private static func diaSemana(_ dia: String) -> Int? {
        fecha(dia).map { calendario.component(.weekday, from: $0) }
    }

    static func esFinDeSemana(_ dia: String) -> Bool {
        let w = diaSemana(dia)
        return w == 1 || w == 7
    }

    /// «sáb 19 dic».
    static func diaCorto(_ dia: String) -> String {
        guard let d = fecha(dia) else { return dia }
        return formato("EEE d MMM", locale: "es_MX").string(from: d)
            .replacingOccurrences(of: ".", with: "")
            .lowercased()
    }

    /// «Hoy · sáb 19 dic», «Mañana · dom 20 dic» o «sáb 26 dic».
    static func etiquetaDia(_ dia: String, hoy: String) -> String {
        if dia == hoy { return "Hoy · \(diaCorto(dia))" }
        if dia == sumar(hoy, 1) { return "Mañana · \(diaCorto(dia))" }
        return diaCorto(dia)
    }

    /// Sábados y domingos de hoy en adelante hasta `hasta`: los días que se pueden programar.
    static func diasProgramables(hoy: String, hasta: String) -> [String] {
        var dias: [String] = []
        var d = hoy
        var vueltas = 0
        while d <= hasta && vueltas < 400 {
            if esFinDeSemana(d) { dias.append(d) }
            d = sumar(d, 1)
            vueltas += 1
        }
        return dias
    }

    struct FinDeSemana: Hashable {
        let sabado: String
        let dias: [String]
        let pasado: Bool
    }

    static func finesDeSemana(desde: String, hasta: String, hoy: String) -> [FinDeSemana] {
        guard let w = diaSemana(desde) else { return [] }
        // El sábado igual o anterior a `desde` (sáb 7 → 0 días, dom 1 → -1, lun 2 → -2 … vie 6 → -6).
        var sabado = sumar(desde, -(w % 7))
        var fines: [FinDeSemana] = []
        var vueltas = 0
        while sabado <= hasta && vueltas < 60 {
            let dias = [sabado, sumar(sabado, 1)].filter { $0 >= desde && $0 <= hasta }
            if !dias.isEmpty {
                fines.append(FinDeSemana(sabado: sabado, dias: dias, pasado: dias.allSatisfy { $0 < hoy }))
            }
            sabado = sumar(sabado, 7)
            vueltas += 1
        }
        return fines
    }

    enum Tono { case exito, peligro, aviso }

    /// «Llegó 7:03», «No llegó», «Sin entrada» o nada si aún no toca.
    static func estado(_ g: Guardia) -> (texto: String, tono: Tono)? {
        switch g.estado {
        case "LLEGO":
            if AttendanceClock.parse(g.entradaAt) != nil { return ("Llegó \(AttendanceClock.shortTime(g.entradaAt))", .exito) }
            return ("Llegó", .exito)
        case "NO_LLEGO": return ("No llegó", .peligro)
        case "ESPERANDO": return ("Sin entrada", .aviso)
        default: return nil
        }
    }

    static func faltaron(_ guardias: [Guardia]) -> Int {
        guardias.filter { $0.estado == "NO_LLEGO" }.count
    }

    static func insigniaFin(_ guardias: [Guardia]) -> String? {
        let no = faltaron(guardias)
        if no > 0 { return no == 1 ? "1 no llegó" : "\(no) no llegaron" }
        switch guardias.count {
        case 0: return nil
        case 1: return "1 de guardia"
        default: return "\(guardias.count) de guardia"
        }
    }

    /// nil = se puede mandar.
    static func falta(persona: Int?, dia: String?) -> String? {
        if persona == nil { return "Elige a la persona" }
        if dia == nil { return "Elige el día" }
        return nil
    }

    static func textoQuitar(nombre: String, dia: String) -> String {
        "\(nombre) ya no tendrá guardia el \(diaCorto(dia)) ni recibirá el aviso."
    }
}
