import Foundation

/// Los kits de cada persona, para quien administra: qué trae, qué toca revisar, qué daño falta resolver.
/// Mismas reglas que la web (`ToolUserKitPanel`, `KitInspeccionesPanel`); gemelo: `KitsDeEmpresa.kt`.
enum KitsDeEmpresa {
    typealias Dia = HerramientasReglas.Dia
    typealias Chip = (texto: String, tono: HerramientasReglas.Tono)

    /// Cada cuánto se revisa. 0 = sin revisión periódica.
    static let cadencias = [0, 30, 60, 90, 180]

    /// Lo de la próxima semana ya se puede ir revisando.
    private static let diasPorVencer = 7

    /// Los que acepta el servidor en una revisión.
    static let maxFotosRevision = 8

    enum Estado: String, CaseIterable, Hashable {
        case ok = "OK"
        case observado = "OBSERVADO"
        case danado = "DANADO"

        var etiqueta: String {
            switch self {
            case .ok: return "En orden"
            case .observado: return "Con observaciones"
            case .danado: return "Dañado"
            }
        }

        var tono: HerramientasReglas.Tono {
            switch self {
            case .ok: return .exito
            case .observado: return .aviso
            case .danado: return .peligro
            }
        }

        static func de(_ api: String?) -> Estado { api.flatMap { Estado(rawValue: $0) } ?? .ok }
    }

    enum Causa: String, CaseIterable, Hashable {
        case falla = "EQUIPMENT_FAILURE"
        case malUso = "USER_MISUSE"

        var etiqueta: String { self == .falla ? "Falla del equipo" : "Mal uso" }

        var queSigue: String {
            self == .falla
                ? "Se va a reparación. Si hay otra igual en almacén, se le asigna en su lugar."
                : "Se va a reparación y se le genera una multa por el monto que pongas."
        }
    }

    struct KitDePersona: Identifiable {
        let id: Int
        let nombre: String
        let piezas: [KitAsignacion]
    }

    /// Lo que cada quien trae hoy, por nombre; lo que reclama atención va primero.
    static func porPersona(_ kits: [KitAsignacion], consulta: String, hoy: Dia) -> [KitDePersona] {
        let busca = llano(consulta)
        let activos = HerramientasReglas.kitActivo(kits).filter { $0.user?.id != nil }
        return Dictionary(grouping: activos, by: { $0.user?.id ?? 0 })
            .compactMap { id, piezas -> KitDePersona? in
                let nombre = piezas.first?.user?.nombre?.nilSiVacio ?? "Persona \(id)"
                let visibles = busca.isEmpty || llano(nombre).contains(busca) ? piezas : piezas.filter { coincide($0, busca) }
                guard !visibles.isEmpty else { return nil }
                return KitDePersona(id: id, nombre: nombre, piezas: HerramientasReglas.ordenarKit(visibles, hoy: hoy))
            }
            .sorted { (llano($0.nombre), $0.id) < (llano($1.nombre), $1.id) }
    }

    /// Vencidos y los de la próxima semana, del más atrasado al que falta más.
    static func porRevisar(_ kits: [KitAsignacion], hoy: Dia) -> [KitAsignacion] {
        HerramientasReglas.kitActivo(kits)
            .compactMap { kit in
                HerramientasReglas.diasPara(kit.proximaInspeccion, hoy: hoy).map { (kit: kit, dias: $0) }
            }
            .filter { $0.dias <= diasPorVencer }
            .sorted { ($0.dias, $0.kit.id) < ($1.dias, $1.kit.id) }
            .map { $0.kit }
    }

    static func cuandoToca(_ asignacion: KitAsignacion, hoy: Dia) -> Chip? {
        guard let dias = HerramientasReglas.diasPara(asignacion.proximaInspeccion, hoy: hoy) else { return nil }
        if dias == 0 { return ("Toca hoy", .peligro) }
        if dias < 0 { return ("\(contarDias(-dias)) de atraso", .peligro) }
        return ("En \(contarDias(dias))", dias <= diasPorVencer ? .aviso : .neutro)
    }

    /// Lo más urgente de la pieza, en un chip.
    static func chip(_ asignacion: KitAsignacion, hoy: Dia) -> Chip {
        let reportes = reportesPendientes(asignacion).count
        if reportes > 0 { return (reportes == 1 ? "Daño reportado" : "\(reportes) daños reportados", .aviso) }
        if asignacion.inventoryItem?.status == "IN_REPAIR" { return ("En reparación", .aviso) }
        if let dias = HerramientasReglas.diasPara(asignacion.proximaInspeccion, hoy: hoy), dias <= 0 {
            return ("Por revisar", .peligro)
        }
        return ("Sin pendientes", .exito)
    }

