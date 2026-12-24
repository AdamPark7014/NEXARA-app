import Foundation

/// «Por recibir» en Almacén, sin pantalla. Gemela de `PorRecibirRules.kt` y de `lib/por-recibir-api.ts` en la web.
enum PorRecibirReglas {
    private static let exacto = Locale(identifier: "en_US_POSIX")

    /// Lo que llegó de cada partida, como se escribe. Empieza en lo que falta: lo normal es que llegue completo.
    static func inicial(_ o: OrdenPorRecibir) -> [Int: String] {
        Dictionary((o.partidas ?? []).map { ($0.id, texto($0.falta ?? 0)) }, uniquingKeysWith: { primero, _ in primero })
    }

    static func redondo(_ valor: Double) -> Double { (valor * 10_000).rounded() / 10_000 }

    /// Sin separador de miles: «1,000» se leería como uno.
    static func texto(_ valor: Double) -> String {
        var t = String(format: "%.4f", locale: exacto, redondo(valor))
        while t.hasSuffix("0") { t.removeLast() }
        if t.hasSuffix(".") { t.removeLast() }
        return t
    }

    /// Vacío es cero (no llegó); `nil` si no es una cantidad.
    static func cantidadDe(_ escrito: String?) -> Double? {
        let limpio = (escrito ?? "").trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        if limpio.isEmpty { return 0 }
        guard let n = Double(limpio), n.isFinite, n >= 0 else { return nil }
        return n
    }

    /// Lo que impide registrarlo; `nil` si ya está.
    static func problema(_ o: OrdenPorRecibir, _ captura: [Int: String]) -> String? {
        var llego = false
        for p in o.partidas ?? [] {
            guard let n = cantidadDe(captura[p.id]) else { return "Revisa la cantidad de «\(nombre(p))»" }
            let falta = p.falta ?? 0
            if n > falta { return "De «\(nombre(p))» solo faltan \(texto(falta)). Si llegó de más, regístralo como entrada." }
            if n > 0 { llego = true }
        }
        return llego ? nil : "Indica al menos una cantidad que haya llegado"
    }

    static func cuerpo(_ o: OrdenPorRecibir, _ captura: [Int: String], almacenId: Int?, nota: String) -> RecibirOrdenCuerpo {
        let limpia = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        return RecibirOrdenCuerpo(
            partidas: (o.partidas ?? []).compactMap { p in
                guard let n = cantidadDe(captura[p.id]), n > 0 else { return nil }
                return RecibirOrdenCuerpo.Partida(id: p.id, cantidad: n)
            },
            almacenId: almacenId,
            nota: limpia.isEmpty ? nil : limpia
        )
    }

    /// Lo que se confirma antes de registrar: qué sigue faltando.
    static func loQueFaltara(_ o: OrdenPorRecibir, _ captura: [Int: String]) -> String {
        let faltan: [String] = (o.partidas ?? []).compactMap { p in
            let resto = redondo((p.falta ?? 0) - (cantidadDe(captura[p.id]) ?? 0))
            return resto > 0 ? "\(texto(resto)) × \(nombre(p))" : nil
        }
        return faltan.isEmpty ? "Con esto la orden queda completa." : "Quedan por llegar: \(faltan.joined(separator: ", "))."
    }

    static func nombre(_ p: PartidaPorRecibir) -> String { limpio(p.descripcion) ?? "Artículo" }

    /// «Faltan 6 de 10 pz».
    static func avance(_ p: PartidaPorRecibir) -> String {
        let unidad = limpio(p.unidad).map { " \($0)" } ?? ""
        return "Faltan \(texto(p.falta ?? 0)) de \(texto(p.pedido ?? 0))\(unidad)"
    }

    /// «Syscom · 3 artículos · llegó una parte».
    static func resumen(_ o: OrdenPorRecibir) -> String {
        let n = (o.partidas ?? []).count
        return [limpio(o.proveedor), n == 1 ? "1 artículo" : "\(n) artículos", o.enParte == true ? "llegó una parte" : nil]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    /// «4 × Cámara domo», un renglón por artículo.
    static func articulos(_ r: RecepcionReciente) -> [String] {
        (r.articulos ?? []).map { "\(texto($0.cantidad ?? 0)) × \(limpio($0.descripcion) ?? "Artículo")" }
    }

    /// «PO-000021 · 4 × Cámara domo y 1 más».
    static func resumen(_ r: RecepcionReciente) -> String {
        let lineas = articulos(r)
        let llego = lineas.first.map { lineas.count > 1 ? "\($0) y \(lineas.count - 1) más" : $0 }
        return [limpio(r.orden), llego].compactMap { $0 }.joined(separator: " · ")
    }

    /// Lo que dice la fila de Almacén.
    static func cuenta(_ ordenes: [OrdenPorRecibir]) -> String {
        if ordenes.isEmpty { return "Nada en camino. Ve lo recibido hace poco" }
        let atrasadas = ordenes.filter { $0.atrasada == true }.count
        let total = ordenes.count == 1 ? "1 orden espera mercancía" : "\(ordenes.count) órdenes esperan mercancía"
        switch atrasadas {
        case 0: return total
        case 1: return "\(total), 1 atrasada"
        default: return "\(total), \(atrasadas) atrasadas"
        }
    }

    private static func limpio(_ texto: String?) -> String? {
        guard let t = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }
}
