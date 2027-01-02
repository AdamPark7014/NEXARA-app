import Foundation

/// «En tiempo y forma» de una persona o del grupo. `estrellas` llega vacío a quien no debe verlas (un compañero).
struct ResumenForma: Decodable, Equatable {
    var total = 0
    var hechas = 0
    var enForma = 0
    var enFormaPct: Int?
    var evidenciaPct: Int?
    var estrellas: Double?
    var calificadas = 0
    var noCumplidas = 0

    init() {}

    private enum CodingKeys: String, CodingKey {
        case total, hechas, enForma, enFormaPct, evidenciaPct, estrellas, calificadas, noCumplidas
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        total = (try? c.decodeIfPresent(Int.self, forKey: .total)) ?? 0
        hechas = (try? c.decodeIfPresent(Int.self, forKey: .hechas)) ?? 0
        enForma = (try? c.decodeIfPresent(Int.self, forKey: .enForma)) ?? 0
        enFormaPct = try? c.decodeIfPresent(Int.self, forKey: .enFormaPct)
        evidenciaPct = try? c.decodeIfPresent(Int.self, forKey: .evidenciaPct)
        estrellas = try? c.decodeIfPresent(Double.self, forKey: .estrellas)
        calificadas = (try? c.decodeIfPresent(Int.self, forKey: .calificadas)) ?? 0
        noCumplidas = (try? c.decodeIfPresent(Int.self, forKey: .noCumplidas)) ?? 0
    }
}

/// `forma`: cumplida | observada | no_cumplida. `motivos`: cierre | registrada | tarde | evidencia | devuelta.
struct FormaActividad: Decodable, Equatable {
    var forma: String?
    var motivos: [String] = []
    var detalle: String?

    private enum CodingKeys: String, CodingKey { case forma, motivos, detalle }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        forma = try? c.decodeIfPresent(String.self, forKey: .forma)
        motivos = (try? c.decodeIfPresent([String].self, forKey: .motivos)) ?? []
        detalle = try? c.decodeIfPresent(String.self, forKey: .detalle)
    }
}

struct HerramientaTarde: Decodable, Equatable, Identifiable {
    let id: Int
    var nombre = ""
    var dias = 0
    var devuelta = false

    private enum CodingKeys: String, CodingKey { case id, nombre, dias, devuelta }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        nombre = (try? c.decodeIfPresent(String.self, forKey: .nombre)) ?? ""
        dias = (try? c.decodeIfPresent(Int.self, forKey: .dias)) ?? 0
        devuelta = (try? c.decodeIfPresent(Bool.self, forKey: .devuelta)) ?? false
    }
}

/// «En tiempo y forma»: en su día y con su evidencia completa. Qué cuenta lo decide la API (`desempeno-forma.ts`); aquí
/// solo se dice, con los textos de `lib/desempeno-ranking.ts`. Gemela de `DesempenoForma.kt`.
enum DesempenoForma {
    static let laMismaRegla = "Una actividad va en tiempo y forma si se entregó ese mismo día, a tiempo y con su evidencia completa. "
        + "Lo que se cierra solo al terminar la jornada cuenta como no cumplida. El lugar lo da el índice."

    static func pct(_ n: Int?) -> String { n.map { "\($0) %" } ?? "—" }

    static func estrellas(_ n: Double?) -> String? {
        n.map { String(format: "%.1f", locale: Locale(identifier: "en_US_POSIX"), $0) }
    }

    static func textoCambio(_ cambio: Int) -> String {
        if cambio == 0 { return "igual" }
        return cambio > 0 ? "+\(cambio)" : "−\(-cambio)"
    }

    /// «7 de 8 hechas · 88 % en tiempo y forma»; `nil` sin actividades o con un servidor anterior.
    static func cuenta(_ f: ResumenForma?) -> String? {
        guard let f, f.total > 0 else { return nil }
        if f.noCumplidas > 0 { return "\(f.hechas) de \(f.total) hechas" }
        return f.hechas == 1 ? "1 hecha" : "\(f.hechas) hechas"
    }

    /// Con pocas actividades un «100 %» parecía una calificación: se dice cuántas («3 de 3»).
    static let minimoParaPorcentaje = 5

    static func enFormaTexto(_ f: ResumenForma) -> String {
        (1..<minimoParaPorcentaje).contains(f.total) ? "\(f.enForma) de \(f.total)" : pct(f.enFormaPct)
    }

