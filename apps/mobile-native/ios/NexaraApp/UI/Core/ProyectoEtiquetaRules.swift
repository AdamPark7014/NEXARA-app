import Foundation

/// Cómo se nombra un proyecto en un selector, igual que la web (`lib/proyecto-etiqueta.ts`) y Android. Adam,
/// 18-12-2026: «esto de Ibero Puebla es un proyecto, pero no me deja ver qué es… Gestión de vigilancia». El título
/// solo no dice de quién es: se le pone el cliente al lado, salvo que el título ya lo traiga.
enum ProyectoEtiquetaRules {
    private static func normal(_ t: String) -> String {
        t.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func etiqueta(titulo: String, cliente: String?) -> String {
        let t = titulo.trimmingCharacters(in: .whitespacesAndNewlines)
        let c = (cliente ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if c.isEmpty { return t }
        if t.isEmpty { return c }
        return normal(t).contains(normal(c)) ? t : "\(t) · \(c)"
    }
}
