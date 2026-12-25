import Foundation

/// El Centro de control en palabras: las mismas frases que la web (`apps/web/lib/control-api.ts`) y que
/// Android (`ControlRules.kt`), para que el teléfono y la computadora digan lo mismo. Nada de negocio se
/// recalcula aquí: solo se ordena y se nombra lo que ya calcularon el vigilante, las reglas y la escalación.
/// Horas y días, siempre en hora de México.
enum ControlRules {

    static let zonaMexico = TimeZone(identifier: "America/Mexico_City") ?? TimeZone(secondsFromGMT: -6 * 3600)!
    static let bloqueIlegible = "No se pudo leer este bloque. Los demás siguen al día."

    /// Un bloque: o trae sus datos, o la frase de por qué no.
    enum Bloque<T> {
        case listo(T)
        case caido(String)

        var datos: T? {
            if case .listo(let d) = self { return d }
            return nil
        }
    }

    static func bloque<T>(_ s: SeccionControl<T>?) -> Bloque<T> {
        if s?.ok == true, let d = s?.datos { return .listo(d) }
        let e = (s?.error ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return .caido(e.isEmpty ? bloqueIlegible : e)
    }

    // MARK: Fechas

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    private static func calendario(_ zona: TimeZone) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }

    static func instante(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        let conFraccion = ISO8601DateFormatter()
        conFraccion.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = conFraccion.date(from: iso) { return d }
        return ISO8601DateFormatter().date(from: iso)
    }

