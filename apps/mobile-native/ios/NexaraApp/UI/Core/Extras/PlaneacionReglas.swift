import Foundation

/// La planeación del proyecto (cantidades, gente y horas) y su reparto por persona, sin pantalla. Gemela de
/// `PlaneacionRules.kt`; en la web, `SeccionPlaneacion.tsx` y `RepartoPorPersona.tsx`. La API manda al guardar.
enum PlaneacionReglas {
    struct Fila: Equatable, Identifiable {
        var clave: Int
        var concepto = ""
        var cantidad = ""
        var horas = "1"
        var id: Int { clave }
    }

    struct Formulario: Equatable {
        var personas = "1"
        var jornada = "8"
        var deNoche = false
        var foraneo = false
        var filas: [Fila] = []
        var jornadaMaxima = 12
        var diasPorSemana: Int?
        /// Ya había plan guardado: vaciarlo lo quita.
        var conPlan = false

        mutating func quitarFila(_ clave: Int) { filas.removeAll { $0.clave == clave } }
        mutating func agregarFila() { filas.append(Fila(clave: (filas.map(\.clave).max() ?? 0) + 1)) }
    }

    /// Lo escrito para una persona y un concepto.
    struct Celda: Hashable {
        let persona: Int
        let concepto: String
    }

    struct Carga: Equatable {
        let texto: String
        let pasaLaJornada: Bool
    }

    static let maxFilas = 40
    private static let maxPersonas = 200

    private static func limpio(_ t: String) -> String { OrdenCompraReglas.limpio(t) }

    /// «1.5» o «40»: como se escribe en el campo; el cero se deja vacío.
    static func escrito(_ n: Double?) -> String {
        guard let n, n.isFinite, n != 0 else { return "" }
        return n == n.rounded() && abs(n) < 1e12 ? String(Int64(n)) : String(n)
    }

    /// Vacío cuenta como cero; `nil` si no es un número de cero en adelante.
    private static func numero(_ texto: String) -> Double? { limpio(texto).isEmpty ? 0 : OrdenCompraReglas.montoDe(texto) }

    private static func entero(_ texto: String, hasta: Int) -> Int? {
        guard let n = Int(limpio(texto)), (1...hasta).contains(n) else { return nil }
        return n
    }

    static func formulario(_ p: PlaneacionLeida) -> Formulario {
        let conPlan = p.tienePlan == true
        let base = (conPlan ? p.partidas : p.sugeridas) ?? []
        let maxima = max(1, min(12, Int(p.jornadaMaxima ?? 12)))
        let jornada = min(maxima, max(1, Int(p.jornada ?? p.jornadaNormal ?? 8)))
        return Formulario(
            personas: String(max(1, p.personas ?? 1)),
            jornada: String(jornada),
            deNoche: p.turno == "NOCHE",
            foraneo: p.foraneo == true,
            filas: base.enumerated().map { i, x in
                Fila(clave: i + 1, concepto: x.concepto ?? "", cantidad: escrito(x.cantidad), horas: escrito(x.horasPorUnidad))
            },
            jornadaMaxima: maxima,
            diasPorSemana: p.diasPorSemana,
            conPlan: conPlan
        )
    }

    private static func conCantidad(_ f: Formulario) -> [Fila] { f.filas.filter { (numero($0.cantidad) ?? 0) > 0 } }

    /// Lo que falta o no cuadra; `nil` si ya se puede guardar. Un concepto sin cantidad simplemente no entra al plan.
    static func problema(_ f: Formulario) -> String? {
        if entero(f.personas, hasta: maxPersonas) == nil { return "Escribe cuántas personas van, de 1 a \(maxPersonas)" }
        if entero(f.jornada, hasta: f.jornadaMaxima) == nil { return "Las horas por día van de 1 a \(f.jornadaMaxima)" }
        var vistos = Set<String>()
        for x in f.filas {
            let nombre = limpio(x.concepto)
            guard let cantidad = numero(x.cantidad) else {
                return "Revisa la cantidad de \(nombre.isEmpty ? "un concepto" : "«\(nombre)»")"
            }
            if cantidad == 0 { continue }
            if nombre.isEmpty { return "Falta decir qué es lo que lleva \(escrito(cantidad))" }
            if OrdenCompraReglas.numeroDe(x.horas) == nil { return "Escribe cuántas horas lleva cada unidad de «\(nombre)»" }
            if !vistos.insert(nombre.lowercased()).inserted { return "«\(nombre)» está dos veces: júntalos en uno" }
        }
        if conCantidad(f).isEmpty, !f.conPlan { return "Escribe al menos una cantidad" }
        return nil
    }

    /// «60 horas de trabajo: 30 por persona, 4 días de jornada.», con lo que se va escribiendo.
    static func resumen(_ f: Formulario) -> String {
        let horas = conCantidad(f).reduce(0.0) { $0 + (numero($1.cantidad) ?? 0) * (numero($1.horas) ?? 0) }
        guard horas > 0 else {
            return f.conPlan
                ? "Sin cantidades, el proyecto se queda sin plan."
                : "Escribe las cantidades y sale cuántas horas y días lleva."
        }
        let gente = Double(entero(f.personas, hasta: maxPersonas) ?? 1)
        let dia = Double(entero(f.jornada, hasta: f.jornadaMaxima) ?? min(8, f.jornadaMaxima))
        let dias = Int((horas / (gente * dia) - 1e-9).rounded(.up))
        let total = ProyectoDetalleRules.numero(horas)
        let porPersona = ProyectoDetalleRules.numero(horas / gente)
        return "\(total) horas de trabajo: \(porPersona) por persona, \(dias) \(dias == 1 ? "día" : "días") de jornada."
    }

