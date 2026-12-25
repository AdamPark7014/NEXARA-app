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

    // MARK: Los casos de cada fila

    /// Un registro concreto dentro de una fila: con `ruta`, tocarlo lo abre en su módulo de la app.
    struct Caso: Identifiable, Equatable {
        let id: String
        let titulo: String
        let detalle: String
        let ruta: String?
    }

    /// Lo que la app sí tiene como pantalla; lo demás se lee aquí y no se ofrece abrirlo.
    private static let rutasEnApp = [
        "/erp/actividades/", "/erp/cotizaciones/", "/erp/proyectos/", "/erp/vehiculos/", "/erp/finance/viatics",
        "/erp/finance/expenses", "/erp/finance/employee-payments", "/erp/approvals", "/erp/almacen/herramientas",
    ]

    static func rutaEnApp(_ ruta: String?) -> String? {
        guard let r = ruta?.trimmingCharacters(in: .whitespacesAndNewlines) else { return nil }
        return rutasEnApp.contains { r.hasPrefix($0) } ? r : nil
    }

    private static let nombresDeRegistro: [(String, String)] = [
        ("/erp/actividades/", "Actividad"), ("/erp/cotizaciones/", "Cotización"), ("/erp/proyectos/", "Proyecto"),
        ("/erp/vehiculos/", "Vehículo"), ("/erp/finance/viatics", "Viático"), ("/erp/finance/expenses", "Gasto"), ("/erp/hr/", "Persona"),
    ]

    static func nombreDeRegistro(_ id: Int, ruta: String?) -> String {
        let nombre = nombresDeRegistro.first { ruta?.hasPrefix($0.0) == true }?.1 ?? "Registro"
        return "\(nombre) #\(id)"
    }

    /// Una evidencia se revisa en su actividad: la API liga a la lista completa y su título trae el número.
    static func rutaDeAtorada(fuente: String?, titulo: String?, ruta: String?) -> String? {
        if fuente == "evidencia", let titulo,
           let r = titulo.range(of: "actividad #[0-9]+", options: [.regularExpression, .caseInsensitive]) {
            return "/erp/actividades/\(titulo[r].filter(\.isNumber))/evidencias"
        }
        return rutaEnApp(ruta)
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
        let casos: [Caso]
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
                hace: desde != nil ? "sin corregir \(haceDias(diasDesde(desde, ahora: ahora, zona: zona)))" : "",
                casos: (g.muestra ?? []).compactMap { m in
                    m.id.map { Caso(id: "\(id)-\($0)", titulo: nombreDeRegistro($0, ruta: m.ruta), detalle: "", ruta: rutaEnApp(m.ruta)) }
                }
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
        "viatico": ("Un viático espera aprobación", "viáticos esperan aprobación"),
        "flujo": ("Una aprobación espera tu respuesta", "aprobaciones esperan tu respuesta"),
        "rh": ("Un cambio de personal espera aprobación", "cambios de personal esperan aprobación"),
        "herramienta": ("Una solicitud de herramienta espera aprobación", "solicitudes de herramienta esperan aprobación"),
        "baja": ("Una baja espera aprobación", "bajas esperan aprobación"),
        "gasto": ("Un gasto espera aprobación", "gastos esperan aprobación"),
        "horas_extra": ("Una solicitud de horas extra espera aprobación", "solicitudes de horas extra esperan aprobación"),
        "multa": ("Una multa espera aprobación", "multas esperan aprobación"),
        "pago": ("Un pago sigue sin aprobar", "pagos siguen sin aprobar"),
    ]

    private static func unDecimal(_ h: Double) -> Double { (h * 10).rounded() / 10 }

    /// Cuánto lleva algo detenido, en palabras de dirección, igual que en Android: «menos de 1 h», «12 h», «más de 3 días».
    static func llevaTexto(_ horas: Double) -> String {
        let h = max(0, horas)
        if h < 1 { return "menos de 1 h" }
        if h < 24 { return "\(Int(h)) h" }
        let dias = Int(h / 24)
        return "más de \(dias) \(dias == 1 ? "día" : "días")"
    }

    struct Grupo: Identifiable, Equatable {
        let fuente: String
        let titulo: String
        let horas: [Double]
        let masVieja: Double
        let nota: String
        let soloSeCuenta: Bool
        let casos: [Caso]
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
                nota: "\(lista.count == 1 ? "Lleva" : "La más vieja lleva") \(llevaTexto(vieja))\(sinQuien ? " · nadie tiene asignado aprobarla" : "")",
                soloSeCuenta: avisa[fuente] == false,
                // Una API anterior no manda el título: sin él no hay nada que enseñar al abrir la fila.
                casos: lista.sorted { ($0.horasHabiles ?? 0) > ($1.horasHabiles ?? 0) }.compactMap { c -> Caso? in
                    guard let t = c.titulo, !t.isEmpty else { return nil }
                    return Caso(id: "\(fuente)-\(c.id ?? 0)", titulo: t, detalle: "Lleva \(llevaTexto(c.horasHabiles ?? 0))",
                                ruta: rutaDeAtorada(fuente: fuente, titulo: t, ruta: c.ruta))
                }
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

    /// Lo que dice la fila «Servidor y servicios» cerrada. `alerta`: ¿hay algo que ver?
    static func resumenSalud(_ s: [Salud]) -> (texto: String, alerta: Bool) {
        let mal = s.filter { $0.estado == "rojo" }.count
        let revisar = s.filter { $0.estado == "aviso" }.count
        if s.isEmpty { return ("Sin datos", false) }
        if mal > 0 { return ("\(mal) con falla", true) }
        if revisar > 0 { return ("\(revisar) por revisar", true) }
        return ("Todo bien", false)
    }

    /// Funciones de Nexara y reglas en prueba, en una sola lista: su nombre y cómo van.
    static func automaticas(_ r: ResumenControl, ahora: Date, zona: TimeZone = ControlRules.zonaMexico) -> [Caso] {
        let funciones = (bloque(r.funciones).datos?.funciones ?? []).map {
            Caso(id: "f-\($0.clave ?? "")", titulo: $0.titulo ?? "", detalle: palabraPosicion($0.posicion), ruta: nil)
        }
        let enPrueba = (bloque(r.reglas).datos.map { reglas($0, ahora: ahora, zona: zona).filas } ?? []).map { g in
            Caso(id: "r-\(g.clave)", titulo: g.titulo,
                 detalle: [g.modo == "aprendizaje" ? "En prueba" : "", g.avance, g.cuenta].filter { !$0.isEmpty }.joined(separator: " · "), ruta: nil)
        }
        return (funciones + enPrueba).filter { !$0.titulo.isEmpty }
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

        func cuenta(_ n: Int, _ uno: String, _ varios: String) -> String { "\(n) \(n == 1 ? uno : varios)" }

        let encontro = h.map { it in
            Respuesta(
                cifra: "\(it.filas.count)",
                unidad: it.filas.count == 1 ? "dato por corregir" : "datos por corregir",
                detalle: it.filas.isEmpty ? "todo en orden" : (it.importantes == 0 ? "ninguno importante" : cuenta(it.importantes, "importante", "importantes")),
                alerta: it.importantes > 0
            )
        }
        let hizo = g.map { it -> Respuesta in
            let detalle: String
            if it.botonRojo {
                detalle = "en pausa"
            } else if it.listas > 0 {
                detalle = cuenta(it.listas, "lista para activar", "listas para activar")
            } else if it.aprendiendo > 0 {
                detalle = "\(it.aprendiendo) en prueba"
            } else {
                detalle = "nada en prueba"
            }
            return Respuesta(cifra: "\(activas)", unidad: activas == 1 ? "función activa" : "funciones activas", detalle: detalle, alerta: false)
        }
        // Solo lo que se decide desde el teléfono (aprobaciones detenidas), igual que en Android: los pendientes de ingeniería
        // que manda la API (`pendientes`) ni se cuentan ni se enseñan aquí.
        let espera = a.map { it in
            Respuesta(
                cifra: "\(it.total)",
                unidad: it.total == 1 ? "aprobación detenida" : "aprobaciones detenidas",
                detalle: it.total == 0 ? "nada detenido" : cuenta(it.total, "detenida", "detenidas"),
                alerta: it.total > 0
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
