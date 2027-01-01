import Foundation

/// Órdenes de compra y proveedores en Almacén, sin pantalla. Gemela de `OrdenCompraRules.kt`; en la web, `erp/procurement`.
enum OrdenCompraReglas {
    struct Renglon: Equatable, Identifiable {
        var clave: Int
        var articulo = ""
        var cantidad = "1"
        var precio = ""
        var id: Int { clave }
        var enBlanco: Bool { limpio(articulo).isEmpty && limpio(precio).isEmpty }
    }

    struct Formulario: Equatable {
        var proveedor = ""
        var renglones = [Renglon(clave: 1)]
        /// `AAAA-MM-DD`, o vacío.
        var llega = ""
        var paraQue = ""
        var conIva = true

        var sucio: Bool { !limpio(proveedor).isEmpty || !llega.isEmpty || !limpio(paraQue).isEmpty || renglones.contains { !$0.enBlanco } }

        mutating func agregarRenglon() {
            renglones.append(Renglon(clave: (renglones.map(\.clave).max() ?? 0) + 1))
        }

        mutating func quitarRenglon(_ clave: Int) {
            renglones.removeAll { $0.clave == clave }
        }
    }

    enum Tono { case espera, curso, bien, neutro }

    static let maxRenglones = 50
    static let porcentajeIva: Double = 16
    private static let maxSugerencias = 4

    static func limpio(_ texto: String) -> String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func cumple(_ texto: String, _ patron: String) -> Bool {
        texto.range(of: "^(?:\(patron))$", options: .regularExpression) != nil
    }

    /// «1,250.50» y «$1,250» son miles; «12,5» es doce y medio.
    static func numeroDe(_ texto: String) -> Double? { montoDe(texto).flatMap { $0 > 0 ? $0 : nil } }

    /// Igual, y acepta el cero.
    static func montoDe(_ texto: String) -> Double? {
        var t = limpio(texto)
        if t.hasPrefix("$") { t = limpio(String(t.dropFirst())) }
        let conMiles = cumple(t, "[0-9]{1,3}(,[0-9]{3})+(\\.[0-9]*)?")
        t = t.replacingOccurrences(of: ",", with: conMiles ? "" : ".")
        guard let valor = Double(t), valor.isFinite, valor >= 0 else { return nil }
        return valor
    }

    /// Lo que falta para crearla; `nil` si ya está. Un renglón a medias se señala: en la web se perdía sin avisar.
    static func falta(_ f: Formulario) -> String? {
        if limpio(f.proveedor).isEmpty { return "Escribe el proveedor" }
        let escritos = f.renglones.filter { !$0.enBlanco }
        if escritos.isEmpty { return "Agrega al menos un artículo con su precio" }
        for r in escritos {
            let nombre = limpio(r.articulo)
            if nombre.isEmpty { return "Falta decir qué artículo es" }
            if numeroDe(r.cantidad) == nil { return "Revisa la cantidad de «\(nombre)»" }
            if numeroDe(r.precio) == nil { return "Escribe el precio de «\(nombre)»" }
        }
        return nil
    }

    static func iva(_ f: Formulario) -> Double {
        f.conIva ? (subtotal(f) * porcentajeIva).rounded() / 100 : 0
    }

    static func total(_ f: Formulario) -> Double { subtotal(f) + iva(f) }

    /// Lo escrito: el precio de cada artículo va sin IVA.
    static func subtotal(_ f: Formulario) -> Double {
        f.renglones.filter { !$0.enBlanco }.reduce(0) { $0 + (numeroDe($1.cantidad) ?? 0) * (numeroDe($1.precio) ?? 0) }
    }

    static func cuerpo(_ f: Formulario, hoy: String) -> CrearOrdenCompraCuerpo {
        let paraQue = limpio(f.paraQue)
        let tasa: Double = f.conIva ? porcentajeIva : 0
        return CrearOrdenCompraCuerpo(
            supplierName: limpio(f.proveedor),
            orderDate: hoy,
            expectedDate: f.llega.isEmpty ? nil : f.llega,
            notes: paraQue.isEmpty ? nil : "Para: \(paraQue)",
            items: f.renglones.filter { !$0.enBlanco }.map {
                CrearOrdenCompraCuerpo.Partida(
                    description: limpio($0.articulo),
                    quantity: numeroDe($0.cantidad) ?? 0,
                    unitPrice: numeroDe($0.precio) ?? 0,
                    taxRate: tasa
                )
            }
        )
    }

    /// Los ya registrados que se parecen a lo escrito; ninguno si ya está escrito completo.
    static func sugerencias(_ proveedores: [ProveedorCompra], _ texto: String) -> [String] {
        let busca = limpio(texto).lowercased()
        let nombres = proveedores.compactMap(\.name).map(limpio).filter { !$0.isEmpty }
        if nombres.contains(where: { $0.lowercased() == busca }) { return [] }
        return Array(nombres.filter { busca.isEmpty || $0.lowercased().contains(busca) }.prefix(maxSugerencias))
    }

    /// El servidor da de alta al que no existe: se dice antes de mandarla, por si fue un dedazo.
    static func esNuevo(_ proveedores: [ProveedorCompra], _ texto: String) -> Bool {
        let nombre = limpio(texto)
        return !nombre.isEmpty && !proveedores.contains { limpio($0.name ?? "") == nombre }
    }

    /// `rfcAntes`: el servidor no borra un RFC ya guardado; se dice en vez de contestar «guardado».
    static func faltaProveedor(nombre: String, rfc: String, rfcAntes: String = "") -> String? {
        if limpio(nombre).isEmpty { return "Ponle el nombre o razón social" }
        let clave = limpio(rfc).uppercased()
        if clave.isEmpty, !rfcAntes.isEmpty { return "El RFC ya guardado se corrige, no se deja vacío" }
        if !clave.isEmpty, !cumple(clave, "[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}") {
            return "El RFC lleva 12 caracteres (empresa) o 13 (persona)"
        }
        return nil
    }

    static func cuerpoProveedor(nombre: String, rfc: String, nota: String) -> ProveedorCuerpo {
        let clave = limpio(rfc).uppercased()
        let texto = limpio(nota)
        return ProveedorCuerpo(name: limpio(nombre), rfc: clave.isEmpty ? nil : clave, description: texto.isEmpty ? nil : texto)
    }

    static func estado(_ status: String?) -> String {
        switch status {
        case "DRAFT", "PENDING": return "Por aprobar"
        case "SENT": return "Enviada"
        case "CONFIRMED": return "Confirmada"
        case "PARTIALLY_RECEIVED": return "Recibida en parte"
        case "RECEIVED": return "Recibida"
        case "INVOICED": return "Facturada"
        case "CANCELLED": return "Cancelada"
        default: return "En proceso"
        }
    }

    static func tono(_ status: String?) -> Tono {
        switch status {
        case "DRAFT", "PENDING": return .espera
        case "RECEIVED", "INVOICED": return .bien
        case "CANCELLED": return .neutro
        default: return .curso
        }
    }

    /// «2 × Bobina UTP», un renglón por partida.
    static func partidas(_ items: [OrdenCompra.Partida]) -> String {
        items.map { "\(AlmacenReglas.cantidad($0.quantity?.value ?? 0)) × \($0.description ?? "")" }.joined(separator: "\n")
    }

    static func resumen(_ ordenes: [OrdenCompra]) -> String {
        let espera = ordenes.filter { tono($0.status) == .espera }.count
        return espera == 0 ? "Ninguna por aprobar" : "\(espera) por aprobar"
    }
}
