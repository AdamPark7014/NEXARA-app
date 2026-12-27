import Foundation

/// Lo que se lee en la pantalla de Reuniones, sin SwiftUI (se prueba en `ReunionesTableroTests`). Espejo de `ReunionesTablero.kt` y
/// de `apps/web/lib/reuniones-tablero.ts`: el día de cada renglón, su línea de apoyo, su insignia, lo que está pasando ahora y los
/// filtros. Las fechas de una reunión son un día (medianoche UTC) y «hoy» lo dice el servidor en hora de México.
enum ReunionesTablero {
    /// Hasta dónde se asoma la agenda (lo mismo que `DIAS_AGENDA` del servidor).
    private static let diasAgenda = 45
    /// El servidor corta la lista de reuniones aquí: si llega llena, hay más antiguas.
    static let topeLista = 200
    /// Las llamadas llegan de 30 en 30.
    static let tandaLlamadas = 30

    struct Insignia: Equatable {
        var texto: String
        var tono: NxTone
    }

    /// Un filtro con cuántas hay.
    struct Conteo<F: Hashable>: Identifiable {
        var filtro: F
        var cuantas: Int
        var id: F { filtro }
    }

    private static func contar(_ n: Int, _ uno: String, _ varios: String? = nil) -> String {
        n == 1 ? "1 \(uno)" : "\(n) \(varios ?? uno + "s")"
    }

    private static func junta(_ partes: String?...) -> String { partes.compactMap { $0?.nilSiVacio }.joined(separator: " · ") }

    /// La primera letra en mayúscula, sin tocar lo demás.
    private static func inicial(_ t: String) -> String { t.prefix(1).uppercased() + t.dropFirst() }

    /// El primer nombre, con mayúscula.
    static func primerNombre(_ nombre: String?) -> String {
        inicial(String(nombre?.split(whereSeparator: \.isWhitespace).first ?? ""))
    }

    // MARK: El día

    static func claveDia(_ iso: String?) -> String { String((iso ?? "").prefix(10)) }

    private static let utc = TimeZone(identifier: "UTC")!

