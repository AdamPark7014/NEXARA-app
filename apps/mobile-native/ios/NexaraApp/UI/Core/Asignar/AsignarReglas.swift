import Foundation

/// La actividad desde la que se abrió el formulario: ya no se elige.
struct ActividadFija: Hashable {
    var id: Int
    var folio: String?
    var titulo: String?
    var fecha: String?
    var responsableId: Int?
}

/// Lo que se le puede apartar a una actividad; `icono` es la clave del dibujo de su módulo.
enum Recurso: String, CaseIterable, Identifiable {
    case vehiculo = "Vehículo"
    case viatico = "Viático"
    case herramienta = "Herramienta"
    case material = "Material"

    var id: String { rawValue }
    var icono: String {
        switch self {
        case .vehiculo: return "erp-vehiculos"
        case .viatico: return "viatics"
        case .herramienta: return "erp-herramientas"
        case .material: return "erp-almacen"
        }
    }
}

/// Lo que comparten los formularios de asignar: cómo se nombra una actividad, cómo se busca a una persona y qué día propone la actividad.
/// Web: `components/asignar/ParaQuien.tsx`; espejo Android: `AsignarRules.kt`.
enum AsignarReglas {
    /// Lo que la API le deja asignar a quien mira. A un trabajo ya cerrado o cancelado no se le aparta nada.
    static func recursos(_ puede: PuedeAsignar?, estatus: String?) -> [Recurso] {
        guard let puede, !TrayectoRules.cancelada(estatus), !TrayectoRules.entregada(estatus, fotoSalida: false) else { return [] }
        return Recurso.allCases.filter { recurso in
            switch recurso {
            case .vehiculo: return puede.vehiculo == true
            case .viatico: return puede.viatico == true
            case .herramienta: return puede.herramienta == true
            case .material: return puede.material == true
            }
        }
    }

    private static let dias = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return c
    }()

    private static func conTexto(_ x: String?) -> String? {
        guard let t = x?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }

    static func nombre(_ p: PersonaParaAsignar) -> String { conTexto(p.nombre) ?? "Persona \(p.id)" }

    static func titulo(_ a: ActividadAsignable) -> String { conTexto(a.titulo) ?? conTexto(a.folio) ?? "Actividad \(a.id)" }

    /// «IPADE · vie 18 dic · AN-0042»: lo que distingue dos actividades con el mismo título.
    static func detalle(_ a: ActividadAsignable) -> String? {
        let dia = PrestamosReglas.instante(a.fecha).map { d -> String in
            let c = calendario.dateComponents([.weekday, .day, .month], from: d)
            return "\(dias[(c.weekday ?? 1) - 1]) \(c.day ?? 1) \(meses[(c.month ?? 1) - 1])"
        }
        let folio = conTexto(a.titulo) == nil ? nil : conTexto(a.folio)
        let terminada = a.terminada == true ? "Terminada" : nil
        return conTexto([conTexto(a.de), conTexto(a.responsable), dia, terminada, folio].compactMap { $0 }.joined(separator: " · "))
    }

    static func asignable(_ f: ActividadFija) -> ActividadAsignable {
        ActividadAsignable(id: f.id, folio: f.folio, titulo: f.titulo, fecha: f.fecha)
    }

    private static func llano(_ x: String) -> String {
        x.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Por nombre o por puesto, sin importar acentos.
    static func buscar(_ personas: [PersonaParaAsignar], _ consulta: String) -> [PersonaParaAsignar] {
        let q = llano(consulta)
        return q.isEmpty ? personas : personas.filter { llano("\($0.nombre ?? "") \($0.puesto ?? "")").contains(q) }
    }

    static func buscar(_ actividades: [ActividadAsignable], _ consulta: String) -> [ActividadAsignable] {
        let q = llano(consulta)
        return q.isEmpty ? actividades : actividades.filter { llano("\(titulo($0)) \(detalle($0) ?? "")").contains(q) }
    }

    /// La API solo contesta a quien asigna viáticos, herramienta o material; a los demás no se les pregunta.
    static func leeLoAsignado(_ puede: PuedeAsignar?) -> Bool {
        puede?.viatico == true || puede?.herramienta == true || puede?.material == true
    }

    static func recurso(de tipo: String?) -> Recurso {
        switch tipo {
        case "herramienta": return .herramienta
        case "material": return .material
        default: return .viatico
        }
    }

    static func tono(_ clave: String?) -> NxTone {
        switch clave {
        case "success": return .success
        case "warning": return .warning
        case "danger": return .danger
        case "info": return .info
        default: return .neutral
        }
    }

    /// Al elegir una actividad que toca otro día, el uso cae ese día de 9 a 18. Una de hoy o vencida no mueve nada.
    static func fechasDeActividad(_ fecha: String?, ahora: Date) -> (sale: Date, regresa: Date)? {
        guard let d = PrestamosReglas.instante(fecha) else { return nil }
        let dia = calendario.startOfDay(for: d)
        guard dia > calendario.startOfDay(for: ahora),
              let sale = calendario.date(bySettingHour: 9, minute: 0, second: 0, of: dia),
              let regresa = calendario.date(bySettingHour: 18, minute: 0, second: 0, of: dia) else { return nil }
        return (sale, regresa)
    }
}
