import Foundation

// Desempeño por rango (reestructura 12.3; web `/erp/desempeno`, `lib/desempeno-ranking.ts`). La regla vive en la API
// (`desempeno-reglas.ts`): quién ve qué rango, el orden, el lugar y el mínimo de medidas. Aquí solo se lee.

struct DesempenoResumen: Decodable, Equatable {
    var indice: Int?
    var nivel: String?
    var medidas = 0
    var alto = 0
    var enTiempo = 0
    var bajo = 0
    var noCumplidas = 0
    var sinMedir = 0
    /// De `sinMedir`, las que no tienen horas planeadas; nada con un servidor anterior.
    var sinPlan: Int?
    var horasPlan: Double = 0
    var horasReales: Double = 0

    init() {}

    private enum CodingKeys: String, CodingKey {
        case indice, nivel, medidas, alto, enTiempo, bajo, noCumplidas, sinMedir, sinPlan, horasPlan, horasReales
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let v = try? c.decodeIfPresent(Double.self, forKey: .indice), v.isFinite { indice = Int(v.rounded()) }
        nivel = try? c.decodeIfPresent(String.self, forKey: .nivel)
        medidas = (try? c.decodeIfPresent(Int.self, forKey: .medidas)) ?? 0
        alto = (try? c.decodeIfPresent(Int.self, forKey: .alto)) ?? 0
        enTiempo = (try? c.decodeIfPresent(Int.self, forKey: .enTiempo)) ?? 0
        bajo = (try? c.decodeIfPresent(Int.self, forKey: .bajo)) ?? 0
        noCumplidas = (try? c.decodeIfPresent(Int.self, forKey: .noCumplidas)) ?? 0
        sinMedir = (try? c.decodeIfPresent(Int.self, forKey: .sinMedir)) ?? 0
        sinPlan = try? c.decodeIfPresent(Int.self, forKey: .sinPlan)
        horasPlan = (try? c.decodeIfPresent(Double.self, forKey: .horasPlan)) ?? 0
        horasReales = (try? c.decodeIfPresent(Double.self, forKey: .horasReales)) ?? 0
    }
}

struct DesempenoPersona: Decodable, Equatable, Hashable {
    let id: Int
    var nombre: String
    var puesto: String?
    var avatarUrl: String?
    /// Teléfono (tanda 2): el API solo lo manda a dirección, RH o a la propia persona; a los demás llega `null`.
    var telefono: String?

    init(id: Int, nombre: String, puesto: String? = nil, avatarUrl: String? = nil, telefono: String? = nil) {
        self.id = id
        self.nombre = nombre
        self.puesto = puesto
        self.avatarUrl = avatarUrl
        self.telefono = telefono
    }

    private enum CodingKeys: String, CodingKey { case id, nombre, puesto, avatarUrl, telefono }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        nombre = (try? c.decodeIfPresent(String.self, forKey: .nombre)) ?? "Usuario #\(id)"
        puesto = try? c.decodeIfPresent(String.self, forKey: .puesto)
        avatarUrl = try? c.decodeIfPresent(String.self, forKey: .avatarUrl)
        telefono = try? c.decodeIfPresent(String.self, forKey: .telefono)
    }
}

struct DesempenoFila: Decodable, Equatable, Identifiable {
    var persona: DesempenoPersona
    var lugar: Int?
    var resumen: DesempenoResumen
    var soyYo: Bool
    /// `nil` con un servidor anterior al 24-12-2026.
    var forma: ResumenForma?
    /// Puntos del índice contra el periodo anterior; `nil` si alguno no tiene suficientes medidas.
    var cambio: Double?

    var id: Int { persona.id }

    private enum CodingKeys: String, CodingKey { case persona, lugar, resumen, soyYo, forma, cambio }

    init(persona: DesempenoPersona, lugar: Int?, resumen: DesempenoResumen, soyYo: Bool = false) {
        self.persona = persona
        self.lugar = lugar
        self.resumen = resumen
        self.soyYo = soyYo
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        persona = try c.decode(DesempenoPersona.self, forKey: .persona)
        lugar = try? c.decodeIfPresent(Int.self, forKey: .lugar)
        resumen = (try? c.decodeIfPresent(DesempenoResumen.self, forKey: .resumen)) ?? DesempenoResumen()
        soyYo = (try? c.decodeIfPresent(Bool.self, forKey: .soyYo)) ?? false
        forma = try? c.decodeIfPresent(ResumenForma.self, forKey: .forma)
        cambio = try? c.decodeIfPresent(Double.self, forKey: .cambio)
    }
}

