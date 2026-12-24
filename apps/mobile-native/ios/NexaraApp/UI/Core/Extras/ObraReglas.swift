import Foundation

/// Tiempos de obra, sin pantalla. Gemela de `ObraRules.kt`; en la web, `erp/proyectos/obra`. Las cuentas son de la API.
enum ObraReglas {
    private static let puestos: Set<String> = ["ceo", "dir_operaciones", "coord_operaciones", "arquitecto"]

    /// Los mismos puestos que la web (`ROLES_DE_OBRA`). La API es la autoridad.
    static func laVe(esDireccion: Bool, rol: String?) -> Bool { esDireccion || puestos.contains(rol ?? "") }

    private static func tiempo(_ min: Double?) -> String { NxFormat.duracion(minutos: Int((min ?? 0).rounded())) }

    /// «12 actividades terminadas · 86 h · 5 ligadas a un proyecto»
    static func resumen(_ d: TiemposObra) -> String {
        let n = d.actividades ?? 0
        let ligadas = d.ligadas ?? 0
        let horas = Int((Double(d.minutos ?? 0) / 60).rounded())
        return [
            n == 1 ? "1 actividad terminada" : "\(n) actividades terminadas",
            "\(horas) h",
            ligadas == 1 ? "1 ligada a un proyecto" : "\(ligadas) ligadas a un proyecto",
        ].joined(separator: " · ")
    }

    /// «8 veces · calculado 2 h 30 min»; sin cálculo lo dice, no enseña un cero.
    static func detalle(_ t: TiemposObra.PorTipo) -> String {
        let veces = t.veces == 1 ? "1 vez" : "\(t.veces ?? 0) veces"
        guard let calculado = t.calculadoMin else { return "\(veces) · sin tiempo calculado" }
        return "\(veces) · calculado \(tiempo(calculado))"
    }

    static func real(_ t: TiemposObra.PorTipo) -> String { tiempo(t.realMin) }

    /// Tomó más de lo calculado: se marca. Sin cálculo no hay contra qué medir.
    static func sePaso(_ t: TiemposObra.PorTipo) -> Bool {
        guard let calculado = t.calculadoMin else { return false }
        return (t.realMin ?? 0) > calculado
    }

    static func detalle(_ s: TiemposObra.PorSitio) -> String {
        let n = s.actividades ?? 0
        return "\(n == 1 ? "1 actividad" : "\(n) actividades") · \(tiempo(s.minutos))"
    }

    static func porLigar(_ s: TiemposObra.PorSitio) -> [Int] { s.sinProyecto ?? [] }

    /// Lo que quedó: si otro ligó alguna mientras tanto, se dice.
    static func quedo(_ r: ObraLigada) -> String {
        let n = r.ligadas ?? 0
        let ligadas = n == 1 ? "1 actividad ligada al proyecto." : "\(n) actividades ligadas al proyecto."
        let omitidas = r.omitidas ?? 0
        return omitidas > 0 ? "\(ligadas) \(omitidas) ya no se podían ligar." : ligadas
    }
}
