import Foundation

/// Sucursal y cotización ligada al asignar (ff58df40a, espejo de `CotizacionLigaRules.kt` y de `OpsActivityForm.tsx`).
enum CotizacionLigaRules {
    /// Trabajo de campo sin proyecto, salvo traslados.
    static func pideSucursal(lugar: String?, conProyecto: Bool, tipoClave: String?) -> Bool {
        lugar == "campo" && !conProyecto && !(tipoClave?.hasSuffix(".traslado") ?? false)
    }

    private static func norm(_ t: String?) -> String {
        (t ?? "").folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")).lowercased()
    }

    /// Las del cliente elegido; si no hay, las 40 más recientes. La ya elegida siempre queda en la lista.
    static func opciones(_ todas: [CotizacionResumen], cliente: String?, elegida: Int?) -> [CotizacionResumen] {
        let conId = todas.filter { $0.id != nil }
        guard !conId.isEmpty else { return [] }
        let c = norm(cliente).trimmingCharacters(in: .whitespaces)
        let delCliente = c.isEmpty ? [] : conId.filter { norm($0.clienteEmpresa).contains(c) || norm($0.clienteNombre).contains(c) }
        let lista = delCliente.isEmpty ? Array(conId.prefix(40)) : delCliente
        if let ya = conId.first(where: { $0.id == elegida }), !lista.contains(where: { $0.id == ya.id }) { return [ya] + lista }
        return lista
    }

    /// «COT-0012 · Bodega Norte · Enviada».
    static func etiqueta(_ c: CotizacionResumen) -> String {
        func lleno(_ s: String?) -> String? { let t = (s ?? "").trimmingCharacters(in: .whitespaces); return t.isEmpty ? nil : t }
        return [
            lleno(c.folio) ?? "#\(c.id ?? 0)",
            lleno(c.clienteEmpresa) ?? lleno(c.clienteNombre) ?? "Sin cliente",
            lleno(c.estadoEtiqueta),
        ].compactMap { $0 }.joined(separator: " · ")
    }
}
