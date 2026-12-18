import Foundation

/// El buscador de «Cliente» al asignar con formato (Adam, 18-12-2026: «¿por qué no aparece nada?»). Antes la lista salía
/// solo al escribir dos letras y, sin coincidencias, no decía nada. Ahora enseña los clientes recientes de las tres
/// listas (proyecto, servicio y comercial), cada uno con su etiqueta, y dice por qué está vacío. Espejo de Android.
enum BuscadorClientesRules {
    static let maximo = 8

    private static func normal(_ s: String?) -> String {
        (s ?? "").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Sin texto: los más recientes (la API ya los manda así). Con texto: por nombre o razón social, sin acentos.
    static func opciones(_ clientes: [CoreSalesClient], texto: String, maximo: Int = maximo) -> [CoreSalesClient] {
        let activos = clientes.filter { !$0.isInactive }
        let q = normal(texto)
        guard !q.isEmpty else { return Array(activos.prefix(maximo)) }
        return Array(activos.filter { normal($0.name).contains(q) || normal($0.legalName).contains(q) }.prefix(maximo))
    }

    /// «Proyecto · Servicio», en el orden de las áreas; nil si no trae lista.
    static func etiqueta(_ c: CoreSalesClient) -> String? {
        let partes = c.clientSectors.map { sector -> String in
            switch sector {
            case .proyecto: return "Proyecto"
            case .corporativo: return "Servicio"
            case .comercial: return "Comercial"
            }
        }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// Por qué no sale nadie; nil si hay opciones.
    static func vacio(_ clientes: [CoreSalesClient], texto: String) -> String? {
        if clientes.isEmpty { return "No se pudieron cargar los clientes. Revisa la señal y vuelve a abrir." }
        if opciones(clientes, texto: texto).isEmpty {
            return "Ningún cliente coincide con «\(texto.trimmingCharacters(in: .whitespacesAndNewlines))»."
        }
        return nil
    }
}