struct DesempenoGrupo: Decodable, Equatable, Identifiable {
    let id: String
    var titulo: String
    var quienes: String?
}

struct DesempenoRanking: Decodable, Equatable {
    var desde = ""
    var hasta = ""
    var grupo = "campo"
    var grupos: [DesempenoGrupo] = []
    var minimoMedidas = 3
    var comoSeCalcula: [String] = []
    var filas: [DesempenoFila] = []
    var equipoForma: ResumenForma?
    /// Entra a este rango por tener gente ahí: solo salen los suyos.
    var soloMiGente = false

    init() {}

    private enum CodingKeys: String, CodingKey { case desde, hasta, grupo, grupos, minimoMedidas, comoSeCalcula, filas, equipoForma, soloMiGente }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        desde = (try? c.decodeIfPresent(String.self, forKey: .desde)) ?? ""
        hasta = (try? c.decodeIfPresent(String.self, forKey: .hasta)) ?? ""
        grupo = (try? c.decodeIfPresent(String.self, forKey: .grupo)) ?? "campo"
        grupos = (try? c.decodeIfPresent([DesempenoGrupo].self, forKey: .grupos)) ?? []
        minimoMedidas = (try? c.decodeIfPresent(Int.self, forKey: .minimoMedidas)) ?? 3
        comoSeCalcula = (try? c.decodeIfPresent([String].self, forKey: .comoSeCalcula)) ?? []
        filas = (try? c.decodeIfPresent([DesempenoFila].self, forKey: .filas)) ?? []
        equipoForma = try? c.decodeIfPresent(ResumenForma.self, forKey: .equipoForma)
        soloMiGente = (try? c.decodeIfPresent(Bool.self, forKey: .soloMiGente)) ?? false
    }

    var conLugar: [DesempenoFila] { filas.filter { $0.lugar != nil } }
    var sinLugar: [DesempenoFila] { filas.filter { $0.lugar == nil } }
    var yo: DesempenoFila? { filas.first { $0.soyYo } }
    var tituloGrupo: String? { grupos.first { $0.id == grupo }?.titulo }
}

struct DesempenoActividad: Decodable, Equatable, Identifiable {
    let id: Int
    var folio = ""
    var titulo = ""
    var dia = ""
    var resultado = "SIN_TIEMPO"
    var desviacionPct: Double?
    var planMin: Double?
    var realMin: Double?
    var forma: FormaActividad?
    var estatus: String?

    private enum CodingKeys: String, CodingKey { case id, folio, titulo, dia, estatus, resultado, desviacionPct, planMin, realMin, forma }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        folio = (try? c.decodeIfPresent(String.self, forKey: .folio)) ?? ""
        titulo = (try? c.decodeIfPresent(String.self, forKey: .titulo)) ?? ""
        dia = (try? c.decodeIfPresent(String.self, forKey: .dia)) ?? ""
        resultado = (try? c.decodeIfPresent(String.self, forKey: .resultado)) ?? "SIN_TIEMPO"
        desviacionPct = try? c.decodeIfPresent(Double.self, forKey: .desviacionPct)
        planMin = try? c.decodeIfPresent(Double.self, forKey: .planMin)
        realMin = try? c.decodeIfPresent(Double.self, forKey: .realMin)
        forma = try? c.decodeIfPresent(FormaActividad.self, forKey: .forma)
        estatus = try? c.decodeIfPresent(String.self, forKey: .estatus)
    }
}

struct DesempenoDetalle: Decodable, Equatable {
    var desde: String
    var hasta: String
    var persona: DesempenoPersona
    var resumen: DesempenoResumen
    var actividades: [DesempenoActividad]
    var forma: ResumenForma?
    /// Con quién reporta.
    var jefe: String?
    /// Dirección, RH, sus jefes o la propia persona: ven motivos y pueden abrir la actividad.
    var veDetalle: Bool
    /// Una frase con lo que bajó el periodo.
    var lectura: String?
    var herramientasTarde: [HerramientaTarde]