    static func diaCorto(_ i: Date?, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> String {
        guard let i else { return "Sin fecha" }
        let cal = calendario(zona)
        let d = cal.dateComponents([.year, .month, .day], from: i)
        let base = "\(d.day ?? 1) \(meses[(d.month ?? 1) - 1])"
        return d.year == cal.component(.year, from: ahora) ? base : "\(base) \(d.year ?? 0)"
    }

    /// Hora de 24 h en la zona de México: «09:00», «12:05» (SISTEMA-APPS: nada de «a. m.» ni «p. m.»).
    static func horaCorta(_ i: Date?, zona: TimeZone = ControlRules.zonaMexico) -> String {
        guard let i else { return "" }
        let t = calendario(zona).dateComponents([.hour, .minute], from: i)
        return String(format: "%02d:%02d", t.hour ?? 0, t.minute ?? 0)
    }

    static func diasDesde(_ i: Date?, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> Int? {
        guard let i else { return nil }
        let cal = calendario(zona)
        let n = cal.dateComponents([.day], from: cal.startOfDay(for: i), to: cal.startOfDay(for: ahora)).day ?? 0
        return max(0, n)
    }

    static func haceDias(_ n: Int?) -> String {
        guard let n else { return "" }
        switch n {
        case 0: return "hoy"
        case 1: return "desde ayer"
        default: return "hace \(n) días"
        }
    }

    /// Día AAAA-MM-DD como fecha a mediodía en México (para contar días sin saltos de horario).
    private static func dia(_ s: String?, zona: TimeZone) -> Date? {
        guard let s, s.count >= 10 else { return nil }
        let partes = s.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        return calendario(zona).date(from: DateComponents(year: partes[0], month: partes[1], day: partes[2], hour: 12))
    }

    // MARK: Lo que está mal en los datos

    private static let areas = [
        "actividades": "Actividades", "asistencia": "Asistencia", "ventas": "Ventas", "personal": "Personal",
        "almacen": "Almacén", "dinero": "Dinero", "vehiculos": "Vehículos",
    ]

    struct Hallazgo: Identifiable, Equatable {
        let id: String
        let regla: String
        let area: String
        let importante: Bool
        let titulo: String
        let registros: String
        let desde: String
        let hace: String
    }

    struct Hallazgos: Equatable {
        let filas: [Hallazgo]
        let reglas: Int
        let importantes: Int
        let sinDato: Int
    }

    private static func numeroDe(_ id: String) -> Int {
        Int(id.filter(\.isNumber)) ?? Int.max
    }

    static func hallazgos(_ r: RevisionVigilante, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> Hallazgos {
        let todas = r.reglas ?? []
        let filas = todas.filter { $0.estado == "rota" }.map { g -> Hallazgo in
            let rotos = g.rotos ?? 0
            let n = max(g.abiertos ?? 0, rotos)
            let desde = instante(g.desde)
            let id = g.id ?? ""
            // `debe` dice lo que tendría que ser cierto: en una lista de problemas se lee al revés.
            let pasa = (g.pasa ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            var numero = id
            if numero.hasPrefix("R") || numero.hasPrefix("r") { numero.removeFirst() }
            return Hallazgo(
                id: id,
                regla: "Regla \(numero)",
                area: areas[g.area ?? ""] ?? (g.area ?? ""),
                importante: g.importante == true,
                titulo: pasa.isEmpty ? (g.debe ?? "") : pasa,
                // La frase ya trae el número: no se dice dos veces.
                registros: !pasa.isEmpty ? "" : g.hayMas == true ? "\(n)+" : "\(n)",
                desde: desde != nil ? diaCorto(desde, ahora: ahora, zona: zona) : "",
                hace: desde != nil ? "sin corregir \(haceDias(diasDesde(desde, ahora: ahora, zona: zona)))" : ""
            )
        }.sorted { a, b in
            if a.importante != b.importante { return a.importante }
            let na = numeroDe(a.id), nb = numeroDe(b.id)
            if na != nb { return na < nb }
            return a.id < b.id
        }
        return Hallazgos(filas: filas, reglas: todas.count, importantes: filas.filter(\.importante).count, sinDato: r.sinDato ?? 0)
    }

    // MARK: Reglas aprendiendo

    private static let titulosRegla = [
        "idempotencia_checada": "Segundo toque de entrada o salida",
        "idempotencia_evidencia": "Foto o formulario enviado dos veces",
        "idempotencia_comida": "Salida o regreso de comida repetido",
        "recordatorio_cierre": "Aviso antes del cierre de jornada",
        "edicion_simultanea": "Dos personas editan lo mismo",
        "folios_contador_actividad": "Folio de actividad sin choques",
    ]

    struct Regla: Identifiable, Equatable {
        let clave: String
        let titulo: String
        let modo: String
        let cuenta: String
        let avance: String
        let lista: Bool
        var id: String { clave }
    }

    struct Reglas: Equatable {
        let botonRojo: Bool
        let filas: [Regla]
        let aprendiendo: Int
        let listas: Int
    }

    static func miles(_ n: Int) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.locale = Locale(identifier: "en_US")
        return f.string(from: NSNumber(value: n)) ?? "\(n)"
    }

    static func reglas(_ r: ResumenReglas, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> Reglas {
        let cal = calendario(zona)
        let hoy = cal.startOfDay(for: ahora)
        let filas = (r.reglas ?? []).map { g -> Regla in
            let modo = g.modo ?? "apagada"
            let evaluadas = g.total?.evaluadas ?? 0
            let veces = modo == "activa" ? (g.total?.aplicadas ?? 0) : (g.total?.choques ?? 0)
            let dias = g.dias ?? 0
            let transcurridos: Int? = dia(g.desde, zona: zona).map {
                max(0, cal.dateComponents([.day], from: cal.startOfDay(for: $0), to: hoy).day ?? 0)
            }
            let cuenta: String
            if modo == "activa" {
                cuenta = veces == 1 ? "actuó 1 vez" : "actuó \(miles(veces)) veces"
            } else if evaluadas == 0 {
                cuenta = "todavía no hay nada contado"
            } else if veces == 0 {
                cuenta = "no habría hecho falta en \(miles(evaluadas)) \(evaluadas == 1 ? "caso" : "casos")"
            } else if veces == 1 {
                cuenta = "habría actuado 1 vez"
            } else {
                cuenta = "habría actuado \(miles(veces)) veces"
            }
            let avance: String
            if modo == "activa" {
                avance = "Activa"
            } else if modo == "apagada" {
                avance = "Apagada"
            } else if let t = transcurridos {
                avance = t >= dias ? "\(dias) días cumplidos" : "\(t) de \(dias) días"
            } else {
                avance = "sin fecha de inicio"
            }
            return Regla(
                clave: g.clave ?? "",
                titulo: titulosRegla[g.clave ?? ""] ?? (g.descripcion ?? ""),
                modo: modo,
                cuenta: cuenta,
                avance: avance,
                lista: g.listoParaDecidir == true
            )
        }
        return Reglas(
            botonRojo: r.todasApagadas == true,
            filas: filas,
            aprendiendo: filas.filter { $0.modo == "aprendizaje" }.count,
            listas: filas.filter(\.lista).count
        )
    }

    // MARK: Lo que espera tu aprobación

    private static let nombres: [String: (String, String)] = [
        "evidencia": ("Una evidencia espera revisión", "evidencias esperan revisión"),
        "viatico": ("Un viático espera respuesta", "viáticos esperan respuesta"),
        "flujo": ("Una firma de flujo espera", "firmas de flujo esperan"),
        "rh": ("Un cambio de personal espera", "cambios de personal esperan"),
        "herramienta": ("Una solicitud de herramienta espera", "solicitudes de herramienta esperan"),
        "baja": ("Una baja espera aprobación", "bajas esperan aprobación"),
        "gasto": ("Un gasto espera aprobación", "gastos esperan aprobación"),
        "horas_extra": ("Una solicitud de horas extra espera", "solicitudes de horas extra esperan"),
        "multa": ("Una multa espera autorización", "multas esperan autorización"),
        "pago": ("Un pago sigue en borrador", "pagos siguen en borrador"),
    ]

    private static func unDecimal(_ h: Double) -> Double { (h * 10).rounded() / 10 }

    static func horasTexto(_ h: Double) -> String {
        let r = unDecimal(h)
        let texto = r.truncatingRemainder(dividingBy: 1) == 0 ? "\(Int(r))" : "\(r)"
        return "\(texto) h de jornada"
    }

    struct Grupo: Identifiable, Equatable {
        let fuente: String
        let titulo: String
        let horas: [Double]
        let masVieja: Double
        let nota: String
        let soloSeCuenta: Bool
        var id: String { fuente }
    }

    struct Atoradas: Equatable {
        let grupos: [Grupo]
        let total: Int
        let masVieja: Double
        let avisa: Bool
        let horasAviso: Double
        let horasSuperior: Double
    }

    static func atoradas(_ e: ResumenEscalacion) -> Atoradas {
        var avisa: [String: Bool] = [:]
        for f in e.fuentes ?? [] { avisa[f.fuente ?? ""] = f.avisa != false }
        let cosas = e.atoradas ?? []
        var orden: [String] = []
        var porFuente: [String: [CosaAtorada]] = [:]
        for c in cosas {
            let f = c.fuente ?? ""
            if porFuente[f] == nil { orden.append(f) }
            porFuente[f, default: []].append(c)
        }
        let grupos = orden.map { fuente -> Grupo in
            let lista = porFuente[fuente] ?? []
            let horas = lista.map { unDecimal($0.horasHabiles ?? 0) }.sorted()
            let vieja = lista.map { $0.horasHabiles ?? 0 }.max() ?? 0
            let (una, varias) = nombres[fuente] ?? ("Una cosa espera", "cosas esperan")
            let sinQuien = lista.contains { c in (c.alertas ?? []).contains { $0 == "sin_aprobador" || $0 == "sin_superior" } }
            return Grupo(
                fuente: fuente,
                titulo: lista.count == 1 ? una : "\(lista.count) \(varias)",
                horas: horas,
                masVieja: vieja,
                nota: "\(lista.count == 1 ? "Lleva" : "La más vieja lleva") \(horasTexto(vieja))\(sinQuien ? " · nadie tiene asignado decidirla" : "")",
                soloSeCuenta: avisa[fuente] == false
            )
        }.sorted { $0.masVieja > $1.masVieja }
        return Atoradas(
            grupos: grupos,
            total: cosas.count,
            masVieja: grupos.first?.masVieja ?? 0,
            avisa: e.modo == "activo",
            horasAviso: e.config?.horasAviso ?? 8,
            horasSuperior: e.config?.horasSuperior ?? 24
        )
    }

    // MARK: Salud

    private static let saludOrden: [(String, String)] = [
        ("integra-push", "Integra: eventos"), ("integra-sync", "Integra: lectura"), ("ia", "IA"), ("disco", "Disco del servidor"),
        ("tareas", "Tareas programadas"), ("respaldo", "Respaldo"), ("cola", "Cola de trabajos"), ("ct", "Catálogo de CT"),
    ]

    struct Salud: Identifiable, Equatable {
        let id: String
        let titulo: String
        let estado: String
        let palabra: String
        let detalle: String
    }

    static func salud(_ s: [String: CheckSalud]) -> [Salud] {
        let peso = ["rojo": 0, "aviso": 1, "ok": 2]
        let filas = saludOrden.compactMap { par -> Salud? in
            guard let c = s[par.0] else { return nil }
            let estado = (c.estado == "rojo" || c.estado == "aviso") ? c.estado! : "ok"
            let d = c.detalle ?? ""
            let palabra = estado == "rojo" ? "Mal" : (estado == "aviso" ? "Revisar" : "Bien")
            return Salud(id: par.0, titulo: par.1, estado: estado, palabra: palabra,
                         detalle: d.isEmpty ? "" : d.prefix(1).uppercased() + d.dropFirst() + ".")
        }
        // Orden estable: lo malo arriba, y entre iguales el orden de la lista.
        return filas.enumerated().sorted { a, b in
            let pa = peso[a.element.estado] ?? 2, pb = peso[b.element.estado] ?? 2
            return pa != pb ? pa < pb : a.offset < b.offset
        }.map(\.element)
    }

    // MARK: Las tres preguntas

    struct Respuesta: Equatable {
        let cifra: String
        let unidad: String
        let detalle: String
        let alerta: Bool
    }

    struct Tres: Equatable {
        let encontro: Respuesta?
        let hizo: Respuesta?
        let espera: Respuesta?
    }

    static func tres(_ r: ResumenControl, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> Tres {
        let h = bloque(r.hallazgos).datos.map { hallazgos($0, ahora: ahora, zona: zona) }
        let g = bloque(r.reglas).datos.map { reglas($0, ahora: ahora, zona: zona) }
        let a = bloque(r.escalacion).datos.map { atoradas($0) }
        let activas = g?.filas.filter { $0.modo == "activa" }.count ?? 0

        let encontro = h.map { it in
            Respuesta(
                cifra: "\(it.filas.count)",
                unidad: it.filas.count == 1 ? "regla rota" : "reglas rotas",
                detalle: it.filas.isEmpty
                    ? "Las \(it.reglas) reglas se cumplen"
                    : "\(it.importantes) \(it.importantes == 1 ? "importante" : "importantes") · de \(it.reglas) reglas",
                alerta: it.importantes > 0
            )
        }
        let hizo = g.map { it -> Respuesta in
            let detalle: String
            if it.botonRojo {
                detalle = "Las reglas nuevas están apagadas"
            } else if it.aprendiendo == 0 {
                detalle = "Ninguna regla aprendiendo"
            } else {
                let listas: String
                switch it.listas {
                case 0: listas = "ninguna lista"
                case 1: listas = "1 lista para decidir"
                default: listas = "\(it.listas) listas para decidir"
                }
                detalle = "\(it.aprendiendo) \(it.aprendiendo == 1 ? "regla aprendiendo" : "reglas aprendiendo"), \(listas)"
            }
            return Respuesta(cifra: "\(activas)", unidad: activas == 1 ? "regla activa" : "reglas activas", detalle: detalle, alerta: false)
        }
        var espera: Respuesta?
        // Solo lo que se decide desde el teléfono (aprobaciones detenidas), igual que en Android: los pendientes de ingeniería
        // que manda la API (`pendientes`) ni se cuentan ni se enseñan aquí.
        if let a {
            let detalle: String
            if a.total > 0 {
                detalle = "\(a.total) \(a.total == 1 ? "atorada" : "atoradas") en aprobaciones · la más vieja, \(horasTexto(a.masVieja))"
            } else {
                detalle = "Nada espera tu aprobación"
            }
            espera = Respuesta(
                cifra: "\(a.total)",
                unidad: a.total == 1 ? "pendiente" : "pendientes",
                detalle: detalle,
                alerta: a.total > 0
            )
        }
        return Tres(encontro: encontro, hizo: hizo, espera: espera)
    }

    enum NivelPlazo { case enTiempo, aviso, vencido }

    /// El plazo en palabras, igual que en Android: «Dentro del plazo», «Pasó 8 h», «Pasó el plazo de 24 h».
    static func plazo(masVieja: Double, horasAviso: Double, horasSuperior: Double) -> (nivel: NivelPlazo, texto: String) {
        if masVieja >= horasSuperior { return (.vencido, "Pasó el plazo de \(Int(horasSuperior)) h") }
        if masVieja >= horasAviso { return (.aviso, "Pasó \(Int(horasAviso)) h") }
        return (.enTiempo, "Dentro del plazo")
    }

    /// Qué pasa con lo detenido, en una frase y sin hablar de «escalación».
    static func explicacionAvisos(_ a: Atoradas) -> String {
        a.avisa
            ? "Pasadas \(Int(a.horasAviso)) h sin respuesta se avisa a quien aprueba, y a las \(Int(a.horasSuperior)) h, a su superior. Cuenta solo horas de trabajo."
            : "Los avisos automáticos están apagados: por ahora no se avisa a nadie. Cuenta solo horas de trabajo."
    }

    /// ¿El botón rojo está oprimido? Lo dicen los dos bloques que lo leen; basta con uno.
    static func botonRojo(_ r: ResumenControl) -> Bool {
        r.funciones?.datos?.botonRojo == true || r.reglas?.datos?.todasApagadas == true
    }

    static func palabraPosicion(_ p: String?) -> String {
        switch p {
        case "observar": return "Observar"
        case "activo": return "Activo"
        default: return "Apagado"
        }
    }

    /// Fecha de un pendiente que espera tu aprobación (AAAA-MM-DD).
    static func desdeDia(_ s: String?) -> String {
        guard let d = dia(s, zona: zonaMexico) else { return "" }
        let c = calendario(zonaMexico).dateComponents([.month, .day], from: d)
        return "desde el \(c.day ?? 1) \(meses[(c.month ?? 1) - 1])"
    }
}
