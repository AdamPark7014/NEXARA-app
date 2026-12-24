import Foundation

/// Programar una etapa del proyecto desde el teléfono: una actividad por día de trabajo, con quien la lleva. Mismas cuentas que
/// la web (`ProgramarActividades.tsx`) y que la API (`proyecto-programacion-dias.ts`), que es la que decide.
/// Espejo de Android `ProgramarProyectoRules`.
enum ProgramarProyectoReglas {
    /// El tope por vez de la API.
    static let tope = 200

    struct Forma: Equatable {
        var hitoId: Int
        var inicio: String
        var fin: String
        var persona: Int?
        var apoyo: [Int] = []
        var porSitio = false
    }

    /// Calendario en UTC: aquí solo hay días de calendario, sin hora.
    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return c
    }()

    private static func dia(_ texto: String?) -> Date? {
        let partes = (texto ?? "").trimmingCharacters(in: .whitespaces).prefix(10).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        return calendario.date(from: DateComponents(year: partes[0], month: partes[1], day: partes[2]))
    }

    /// Lunes a viernes; si la etapa cae entera en fin de semana, sus días de calendario.
    static func dias(_ inicio: String, _ fin: String) -> [Date] {
        guard let desde = dia(inicio), let hasta = dia(fin), hasta >= desde else { return [] }
        var todos: [Date] = []
        var cursor = desde
        while cursor <= hasta, todos.count < 800 {
            todos.append(cursor)
            guard let siguiente = calendario.date(byAdding: .day, value: 1, to: cursor) else { break }
            cursor = siguiente
        }
        let laborables = todos.filter { !calendario.isDateInWeekend($0) }
        return laborables.isEmpty ? Array(todos.prefix(400)) : laborables
    }

    /// Cuántas actividades se van a crear: los días que ya pasaron no se crean.
    static func porCrear(_ f: Forma, hoy: String, sitios: Int?) -> Int {
        guard let hoy = dia(hoy) else { return 0 }
        let porDia = f.porSitio ? max(1, sitios ?? 1) : 1
        return dias(f.inicio, f.fin).filter { $0 >= hoy }.count * porDia
    }

    static func yaPasaron(_ f: Forma, hoy: String) -> Int {
        guard let hoy = dia(hoy) else { return 0 }
        return dias(f.inicio, f.fin).filter { $0 < hoy }.count
    }

    /// Lo que falta para poder crear; `nil` = listo.
    static func falta(_ f: Forma, hoy: String, sitios: Int?) -> String? {
        guard let desde = dia(f.inicio), let hasta = dia(f.fin) else { return "Pon el primer y el último día." }
        if hasta < desde { return "El último día no puede ser antes del primero." }
        if f.persona == nil { return "Elige quién la lleva." }
        let total = porCrear(f, hoy: hoy, sitios: sitios)
        if total == 0 { return "Todos esos días ya pasaron: mueve las fechas." }
        if total > tope { return "Serían \(total) actividades y el tope por vez es \(tope). Prográmala por partes." }
        return nil
    }

    /// Lo que conviene revisar, sin estorbar.
    static func avisos(_ f: Forma, hoy: String, inicioProyecto: String?, finProyecto: String?) -> [String] {
        guard let desde = dia(f.inicio), let hasta = dia(f.fin) else { return [] }
        var salida: [String] = []
        let pasados = yaPasaron(f, hoy: hoy)
        if pasados > 0 { salida.append(pasados == 1 ? "1 día ya pasó y no se crea." : "\(pasados) días ya pasaron y no se crean.") }
        if let limite = dia(finProyecto), hasta > limite { salida.append("Termina después del fin planeado del proyecto.") }
        if let limite = dia(inicioProyecto), desde < limite { salida.append("Empieza antes del inicio planeado del proyecto.") }
        return salida
    }

    struct Cuerpo: Encodable, Equatable {
        struct Etapa: Encodable, Equatable {
            let hitoId: Int
            let inicio: String
            let fin: String
            let responsableId: Int
            let apoyoIds: [Int]?
        }

        let porSitio: Bool
        let etapas: [Etapa]
    }

    static func cuerpo(_ f: Forma) -> Cuerpo {
        var apoyo: [Int] = []
        for id in f.apoyo where id != f.persona && !apoyo.contains(id) { apoyo.append(id) }
        return Cuerpo(porSitio: f.porSitio, etapas: [Cuerpo.Etapa(
            hitoId: f.hitoId,
            inicio: String(f.inicio.prefix(10)),
            fin: String(f.fin.prefix(10)),
            responsableId: f.persona ?? 0,
            apoyoIds: apoyo.isEmpty ? nil : apoyo
        )])
    }

    /// Qué pasó, en una o varias frases: lo creado y lo que quedó pendiente.
    static func resultado(creadas: Int, yaEstaban: Bool, fallidas: Int, apoyosFallidos: Int) -> String {
        var frases: [String] = []
        switch creadas {
        case 0: frases.append("No se creó ninguna actividad nueva.")
        case 1: frases.append("Se creó 1 actividad de un día.")
        default: frases.append("Se crearon \(creadas) actividades de un día.")
        }
        if yaEstaban { frases.append("Los días que ya estaban programados no se repitieron.") }
        if fallidas > 0 {
            let cuantos = fallidas == 1 ? "1 día no se pudo crear" : "\(fallidas) días no se pudieron crear"
            frases.append(cuantos + ": vuelve a programar la etapa con las mismas fechas y solo se crea lo que falta.")
        }
        if apoyosFallidos > 0 { frases.append("Faltó sumar apoyo en alguna: súmalo desde la actividad.") }
        return frases.joined(separator: " ")
    }

    static func boton(_ total: Int) -> String { total == 1 ? "Crear 1 actividad" : "Crear \(total) actividades" }
}
