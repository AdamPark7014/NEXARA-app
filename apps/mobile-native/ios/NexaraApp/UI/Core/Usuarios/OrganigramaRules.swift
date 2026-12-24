import Foundation

/// Quién reporta a quién, como la lista de `/erp/organigrama` en pantalla angosta. Android `OrganigramaRules`.
enum OrganigramaRules {
    /// Con más gente que esta hace falta buscar.
    static let conBusqueda = 12
    /// Más sangría que esta deja el nombre sin espacio en el teléfono.
    static let nivelMaximo = 4

    struct Fila: Equatable, Identifiable {
        var persona: PersonaOrg
        var nivel: Int
        var alLadoDe: String?
        var id: Int { persona.id }
    }

    /// Cada persona seguida de su gente.
    static func filas(_ raices: [PersonaOrg]) -> [Fila] {
        var nombres: [Int: String] = [:]
        func nombrar(_ p: PersonaOrg) {
            nombres[p.id] = p.nombre ?? ""
            (p.children ?? []).forEach(nombrar)
        }
        raices.forEach(nombrar)
        var salida: [Fila] = []
        func agregar(_ p: PersonaOrg, _ nivel: Int) {
            salida.append(Fila(persona: p, nivel: min(nivel, nivelMaximo), alLadoDe: p.lateralDeId.flatMap { nombres[$0] }))
            for hijo in p.children ?? [] { agregar(hijo, nivel + 1) }
        }
        for raiz in raices { agregar(raiz, 0) }
        return salida
    }

    /// Al buscar se quita la sangría: lo que sale ya no está junto a su jefe.
    static func buscar(_ filas: [Fila], _ consulta: String) -> [Fila] {
        let q = plano(recortado(consulta))
        if q.isEmpty { return filas }
        return filas
            .filter { f in [f.persona.nombre, f.persona.puesto, f.persona.department?.nombre].contains { plano($0 ?? "").contains(q) } }
            .map { Fila(persona: $0.persona, nivel: 0, alLadoDe: $0.alLadoDe) }
    }

    static func aCargo(_ p: PersonaOrg) -> Int { (p.children ?? []).reduce(0) { $0 + 1 + aCargo($1) } }

    static func subtitulo(_ fila: Fila) -> String {
        var partes: [String] = []
        let puesto = recortado(fila.persona.puesto ?? "")
        if !puesto.isEmpty { partes.append(puesto) }
        let gente = aCargo(fila.persona)
        if gente > 0 { partes.append("\(gente) a cargo") }
        if let otra = fila.alLadoDe, !otra.isEmpty { partes.append("Al lado de \(otra)") }
        return partes.joined(separator: " · ")
    }

    /// Nadie puede reportar a su propia gente: se quitan la persona y todo lo que cuelga de ella.
    static func opciones(_ filas: [Fila], para persona: PersonaOrg) -> [PersonaOrg] {
        let propios = Set(self.filas([persona]).map(\.id))
        return filas.map(\.persona)
            .filter { !propios.contains($0.id) }
            .sorted { plano($0.nombre ?? "") < plano($1.nombre ?? "") }
    }

    /// Cambiar de jefe cambia quién le aprueba; se dice antes de guardar.
    static func avisoDeJefe(antes: Int?, ahora: Int?, nombre: String?) -> String? {
        if antes == ahora { return nil }
        if ahora == nil { return "Se queda sin jefe: nadie recibirá sus solicitudes como jefe directo." }
        return "Sus solicitudes y su equipo pasan a \(nombre ?? "")."
    }

    private static func recortado(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func plano(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")).lowercased()
    }
}