    static func cuerpo(_ f: Formulario) -> GuardarPlaneacionCuerpo {
        GuardarPlaneacionCuerpo(
            foraneo: f.foraneo,
            turno: f.deNoche ? "NOCHE" : "DIA",
            horasPorDia: entero(f.jornada, hasta: f.jornadaMaxima) ?? 8,
            personas: entero(f.personas, hasta: maxPersonas) ?? 1,
            diasPorSemana: f.diasPorSemana,
            partidas: conCantidad(f).map {
                GuardarPlaneacionCuerpo.Partida(
                    concepto: limpio($0.concepto),
                    cantidad: numero($0.cantidad) ?? 0,
                    horasPorUnidad: numero($0.horas) ?? 0
                )
            }
        )
    }

    /// La fila de la ficha: «Planeación» y qué dice debajo.
    static func detalleDeFila(_ p: PlaneacionLeida) -> String {
        guard p.tienePlan == true else { return "Cantidades, gente y horas: sale cuántos días lleva" }
        let reales = ProyectoDetalleRules.numero(p.horasReales ?? 0)
        let plan = ProyectoDetalleRules.numero(p.horasPersona ?? 0)
        return "Van \(reales) h trabajadas de \(plan) h planeadas"
    }

    // MARK: - Reparto por persona

    static func sePuedeRepartir(_ p: PlaneacionLeida) -> Bool {
        p.tienePlan == true && !(p.reparto?.personas ?? []).isEmpty && !conceptos(p).isEmpty
    }

    static func conceptos(_ p: PlaneacionLeida) -> [String] {
        (p.reparto?.partidas ?? []).compactMap(\.concepto).filter { !limpio($0).isEmpty }
    }

    static func celdas(_ p: PlaneacionLeida) -> [Celda: String] {
        var salida: [Celda: String] = [:]
        for persona in p.reparto?.personas ?? [] {
            for x in persona.partidas ?? [] {
                salida[Celda(persona: persona.userId, concepto: x.concepto)] = escrito(x.cantidad)
            }
        }
        return salida
    }

    private static func delPlan(_ p: PlaneacionLeida, _ concepto: String) -> PartidaDelPlan? {
        (p.partidas ?? []).first { $0.concepto == concepto }
    }

    private static func repartido(_ concepto: String, _ celdas: [Celda: String]) -> Double {
        celdas.filter { $0.key.concepto == concepto }.values.reduce(0.0) { $0 + (numero($1) ?? 0) }
    }

    /// Lo que impide guardar: un número mal escrito o repartir más de lo que tiene el plan.
    static func problemaDelReparto(_ p: PlaneacionLeida, _ celdas: [Celda: String]) -> String? {
        for persona in p.reparto?.personas ?? [] {
            for c in conceptos(p) where numero(celdas[Celda(persona: persona.userId, concepto: c)] ?? "") == nil {
                return "Revisa «\(c)» de \(persona.nombre ?? "")"
            }
        }
        for c in conceptos(p) {
            let plan = delPlan(p, c)?.cantidad ?? 0
            let suma = repartido(c, celdas)
            if suma > plan + 0.005 {
                let tope = plan == 0 ? "0" : escrito(plan)
                return "Repartiste \(escrito(redondo(suma))) de «\(c)» y el plan tiene \(tope)"
            }
        }
        return nil
    }

    /// «Faltan 4 de «Cámaras» por repartir.», uno por concepto. Se puede guardar así.
    static func porRepartir(_ p: PlaneacionLeida, _ celdas: [Celda: String]) -> [String] {
        conceptos(p).compactMap { c in
            let falta = redondo((delPlan(p, c)?.cantidad ?? 0) - repartido(c, celdas))
            guard falta > 0 else { return nil }
            return "\(abs(falta - 1) < 1e-9 ? "Falta" : "Faltan") \(escrito(falta)) de «\(c)» por repartir."
        }
    }

    private static func redondo(_ n: Double) -> Double { (n * 100).rounded() / 100 }

    /// «30 h en total · 7,5 h por día» con lo que se va escribiendo.
    static func carga(_ p: PlaneacionLeida, persona: Int, _ celdas: [Celda: String]) -> Carga {
        var horas = 0.0
        for c in conceptos(p) {
            let cantidad = numero(celdas[Celda(persona: persona, concepto: c)] ?? "") ?? 0
            horas += cantidad * (delPlan(p, c)?.horasPorUnidad ?? 0)
        }
        let total = "\(ProyectoDetalleRules.numero(horas)) h en total"
        guard let dias = p.reparto?.dias, dias > 0 else { return Carga(texto: total, pasaLaJornada: false) }
        let alDia = (horas / Double(dias) * 10).rounded() / 10
        return Carga(texto: "\(total) · \(ProyectoDetalleRules.numero(alDia)) h por día", pasaLaJornada: alDia > (p.jornada ?? 8))
    }

    static func cuerpoDelReparto(_ p: PlaneacionLeida, _ celdas: [Celda: String]) -> GuardarRepartoCuerpo {
        var renglones: [GuardarRepartoCuerpo.Renglon] = []
        for persona in p.reparto?.personas ?? [] {
            for c in conceptos(p) {
                let cantidad = numero(celdas[Celda(persona: persona.userId, concepto: c)] ?? "") ?? 0
                if cantidad > 0 { renglones.append(.init(userId: persona.userId, concepto: c, cantidad: cantidad)) }
            }
        }
        return GuardarRepartoCuerpo(reparto: renglones)
    }

    static func ajustado(_ p: PlaneacionLeida) -> Bool { p.reparto?.origen == "AJUSTADO" }
}
