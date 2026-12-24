import Foundation

/// Condiciones de un proveedor y precios por volumen, sin pantalla. Gemela de `ConvenioRules.kt`; en la web, `WholesalePanel.tsx`.
enum ConvenioReglas {
    typealias Orden = OrdenCompraReglas

    struct Condiciones: Equatable {
        var convenio = false
        var credito = ""
        var limite = ""
        var descuento = ""
        var entrega = ""
        var minimo = ""
    }

    static func de(_ c: Convenio) -> Condiciones {
        Condiciones(
            convenio: c.esMayorista == true,
            credito: c.creditoDias.map(String.init) ?? "",
            limite: numero(c.limiteCredito),
            descuento: numero(c.descuentoBase),
            entrega: c.leadTimeDias.map(String.init) ?? "",
            minimo: numero(c.pedidoMinimo)
        )
    }

    /// «1500», «12.5»: sin miles, para volver a escribirlo en el campo.
    static func numero(_ v: Double?) -> String {
        guard let v, v.isFinite else { return "" }
        return v == v.rounded() && abs(v) < 1e15 ? String(Int(v)) : String(v)
    }

    /// Lo que hay que corregir; `nil` si ya se puede guardar. Vacío es «sin pactar», nunca cero.
    static func falta(_ c: Condiciones) -> String? {
        if !dias(c.credito) { return "Los días de crédito van en número entero" }
        if !monto(c.limite) { return "Revisa el límite de crédito" }
        if !monto(c.descuento) || (Orden.montoDe(c.descuento) ?? 0) >= 100 { return "El descuento va de 0 a 99.99 %" }
        if !dias(c.entrega) { return "Los días de entrega van en número entero" }
        if !monto(c.minimo) { return "Revisa el pedido mínimo" }
        return nil
    }

    private static func dias(_ t: String) -> Bool {
        let t = Orden.limpio(t)
        return t.isEmpty || Int(t).map { (0...3650).contains($0) } == true
    }

    private static func monto(_ t: String) -> Bool { Orden.limpio(t).isEmpty || Orden.montoDe(t) != nil }

    static func cuerpo(_ c: Condiciones) -> ConvenioCuerpo {
        ConvenioCuerpo(
            esMayorista: c.convenio,
            creditoDias: Int(Orden.limpio(c.credito)),
            limiteCredito: Orden.montoDe(c.limite),
            descuentoBase: Orden.montoDe(c.descuento),
            leadTimeDias: Int(Orden.limpio(c.entrega)),
            pedidoMinimo: Orden.montoDe(c.minimo)
        )
    }

    /// Lo que dice cada proveedor con convenio en la lista.
    static func resumen(_ c: ConvenioResumen) -> String {
        let dias = c.creditoDias ?? 0
        let plazo = dias > 0 ? "Crédito a \(dias) días" : "De contado"
        let debe = c.credito?.saldo ?? 0
        return debe > 0 ? "\(plazo) · se le debe \(NxFormat.mxn(debe))" : plazo
    }

    /// Lo que se le debe y lo que queda de crédito; `nil` si no hay nada que decir.
    static func saldo(_ c: CreditoProveedor?) -> String? {
        let debe = c?.saldo ?? 0
        let texto = debe > 0 ? "Se le debe \(NxFormat.mxn(debe))." : "No se le debe nada."
        guard let limite = c?.limite else { return debe > 0 ? texto : nil }
        let queda = c?.disponible ?? 0
        return queda > 0
            ? "\(texto) Quedan \(NxFormat.mxn(queda)) de \(NxFormat.mxn(limite)) de crédito."
            : "\(texto) Ya no queda crédito de \(NxFormat.mxn(limite))."
    }

    // MARK: Precios por volumen

    struct Precio: Equatable {
        /// El que se corrige; con `nil`, uno nuevo.
        var id: Int?
        var producto: Int?
        var nombre = ""
        var desde = ""
        var precio = ""
        /// `AAAA-MM-DD`, o vacío si no caduca.
        var vence = ""
        var moneda = "MXN"
        var empieza: String?
        var retirado = false
    }

    static func nombre(name: String?, sku: String?) -> String {
        let candidatos = [name, sku].compactMap { $0.map(Orden.limpio) }
        return candidatos.first { !$0.isEmpty } ?? "Producto sin nombre"
    }

    static func de(_ p: PrecioVolumen) -> Precio {
        Precio(
            id: p.id,
            producto: p.productId,
            nombre: nombre(name: p.product?.name, sku: p.product?.sku),
            desde: numero(p.cantidadMinima?.value),
            precio: numero(p.unitPrice?.value),
            vence: p.vigenteHasta.map { String($0.prefix(10)) } ?? "",
            moneda: p.currency ?? "MXN",
            empieza: p.vigenteDesde.map { String($0.prefix(10)) },
            retirado: p.activo == false
        )
    }

