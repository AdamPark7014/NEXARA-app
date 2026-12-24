import Foundation

/// Supervisión: el plan de mañana y el cierre del día — espejo de `SupervisionRules.kt` (mismos textos y casos).
enum SupervisionReglas {
    static let maxRenglones = 200
    static let minActividad = 3
    static let prioridades: [(valor: String, texto: String)] = [
        (valor: "alta", texto: "Prioridad alta"), (valor: "media", texto: "Prioridad media"), (valor: "baja", texto: "Prioridad baja"),
    ]

    // MARK: El día

    private static func calendario() -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }

    private static func formato(_ patron: String, _ region: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: region)
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = patron
        return f
    }

    private static func fecha(_ dia: String) -> Date? { formato("yyyy-MM-dd", "en_US_POSIX").date(from: dia) }

    /// «Mañana» para el plan es el siguiente día de lunes a viernes, como la web.
    static func siguienteHabil(_ hoy: String) -> String {
        var d = HorariosReglas.sumar(hoy, 1)
        for _ in 0..<2 {
            guard let f = fecha(d), calendario().isDateInWeekend(f) else { break }
            d = HorariosReglas.sumar(d, 1)
        }
        return d
    }

    /// «Hoy, jueves 24» · «Mañana, viernes 25» · «Lunes 28 de diciembre».
    static func tituloDia(_ dia: String, hoy: String) -> String {
        switch dia {
        case hoy: return "Hoy, " + HorariosReglas.dia(dia)
        case HorariosReglas.sumar(hoy, 1): return "Mañana, " + HorariosReglas.dia(dia)
        case HorariosReglas.sumar(hoy, -1): return "Ayer, " + HorariosReglas.dia(dia)
        default:
            guard let f = fecha(dia) else { return dia }
            let t = formato("EEEE d 'de' MMMM", "es_MX").string(from: f)
            return t.prefix(1).uppercased() + t.dropFirst()
        }
    }

    // MARK: Qué ve cada quien

    /// Manda su plan o recibe el de su gente. Dirección solo recibe cierres.
    static func vePlan(_ p: PlanesSupervision) -> Bool { p.rol == "supervisor" || p.puedeEnviar == true }

    static func veCierre(_ p: PlanesSupervision) -> Bool { p.puedeCerrar == true }

    static func planPropio(_ p: PlanesSupervision) -> PlanDiario? { (p.rol == "supervisor" ? p.propios : p.planes)?.first }

    static func renglones(de plan: PlanDiario?) -> [PlanRenglon] { plan?.renglones ?? plan?.renglonesJson ?? [] }

    /// Con una actividad ya creada el servidor no deja mandarlo otra vez ni devolverlo.
    static func yaTieneActividades(_ plan: PlanDiario?) -> Bool {
        plan?.estado == "PROGRAMADO" || renglones(de: plan).contains { $0.actividadCreadaId != nil }
    }

    static func porProgramar(_ plan: PlanDiario) -> Int {
        plan.estado == "DEVUELTO" ? 0 : renglones(de: plan).filter { $0.actividadCreadaId == nil }.count
    }

    static func estado(_ plan: PlanDiario) -> (texto: String, tono: NxTone) {
        if plan.estado == "DEVUELTO" { return ("Devuelto", .warning) }
        guard plan.estado == "PROGRAMADO" else { return ("Enviado", .info) }
        return porProgramar(plan) > 0 ? ("Programado en parte", .info) : ("Programado", .success)
    }

    // MARK: Armar el plan

    private static func limpio(_ t: String?) -> String { (t ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func palabras(_ t: String?) -> [String] {
        limpio(t).folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased().split(whereSeparator: { $0.isWhitespace }).map(String.init)
    }

    /// «Ana», «Ana López» o el nombre completo; si dos personas coinciden no se adivina.
    static func persona(_ nombre: String, en equipo: [PersonaSupervision]) -> PersonaSupervision? {
        let buscado = palabras(nombre)
        guard !buscado.isEmpty else { return nil }
        let iguales = equipo.filter { palabras($0.nombre) == buscado }
        if iguales.count == 1 { return iguales[0] }
        let parecidos = equipo.filter { p in
            let suyas = palabras(p.nombre)
            return buscado.allSatisfy { suyas.contains($0) }
        }
        return parecidos.count == 1 ? parecidos[0] : nil
    }

    /// Una línea, un renglón: «Ana: instalar 4 cámaras». Solo se separa si el nombre es de alguien del equipo; si no, la línea
    /// entera es la actividad («Revisar aire-acondicionado» no es de una persona llamada «Revisar aire»).
    static func separar(_ texto: String, equipo: [PersonaSupervision], nuevoId: () -> String) -> [PlanRenglon] {
        texto.components(separatedBy: .newlines).map { limpio($0) }.filter { !$0.isEmpty }.map { linea in
            var r = PlanRenglon(id: nuevoId(), actividad: String(linea.prefix(500)), prioridad: "media")
            if let corte = linea.firstIndex(where: { ":-–—".contains($0) }) {
                let que = limpio(String(linea[linea.index(after: corte)...]))
                let nombre = limpio(String(linea[..<corte]))
                if nombre.count >= 2, !que.isEmpty, let p = persona(nombre, en: equipo) {
                    r.personaId = p.id
                    r.personaNombre = p.nombre
                    r.actividad = String(que.prefix(500))
                }
            }
            return r
        }
    }

    static func falta(en r: PlanRenglon) -> String? {
        if r.personaId == nil { return "Elige quién lo hace" }
        if limpio(r.actividad).count < minActividad { return "Escribe qué va a hacer" }
        return nil
    }

    /// Lo que impide mandar el plan; nil = se puede. Sin persona el supervisor no podría programarlo.
    static func faltaParaEnviar(_ renglones: [PlanRenglon]) -> String? {
        if renglones.isEmpty { return "Agrega al menos una actividad" }
        if renglones.count > maxRenglones { return "El plan admite hasta \(maxRenglones) actividades" }
        let incompletos = renglones.filter { falta(en: $0) != nil }.count
        if incompletos == 1 { return "A una actividad le falta quién o qué. Tócala para completarla." }
        if incompletos > 1 { return "A \(incompletos) actividades les falta quién o qué. Tócalas para completarlas." }
        return nil
    }

    /// «Ana López · 09:00 · IPADE · Prioridad alta»
    static func detalle(_ r: PlanRenglon) -> String {
        let quien = limpio(r.personaNombre)
        var partes = [quien.isEmpty ? "Falta elegir quién" : quien]
        let hora = limpio(r.horarioEstimado)
        if !hora.isEmpty { partes.append(hora) }
        if let liga = liga(de: r) { partes.append(liga) }
        if r.prioridad == "alta" { partes.append("Prioridad alta") }
        return partes.joined(separator: " · ")
    }

    /// El proyecto manda sobre el cliente: ya dice de quién es.
    static func liga(de r: PlanRenglon) -> String? {
        let proyecto = limpio(r.proyectoNombre)
        if !proyecto.isEmpty { return proyecto }
        let cliente = limpio(r.clienteNombre)
        return cliente.isEmpty ? nil : cliente
    }

    // MARK: Programar

    static func actividades(_ n: Int) -> String { n == 1 ? "1 actividad" : "\(n) actividades" }

    /// Lo que se le dice a quien tocó «Programar todo». Un fallo no esconde lo que sí salió.
    static func resultado(_ resultados: [ResultadoProgramar], renglones: [PlanRenglon]) -> String {
        let fallas = resultados.filter { !limpio($0.error).isEmpty }
        let hechas = resultados.filter { $0.actividadId != nil }.count
        guard let primera = fallas.first else {
            return hechas == 1 ? "Actividad programada. Ya le avisamos." : "\(actividades(hechas)) programadas. Ya les avisamos."
        }
        let cual = String(limpio(renglones.first { $0.id == primera.renglonId }?.actividad).prefix(60))
        let porQue = [cual, limpio(primera.error)].filter { !$0.isEmpty }.joined(separator: ": ")
        let mas = fallas.count > 1 ? " Y \(fallas.count - 1) más." : ""
        let si = hechas > 0 ? "\(hechas == 1 ? "Quedó" : "Quedaron") \(actividades(hechas)). " : ""
        let cuantas = fallas.count == 1 ? "una" : String(fallas.count)
        return "\(si)No se pudo \(cuantas). \(porQue).\(mas)".replacingOccurrences(of: "..", with: ".")
    }

    // MARK: Cierre

    /// (clave del servidor, etiqueta) en el orden de la web.
    static let cifras: [(clave: String, etiqueta: String)] = [
        (clave: "programadas", etiqueta: "programadas"), (clave: "terminadas", etiqueta: "cumplidas"),
        (clave: "en_revision", etiqueta: "en revisión"), (clave: "no_cumplidas", etiqueta: "no cumplidas"),
        (clave: "sin_empezar", etiqueta: "sin empezar"), (clave: "en_curso", etiqueta: "en curso"),
        (clave: "checadas", etiqueta: "checaron"), (clave: "retardos", etiqueta: "con retardo"), (clave: "faltas", etiqueta: "faltaron"),
    ]

    /// «3 programadas · 2 cumplidas · 1 sin empezar»; sin ceros.
    static func resumen(de p: PersonaCierre) -> String {
        let cuentas: [(n: Int?, una: String, varias: String)] = [
            (n: p.programadas, una: "programada", varias: "programadas"), (n: p.terminadas, una: "cumplida", varias: "cumplidas"),
            (n: p.enRevision, una: "en revisión", varias: "en revisión"), (n: p.noCumplidas, una: "no cumplida", varias: "no cumplidas"),
            (n: p.sinEmpezar, una: "sin empezar", varias: "sin empezar"), (n: p.enCurso, una: "en curso", varias: "en curso"),
        ]
        let partes = cuentas.compactMap { c -> String? in
            guard let n = c.n, n > 0 else { return nil }
            return "\(n) \(n == 1 ? c.una : c.varias)"
        }
        return partes.isEmpty ? "Sin actividades" : partes.joined(separator: " · ")
    }

    /// «Faltó», «12 min tarde», «No checó»; nil = llegó a tiempo.
    static func asistencia(_ p: PersonaCierre) -> String? {
        if p.falta == true { return "Faltó" }
        if p.retardo == true { return "\(p.minutosTarde ?? 0) min tarde" }
        return p.checo == true ? nil : "No checó"
    }

    static func planVsReal(_ p: PlanVsReal?) -> String? {
        guard let p, let total = p.planificados, total > 0 else { return nil }
        let sin = p.sinProgramar ?? 0
        return "Del plan se cumplieron \(p.cumplidos ?? 0) de \(total)" + (sin > 0 ? " · \(sin) sin programar" : "")
    }
}
