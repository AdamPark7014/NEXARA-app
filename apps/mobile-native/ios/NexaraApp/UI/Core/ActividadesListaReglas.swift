import Foundation

// MARK: - Actividades en lenguaje de lista (maqueta v4, 24-12-2026): reglas puras
//
// Qué chip lleva cada lista, qué dice cada renglón de actividad y de persona. El mismo contrato en Android
// (`ActividadesListaRules.kt`): si algo cambia aquí, cambia allá.
enum ActividadesListaReglas {

    // MARK: Chips de «Mis actividades»

    static let chipProximas = "proximas"

    struct Chip: Equatable {
        /// nil = «Hoy», que enseña todo.
        let clave: String?
        let etiqueta: String
        let conteo: Int?
    }

    /// «Hoy 4 · Próximas 2 · Hechas 1 · En seguimiento 1». «Hoy» siempre; las demás solo si tienen algo.
    static func chips(hoy: Int, proximas: Int, hechas: Int, seguimiento: Int) -> [Chip] {
        var salida = [Chip(clave: nil, etiqueta: "Hoy", conteo: hoy > 0 ? hoy : nil)]
        if proximas > 0 { salida.append(Chip(clave: chipProximas, etiqueta: "Próximas", conteo: proximas)) }
        if hechas > 0 { salida.append(Chip(clave: ActividadesUx.metricaHechas, etiqueta: "Hechas", conteo: hechas)) }
        if seguimiento > 0 {
            salida.append(Chip(clave: ActividadesUx.metricaSeguimiento, etiqueta: "En seguimiento", conteo: seguimiento))
        }
        return salida
    }

    // MARK: Renglón de una actividad