    /// Las que su jefe todavía no revisa: con ellas, «100 % con evidencia» daba por bueno lo que sigue abierto.
    static func porRevisar(_ actividades: [DesempenoActividad]) -> Int {
        actividades.filter { $0.estatus == estatusPorRevisar }.count
    }

    private static let estatusPorRevisar = "Por Validar"

    /// El rótulo de la cifra: con algo sin revisar, «en tiempo y forma» lo daba por aprobado.
    static func rotuloEnForma(porRevisar: Int) -> String { porRevisar > 0 ? "entregadas a tiempo" : "en tiempo y forma" }

    static func hechas(_ f: ResumenForma?) -> String? {
        guard let f, f.total > 0 else { return nil }
        return [cuenta(f), f.enFormaPct.map { "\(pct($0)) en tiempo y forma" }].compactMap { $0 }.joined(separator: " · ")
    }

    /// «Evidencia 92 % · 4.5 estrellas · +6 contra el anterior»: solo lo que hay.
    static func apoyo(_ fila: DesempenoFila) -> String? {
        var partes: [String] = []
        if let e = fila.forma?.evidenciaPct { partes.append("Evidencia \(pct(e))") }
        if let e = estrellas(fila.forma?.estrellas) { partes.append("\(e) estrellas") }
        if let c = fila.cambio, c.isFinite {
            let n = Int(c.rounded())
            partes.append(n == 0 ? "Igual que el anterior" : "\(textoCambio(n)) contra el anterior")
        }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    // MARK: Día por día

    struct Columna: Equatable, Identifiable {
        let id: Int
        let corta: String
        let nombre: String
        var cumplidas = 0
        var observadas = 0
        var noCumplidas = 0
        /// A tiempo y con su evidencia, pero su jefe todavía no la revisa: en verde parecía ya aprobada.
        var porRevisar = 0

        var total: Int { cumplidas + observadas + noCumplidas + porRevisar }

        /// «jueves 17: 2 en tiempo y forma, 1 con falta».
        var lectura: String {
            var partes: [String] = []
            if cumplidas > 0 { partes.append("\(cumplidas) en tiempo y forma") }
            if porRevisar > 0 { partes.append("\(porRevisar) por revisar") }
            if observadas > 0 { partes.append("\(observadas) con falta") }
            if noCumplidas > 0 { partes.append("\(noCumplidas) no \(noCumplidas == 1 ? "cumplida" : "cumplidas")") }
            return "\(nombre): \(partes.isEmpty ? "sin actividades" : partes.joined(separator: ", "))"
        }
    }

    private static let letras = ["L", "M", "M", "J", "V", "S", "D"]
    private static let diasLargos = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static let cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }()

    private static func fecha(_ s: String) -> Date? { DesempenoRules.dia(String(s.prefix(10))) }

    /// 0 = lunes.
    private static func diaDeSemana(_ d: Date) -> Int { (cal.component(.weekday, from: d) + 5) % 7 }

    /// La semana día por día (sábado y domingo solo si hubo algo; con domingo sale también el sábado, sin saltarse un día) o el mes semana por semana.
    static func columnas(_ p: DesempenoRules.Periodo, _ rango: DesempenoRules.Rango, _ actividades: [DesempenoActividad]) -> [Columna] {
        guard var d = fecha(rango.desde), let fin = fecha(rango.hasta) else { return [] }
        var cols: [Columna] = []
        var donde: [String: Int] = [:]
        while d <= fin {
            let wd = diaDeSemana(d)
            let n = cal.component(.day, from: d)
            if p == .semana {
                cols.append(Columna(id: cols.count, corta: letras[wd], nombre: "\(diasLargos[wd]) \(n)"))
            } else if cols.isEmpty || wd == 0 {
                cols.append(Columna(id: cols.count, corta: "\(n)", nombre: "semana del \(n)"))
            }
            donde[DesempenoRules.texto(d)] = cols.count - 1
            guard let siguiente = cal.date(byAdding: .day, value: 1, to: d) else { break }
            d = siguiente
        }
        for a in actividades {
            guard let forma = a.forma?.forma, let i = donde[String(a.dia.prefix(10))] else { continue }
            switch forma {
            case "cumplida" where a.estatus == estatusPorRevisar: cols[i].porRevisar += 1
            case "cumplida": cols[i].cumplidas += 1
            case "observada": cols[i].observadas += 1
            default: cols[i].noCumplidas += 1
            }
        }
        return p == .mes ? cols : Array(cols.prefix(max(5, (cols.lastIndex { $0.total > 0 } ?? -1) + 1)))
    }