    private enum CodingKeys: String, CodingKey {
        case desde, hasta, persona, resumen, actividades, forma, jefe, veDetalle, lectura, herramientasTarde
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        desde = (try? c.decodeIfPresent(String.self, forKey: .desde)) ?? ""
        hasta = (try? c.decodeIfPresent(String.self, forKey: .hasta)) ?? ""
        persona = try c.decode(DesempenoPersona.self, forKey: .persona)
        resumen = (try? c.decodeIfPresent(DesempenoResumen.self, forKey: .resumen)) ?? DesempenoResumen()
        actividades = (try? c.decodeIfPresent([DesempenoActividad].self, forKey: .actividades)) ?? []
        forma = try? c.decodeIfPresent(ResumenForma.self, forKey: .forma)
        jefe = try? c.decodeIfPresent(String.self, forKey: .jefe)
        veDetalle = (try? c.decodeIfPresent(Bool.self, forKey: .veDetalle)) ?? false
        lectura = try? c.decodeIfPresent(String.self, forKey: .lectura)
        herramientasTarde = (try? c.decodeIfPresent([HerramientaTarde].self, forKey: .herramientasTarde)) ?? []
    }
}

/// Atención a solicitudes de viáticos y vehículos (Liz; `GET desempeno/atencion?dias=30`). Vacía para los demás.
struct AtencionSolicitudes: Decodable, Equatable, Identifiable {
    let userId: Int
    var nombre = ""
    var avatarUrl: String?
    var atendidas = 0
    var aprobadas = 0
    var rechazadas = 0
    var medianaHoras: Double?
    var dentroDeMetaPct: Double?
    var pendientes = 0
    var pendientesFueraDeMeta = 0
    var masAntiguaHoras: Double?
    var metaHoras: Double = 24

    var id: Int { userId }

    private enum CodingKeys: String, CodingKey {
        case userId, nombre, avatarUrl, atendidas, aprobadas, rechazadas, medianaHoras, dentroDeMetaPct, pendientes,
             pendientesFueraDeMeta, masAntiguaHoras, metaHoras
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        userId = try c.decode(Int.self, forKey: .userId)
        nombre = (try? c.decodeIfPresent(String.self, forKey: .nombre)) ?? ""
        avatarUrl = try? c.decodeIfPresent(String.self, forKey: .avatarUrl)
        atendidas = (try? c.decodeIfPresent(Int.self, forKey: .atendidas)) ?? 0
        aprobadas = (try? c.decodeIfPresent(Int.self, forKey: .aprobadas)) ?? 0
        rechazadas = (try? c.decodeIfPresent(Int.self, forKey: .rechazadas)) ?? 0
        medianaHoras = try? c.decodeIfPresent(Double.self, forKey: .medianaHoras)
        dentroDeMetaPct = try? c.decodeIfPresent(Double.self, forKey: .dentroDeMetaPct)
        pendientes = (try? c.decodeIfPresent(Int.self, forKey: .pendientes)) ?? 0
        pendientesFueraDeMeta = (try? c.decodeIfPresent(Int.self, forKey: .pendientesFueraDeMeta)) ?? 0
        masAntiguaHoras = try? c.decodeIfPresent(Double.self, forKey: .masAntiguaHoras)
        metaHoras = (try? c.decodeIfPresent(Double.self, forKey: .metaHoras)) ?? 24
    }
}

enum DesempenoRepository {
    static func ranking(desde: String, hasta: String, grupo: String?) async throws -> DesempenoRanking {
        var q = ["desde": desde, "hasta": hasta]
        if let grupo { q["grupo"] = grupo }
        let data = try await ApiClient.shared.get("desempeno", query: q)
        return try JSONDecoder().decode(DesempenoRanking.self, from: data)
    }

    static func detalle(persona: Int, desde: String, hasta: String) async throws -> DesempenoDetalle {
        let data = try await ApiClient.shared.get("desempeno/persona/\(persona)", query: ["desde": desde, "hasta": hasta])
        return try JSONDecoder().decode(DesempenoDetalle.self, from: data)
    }

    static func atencion(dias: Int = 30) async throws -> [AtencionSolicitudes] {
        let data = try await ApiClient.shared.get("desempeno/atencion", query: ["dias": String(dias)])
        return (try? JSONDecoder().decode([AtencionSolicitudes].self, from: data)) ?? []
    }
}

// MARK: - Reglas de presentación (espejo de `lib/desempeno-ranking.ts`)

enum DesempenoRules {
    /// «1 hecha» junto a «Faltan 3» se desmentía: una hecha sin horas planeadas no cuenta, y aquí se dice cuántas sí.
    static func faltanParaLugar(minimo: Int, medidas: Int) -> String {
        "\(medidas) de \(minimo) que cuentan"
    }