    private static var calendario: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = ActivityDetailFormat.mexico
        return c
    }

    /// Empieza después de hoy y nadie la ha tocado. Las de varios días y las que ya corren son de hoy.
    static func esProxima(_ a: MyActivityItem, ahora: Date = NxClock.now) -> Bool {
        if a.enCurso == true || a.enPausa == true || a.periodo != nil { return false }
        guard let inicio = ActivityDetailFormat.parse(a.fechaInicio) else { return false }
        return calendario.startOfDay(for: inicio) > calendario.startOfDay(for: ahora)
    }

    /// «10:30» si es de hoy; «Mañana 10:30» o «vie 25 dic 10:30» si no; «Día 3 de 10…» en las de varios días.
    static func cuando(_ a: MyActivityItem, ahora: Date = NxClock.now) -> String? {
        if let periodo = a.periodo?.texto { return periodo }
        guard let inicio = ActivityDetailFormat.parse(a.fechaInicio) else { return nil }
        let hora = ActividadesTexto.hora(a.fechaInicio)
        if calendario.isDate(inicio, inSameDayAs: ahora) { return hora }
        if let manana = calendario.date(byAdding: .day, value: 1, to: ahora), calendario.isDate(inicio, inSameDayAs: manana) {
            return "Mañana \(hora)"
        }
        return ActividadesTexto.cuandoMx(a.fechaInicio, ahora: ahora)
    }

    /// «Entrega hoy 15:09»: sin hora de inicio el renglón salía solo con el título.
    private static func entrega(_ a: MyActivityItem, ahora: Date) -> String? {
        let texto = ActividadesTexto.entrega(inicio: a.fechaInicio, maxima: a.fechaMaxima, conPeriodo: a.periodo != nil, ahora: ahora)
        return texto.isEmpty ? nil : "Entrega \(texto)"
    }

    /// «10:30 · IPADE Santa Fe»: cuándo y dónde, sin folio. Ya entregada, «En revisión · IPADE Santa Fe»: la hora ya no importa.
    static func detalle(_ a: MyActivityItem, ahora: Date = NxClock.now) -> String {
        [InicioRules.yaEnviada(a) ? "En revisión" : cuando(a, ahora: ahora) ?? entrega(a, ahora: ahora), ActividadesPremiumReglas.lugar(a)].compactMap { $0 }.joined(separator: " · ")
    }

    /// La palabra del botón chico de la primera de la cola cuando otra va corriendo; nil = solo se abre.
    static func botonDeFila(_ tipo: ActividadesUx.PrimaryKind) -> String? {
        switch tipo {
        case .iniciar: return "Iniciar"
        case .repartir: return "Repartir"
        case .corregir: return "Corregir"
        case .continuar: return "Seguir"
        case .ver, .abrir: return nil
        }
    }

    // MARK: Renglón de una persona

    struct Linea: Equatable {
        let texto: String
        /// nil = gris.
        var tono: NxTone? = nil
    }

    /// Qué decir de esa persona en UNA línea: el atraso y con qué, desde cuándo no tiene nada, o dónde y en qué está.
    static func persona(_ user: TeamBoardUser, ahora: Date = NxClock.now) -> Linea {
        switch ActividadesEquipo.aro(user.status) {
        case .atrasado:
            var cabeza = "Atrasada"
            if let minutos = user.currentLateMinutes, minutos > 0 {
                cabeza += " \(ActividadesTexto.minutosPizarra(minutos))"
            }
            return Linea(texto: "\(cabeza) · \(ActividadesEquipo.queHace(user))", tono: .danger)
        case .trabajando:
            let abierta = ActividadesEquipo.vigente(user)
            let lugar = ActividadesTexto.limpio(abierta?.cliente) ?? ActividadesTexto.limpio(abierta?.proyecto)
            let texto = [lugar, ActividadesEquipo.queHace(user)].compactMap { $0 }.joined(separator: " · ")
            if (user.enCorreccion ?? 0) > 0 { return Linea(texto: "Corrigiendo · \(texto)", tono: .warning) }
            if esperaRevision(user) { return Linea(texto: "En revisión · \(texto)") }
            return Linea(texto: porEmpezar(user) ? "Por empezar · \(texto)" : texto)
        case .libre:
            guard let minutos = ActividadesTexto.minutosDesde(user.idleSinceAt, ahora: ahora), minutos >= 1 else {
                return Linea(texto: "Acaba de terminar")
            }
            return Linea(texto: "Terminó hace \(ActividadesTexto.minutosPizarra(minutos))")
        case .sinActividad:
            switch ActividadesEquipo.motivoSinActividad(user) {
            case .sinEntrada?:
                return Linea(texto: "Sin entrada hoy", tono: .warning)
            case .yaSalio?:
                return Linea(texto: "Salió \(ActividadesTexto.hora(user.salidaHoyAt))")
            default:
                guard let minutos = ActividadesTexto.minutosDesde(user.idleSinceAt, ahora: ahora), minutos >= 1 else {
                    return Linea(texto: "Sin actividad", tono: .warning)
                }
                return Linea(texto: "Sin actividad hace \(ActividadesTexto.minutosPizarra(minutos))", tono: .warning)
            }
        }
    }

    /// Todo lo que tiene abierto ya lo entregó y espera a su jefe: tampoco está «trabajando».
    static func esperaRevision(_ user: TeamBoardUser) -> Bool {
        let abiertas = user.openActivities ?? []
        guard ActividadesEquipo.aro(user.status) == .trabajando, !abiertas.isEmpty, (user.enCorreccion ?? 0) == 0 else { return false }
        return abiertas.allSatisfy(ActividadesEquipo.entregada)
    }

    /// Ya se la asignaron, pero nadie la ha iniciado: no está «trabajando».
    static func porEmpezar(_ user: TeamBoardUser) -> Bool {
        ActividadesEquipo.aro(user.status) == .trabajando && !(user.openActivities ?? []).isEmpty
            && user.activityStartedAt == nil && avance(user) == nil && !esperaRevision(user)
    }

    /// Lo de la derecha de quien trabaja: «50 %», «en pausa» o «en curso»; nil si no hay dato.
    static func avance(_ user: TeamBoardUser) -> String? {
        guard let abierta = ActividadesEquipo.vigente(user) else { return nil }
        if abierta.enPausa == true { return "en pausa" }
        // «100 %» de algo que aún puede regresar no dice nada: su línea ya dice «En revisión».
        if esperaRevision(user) { return nil }
        if let pct = abierta.progressPct, pct.isFinite, pct > 0 { return "\(Int(min(pct, 100).rounded())) %" }
        return abierta.enCurso == true ? "en curso" : nil
    }

    /// El equipo de hoy en cuatro listas, sin que falte ni se repita nadie: quién necesita algo (primero el más atrasado),
    /// quién trabaja, quién tiene trabajo sin iniciar y los demás (libres y quien ya salió).
    struct Grupos {
        var necesitan: [TeamBoardUser] = []
        var trabajando: [TeamBoardUser] = []
        var porEmpezar: [TeamBoardUser] = []
        var demas: [TeamBoardUser] = []
    }

    static func grupos(_ users: [TeamBoardUser], ahora: Date = NxClock.now) -> Grupos {
        let a = ActividadesEquipo.atencion(users, ahora: ahora)
        var g = Grupos()
        g.necesitan = a.atrasados.map { $0.persona } + a.sinNada.map { $0.persona } + a.sinEntrada.map { $0.persona }
        let ya = Set(g.necesitan.map { $0.id })
        for user in users where !ya.contains(user.id) {
            if porEmpezar(user) { g.porEmpezar.append(user) } else if ActividadesEquipo.aro(user.status) == .trabajando, !esperaRevision(user) { g.trabajando.append(user) } else { g.demas.append(user) }
        }
        return g
    }
}