    // MARK: Qué bajó el periodo

    struct Motivo: Equatable, Identifiable {
        let clave: String
        let titulo: String
        let detalle: String
        let actividades: [DesempenoActividad]
        var id: String { clave }
    }

    private static let titulos: [(clave: String, una: String, varias: String)] = [
        ("cierre", "Se cerró sola al terminar la jornada", "Se cerraron solas al terminar la jornada"),
        ("registrada", "Su jefe la registró como no cumplida", "Su jefe las registró como no cumplidas"),
        ("tarde", "Se entregó tarde", "Se entregaron tarde"),
        ("evidencia", "Quedó sin su evidencia completa", "Quedaron sin su evidencia completa"),
        ("devuelta", "Tiene la evidencia devuelta", "Tienen la evidencia devuelta"),
        ("despues", "Tardó más de lo planeado", "Tardaron más de lo planeado"),
    ]

    /// De lo que más pesa a lo que menos. Una actividad puede salir en dos renglones.
    static func motivos(_ actividades: [DesempenoActividad]) -> [Motivo] {
        let lista: [Motivo] = titulos.compactMap { t in
            let acts = actividades.filter { a in
                t.clave == "despues" ? a.resultado == "BAJO" : (a.forma?.motivos.contains(t.clave) ?? false)
            }
            guard !acts.isEmpty else { return nil }
            var causas: [String] = []
            if t.clave == "registrada" {
                for causa in acts.compactMap({ $0.forma?.detalle?.nilSiVacio }) where !causas.contains(causa) && causas.count < 2 {
                    causas.append(causa)
                }
            }
            return Motivo(clave: t.clave, titulo: acts.count == 1 ? t.una : t.varias,
                          detalle: ([enQueDias(acts)] + causas).joined(separator: " · "), actividades: acts)
        }
        // `sorted` no promete respetar el orden de los empates: se desempata con el de la tabla.
        return lista.enumerated().sorted {
            ($1.element.actividades.count, $0.offset) < ($0.element.actividades.count, $1.offset)
        }.map(\.element)
    }

    /// «Jueves y viernes», «Lunes, martes y jueves»; en un mes, las fechas.
    private static func enQueDias(_ acts: [DesempenoActividad]) -> String {
        let dias = Set(acts.compactMap { fecha($0.dia) }).sorted()
        guard let primero = dias.first, let ultimo = dias.last else { return "Sin fecha" }
        if dias.count > 4 { return "En \(dias.count) días distintos" }
        let conFecha = ultimo.timeIntervalSince(primero) >= 7 * 86_400
        let nombres = dias.map { d in
            conFecha ? "\(cal.component(.day, from: d)) \(meses[cal.component(.month, from: d) - 1])" : diasLargos[diaDeSemana(d)]
        }
        let texto = nombres.count == 1 ? nombres[0] : "\(nombres.dropLast().joined(separator: ", ")) y \(nombres[nombres.count - 1])"
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    /// «AN-0150 · jue 17 dic · 28 % más»: la línea de una actividad dentro de su motivo.
    static func linea(_ m: Motivo, _ a: DesempenoActividad) -> String {
        var partes = [a.folio.nilSiVacio, DesempenoRules.diaCorto(a.dia)]
        switch m.clave {
        case "despues": partes.append(a.desviacionPct.map { "\(Int($0.rounded())) % más" })
        case "tarde", "registrada": partes.append(a.forma?.detalle?.nilSiVacio)
        default: break
        }
        return partes.compactMap { $0 }.joined(separator: " · ")
    }

    static func linea(_ h: HerramientaTarde) -> String {
        "\(h.dias) \(h.dias == 1 ? "día" : "días") \(h.devuelta ? "después de su fecha" : "y sigue afuera")"
    }

    /// «Entregada tarde · Sin evidencia completa», bajo la actividad.
    static func faltas(_ a: DesempenoActividad) -> String? {
        let textos = ["tarde": "Entregada tarde", "evidencia": "Sin evidencia completa", "devuelta": "Evidencia devuelta"]
        let lista = (a.forma?.motivos ?? []).compactMap { textos[$0] }
        return lista.isEmpty ? nil : lista.joined(separator: " · ")
    }

    /// «Qué te bajó la semana», «Qué le bajó el mes».
    static func tituloDeMotivos(_ p: DesempenoRules.Periodo, soyYo: Bool) -> String {
        "Qué \(soyYo ? "te" : "le") bajó \(p == .semana ? "la semana" : "el mes")"
    }
}
