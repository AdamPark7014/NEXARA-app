import Foundation

/// Trabajar una sola cotización desde su actividad, sin pantalla. Gemela de `CotizacionAbiertaRules.kt`.
enum CotizacionAbiertaReglas {
    struct Renglon: Equatable, Identifiable {
        var clave: Int
        /// El de la partida en el servidor; `nil` si es nueva.
        var partidaId: Int?
        var concepto = ""
        var unidad = "pieza"
        var cantidad = "1"
        var precio = ""
        var id: Int { clave }

        /// Uno nuevo que nadie llenó: no se manda.
        var enBlanco: Bool {
            partidaId == nil && OrdenCompraReglas.limpio(concepto).isEmpty && OrdenCompraReglas.limpio(precio).isEmpty
        }
    }

    static let maxPartidas = 300

    private static func limpio(_ texto: String) -> String { OrdenCompraReglas.limpio(texto) }

    private static func numero(_ v: Double) -> String {
        v.truncatingRemainder(dividingBy: 1) == 0 && abs(v) < 1e15 ? String(Int(v)) : String(v)
    }

    static func desde(_ partidas: [CotizacionAbierta.Partida]?) -> [Renglon] {
        (partidas ?? []).enumerated().map { i, p in
            Renglon(
                clave: i + 1, partidaId: p.id, concepto: p.name ?? "", unidad: p.unit ?? "",
                cantidad: numero(p.qty ?? 0), precio: numero(p.unitPrice ?? 0)
            )
        }
    }

    static func conOtro(_ l: [Renglon]) -> [Renglon] { l + [Renglon(clave: (l.map(\.clave).max() ?? 0) + 1)] }

    /// Piezas enteras: el servidor no acepta medias.
    private static func cantidad(_ texto: String) -> Int? {
        guard let n = Int(limpio(texto).replacingOccurrences(of: ",", with: "")), (1...100_000).contains(n) else { return nil }
        return n
    }

    static func falta(_ l: [Renglon]) -> String? {
        for r in l where !r.enBlanco {
            let nombre = limpio(r.concepto)
            if nombre.isEmpty { return "Escribe el concepto de cada partida" }
            if cantidad(r.cantidad) == nil { return "La cantidad de «\(nombre)» va en enteros" }
            if OrdenCompraReglas.montoDe(r.precio) == nil { return "Revisa el precio de «\(nombre)»" }
        }
        return nil
    }

    static func suma(_ l: [Renglon]) -> Double {
        l.reduce(0) { $0 + Double(cantidad($1.cantidad) ?? 0) * (OrdenCompraReglas.montoDe($1.precio) ?? 0) }
    }

    static func cuerpo(version: String, _ l: [Renglon]) -> GuardarPartidasCuerpo {
        GuardarPartidasCuerpo(version: version, partidas: l.filter { !$0.enBlanco }.map { r in
            let unidad = limpio(r.unidad)
            return GuardarPartidasCuerpo.Partida(
                id: r.partidaId, name: limpio(r.concepto), unit: unidad.isEmpty ? nil : unidad,
                qty: cantidad(r.cantidad) ?? 0, unitPrice: OrdenCompraReglas.montoDe(r.precio) ?? 0
            )
        })
    }

    static func encabezado(_ a: CotizacionAbierta) -> String {
        let folio = a.folio ?? ""
        return a.soyQuienLaTrabaja == true ? "Te abrieron la cotización \(folio)" : "Cotización \(folio) abierta a \(a.para ?? "")"
    }

    static func detalle(_ a: CotizacionAbierta) -> String {
        let acceso: String
        if a.estado == "revocado" {
            acceso = "El acceso se cerró antes de terminar."
        } else if a.estado == "terminada" {
            acceso = "El acceso se cerró al terminar la actividad."
        } else if a.soyQuienLaTrabaja == true {
            acceso = "Solo esta, hasta que termines la actividad. Te la abrió \(a.otorgadoPor ?? "")."
        } else {
            acceso = "La abrió \(a.otorgadoPor ?? "")."
        }
        let n = a.cambios ?? 0
        let cambios = n == 0 ? "Sin cambios todavía." : n == 1 ? "1 cambio guardado." : "\(n) cambios guardados."
        return "\(acceso) \(cambios)"
    }
}
