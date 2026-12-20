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

    /// Lo que se ve al elegirla (Adam, 20-12: «en ligar cotización debes poder verla más»). Espejo de `detalle` en Android.
    static func detalle(_ c: CotizacionResumen) -> [(String, String)] {
        func lleno(_ s: String?) -> String? { let t = (s ?? "").trimmingCharacters(in: .whitespaces); return t.isEmpty ? nil : t }
        var filas: [(String, String)] = [("Cliente", lleno(c.clienteEmpresa) ?? lleno(c.clienteNombre) ?? "Sin cliente")]
        if let p = lleno(c.projectName) { filas.append(("Proyecto", p)) }
        if let t = lleno(c.total) { filas.append(("Total", PortalFormat.money(t, currency: c.currency))) }
        if let e = lleno(c.estadoEtiqueta) { filas.append(("Estado", e)) }
        if let g = lleno(c.segmentoEtiqueta) { filas.append(("Tipo", g)) }
        if let d = NxFormat.parseISO(c.issueDate) { filas.append(("Fecha", NxFormat.shortDay(d))) }
        if let d = NxFormat.parseISO(c.validUntil) { filas.append(("Vigente hasta", NxFormat.shortDay(d))) }
        return filas
    }

    /// «COT-0012 · Bodega Norte · Enviada · $12,300.00»: el total distingue dos del mismo cliente.
    static func etiquetaLarga(_ c: CotizacionResumen) -> String {
        guard let t = c.total?.trimmingCharacters(in: .whitespaces), !t.isEmpty else { return etiqueta(c) }
        return etiqueta(c) + " · " + PortalFormat.money(t, currency: c.currency)
    }
}