    /// Lo terminado que no suma para el lugar, y por qué: sin esto, «1 de 1 en tiempo y forma» se desmentía con «0 de 3».
    static func noCuentan(_ r: DesempenoResumen) -> String? {
        if r.sinMedir <= 0 { return nil }
        if r.sinMedir == 1 { return "1 terminada no cuenta para el lugar: le \(queFalta(r))." }
        return "\(r.sinMedir) terminadas no cuentan para el lugar: les \(queFalta(r))."
    }

    private static func queFalta(_ r: DesempenoResumen) -> String {
        if r.sinPlan == r.sinMedir { return "faltan horas planeadas" }
        return r.sinPlan == 0 ? "falta tiempo registrado" : "faltan horas planeadas o tiempo registrado"
    }

    static func tuLugarDetalle(_ r: DesempenoResumen) -> String {
        if r.medidas == 0 && r.noCumplidas == 0 {
            return noCuentan(r) ?? "Cuentan las terminadas con horas planeadas y tiempo registrado."
        }
        var texto = r.indice.map { "Índice \($0): " } ?? ""
        texto += "\(r.alto) antes del plan · \(r.enTiempo) en tiempo · \(r.bajo) después"
        if r.noCumplidas > 0 { texto += " · \(r.noCumplidas) no cumplidas" }
        return texto
    }

    enum Periodo: String, CaseIterable, Identifiable {
        case semana, mes
        var id: String { rawValue }
        var etiqueta: String { self == .semana ? "Semana" : "Mes" }
    }

    struct Rango: Hashable {
        let desde: String
        let hasta: String
    }

