import Foundation

/// Planos y anexos, paquetes y folio de una cotización, como en el editor de la web (`SeccionPlanos.tsx`). Android:
/// `PlanosCotizacionRules.kt`. El servidor vuelve a validar: una que ya salió no cambia sus anexos ni sus paquetes.
enum PlanosCotizacionRules {
    /// El mismo tope del servidor.
    static let maxNombre = 120
    static let maxCantidad = 9_999

    static let avisoSubido = "Anexo agregado. Sale en el PDF de la propuesta."
    static let avisoQuitado = "Anexo quitado."
    static let avisoOrden = "Cambios guardados."
    static let avisoPaquete = "Paquete agregado. Revisa sus precios: son de referencia."
    static let avisoFolio = "Folio asignado."

    /// Ya salió al cliente o se cerró: primero se edita para crear una versión nueva.
    static func editable(_ d: CotizacionDetalle) -> Bool { d.id != nil && d.bloqueada == false }

    /// Los precios de los paquetes están en pesos.
    static func admitePaquetes(_ d: CotizacionDetalle) -> Bool {
        editable(d) && EditarCotizacionRules.puede(d) && NuevaCotizacionRules.monedaDe(d.currency) == NuevaCotizacionRules.moneda
    }

    static func esPropio(_ p: PlanoCotizacion) -> Bool { p.origen != "actividad" }

    /// Los propios primero, en su orden; los que no traen archivo no se enseñan.
    static func lista(_ planos: [PlanoCotizacion]?) -> [PlanoCotizacion] {
        let con = (planos ?? []).filter { !($0.url ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        return con.filter(esPropio) + con.filter { !esPropio($0) }
    }

    static func propios(_ planos: [PlanoCotizacion]?) -> [PlanoCotizacion] { lista(planos).filter(esPropio) }

    static func esPdf(_ p: PlanoCotizacion) -> Bool { p.tipo == "pdf" || (p.url ?? "").lowercased().hasSuffix(".pdf") }

    static func titulo(_ p: PlanoCotizacion) -> String {
        let t = limpio(p.nombre)
        return t.isEmpty ? "Anexo" : t
    }

    static func detalle(_ p: PlanoCotizacion) -> String {
        let tipo = esPdf(p) ? "PDF" : "Imagen"
        return esPropio(p) ? tipo : "\(tipo) · Del levantamiento"
    }

    /// Con su extensión: sin ella el visor no sabría si es PDF o imagen.
    static func nombreDeArchivo(_ p: PlanoCotizacion) -> String {
        let ruta = (p.url ?? "").components(separatedBy: "?")[0] as NSString
        var ext = String(ruta.pathExtension.lowercased().prefix(5))
        if ext.isEmpty { ext = esPdf(p) ? "pdf" : "jpg" }
        let base = titulo(p)
        return base.lowercased().hasSuffix(".\(ext)") ? base : "\(base).\(ext)"
    }

    static func limpio(_ nombre: String?) -> String {
        let junto = (nombre ?? "").components(separatedBy: .whitespacesAndNewlines).filter { !$0.isEmpty }.joined(separator: " ")
        return String(junto.prefix(maxNombre)).trimmingCharacters(in: .whitespaces)
    }

    /// Lo escrito; si no, el nombre del archivo, y una foto de la cámara (que no trae nombre) se numera.
    static func nombreAlSubir(_ escrito: String, archivo: String, yaHay: Int) -> String {
        let t = limpio(escrito)
        if !t.isEmpty { return t }
        let base = limpio((archivo as NSString).deletingPathExtension)
        return base.isEmpty || base.lowercased().hasPrefix("comprobante") ? "Anexo \(yaHay + 1)" : base
    }

    /// La lista completa como la pide el servidor, con el nombre nuevo de uno y movido `pasos` lugares. nil = nada cambió.
    static func ordenados(_ propios: [PlanoCotizacion], url: String, nombre: String, pasos: Int) -> [PlanoOrdenado]? {
        let antes = propios.compactMap { p in p.url.map { PlanoOrdenado(url: $0, nombre: titulo(p)) } }
        guard let i = antes.firstIndex(where: { $0.url == url }) else { return nil }
        var lista = antes
        var movido = lista.remove(at: i)
        let nuevo = limpio(nombre)
        if !nuevo.isEmpty { movido.nombre = nuevo }
        lista.insert(movido, at: min(max(i + pasos, 0), lista.count))
        return lista == antes ? nil : lista
    }

    static func cantidad(_ texto: String) -> Int? {
        guard let n = Int(texto.trimmingCharacters(in: .whitespacesAndNewlines)), (1...maxCantidad).contains(n) else { return nil }
        return n
    }

    /// Ya trae partidas de ese paquete: el servidor las reemplaza, no las suma.
    static func yaTiene(_ claves: [String?], _ clave: String?) -> Bool {
        guard let clave else { return false }
        return claves.contains(clave)
    }

    static func textoRefolio(_ folio: String?) -> String {
        let f = limpio(folio)
        return "El folio \(f.isEmpty ? "actual" : f) no dice de quién es. El anterior queda guardado en versiones."
    }
}