    /// Los vigentes primero; dentro, por producto y cantidad, como los manda el servidor. `hoy` en `AAAA-MM-DD`.
    static func ordenados(_ precios: [PrecioVolumen], hoy: String) -> [PrecioVolumen] {
        precios.filter { estado($0, hoy: hoy) == nil } + precios.filter { estado($0, hoy: hoy) != nil }
    }

    /// Por qué ya no cuenta; `nil` si está vigente.
    static func estado(_ p: PrecioVolumen, hoy: String) -> String? {
        if p.activo == false { return "Retirado" }
        guard let vence = p.vigenteHasta.map({ String($0.prefix(10)) }), vence < hoy else { return nil }
        return "Venció el \(NxFormat.fechaLegible(vence))"
    }

    static func detalle(_ p: PrecioVolumen, hoy: String) -> String {
        let vence = p.vigenteHasta.map { "hasta el \(NxFormat.fechaLegible(String($0.prefix(10))))" }
        let moneda = p.currency.flatMap { $0 == "MXN" ? nil : " \($0)" } ?? ""
        return [
            "Desde \(AlmacenReglas.cantidad(p.cantidadMinima?.value))",
            "\(NxFormat.mxn(p.unitPrice?.value ?? 0))\(moneda) c/u",
            estado(p, hoy: hoy) ?? vence,
        ].compactMap { $0 }.joined(separator: " · ")
    }

    static func falta(_ p: Precio) -> String? {
        if p.producto == nil { return "Elige el producto" }
        if Orden.numeroDe(p.desde) == nil { return "Escribe desde cuántas piezas aplica" }
        if Orden.numeroDe(p.precio) == nil { return "Escribe el precio por pieza" }
        return nil
    }

    static func cuerpo(_ p: Precio) -> PrecioVolumenCuerpo {
        PrecioVolumenCuerpo(
            productId: p.producto ?? 0,
            cantidadMinima: Orden.numeroDe(p.desde) ?? 0,
            unitPrice: Orden.numeroDe(p.precio) ?? 0,
            currency: p.moneda,
            vigenteDesde: p.empieza,
            vigenteHasta: p.vence.isEmpty ? nil : p.vence
        )
    }

    /// El servidor guarda por cantidad: si se corrigió, el precio anterior seguiría vivo y hay que retirarlo.
    static func porRetirar(antes: Precio, ahora: Precio) -> Int? {
        guard let id = antes.id, !antes.retirado, Orden.numeroDe(antes.desde) != Orden.numeroDe(ahora.desde) else { return nil }
        return id
    }

    // MARK: Cuánto costaría

    struct Partida: Equatable, Identifiable {
        let producto: Int
        let nombre: String
        var cantidad = "1"
        var lista = ""
        var id: Int { producto }
    }

    static func faltaCalcular(_ partidas: [Partida]) -> String? {
        if partidas.isEmpty { return "Agrega al menos un producto" }
        for p in partidas {
            if Orden.numeroDe(p.cantidad) == nil { return "Revisa la cantidad de «\(p.nombre)»" }
            if !monto(p.lista) { return "Revisa el precio de lista de «\(p.nombre)»" }
        }
        return nil
    }

    static func cuerpo(_ partidas: [Partida]) -> CalcularCompraCuerpo {
        CalcularCompraCuerpo(items: partidas.map {
            CalcularCompraCuerpo.Partida(
                productId: $0.producto,
                quantity: Orden.numeroDe($0.cantidad) ?? 0,
                listPrice: Orden.numeroDe($0.lista)
            )
        })
    }

    static func detalle(_ l: CompraCalculada.Partida) -> String {
        let precio = l.unitPrice ?? 0
        if precio <= 0 { return "Sin precio registrado: escribe el de lista" }
        let origen: String
        switch l.origen {
        case "ESCALON": origen = "precio por volumen"
        case "DESCUENTO_BASE": origen = "con su descuento"
        default: origen = "precio de lista"
        }
        return "\(AlmacenReglas.cantidad(l.cantidad)) × \(NxFormat.mxn(precio)) · \(origen)"
    }

    /// Lo que se ahorra, cuándo llega y cuándo se paga. `paga` es el día límite en `AAAA-MM-DD`, si hay crédito.
    static func notas(_ c: CompraCalculada, paga: String?) -> [String] {
        var notas: [String] = []
        if let ahorro = c.ahorro, ahorro > 0 { notas.append("Se ahorran \(NxFormat.mxn(ahorro)) contra el precio de lista.") }
        if let dias = c.leadTimeDias, dias > 0 { notas.append(dias == 1 ? "Llega en 1 día." : "Llega en \(dias) días.") }
        if let paga { notas.append("Se paga a más tardar el \(NxFormat.fechaLegible(paga)).") }
        return notas
    }
}
