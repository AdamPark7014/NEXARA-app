import Foundation

/// Lo que se manda a `viatics/assign/lote`. `centavos` es lo de cada persona; las fechas van `yyyy-MM-dd` o vacías.
struct AsignacionDeViatico: Equatable {
    var personas: [Int]
    /// `nil` cuando va ligado a una actividad: se carga a lo que diga ella.
    var destino: DestinoElegido?
    var centavos: Int
    var categoria: String
    var motivo = ""
    var actividades: [Int] = []
    var vehiculoId: Int?
    var desde = ""
    var hasta = ""
}

/// Lo que decide «Asignar viático». Espejo de `AsignarViaticoRules.kt`.
enum AsignarViaticoRules {
    /// El tope de personas del servidor en una sola captura.
    static let maxPersonas = 50

    /// Lo primero que falta, en una frase; `nil` si ya se puede asignar. El concepto es opcional, como en la web.
    static func falta(
        personas: [Int], destino: DestinoElegido?, centavos: Int, desde: String = "", hasta: String = "", conActividad: Bool = false
    ) -> String? {
        if personas.isEmpty { return "Elige a quién se le asigna" }
        if personas.count > maxPersonas { return "Son demasiadas personas: hasta \(maxPersonas) a la vez" }
        if destino == nil, !conActividad { return "Di si es de un proyecto, de un servicio u operativo" }
        if centavos <= 0 { return "Captura cuánto recibe cada quien" }
        if !desde.isEmpty, !hasta.isEmpty, hasta < desde { return "El periodo termina antes de empezar" }
        return nil
    }

    /// «3 personas × $500.00 = $1,500.00»: el error caro es capturar el total creyendo que es por persona.
    static func cuenta(personas: Int, centavos: Int, actividades: Int) -> String {
        let quienes = personas == 1 ? "1 persona" : "\(personas) personas"
        var reparto = ""
        if actividades > 1 { reparto = ", repartido entre \(actividades) actividades" }
        if actividades == 1 { reparto = ", sobre 1 actividad" }
        return "\(quienes) × \(Dinero.pesos(centavos)) = \(Dinero.pesos(centavos * personas))\(reparto)"
    }

    static func avisoAsignado(creados: Int, totalCentavos: Int) -> String {
        (creados == 1 ? "1 viático asignado" : "\(creados) viáticos asignados") + " · \(Dinero.pesos(totalCentavos)) en total"
    }

    /// Lo que asigna dirección ya sale autorizado; lo de la gestora espera sus firmas.
    static func detalleAsignado(_ estatus: [String?]) -> String {
        if !estatus.isEmpty, estatus.allSatisfy({ $0 == "Aprobado" }) { return "Ya va autorizado, falta depositarlo" }
        return estatus.count == 1 ? "Le avisamos en unos segundos" : "Les avisamos en unos segundos"
    }

    /// Lunes a domingo de la semana de `hoy` (`yyyy-MM-dd`).
    static func semana(hoy: String) -> (desde: String, hasta: String)? {
        let formato = DateFormatter()
        formato.calendar = Calendar(identifier: .gregorian)
        formato.locale = Locale(identifier: "en_US_POSIX")
        formato.timeZone = TimeZone(identifier: "UTC")
        formato.dateFormat = "yyyy-MM-dd"
        guard let dia = formato.date(from: hoy) else { return nil }
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "UTC") ?? .current
        // 1 = domingo … 7 = sábado: de vuelta al lunes.
        let atras = (calendario.component(.weekday, from: dia) + 5) % 7
        guard let lunes = calendario.date(byAdding: .day, value: -atras, to: dia),
              let domingo = calendario.date(byAdding: .day, value: 6, to: lunes) else { return nil }
        return (formato.string(from: lunes), formato.string(from: domingo))
    }

    static func filtrar(_ personas: [PersonaAsignable], consulta: String) -> [PersonaAsignable] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? personas : personas.filter { $0.nombre.lowercased().contains(q) }
    }

    static func alternar(_ elegidas: [Int], _ id: Int) -> [Int] {
        elegidas.contains(id) ? elegidas.filter { $0 != id } : elegidas + [id]
    }
}
