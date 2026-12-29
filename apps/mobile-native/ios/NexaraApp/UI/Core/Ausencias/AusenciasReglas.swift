import Foundation

/// Textos y cuentas de vacaciones y permisos — espejo de `AusenciasRules.kt`. Los días van como `AAAA-MM-DD`: se comparan como
/// texto y nunca pasan por la zona del teléfono. Qué se autoriza y qué cuenta lo decide el API.
enum AusenciasReglas {
    static let vacaciones = "VACATION"
    static let conGoce = "PERSONAL"
    static let sinGoce = "UNPAID"
    static let incapacidad = "SICK"

    /// Lo que se puede dar, con lo que implica en la nómina.
    static let tipos: [(clave: String, texto: String, nota: String)] = [
        (vacaciones, "Vacaciones", "Cuentan como justificadas y se pagan."),
        (conGoce, "Permiso con goce", "Falta justificada, se paga."),
        (sinGoce, "Permiso sin goce", "Falta justificada, no se paga."),
        (incapacidad, "Incapacidad", "Por enfermedad, justificada."),
        ("BEREAVEMENT", "Luto", "Falta justificada, se paga."),
        ("MATERNITY", "Maternidad", "Falta justificada."),
        ("PATERNITY", "Paternidad", "Falta justificada, se paga."),
    ]

    /// Lo que alguien pide, en sus palabras.
    enum Que: String, CaseIterable, Hashable {
        case vacaciones = "Vacaciones"
        case dia = "Faltar uno o más días"
        case horas = "Salir antes o unas horas"
        case incapacidad = "Incapacidad"

        /// El botón dice qué se pide: «Enviar» dejaba pasar la opción que ya venía puesta.
        var boton: String {
            switch self {
            case .vacaciones: return "Pedir vacaciones"
            case .dia, .horas: return "Pedir permiso"
            case .incapacidad: return "Avisar incapacidad"
            }
        }
    }

    static func tipo(de que: Que, conGoce paga: Bool) -> String {
        switch que {
        case .vacaciones: return vacaciones
        case .incapacidad: return incapacidad
        case .dia, .horas: return paga ? conGoce : sinGoce
        }
    }

    static func admiteHoras(_ tipo: String) -> Bool { tipo == conGoce || tipo == sinGoce }

    // MARK: Meses y días

    private static let meses = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    /// Un día válido `AAAA-MM-DD`, o nil.
    static func dia(_ texto: String?) -> String? {
        DiaMx.analizar(texto).map { DiaMx.texto($0) }
    }

    /// `AAAA-MM` del día.
    static func mes(de dia: String) -> String { String(dia.prefix(7)) }

    static func primero(_ mes: String) -> String { mes + "-01" }

    static func sumarMeses(_ mes: String, _ n: Int) -> String {
        let p = mes.split(separator: "-").compactMap { Int($0) }
        guard p.count == 2 else { return mes }
        let total = p[0] * 12 + p[1] - 1 + n
        return String(format: "%04d-%02d", total / 12, total % 12 + 1)
    }

    static func ultimo(_ mes: String) -> String { HorariosReglas.sumar(primero(sumarMeses(mes, 1)), -1) }

    /// «Diciembre 2026»
    static func tituloMes(_ mes: String) -> String {
        let p = mes.split(separator: "-").compactMap { Int($0) }
        guard p.count == 2, (1...12).contains(p[1]) else { return mes }
        return "\(nombreMes(p[1])) \(p[0])"
    }

    /// «Diciembre».
    static func nombreMes(_ numero: Int) -> String {
        let nombre = meses[min(max(numero, 1), 12) - 1]
        return nombre.prefix(1).uppercased() + nombre.dropFirst()
    }

    private static func numero(_ dia: String) -> Int { Int(dia.suffix(2)) ?? 0 }

    private static func mesCorto(_ dia: String) -> String {
        let m = Int(dia.dropFirst(5).prefix(2)) ?? 1
        return String(meses[min(max(m, 1), 12) - 1].prefix(3))
    }

    /// Todos los días de `desde` a `hasta`, los dos incluidos.
    static func dias(desde: String, hasta: String) -> [String] {
        var salida: [String] = []
        var actual = desde
        while actual <= hasta, salida.count < 400 {
            salida.append(actual)
            let otro = HorariosReglas.sumar(actual, 1)
            if otro <= actual { break }
            actual = otro
        }
        return salida
    }

    /// Las celdas del calendario, de lunes a domingo; nil es un hueco antes del día 1.
    static func celdas(_ mes: String) -> [String?] {
        let uno = primero(mes)
        let huecos = dias(desde: HorariosReglas.lunes(uno), hasta: uno).count - 1
        return Array(repeating: nil, count: max(0, huecos)) + dias(desde: uno, hasta: ultimo(mes)).map { Optional($0) }
    }