    static func reportesPendientes(_ asignacion: KitAsignacion) -> [KitEvento] {
        asignacion.events.filter { $0.resolution == "PENDING" && $0.id != nil }
    }

    static func etiquetaCadencia(_ dias: Int?) -> String {
        guard let dias, dias > 0 else { return "Sin revisión" }
        return "\(dias) días"
    }

    static func avisoCadencia(_ dias: Int) -> String {
        dias > 0 ? "Se revisa cada \(dias) días." : "Ya no tiene revisión periódica."
    }

    /// Con un daño sin resolver no se regresa: el servidor tampoco deja.
    static func puedeRegresar(_ asignacion: KitAsignacion) -> Bool {
        asignacion.isActive != false && reportesPendientes(asignacion).isEmpty
    }

    static func faltaParaAsignar(piezaId: Int?, personaId: Int?) -> String? {
        if piezaId == nil { return "Elige la herramienta." }
        return personaId == nil ? "Elige a la persona." : nil
    }

    static func faltaParaRevision(_ estado: Estado, notas: String) -> String? {
        estado != .ok && notas.nilSiVacio == nil ? "Escribe qué observaste." : nil
    }

    /// El monto en pesos, o `nil` si no es un número mayor a cero. Acepta «1,250.50».
    static func monto(_ texto: String) -> Double? {
        let limpio = texto
            .replacingOccurrences(of: ",", with: "")
            .replacingOccurrences(of: "$", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard let valor = Double(limpio), valor > 0, valor.isFinite else { return nil }
        return valor
    }

    static func faltaParaResolver(_ causa: Causa?, monto texto: String) -> String? {
        guard let causa else { return "Elige qué pasó." }
        return causa == .malUso && monto(texto) == nil ? "Escribe el monto de la multa." : nil
    }

    /// Los estados que se pueden poner a mano. Vacío: la trae alguien en préstamo y cambia sola al recibirla.
    static func estadosEditables(_ pieza: PiezaDeInventario) -> [(valor: String, texto: String)] {
        switch pieza.poseedor?.tipo {
        case "PRESTAMO", "APARTADA":
            return []
        case "KIT" where pieza.status == "IN_REPAIR":
            return [("IN_REPAIR", "En reparación"), ("AVAILABLE", "Ya reparada")]
        case "KIT":
            return [("ASSIGNED", "En su kit"), ("IN_REPAIR", "En reparación")]
        default:
            return [("AVAILABLE", "Disponible"), ("IN_REPAIR", "En reparación"), ("RETIRED", "Dada de baja")]
        }
    }

    static func ayudaDeEstado(_ pieza: PiezaDeInventario) -> String {
        let nombre = pieza.poseedor?.persona?.nombre?.nilSiVacio ?? "alguien"
        switch pieza.poseedor?.tipo {
        case "PRESTAMO": return "La trae \(nombre): al recibirla cambia sola."
        case "APARTADA": return "Está apartada para \(nombre): al entregarla cambia sola."
        case "KIT": return "Es del kit de \(nombre). Ya reparada, vuelve a su kit."
        default: return "Dada de baja, sale del inventario activo."
        }
    }

    /// Lo que está fuera en préstamo o ya se dio de baja no se reemplaza.
    static func puedeReemplazar(_ pieza: PiezaDeInventario) -> Bool {
        pieza.status != "RETIRED" && !["PRESTAMO", "APARTADA"].contains(pieza.poseedor?.tipo ?? "")
    }

    static func faltaParaEditar(nombre: String, modelo: String, serie: String) -> String? {
        if nombre.nilSiVacio == nil { return "Escribe el nombre." }
        if modelo.nilSiVacio == nil { return "Escribe el modelo." }
        return serie.nilSiVacio == nil ? "Escribe el número de serie." : nil
    }

    private static func contarDias(_ n: Int) -> String { n == 1 ? "1 día" : "\(n) días" }

    private static func coincide(_ asignacion: KitAsignacion, _ busca: String) -> Bool {
        let pieza = asignacion.inventoryItem
        return [pieza?.toolName, pieza?.model, pieza?.serialNumber, pieza?.codigoInterno]
            .contains { llano($0 ?? "").contains(busca) }
    }

    private static func llano(_ texto: String) -> String {
        texto.trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
    }
}
