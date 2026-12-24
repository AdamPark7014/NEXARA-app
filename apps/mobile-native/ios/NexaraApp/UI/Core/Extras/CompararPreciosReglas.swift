import Foundation

/// Comparar precios entre proveedores, sin pantalla. Gemela de `CompararPreciosRules.kt`; en la web, `ComparacionCotizaciones.tsx`.
enum CompararPreciosReglas {
    typealias Orden = OrdenCompraReglas

    /// Lo escrito en un renglón.
    struct Captura: Equatable {
        var precio = ""
        var dias = ""
    }

    struct Precio: Equatable {
        let linea: Int
        let cuerpo: PrecioCuerpo
    }

    struct Formulario: Equatable {
        var requisicion: Int?
        var proveedores: [Int] = []
        /// `AAAA-MM-DD`, o vacío.
        var limite = ""
        var nota = ""

        var sucio: Bool { requisicion != nil || !proveedores.isEmpty || !limite.isEmpty || !Orden.limpio(nota).isEmpty }

        mutating func alternar(_ proveedor: Int) {
            if let i = proveedores.firstIndex(of: proveedor) { proveedores.remove(at: i) } else { proveedores.append(proveedor) }
        }
    }

    private static let maxDias = 730

    static func abierta(_ c: ComparacionPrecios?) -> Bool {
        guard let c else { return false }
        return c.status != "AWARDED" && c.status != "CANCELLED"
    }

    static func estado(_ status: String?) -> String {
        switch status {
        case "DRAFT", "SENT": return "Esperando precios"
        case "QUOTED": return "Con precios"
        case "AWARDED": return "Ya se compró"
        case "CANCELLED": return "Cancelada"
        default: return "En proceso"
        }
    }

    static func tono(_ status: String?) -> Orden.Tono {
        switch status {
        case "DRAFT", "SENT": return .espera
        case "AWARDED": return .bien
        case "CANCELLED": return .neutro
        default: return .curso
        }
    }

    static func titulo(_ c: ComparacionPrecios) -> String {
        let nombre = Orden.limpio(c.requisition?.title ?? "")
        return nombre.isEmpty ? (c.rfqNumber ?? "Comparación") : nombre
    }

    static func resumen(_ todas: [ComparacionPrecios]) -> String {
        let abiertas = todas.filter { abierta($0) }.count
        switch abiertas {
        case 0: return "Pide precio a varios y elige"
        case 1: return "1 abierta"
        default: return "\(abiertas) abiertas"
        }
    }

    /// Primero las abiertas; cada grupo queda como vino del servidor.
    static func ordenadas(_ todas: [ComparacionPrecios]) -> [ComparacionPrecios] {
        todas.filter { abierta($0) } + todas.filter { !abierta($0) }
    }

    /// Lo pedido que todavía se puede cotizar: ni rechazado, ni cancelado, ni vacío.
    static func cotizables(_ todas: [RequisicionCompra]) -> [RequisicionCompra] {
        todas.filter { $0.status != "REJECTED" && $0.status != "CANCELLED" && !($0.items ?? []).isEmpty }
    }

