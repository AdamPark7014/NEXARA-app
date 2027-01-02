import Foundation

/// De qué es un renglón: las horas caen en un proyecto, en un cliente de Servicios o en ninguno.
enum QueEs: String, CaseIterable {
    case proyecto = "Proyecto", servicio = "Servicio", interno = "Interna"
}

/// Alguien del equipo y lo que tiene ese día; `libre` = nada todavía.
struct GenteDelDia: Identifiable {
    let persona: PersonaSupervision
    let tiene: [String]
    let libre: Bool

    var id: Int { persona.id }
}

/// Supervisión: el plan de mañana y el cierre del día — espejo de `SupervisionRules.kt` (mismos textos y casos).
enum SupervisionReglas {
    typealias Marca = (texto: String, tono: NxTone)

    static let maxRenglones = 200
    static let maxTexto = 6000
    static let minActividad = 3
    static let prioridades: [(valor: String, texto: String)] = [
        (valor: "alta", texto: "Prioridad alta"), (valor: "media", texto: "Prioridad media"), (valor: "baja", texto: "Prioridad baja"),
    ]

    // MARK: El día y la hora

    private static func calendario() -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }

    private static func formato(_ patron: String, _ region: String, zona: String = "UTC") -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: region)
        f.timeZone = TimeZone(identifier: zona)
        f.dateFormat = patron
        return f
    }

    private static func fecha(_ dia: String) -> Date? { formato("yyyy-MM-dd", "en_US_POSIX").date(from: dia) }

    /// El siguiente día de lunes a viernes. Los festivos los sabe el servidor: esto solo sirve si no contesta.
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

    /// Primera hora que trae un texto, en minutos del día; nil si no trae.
    private static func minutos(_ texto: String?) -> Int? {
        guard let texto, let r = texto.range(of: #"\d{1,2}:\d{2}"#, options: .regularExpression) else { return nil }
        let p = texto[r].split(separator: ":").compactMap { Int($0) }
        guard p.count == 2, p[0] <= 23, p[1] <= 59 else { return nil }
        return p[0] * 60 + p[1]
    }

    private static func corta(_ m: Int) -> String { String(format: "%d:%02d", m / 60, m % 60) }

    /// `HH:MM` de la primera hora que trae un texto.
    static func hora(de texto: String?) -> String? { minutos(texto).map { String(format: "%02d:%02d", $0 / 60, $0 % 60) } }

    /// «8:30 a 15:00», «8:30» o lo que hayan escrito.
    static func horario(_ r: PlanRenglon) -> String? {
        let escrito = limpio(r.horarioEstimado)
        guard let desde = minutos(escrito) else { return escrito.isEmpty ? nil : escrito }
        if let hasta = minutos(r.horarioFin) { return "\(corta(desde)) a \(corta(hasta))" }
        return escrito.count <= 5 ? corta(desde) : escrito
    }

    /// «9:05» → «09:05»: en 24 h, como toda la app.
    static func enHoras(_ hhmm: String?) -> String {
        guard let m = minutos(hhmm) else { return "" }
        return String(format: "%02d:%02d", m / 60, m % 60)
    }

    /// Qué hacer con el plan de `dia`: se manda el día hábil anterior antes de `horaPlan`; pasada esa hora ya no se dice «antes de».
    static func entregaDelPlan(_ dia: String?, horaPlan: String?, hoy: String, ahora: Date, seEspera: Bool = true) -> String {
        if !seEspera { return "Agrega lo que se va a hacer ese día, si te sirve. No es obligatorio." }
        guard minutos(horaPlan) != nil else { return "Agrega lo que se va a hacer ese día y mándalo." }
        if yaVencio(dia, horaPlan: horaPlan, hoy: hoy, ahora: ahora) {
            return "Era para antes de las \(enHoras(horaPlan)). Agrega lo que se va a hacer y mándalo ya."
        }
        // Del lunes se avisa el viernes: se dice qué día vence, no solo la hora.
        if dia == siguienteHabil(hoy) {
            return "Agrega lo que se va a hacer ese día y mándalo hoy antes de las \(enHoras(horaPlan))."
        }
        return "Agrega lo que se va a hacer ese día y mándalo un día hábil antes, a más tardar a las \(enHoras(horaPlan))."
    }

    /// El plan de `dia` se manda el día hábil anterior antes de `horaPlan`: ¿ya pasó esa hora?
    static func yaVencio(_ dia: String?, horaPlan: String?, hoy: String, ahora: Date) -> Bool {
        guard let dia, !dia.isEmpty, let limite = minutos(horaPlan) else { return false }
        let van = minutos(formato("HH:mm", "en_US_POSIX", zona: "America/Mexico_City").string(from: ahora)) ?? 0
        return dia <= hoy || (dia == siguienteHabil(hoy) && van >= limite)
    }

    /// La hora de México de un momento: «4:52 p.m.»
    static func horaDelDia(_ iso: String?) -> String {
        guard let iso else { return "" }
        let conMs = ISO8601DateFormatter()
        conMs.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let d = conMs.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return "" }
        return enHoras(formato("HH:mm", "en_US_POSIX", zona: "America/Mexico_City").string(from: d))
    }

    // MARK: Qué ve cada quien

    static func vePlan(_ p: PlanesSupervision) -> Bool {
        p.rol == "supervisor" || p.puedeEnviar == true || !(p.porDecidir ?? []).isEmpty
    }

    /// Quien tiene gente a cargo ve cómo cerró, aunque el cierre lo entregue otro.
    static func veCierre(_ p: PlanesSupervision) -> Bool { p.rol == "supervisor" }

    /// Arma su plan y se lo manda a quien programa. El supervisor general lo anota y lo programa él mismo.
    static func mandaElSuyo(_ p: PlanesSupervision) -> Bool { p.puedeEnviar == true && p.puedeCerrar != true }

    static func planPropio(_ p: PlanesSupervision) -> PlanDiario? { p.propios?.first }

    /// Quien solo manda el suyo también lo recibe en `planes`: aquí van los que se programan.
    static func recibidos(_ p: PlanesSupervision) -> [PlanDiario] { p.rol == "supervisor" ? (p.planes ?? []) : [] }

    static func faltanPorMandar(_ p: PlanesSupervision, yo: Int) -> [Coordinador] {
        (p.coordinadores ?? []).filter { $0.estado == "FALTA" && $0.id != yo }
    }

    /// El que se ve abierto: el que se tocó, si no el primero sin programar.
    static func abierto(_ recibidos: [PlanDiario], elegido: Int?) -> PlanDiario? {
        recibidos.first { $0.id == elegido } ?? recibidos.first { $0.estado == "ENVIADO" } ?? recibidos.first
    }

    /// De quién puede ser un plan que se anota aquí.
    static func autores(_ p: PlanesSupervision, yo: Int) -> [(id: Int, nombre: String)] {
        let mio = p.puedeEnviar == true ? [(id: yo, nombre: "Mi gente directa")] : []
        return mio + (p.coordinadores ?? []).filter { $0.id != yo }.map { (id: $0.id, nombre: $0.nombre ?? "") }
    }

    static func porProgramar(_ plan: PlanDiario) -> [PlanRenglon] { (plan.renglones ?? []).filter { $0.actividadCreadaId == nil } }

    static func estado(_ plan: PlanDiario) -> Marca {
        switch plan.estado {
        case "DEVUELTO": return ("Devuelto", .warning)
        case "PROGRAMADO": return ("Programado", .success)
        default: return ("Por programar", .info)
        }
    }

    /// «3 actividades · llegó a las 4:52 p.m.»
    static func detalle(del plan: PlanDiario, mio: Bool) -> String {
        let total = (plan.renglones ?? []).count
        let listos = total - porProgramar(plan).count
        let cuando = horaDelDia(plan.createdAt)
        var partes = [actividades(total)]
        if plan.estado == "DEVUELTO" {
            partes.append("lo está corrigiendo")
        } else if listos > 0 && listos < total {
            partes.append(listos == 1 ? "1 ya programada" : "\(listos) ya programadas")
        } else if !cuando.isEmpty {
            partes.append("\(mio ? "anotado" : "llegó") a las \(cuando)")
        }
        return partes.joined(separator: " · ")
    }

    /// `venceA`: la hora en que se entregaba, si ya pasó; quien espera el plan ve lo mismo que quien lo debe.
    static func detalle(deQuienFalta c: Coordinador, venceA: String? = nil) -> String {
        let aviso = horaDelDia(c.recordadoAt)
        let hora = enHoras(venceA)
        let falta = hora.isEmpty ? "Aún no manda su plan" : "Debía mandarlo antes de las \(hora)"
        return aviso.isEmpty ? falta : "\(falta). Se le avisó a las \(aviso)"
    }

    // MARK: Un renglón

    private static func limpio(_ t: String?) -> String { (t ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func sinMarcas(_ r: PlanRenglon) -> PlanRenglon {
        var c = r
        c.interna = nil
        c.personaAvatar = nil
        c.seCancelo = nil
        c.ausente = nil
        c.choque = nil
        return c
    }

    /// Copia para corregir. Lo ya guardado sin proyecto ni cliente es interno; lo que propone la IA se pregunta.
    static func borrador(de r: PlanRenglon, revisado: Bool) -> PlanRenglon {
        var c = sinMarcas(r)
        c.horarioEstimado = hora(de: r.horarioEstimado) ?? r.horarioEstimado
        c.interna = revisado && r.proyectoId == nil && r.clienteId == nil && liga(de: r) == nil
        c.actividadCreadaId = nil
        return c
    }

    /// Lo que se manda: sin las marcas de esta pantalla.
    static func paraMandar(_ r: PlanRenglon) -> PlanRenglon {
        var c = sinMarcas(r)
        c.actividad = limpio(r.actividad)
        return c
    }

    static func deQueEs(_ r: PlanRenglon) -> QueEs? {
        if r.proyectoId != nil { return .proyecto }
        if r.clienteId != nil { return .servicio }
        return r.interna == true ? .interno : nil
    }

    /// Lo que le falta para poder mandarlo, junto; nil si está completo.
    static func falta(en r: PlanRenglon) -> String? {
        var faltas: [String] = []
        if r.personaId == nil { faltas.append("la persona") }
        if limpio(r.actividad).count < minActividad { faltas.append("qué va a hacer") }
        if deQueEs(r) == nil { faltas.append("de qué es") }
        return faltas.isEmpty ? nil : "Falta " + enLista(faltas)
    }

    /// La hora de fin va después de la de inicio; nil = está bien.
    static func horaMal(_ r: PlanRenglon) -> String? {
        guard let hasta = minutos(r.horarioFin) else { return nil }
        guard let desde = minutos(r.horarioEstimado) else { return "Pon también la hora de inicio." }
        return hasta > desde ? nil : "La hora de fin va después de la de inicio."
    }

    static func faltaParaEnviar(_ renglones: [PlanRenglon]) -> String? {
        if renglones.isEmpty { return "Agrega al menos una actividad" }
        if renglones.count > maxRenglones { return "El plan admite hasta \(maxRenglones) actividades" }
        let incompletos = renglones.filter { falta(en: $0) != nil }.count
        if incompletos == 1 { return "A una actividad le falta algo. Tócala para completarla." }
        if incompletos > 1 { return "A \(incompletos) actividades les falta algo. Tócalas para completarlas." }
        return nil
    }

    /// «Ana López · 9:00 a 14:00 · IPADE · Prioridad alta»
    static func detalle(_ r: PlanRenglon) -> String {
        let quien = limpio(r.personaNombre)
        return [quien.isEmpty ? "Sin persona" : quien, horario(r), liga(de: r), r.prioridad == "alta" ? "Prioridad alta" : nil]
            .compactMap { $0 }.joined(separator: " · ")
    }

    /// El proyecto manda sobre el cliente: ya dice de quién es.
    static func liga(de r: PlanRenglon) -> String? {
        let proyecto = limpio(r.proyectoNombre)
        if !proyecto.isEmpty { return proyecto }
        let cliente = limpio(r.clienteNombre)
        return cliente.isEmpty ? nil : cliente
    }

    /// Lo que conviene ver de un renglón sin abrirlo.
    static func marca(_ r: PlanRenglon) -> Marca? {
        if r.actividadCreadaId != nil { return ("Programada", .success) }
        if r.personaId == nil { return ("Sin persona", .warning) }
        if r.choque?.negado == true { return ("No se mueve", .danger) }
        if let c = r.choque, c.resuelto != true { return ("Por decidir", .warning) }
        if r.ausente == true { return ("Ausente", .warning) }
        return r.seCancelo == true ? ("Se canceló", .warning) : nil
    }

    /// Lo que hay que saber antes de programarlo, con las palabras de la web.
    static func avisos(_ r: PlanRenglon, dia: String) -> [String] {
        var lista: [String] = []
        if r.actividadCreadaId == nil && r.personaId == nil { lista.append("Falta elegir a la persona.") }
        if r.actividadCreadaId == nil && r.seCancelo == true { lista.append("Su actividad se canceló. Se puede volver a programar.") }
        if r.ausente == true {
            let quien = limpio(r.personaNombre)
            lista.append("\(quien.isEmpty ? "Esa persona" : quien) tiene permiso, vacaciones o falta justificada ese día.")
        }
        guard let c = r.choque else { return lista }
        let proyecto = c.proyecto ?? ""
        if c.negado == true {
            lista.append("\(c.decidio ?? "") dijo que se queda en «\(proyecto)». Elige a otra persona.")
        } else if c.resuelto == true {
            let que = c.decidio.map { "\($0) dijo que sí se mueve." } ?? "Al programarlo se le avisa a su responsable."
            lista.append("Ese día también está en «\(proyecto)». \(que)")
        } else {
            let deciden = (c.deciden ?? []).compactMap { $0.nombre }
            let pueden = deciden.count > 1 ? "pueden" : "puede"
            lista.append("Ya está planeado el \(HorariosReglas.dia(dia)) en «\(proyecto)». Solo lo \(pueden) mover \(enLista(deciden)).")
        }
        return lista
    }

    static func puedeDecirSi(_ r: PlanRenglon) -> Bool {
        guard let c = r.choque, c.puedoDecidir == true else { return false }
        return c.resuelto != true
    }

    static func puedeDecirNo(_ r: PlanRenglon) -> Bool {
        guard let c = r.choque, c.puedoDecidir == true else { return false }
        return c.negado != true && !(c.resuelto == true && c.decidio == nil)
    }

    /// «Ese día ya tiene: Revisar NVR.»
    static func yaTiene(_ personaId: Int?, _ equipo: EquipoSupervision?) -> String? {
        guard let personaId else { return nil }
        let suyo = (equipo?.yaTienen ?? []).filter { $0.personaId == personaId }.compactMap { $0.titulo }
        return suyo.isEmpty ? nil : "Ese día ya tiene: \(suyo.joined(separator: ", "))."
    }

    /// A quién le falta algo ese día: primero quien no tiene nada.
    static func gente(_ equipo: EquipoSupervision, _ renglones: [PlanRenglon]) -> [GenteDelDia] {
        let deEstePlan = Set(renglones.compactMap { $0.actividadCreadaId })
        let todos = (equipo.equipo ?? []).map { p -> GenteDelDia in
            let enPlan = renglones.filter { $0.personaId == p.id }
                .map { r in [horario(r), r.actividad].compactMap { $0 }.joined(separator: " · ") }
            let ya = (equipo.yaTienen ?? []).filter { $0.personaId == p.id && !deEstePlan.contains($0.id ?? 0) }
                .map { t in "Ya tiene: " + [horaDelDia(t.inicio), t.titulo ?? ""].filter { !$0.isEmpty }.joined(separator: " · ") }
            return GenteDelDia(persona: p, tiene: enPlan + ya, libre: enPlan.isEmpty && ya.isEmpty)
        }
        return todos.filter { $0.libre } + todos.filter { !$0.libre }
    }

    /// Encargado de un área sin nadie a su cargo: la lista es solo él, y no se cuenta como gente.
    static func soloYo(_ gente: [GenteDelDia], yo: Int?) -> Bool { gente.allSatisfy { $0.persona.id == yo } }

    /// La lista sobra si es solo él y no tiene nada: «Tu plan», arriba, ya lo dice.
    static func sobraLaLista(_ gente: [GenteDelDia], yo: Int?) -> Bool { soloYo(gente, yo: yo) && gente.allSatisfy { $0.libre } }

    /// Lo que se pierde al vaciar el borrador: solo lo que no se ha mandado.
    static func avisoDeVaciar(_ n: Int) -> String {
        n == 1 ? "Se quita la actividad que no has mandado." : "Se quitan las \(n) actividades que no has mandado."
    }

    static func titulo(deGente gente: [GenteDelDia], yo: Int?) -> String { soloYo(gente, yo: yo) ? "Lo que ya tienes ese día" : "Tu gente" }

    static func pie(deGente gente: [GenteDelDia], yo: Int?) -> String {
        soloYo(gente, yo: yo) ? "" : resumen(deGente: gente)
    }

    static func resumen(deGente gente: [GenteDelDia]) -> String {
        let libres = gente.filter { $0.libre }.count
        return libres == 0 ? "Todos tienen algo para ese día" : "\(libres) de \(gente.count) sin nada para ese día"
    }

    // MARK: Programar

    static func actividades(_ n: Int) -> String { n == 1 ? "1 actividad" : "\(n) actividades" }

    /// Lo que se le dice a quien tocó «Programar todo». Un fallo no esconde lo que sí salió, y cada uno dice por qué.
    static func resultado(_ resultados: [ResultadoProgramar], renglones: [PlanRenglon]) -> (texto: String, bien: Bool) {
        let fallas = resultados.filter { !limpio($0.error).isEmpty }
        let hechas = resultados.filter { $0.actividadId != nil }.count
        if fallas.isEmpty {
            return (hechas == 1 ? "Actividad programada. Ya le avisamos." : "\(actividades(hechas)) programadas. Ya les avisamos.", true)
        }
        let si = hechas > 0 ? "\(hechas == 1 ? "Quedó" : "Quedaron") \(actividades(hechas)). " : ""
        let porQue = fallas.map { f -> String in
            let cual = String(limpio(renglones.first { $0.id == f.renglonId }?.actividad).prefix(60))
            return "«\(cual)»: \(f.error ?? "")"
        }.joined(separator: "\n")
        return ("\(si)No se pudo \(fallas.count == 1 ? "una" : String(fallas.count)).\n\(porQue)", false)
    }

    // MARK: Cierre

    /// Planeado, hecho y fuera de plan. «Hecho» cuenta lo entregado aunque falte revisarlo: la revisión es de su encargado.
    static func cifras(_ totales: [String: Int]) -> [(etiqueta: String, valor: Int)] {
        func n(_ k: String) -> Int { totales[k] ?? 0 }
        return [
            (etiqueta: "Planeado", valor: max(0, n("programadas") - n("fuera_de_plan"))),
            (etiqueta: "Hecho", valor: n("terminadas") + n("en_revision")),
            (etiqueta: "Fuera de plan", valor: n("fuera_de_plan")),
        ]
    }

    private static func contar(_ n: Int?, _ uno: String, _ varios: String) -> String? {
        guard let n, n > 0 else { return nil }
        return "\(n) \(n == 1 ? uno : varios)"
    }

    /// «2 por revisar · 5 checaron · 1 retardo · 1 actividad del plan sin programar»
    static func linea(delDia totales: [String: Int], plan: PlanVsReal?) -> String {
        [
            contar(totales["en_revision"], "por revisar", "por revisar"),
            contar(totales["checadas"], "checó", "checaron"),
            contar(totales["retardos"], "retardo", "retardos"),
            contar(totales["faltas"], "falta", "faltas"),
            contar(plan?.sinProgramar, "actividad del plan sin programar", "actividades del plan sin programar"),
        ].compactMap { $0 }.joined(separator: " · ")
    }

    static func hechas(_ p: PersonaCierre) -> Int { (p.terminadas ?? 0) + (p.enRevision ?? 0) }

    /// Asistencia y lo que no salió, en una línea.
    static func nota(_ p: PersonaCierre) -> String {
        var asistencia: String?
        if p.justificado == true {
            asistencia = "Permiso o falta justificada"
        } else if p.falta == true {
            asistencia = "Faltó"
        } else if p.retardo == true {
            let m = p.minutosTarde ?? 0
            asistencia = m > 0 ? "Llegó \(m) min tarde" : "Llegó tarde"
        }
        return [
            asistencia,
            contar(p.noCumplidas, "no cumplida", "no cumplidas"),
            contar(p.enCurso, "en curso", "en curso"),
            contar(p.sinEmpezar, "sin empezar", "sin empezar"),
        ].compactMap { $0 }.joined(separator: " · ")
    }

    /// Arriba quien no salió como debía, al final quien ya terminó; aparte, quien no tenía nada.
    static func enOrden(_ personas: [PersonaCierre]) -> (con: [PersonaCierre], sin: [PersonaCierre]) {
        func peso(_ p: PersonaCierre) -> Int {
            if (p.noCumplidas ?? 0) > 0 { return 0 }
            if p.falta == true && p.justificado != true { return 1 }
            return hechas(p) < (p.programadas ?? 0) ? 2 : 3
        }
        let orden = personas.sorted { a, b in peso(a) == peso(b) ? (a.nombre ?? "") < (b.nombre ?? "") : peso(a) < peso(b) }
        return (orden.filter { ($0.programadas ?? 0) > 0 }, orden.filter { ($0.programadas ?? 0) == 0 })
    }

    static func bucket(_ clave: String?) -> Marca? {
        switch clave {
        case "terminada": return ("Terminada", .success)
        case "en_revision": return ("En revisión", .info)
        case "no_cumplida": return ("No cumplida", .danger)
        case "en_curso": return ("En curso", .warning)
        case "sin_empezar": return ("Sin empezar", .neutral)
        default: return nil
        }
    }

    /// «Ana, Beto y Caro»
    static func enLista(_ partes: [String]) -> String {
        guard let ultima = partes.last, partes.count > 1 else { return partes.first ?? "" }
        return partes.dropLast().joined(separator: ", ") + " y " + ultima
    }
}