    private static func formato(_ patron: String, zona: TimeZone, idioma: String = "es_MX") -> DateFormatter {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: idioma)
        f.timeZone = zona
        f.dateFormat = patron
        return f
    }

    private static let formatoClave = formato("yyyy-MM-dd", zona: utc, idioma: "en_US_POSIX")
    private static let formatoCorto = formato("EEE d MMM", zona: utc)
    private static let formatoLargo = formato("EEEE d MMM", zona: utc)
    private static let formatoLargoConAnio = formato("EEEE d MMM yyyy", zona: utc)

    private static func fecha(_ clave: String) -> Date? { clave.count == 10 ? formatoClave.date(from: clave) : nil }

    private static func sinPuntos(_ t: String) -> String {
        t.replacingOccurrences(of: ".", with: "").replacingOccurrences(of: ",", with: "")
    }

    /// El día que cae `n` días después de `clave`.
    static func dia(_ clave: String, mas n: Int) -> String? {
        fecha(clave).map { formatoClave.string(from: $0.addingTimeInterval(Double(n) * 86_400)) }
    }

    /// «vie 18 dic»; vacío si no hay fecha.
    static func diaCorto(_ clave: String) -> String { fecha(clave).map { sinPuntos(formatoCorto.string(from: $0)) } ?? "" }

    /// «Hoy», «Mañana», «Ayer» o «Jueves 17 dic» (con año si no es el de hoy).
    static func rotuloDia(_ clave: String, hoy: String) -> String {
        guard let d = fecha(clave) else { return "Sin fecha" }
        if clave == hoy { return "Hoy" }
        if clave == dia(hoy, mas: 1) { return "Mañana" }
        if clave == dia(hoy, mas: -1) { return "Ayer" }
        let mismoAnio = fecha(hoy) == nil || clave.prefix(4) == hoy.prefix(4)
        return inicial(sinPuntos((mismoAnio ? formatoLargo : formatoLargoConAnio).string(from: d)))
    }

    /// «9:00» a partir de «09:00».
    static func horaCorta(_ hora: String?) -> String {
        let h = (hora ?? "").trimmingCharacters(in: .whitespaces)
        return h.count > 1 && h.hasPrefix("0") && h.dropFirst().first?.isNumber == true ? String(h.dropFirst()) : h
    }

    struct GrupoDeDia<T>: Identifiable {
        var clave: String
        var titulo: String
        var filas: [T]
        var id: String { clave }
    }

    static func porDia<T>(_ filas: [T], hoy: String, clave: (T) -> String) -> [GrupoDeDia<T>] {
        var grupos: [GrupoDeDia<T>] = []
        for f in filas {
            let k = clave(f)
            if let i = grupos.firstIndex(where: { $0.clave == k }) {
                grupos[i].filas.append(f)
            } else {
                grupos.append(GrupoDeDia(clave: k, titulo: rotuloDia(k, hoy: hoy), filas: [f]))
            }
        }
        return grupos
    }

    // MARK: Las cifras de arriba

    struct Cifra: Equatable {
        enum Clave: String {
            case agenda, llamadas, acuerdos
            case porAprobar = "por-aprobar"
        }

        var clave: Clave
        var valor: Int
        var etiqueta: String
    }

    /// Las de hoy; cada una lleva a su lista. Las minutas por aprobar solo le tocan a quien convoca.
    static func cifras(_ t: TableroReuniones?) -> [Cifra] {
        guard let c = t?.cifras else { return [] }
        func cifra(_ clave: Cifra.Clave, _ n: Int?, _ uno: String, _ varios: String) -> Cifra {
            Cifra(clave: clave, valor: n ?? 0, etiqueta: n == 1 ? uno : varios)
        }
        var lista = [
            cifra(.agenda, c.reunionesHoy, "reunión hoy", "reuniones hoy"),
            cifra(.llamadas, c.llamadasAtendidasHoy, "llamada atendida", "llamadas atendidas"),
        ]
        if t?.acceso?.convocar == true {
            lista.append(cifra(.porAprobar, c.minutasPorAprobar, "minuta por aprobar", "minutas por aprobar"))
        }
        lista.append(cifra(.acuerdos, c.acuerdosAbiertos, "acuerdo abierto", "acuerdos abiertos"))
        return lista
    }

    // MARK: Un renglón

    /// «Videollamada», «Llamada» o «En persona»; `nil` si el servidor todavía no lo dice.
    static func textoMedio(_ medio: String?) -> String? {
        switch medio {
        case "VIDEO": return "Videollamada"
        case "LLAMADA": return "Llamada"
        case "PERSONA": return "En persona"
        default: return nil
        }
    }

    private static func laConvoco(_ nombre: String?) -> String? { primerNombre(nombre).nilSiVacio.map { "la convocó \($0)" } }

    /// «En persona · 34 min · 6 personas», «Timbra a 6 personas en su app a las 17:00».
    static func lineaDeFila(_ r: ReunionFila, hoy: String, ahora: AhoraReunion? = nil, yo: Int? = nil) -> String {
        let medio = textoMedio(r.medio)
        let gente = r.asistentes.flatMap { $0 > 0 ? contar($0, "persona") : nil }
        if let ahora { return junta(medio, ahora.llamadaId != nil ? "\((ahora.dentro ?? []).count) dentro" : gente) }
        let clave = claveDia(r.fecha)
        var deQue: String?
        if let d = r.deQueEs, let destino = d.destino, destino != "INTERNA" { deQue = d.nombre?.nilSiVacio }
        if r.estado == "PROGRAMADA", clave >= hoy {
            if clave == hoy, r.medio == "VIDEO", r.horaInicio?.nilSiVacio != nil, let gente {
                return "Timbra a \(gente) en su app a las \(horaCorta(r.horaInicio))"
            }
            if deQue == nil, let yo, r.facilitador?.id == yo { return junta(medio, gente, "la convocaste tú") }
            return junta(medio, gente, deQue ?? laConvoco(r.facilitador?.nombre))
        }
        return junta(medio, r.duracionMin.flatMap { $0 > 0 ? "\($0) min" : nil }, gente, deQue)
    }

    /// En la agenda, «Mañana» o «Programada» ya lo dicen el título del día y la hora.
    static func insigniaDeAgenda(_ r: ReunionFila, hoy: String) -> Insignia {
        let i = insigniaDeFila(r, hoy: hoy)
        return ["Mañana", "Programada"].contains(i.texto) ? Insignia(texto: "", tono: .neutral) : i
    }

    static func insigniaDeFila(_ r: ReunionFila, hoy: String) -> Insignia {
        insignia(estado: r.estado, minuta: r.minuta, enCurso: r.enCurso == true, clave: claveDia(r.fecha), hoy: hoy, conMinuta: r.medio != nil)
    }

    /// Con `conMinuta` en falso el servidor es anterior y no dice en qué va la minuta: no se afirma que no la tiene.
    static func insignia(estado: String?, minuta: String?, enCurso: Bool, clave: String, hoy: String, conMinuta: Bool = true) -> Insignia {
        if estado == "CANCELADA" { return Insignia(texto: "Cancelada", tono: .neutral) }
        if enCurso { return Insignia(texto: "En curso", tono: .success) }
        switch minuta {
        case "POR_APROBAR": return Insignia(texto: "Minuta por aprobar", tono: .warning)
        case "REPARTIENDO": return Insignia(texto: "Repartiéndose", tono: .info)
        case "ESCRIBIENDO": return Insignia(texto: "Escribiendo la minuta", tono: .info)
        case "SIN_CONCLUIR": return Insignia(texto: "Sin concluir", tono: .warning)
        case "ERROR": return Insignia(texto: "Minuta con error", tono: .danger)
        case "APROBADA", "A_MANO": return Insignia(texto: "Minuta lista", tono: .success)
        default: break
        }
        if estado == "PROGRAMADA" {
            if !clave.isEmpty, clave == dia(hoy, mas: 1) { return Insignia(texto: "Mañana", tono: .neutral) }
            return clave >= hoy ? Insignia(texto: "Programada", tono: .info) : Insignia(texto: "Sin cerrar", tono: .neutral)
        }
        return Insignia(texto: conMinuta ? "Sin minuta" : "Realizada", tono: .neutral)
    }

    // MARK: Pestaña Minutas

    enum FiltroMinutas: CaseIterable, Hashable {
        case todas, porAprobar, porTerminar, listas, sinMinuta

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .porAprobar: return "Por aprobar"
            case .porTerminar: return "Por terminar"
            case .listas: return "Listas"
            case .sinMinuta: return "Sin minuta"
            }
        }

        func pasa(_ r: ReunionFila) -> Bool {
            let viva = r.estado != "CANCELADA"
            switch self {
            case .todas: return true
            case .porAprobar: return viva && ["POR_APROBAR", "REPARTIENDO"].contains(r.minuta)
            case .porTerminar: return viva && ["SIN_CONCLUIR", "ERROR", "ESCRIBIENDO", "GRABANDO"].contains(r.minuta)
            case .listas: return r.minuta == "APROBADA" || r.minuta == "A_MANO"
            case .sinMinuta: return viva && r.minuta == nil
            }
        }
    }

    /// Los filtros con cuántas hay; los que no tienen ninguna no se enseñan (salvo «Todas» y el elegido).
    static func filtrosDeMinutas(_ filas: [ReunionFila], elegido: FiltroMinutas) -> [Conteo<FiltroMinutas>] {
        FiltroMinutas.allCases
            .map { f in Conteo(filtro: f, cuantas: filas.filter(f.pasa).count) }
            .filter { $0.cuantas > 0 || $0.filtro == .todas || $0.filtro == elegido }
    }

    /// En Minutas van las que ya pasaron; las de hoy que faltan están en la agenda.
    static func yaPaso(_ r: ReunionFila, hoy: String) -> Bool { r.minuta != nil || r.estado != "PROGRAMADA" || claveDia(r.fecha) < hoy }

    /// Por título, de qué fue, quién la condujo o quién estuvo.
    static func buscar(_ filas: [ReunionFila], _ texto: String) -> [ReunionFila] {
        let q = ReunionesAccionesRules.normalizar(texto)
        guard !q.isEmpty else { return filas }
        return filas.filter { r in
            let todo = [r.titulo, r.deQueEs?.nombre, r.facilitador?.nombre] + (r.personas ?? []).map(\.nombre)
            return ReunionesAccionesRules.normalizar(todo.compactMap { $0 }.joined(separator: " ")).contains(q)
        }
    }

    /// Refrescar trae las más nuevas: las antiguas que ya se pidieron se quedan, sin repetir.
    static func juntarMinutas(_ previas: [ReunionFila], _ nuevas: [ReunionFila]) -> [ReunionFila] {
        let corte = nuevas.last.map { claveDia($0.fecha) } ?? ""
        let ids = Set(nuevas.map(\.id))
        return nuevas + previas.filter { !ids.contains($0.id) && claveDia($0.fecha) <= corte }
    }

    /// Lo que falta aprobar y no se ve en la agenda porque fue otro día.
    static func avisoDeOtrosDias(_ porAprobar: Int?, agenda: [ReunionFila]) -> String? {
        let n = (porAprobar ?? 0) - agenda.filter { $0.minuta == "POR_APROBAR" }.count
        if n <= 0 { return nil }
        return n == 1 ? "1 minuta de otro día está por aprobar." : "\(n) minutas de otros días están por aprobar."
    }

    // MARK: Ahora

    /// Algo está pasando o escribiéndose: se mira cada pocos segundos; si no, de vez en cuando.
    static func seMueve(ahora: [AhoraReunion], agenda: [ReunionFila]) -> Bool {
        !ahora.isEmpty || agenda.contains { $0.minuta == "ESCRIBIENDO" || $0.minuta == "REPARTIENDO" }
    }

    /// Minutos desde que empezó; con el reloj del teléfono atrasado, cero.
    static func minutosDesde(_ desde: String?, ahora: Date) -> Int {
        guard let d = NxFormat.parseISO(desde) else { return 0 }
        return max(0, Int(ahora.timeIntervalSince(d) / 60))
    }

    static func insigniaAhora(_ a: AhoraReunion, ahora: Date) -> Insignia {
        if a.sonando == true { return Insignia(texto: "Sonando", tono: .info) }
        let min = minutosDesde(a.desde, ahora: ahora)
        return Insignia(texto: a.grabando == true && a.llamadaId == nil ? "Grabando · \(min) min" : "En curso · \(min) min", tono: .success)
    }

    /// «17:00 · videollamada · la convocó Christian».
    static func lineaAhora(_ a: AhoraReunion) -> String { junta(horaCorta(a.horaInicio), textoMedio(a.medio)?.lowercased(), laConvoco(a.convoco)) }

    /// «2 dentro · Karen no ha entrado».
    static func quienesAhora(_ a: AhoraReunion) -> String {
        let faltan = (a.faltan ?? []).map { primerNombre($0.nombre) }
        let falta: String?
        switch faltan.count {
        case 0: falta = nil
        case 1: falta = "\(faltan[0]) no ha entrado"
        case 2: falta = "\(faltan[0]) y \(faltan[1]) no han entrado"
        default: falta = "faltan \(faltan.count)"
        }
        let dentro = (a.dentro ?? []).count
        return junta(a.llamadaId != nil ? "\(dentro) dentro" : contar(dentro, "persona"), falta)
    }

    static func textoTimbrar(_ p: FaltanteReunion, faltan: Int) -> String {
        if p.sonando == true { return "Sonando a \(primerNombre(p.nombre))" }
        return faltan == 1 ? "Timbrarle otra vez" : "Timbrar a \(primerNombre(p.nombre))"
    }

    // MARK: Pestaña Llamadas

    private static let formatoHoraMexico = formato("H:mm", zona: NxHoraMexico.zona, idioma: "en_US_POSIX")

    /// El día de una llamada en México, `AAAA-MM-DD`.
    static func diaDeLlamada(_ iso: String?) -> String { NxFormat.parseISO(iso).map { NxHoraMexico.dia($0) } ?? "" }

    static func horaDeLlamada(_ iso: String?) -> String { NxFormat.parseISO(iso).map { formatoHoraMexico.string(from: $0) } ?? "" }

    /// «6 min», «1 h 5 min», «40 s».
    static func duracionDe(_ seg: Int?) -> String? {
        guard let seg else { return nil }
        if seg < 60 { return "\(seg) s" }
        let min = Int((Double(seg) / 60).rounded())
        if min < 60 { return "\(min) min" }
        return "\(min / 60) h" + (min % 60 > 0 ? " \(min % 60) min" : "")
    }

    static func viva(_ f: LlamadaHistorial) -> Bool { ["SONANDO", "EN_CURSO", "RECEPCION"].contains(f.estado) }

    /// De quién es la llamada: la reunión, el cliente o los demás que estuvieron.
    static func tituloDeLlamada(_ f: LlamadaHistorial, yo: Int?) -> String {
        if f.origen == "REUNION" { return f.reunion?.nilSiVacio ?? "Videollamada de una reunión" }
        if f.origen == "CLIENTE" { return "Llamada de \(f.cliente?.nilSiVacio ?? "un cliente")" }
        let otros = (f.personas ?? []).filter { $0.userId != yo }.compactMap { $0.nombre?.nilSiVacio }
        if otros.isEmpty { return "Llamada" }
        if otros.count <= 2 { return otros.joined(separator: " y ") }
        return "\(primerNombre(otros[0])), \(primerNombre(otros[1])) y \(otros.count - 2) más"
    }

    /// «Videollamada · 6 min», «Contestó NEXARA · la tomó Carolina · 6 min».
    static func lineaDeLlamada(_ f: LlamadaHistorial) -> String {
        let cliente = f.origen == "CLIENTE"
        let tomo = cliente ? (f.personas ?? []).first { $0.rol != "CLIENTE" && ($0.estado == "DENTRO" || $0.estado == "SALIO") } : nil
        return junta(
            cliente ? "Contestó NEXARA" : f.video == true ? "Videollamada" : "Llamada",
            tomo.map { "la tomó \(primerNombre($0.nombre))" },
            duracionDe(f.duracionSeg),
            f.ticketFolio
        )
    }

    static func insigniaDeLlamada(_ f: LlamadaHistorial) -> Insignia {
        if f.estado == "EN_CURSO" { return Insignia(texto: "En curso", tono: .success) }
        if viva(f) { return Insignia(texto: "Sonando", tono: .info) }
        if f.contestadaAt == nil {
            return f.origen == "CLIENTE" ? Insignia(texto: "Perdida", tono: .danger) : Insignia(texto: "Sin contestar", tono: .warning)
        }
        return insignia(estado: "REALIZADA", minuta: f.minuta, enCurso: false, clave: "", hoy: "")
    }

    enum FiltroLlamadas: CaseIterable, Hashable {
        case todas, sinContestar, clientes, equipo

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .sinContestar: return "Sin contestar"
            case .clientes: return "De clientes"
            case .equipo: return "Del equipo"
            }
        }

        func pasa(_ f: LlamadaHistorial) -> Bool {
            switch self {
            case .todas: return true
            case .sinContestar: return !ReunionesTablero.viva(f) && f.contestadaAt == nil
            case .clientes: return f.origen == "CLIENTE"
            case .equipo: return f.origen != "CLIENTE"
            }
        }
    }

    static func filtrosDeLlamadas(_ filas: [LlamadaHistorial], elegido: FiltroLlamadas) -> [Conteo<FiltroLlamadas>] {
        FiltroLlamadas.allCases
            .map { f in Conteo(filtro: f, cuantas: filas.filter(f.pasa).count) }
            .filter { $0.cuantas > 0 || $0.filtro == .todas || $0.filtro == elegido }
    }

    /// Refrescar trae las 30 más nuevas: las antiguas que ya se pidieron se quedan.
    static func juntarLlamadas(_ previas: [LlamadaHistorial], _ nuevas: [LlamadaHistorial]) -> [LlamadaHistorial] {
        guard let minimo = nuevas.last?.id else { return nuevas }
        return nuevas + previas.filter { $0.id < minimo }
    }

    /// «Cliente · Soporte», «Videollamada de una reunión» o «Entre el equipo».
    static func deQueLlamada(_ f: LlamadaHistorial) -> String {
        switch f.origen {
        case "CLIENTE": return junta("Cliente", LlamadaTextos.carril(f.carril))
        case "REUNION": return "Videollamada de una reunión"
        default: return "Entre el equipo"
        }
    }

    /// «Hoy 9:05 · con video · 6 min».
    static func lineaCompletaDeLlamada(_ f: LlamadaHistorial, hoy: String) -> String {
        junta("\(rotuloDia(diaDeLlamada(f.inicio), hoy: hoy)) \(horaDeLlamada(f.inicio))", f.video == true ? "con video" : "solo voz", duracionDe(f.duracionSeg))
    }

    /// A quién se le regresa la llamada; vacío si no toca. A un cliente no se le regresa desde aquí (eso va por su sala), ni una en
    /// la que no estuve, ni una que sigue viva.
    static func aQuienRegresar(_ f: LlamadaHistorial, yo: Int?) -> [Int] {
        guard f.origen == "INTERNA", f.yo != false, !viva(f) else { return [] }
        return (f.personas ?? []).filter { $0.rol != "CLIENTE" && $0.userId != yo }.compactMap(\.userId)
    }

    /// Qué hizo cada quien en la llamada.
    static func estadoEnLlamada(_ estado: String?) -> Insignia {
        switch estado {
        case "SONANDO": return Insignia(texto: "Sonando", tono: .info)
        case "DENTRO": return Insignia(texto: "Dentro", tono: .success)
        case "SALIO": return Insignia(texto: "Estuvo", tono: .success)
        case "RECHAZO": return Insignia(texto: "No la tomó", tono: .neutral)
        case "NO_CONTESTO": return Insignia(texto: "No contestó", tono: .warning)
        case "ESPERANDO": return Insignia(texto: "En la sala", tono: .info)
        default: return Insignia(texto: "", tono: .neutral)
        }
    }

    // MARK: Un servidor anterior

    /// Mientras el servidor no tenga `reuniones/tablero` (apareció el 24-12-2026), la agenda se arma con la lista de siempre. Lo que
    /// ese servidor no sabe (lo que pasa ahora, las minutas por aprobar) no se inventa.
    static func deRespaldo(_ lista: [ReunionFila], acuerdosAbiertos: Int, hoy: String, convoca: Bool) -> TableroReuniones {
        let hasta = dia(hoy, mas: diasAgenda) ?? hoy
        let agenda = lista
            .filter { (hoy...max(hoy, hasta)).contains(claveDia($0.fecha)) }
            .sorted { (claveDia($0.fecha), $0.horaInicio ?? "99", $0.id) < (claveDia($1.fecha), $1.horaInicio ?? "99", $1.id) }
        return TableroReuniones(
            hoy: hoy,
            acceso: AccesoTablero(convocar: convoca),
            cifras: CifrasReuniones(
                reunionesHoy: agenda.filter { claveDia($0.fecha) == hoy && $0.estado != "CANCELADA" }.count,
                acuerdosAbiertos: acuerdosAbiertos
            ),
            ahora: [],
            agenda: agenda
        )
    }
}