    /// «28 dic» · «28 al 31 dic» · «30 dic al 4 ene»
    static func rangoCorto(_ desde: String, _ hasta: String) -> String {
        if desde == hasta { return "\(numero(desde)) \(mesCorto(desde))" }
        if mes(de: desde) == mes(de: hasta) { return "\(numero(desde)) al \(numero(hasta)) \(mesCorto(hasta))" }
        return "\(numero(desde)) \(mesCorto(desde)) al \(numero(hasta)) \(mesCorto(hasta))"
    }

    /// Los días tocados, juntos en rangos seguidos: cada rango es una solicitud.
    static func enRangos(_ fechas: Set<String>) -> [(desde: String, hasta: String)] {
        var rangos: [(desde: String, hasta: String)] = []
        for f in fechas.sorted() {
            if let ultimo = rangos.last, HorariosReglas.sumar(ultimo.hasta, 1) == f {
                rangos[rangos.count - 1] = (desde: ultimo.desde, hasta: f)
            } else {
                rangos.append((desde: f, hasta: f))
            }
        }
        return rangos
    }

    /// Días sueltos en palabras: «28 al 31 dic, 4 ene».
    static func enPalabras(_ fechas: Set<String>) -> String {
        enRangos(fechas).map { rangoCorto($0.desde, $0.hasta) }.joined(separator: ", ")
    }

    /// Un domingo casi nunca se trabaja: se avisa, no se impide (hay quien sí tiene turno).
    static func avisoDeDomingo(_ fechas: Set<String>) -> String? {
        let domingos = fechas.filter { HorariosReglas.sumar(HorariosReglas.lunes($0), 6) == $0 }.sorted()
        guard let primero = domingos.first else { return nil }
        let cual = domingos.count == 1 ? "El \(rangoCorto(primero, primero)) es domingo" : "Elegiste \(domingos.count) domingos"
        return cual + ": si no te toca trabajar, no hace falta pedirlo."
    }

    static func cuantos(_ n: Int) -> String { n == 1 ? "1 día" : "\(n) días" }

    static func personas(_ n: Int) -> String { n == 1 ? "1 persona" : "\(n) personas" }

    // MARK: Una ausencia

    /// «Lunes 28 dic, de 16:00 a 18:00» · «28 al 31 dic · 4 días»
    static func cuando(_ a: Ausencia) -> String {
        guard let desde = dia(a.desde) else { return "" }
        if let de = a.horaDesde, let hasta = a.horaHasta, !de.isEmpty, !hasta.isEmpty {
            return "\(HorariosReglas.diaConMayuscula(desde)) \(mesCorto(desde)), de \(de) a \(hasta)"
        }
        return "\(rangoCorto(desde, dia(a.hasta) ?? desde)) · \(cuantos(a.dias ?? 0))"
    }

    static func estado(_ clave: String?) -> (texto: String, tono: NxTone) {
        switch clave {
        case "PENDING": return ("Por aprobar", .warning)
        case "APPROVED": return ("Aprobado", .success)
        case "REJECTED": return ("No aprobado", .danger)
        default: return ("Cancelado", .neutral)
        }
    }

    static func diasDe(_ a: Ausencia) -> [String] {
        guard let desde = dia(a.desde) else { return [] }
        return dias(desde: desde, hasta: dia(a.hasta) ?? desde)
    }

    /// Las de una persona que tocan ese mes.
    static func delMes(_ lista: [Ausencia]?, userId: Int, mes: String) -> [Ausencia] {
        (lista ?? []).filter { a in
            guard a.userId == userId, let desde = dia(a.desde) else { return false }
            return desde <= ultimo(mes) && (dia(a.hasta) ?? desde) >= primero(mes)
        }
    }

    // MARK: Antes de enviar

    static func horasMal(_ h: HorasDePermiso) -> String? {
        HorariosReglas.horaValida(h.desde) && HorariosReglas.horaValida(h.hasta) && h.desde < h.hasta
            ? nil
            : "Revisa las horas: la de regreso va después."
    }

    /// nil = se puede enviar.
    static func faltaParaPedir(_ que: Que, elegidos: Set<String>, horas: HorasDePermiso, motivo: String) -> String? {
        if elegidos.isEmpty { return "Toca en el calendario los días que necesitas." }
        if que == .horas, let mal = horasMal(horas) { return mal }
        if que != .vacaciones, motivo.trimmingCharacters(in: .whitespacesAndNewlines).count < 3 {
            return "Escribe el motivo, aunque sea corto."
        }
        return nil
    }
}