    private static let cal: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        c.firstWeekday = 2
        return c
    }()

    private static let iso: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func dia(_ s: String) -> Date? { iso.date(from: s) }
    static func texto(_ d: Date) -> String { iso.string(from: d) }

    /// Hoy en México, `AAAA-MM-DD`.
    static func hoyMx(_ ahora: Date = NxClock.now) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: ahora)
    }

    /// Semana de lunes a domingo, o el mes, que contiene `ref`.
    static func periodoDe(_ p: Periodo, _ ref: String) -> Rango {
        guard let d = dia(ref) else { return Rango(desde: ref, hasta: ref) }
        if p == .mes {
            let comps = cal.dateComponents([.year, .month], from: d)
            let ini = cal.date(from: comps) ?? d
            let fin = cal.date(byAdding: DateComponents(month: 1, day: -1), to: ini) ?? d
            return Rango(desde: texto(ini), hasta: texto(fin))
        }
        let wd = cal.component(.weekday, from: d) // 1 = domingo
        let atras = (wd + 5) % 7
        let ini = cal.date(byAdding: .day, value: -atras, to: d) ?? d
        let fin = cal.date(byAdding: .day, value: 6, to: ini) ?? d
        return Rango(desde: texto(ini), hasta: texto(fin))
    }

    static func mover(_ p: Periodo, _ desde: String, _ paso: Int) -> Rango {
        guard let d = dia(desde) else { return Rango(desde: desde, hasta: desde) }
        let nuevo = p == .mes ? cal.date(byAdding: .month, value: paso, to: d) : cal.date(byAdding: .day, value: 7 * paso, to: d)
        return periodoDe(p, texto(nuevo ?? d))
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    private static let mesesLargos = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
                                      "septiembre", "octubre", "noviembre", "diciembre"]

    /// «7 – 13 dic», «28 dic – 3 ene» o «diciembre 2026».
    static func etiqueta(_ p: Periodo, _ r: Rango) -> String {
        guard let a = dia(r.desde), let b = dia(r.hasta) else { return "" }
        let ma = cal.component(.month, from: a) - 1
        let mb = cal.component(.month, from: b) - 1
        if p == .mes { return "\(mesesLargos[ma]) \(cal.component(.year, from: a))" }
        let da = cal.component(.day, from: a)
        let db = cal.component(.day, from: b)
        if ma == mb { return "\(da) – \(db) \(meses[mb])" }
        return "\(da) \(meses[ma]) – \(db) \(meses[mb])"
    }

    static func diaCorto(_ s: String) -> String {
        guard let d = dia(String(s.prefix(10))) else { return s }
        let dias = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
        return "\(dias[cal.component(.weekday, from: d) - 1]) \(cal.component(.day, from: d)) \(meses[cal.component(.month, from: d) - 1])"
    }

    static func nivel(_ n: String?) -> (texto: String, tono: NxTone)? {
        switch n {
        case "ALTO": return ("Alto", .success)
        case "EN_TIEMPO": return ("En tiempo", .info)
        case "BAJO": return ("Bajo", .warning)
        default: return nil
        }
    }

    static func resultado(_ r: String) -> (texto: String, tono: NxTone) {
        switch r {
        case "ALTO": return ("Antes del plan", .success)
        case "EN_TIEMPO": return ("En tiempo", .info)
        case "BAJO": return ("Después del plan", .warning)
        case "NO_CUMPLIDA": return ("No cumplida", .danger)
        case "SIN_PLAN": return ("Sin horas planeadas", .neutral)
        default: return ("Sin tiempo registrado", .neutral)
        }
    }

    /// «2 h 30 min», «45 min».
    static func minutos(_ m: Double?) -> String {
        guard let m, m.isFinite else { return "—" }
        let r = Int(m.rounded())
        let h = r / 60
        let mm = r % 60
        if h == 0 { return "\(mm) min" }
        return mm == 0 ? "\(h) h" : "\(h) h \(mm) min"
    }

    /// Ancho de la barra (0…1): el índice entre 50 y 150.
    static func ancho(_ indice: Int?) -> Double {
        guard let indice else { return 0 }
        return Double(max(4, min(100, indice - 50))) / 100
    }

    /// «8 actividades · 1 no cumplida».
    static func lectura(_ r: DesempenoResumen) -> String {
        var partes = ["\(r.medidas) \(r.medidas == 1 ? "actividad" : "actividades")"]
        if r.noCumplidas > 0 { partes.append("\(r.noCumplidas) no \(r.noCumplidas == 1 ? "cumplida" : "cumplidas")") }
        return partes.joined(separator: " · ")
    }

    /// No ha terminado nada en el periodo: ni cuenta ni hay de qué hablar.
    static func sinNada(_ f: DesempenoFila) -> Bool {
        !f.soyYo && f.resumen.medidas == 0 && f.resumen.noCumplidas == 0 && (f.forma?.total ?? 0) == 0
    }

    /// «6 personas» o, bajo quienes ya entregaron algo, «6 más».
    static func sinNadaTexto(_ cuantos: Int, hayOtros: Bool) -> String {
        if hayOtros { return "\(cuantos) más" }
        return cuantos == 1 ? "1 persona" : "\(cuantos) personas"
    }

    /// «Vas en el lugar 2 de 9» o «Te faltan 2 actividades para entrar».
    static func tuLugar(_ f: DesempenoFila, total: Int, minimo: Int) -> String {
        if let lugar = f.lugar { return "Vas en el lugar \(lugar) de \(total)" }
        let faltan = max(0, minimo - f.resumen.medidas)
        return "Te faltan \(faltan) \(faltan == 1 ? "actividad" : "actividades") para entrar"
    }

    /// 0.4 → «24 min», 3.5 → «3 h 30 min», 30 → «1 d 6 h».
    static func horasCortas(_ horas: Double?) -> String {
        guard let horas, horas.isFinite else { return "—" }
        let min = Int((horas * 60).rounded())
        if min == 0 { return "< 1 min" }
        if min < 60 { return "\(min) min" }
        let h = min / 60
        let m = min % 60
        if h < 24 { return m == 0 ? "\(h) h" : "\(h) h \(m) min" }
        let d = h / 24
        let hr = h % 24
        return hr == 0 ? "\(d) d" : "\(d) d \(hr) h"
    }

    /// Con una o dos solicitudes un «100 %» no dice nada: se espera a tener cinco.
    static func bastan(_ atendidas: Int) -> Bool { atendidas >= 5 }

    static func respuestas(_ atendidas: Int) -> String {
        atendidas == 1 ? "Respondió 1 solicitud" : "Respondió \(atendidas) solicitudes"
    }

    static func tonoAtencion(_ a: AtencionSolicitudes) -> NxTone {
        if a.pendientesFueraDeMeta > 0 { return .danger }
        guard let pct = a.dentroDeMetaPct, bastan(a.atendidas) else { return .neutral }
        if pct >= 90 { return .success }
        if pct >= 70 { return .warning }
        return .danger
    }
}