    static func nombreDe(_ r: RequisicionCompra) -> String {
        [Orden.limpio(r.title ?? ""), r.reqNumber ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    static func falta(_ f: Formulario) -> String? {
        if f.requisicion == nil { return "Elige qué se va a comprar" }
        if f.proveedores.isEmpty { return "Elige al menos un proveedor" }
        return nil
    }

    static func cuerpo(_ f: Formulario) -> CrearComparacionCuerpo {
        let nota = Orden.limpio(f.nota)
        return CrearComparacionCuerpo(
            requisitionId: f.requisicion ?? 0,
            supplierIds: f.proveedores,
            dueDate: f.limite.isEmpty ? nil : f.limite,
            notes: nota.isEmpty ? nil : nota
        )
    }

    /// Lo que ya está guardado, como se escribe en el campo («1250», «12.5»).
    static func guardado(_ r: RenglonDePrecio) -> Captura {
        var precio = ""
        if let valor = r.unitPrice?.value {
            precio = valor == valor.rounded() && abs(valor) < 1e12 ? String(Int64(valor)) : String(valor)
        }
        return Captura(precio: precio, dias: r.leadTimeDays.map { String($0) } ?? "")
    }

    static func captura(_ r: RenglonDePrecio, _ escrito: [Int: Captura]) -> Captura { escrito[r.id] ?? guardado(r) }

    private static func cambiados(
        _ d: ComparacionDetalle, _ escrito: [Int: Captura]
    ) -> [(proveedor: PreciosDeProveedor, renglon: RenglonDePrecio)] {
        var salida: [(proveedor: PreciosDeProveedor, renglon: RenglonDePrecio)] = []
        for p in d.suppliers ?? [] {
            for r in p.lines ?? [] where captura(r, escrito) != guardado(r) { salida.append((p, r)) }
        }
        return salida
    }

    static func hayCambios(_ d: ComparacionDetalle, _ escrito: [Int: Captura]) -> Bool { !cambiados(d, escrito).isEmpty }

    /// Lo primero que no se puede guardar, con el artículo y el proveedor; `nil` si todo está bien.
    static func problema(_ d: ComparacionDetalle, _ escrito: [Int: Captura]) -> String? {
        for (p, r) in cambiados(d, escrito) {
            let c = captura(r, escrito)
            let donde = "«\(r.description ?? "")» con \(p.supplierName ?? "")"
            if Orden.limpio(c.precio).isEmpty {
                return r.unitPrice?.value != nil
                    ? "El precio de \(donde) se corrige, no se deja vacío"
                    : "Falta el precio de \(donde)"
            }
            if Orden.numeroDe(c.precio) == nil { return "Revisa el precio de \(donde)" }
            if !Orden.limpio(c.dias).isEmpty, dias(c.dias) == nil {
                return "Los días de entrega de \(donde) van en número entero"
            }
        }
        return nil
    }

    private static func dias(_ texto: String) -> Int? {
        guard let n = Int(Orden.limpio(texto)), (0...maxDias).contains(n) else { return nil }
        return n
    }

    /// Solo los renglones que cambiaron.
    static func porGuardar(_ d: ComparacionDetalle, _ escrito: [Int: Captura]) -> [Precio] {
        cambiados(d, escrito).compactMap { par in
            let c = captura(par.renglon, escrito)
            guard let precio = Orden.numeroDe(c.precio) else { return nil }
            let cuerpo = PrecioCuerpo(unitPrice: precio, leadTimeDays: dias(c.dias), notes: par.renglon.notes)
            return Precio(linea: par.renglon.id, cuerpo: cuerpo)
        }
    }

    static func avance(_ p: PreciosDeProveedor) -> String { "\(p.quotedLines ?? 0) de \(p.totalLines ?? 0) con precio" }

    static func completo(_ p: PreciosDeProveedor) -> Bool { (p.totalLines ?? 0) > 0 && p.quotedLines == p.totalLines }

    /// «Mejor precio», «Entrega más rápida», las dos o ninguna. Con un solo proveedor completo no hay con quién comparar.
    static func ventajas(_ d: ComparacionDetalle, _ p: PreciosDeProveedor) -> [String] {
        guard (d.suppliers ?? []).filter({ completo($0) }).count >= 2 else { return [] }
        var salida: [String] = []
        if p.supplierId == d.bestPriceSupplierId { salida.append("Mejor precio") }
        // Sin días escritos el servidor cuenta cero: no es una entrega rápida, es un dato que falta.
        if p.supplierId == d.bestLeadTimeSupplierId, (p.lines ?? []).allSatisfy({ $0.leadTimeDays != nil }) {
            salida.append("Entrega más rápida")
        }
        return salida
    }

    /// Por qué no se puede comprar todavía a ese proveedor; `nil` si ya se puede.
    static func motivoParaNoComprar(_ p: PreciosDeProveedor, conCambios: Bool, aprueba: Bool) -> String? {
        if !aprueba { return "Lo elige quien aprueba las compras" }
        if conCambios { return "Guarda los precios antes de elegir" }
        if !completo(p) { return "Faltan precios de este proveedor" }
        return nil
    }
}
