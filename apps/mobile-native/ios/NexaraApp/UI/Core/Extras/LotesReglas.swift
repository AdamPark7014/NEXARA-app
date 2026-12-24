import Foundation

/// Lotes, presentaciones y almacenes. Espejo de `LotesRules.kt`. Las fechas van en `AAAA-MM-DD`.
enum LotesReglas {
    /// `urgente`: caducó o caduca en 30 días o menos, como en la web.
    struct Caducidad: Equatable {
        var texto: String
        var urgente = false
        var vencido = false
    }

    private static let diasDeAviso = 30

    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "UTC") ?? .current
        return c
    }()

    private static func dia(_ iso: String?) -> Date? {
        let partes = (iso ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        return calendario.date(from: DateComponents(year: partes[0], month: partes[1], day: partes[2]))
    }

    static func caducidad(_ iso: String?, hoy: String) -> Caducidad {
        guard let fecha = dia(iso), let base = dia(hoy),
              let dias = calendario.dateComponents([.day], from: base, to: fecha).day
        else { return Caducidad(texto: "Sin caducidad") }
        if dias < 0 { return Caducidad(texto: "Caducó hace \(cuantos(-dias))", urgente: true, vencido: true) }
        if dias == 0 { return Caducidad(texto: "Caduca hoy", urgente: true) }
        if dias <= diasDeAviso { return Caducidad(texto: "Caduca en \(cuantos(dias))", urgente: true) }
        return Caducidad(texto: "Caduca el \(NxFormat.fechaLegible(String((iso ?? "").prefix(10))))")
    }

    private static func cuantos(_ dias: Int) -> String { dias == 1 ? "1 día" : "\(dias) días" }

    /// Lo que caduca antes, arriba; al final, lo que no caduca.
    static func ordenados(_ lotes: [LoteDeAlmacen]) -> [LoteDeAlmacen] {
        let conFecha = lotes.filter { dia($0.expirationDate) != nil }
            .sorted { ($0.expirationDate ?? "").prefix(10) < ($1.expirationDate ?? "").prefix(10) }
        return conFecha + lotes.filter { dia($0.expirationDate) == nil }
    }

    static func resumen(_ lotes: [LoteDeAlmacen], hoy: String) -> String {
        let urgentes = lotes.filter { caducidad($0.expirationDate, hoy: hoy).urgente }.count
        let total = lotes.count == 1 ? "1 lote" : "\(lotes.count) lotes"
        return urgentes == 0 ? total : "\(total) · \(urgentes) por caducar o caducado\(urgentes == 1 ? "" : "s")"
    }

    static func detalle(_ l: LoteDeAlmacen) -> String {
        [limpio(l.lotNumber).map { "Lote \($0)" }, limpio(l.notes)].compactMap { $0 }.joined(separator: " · ")
    }

    private static func limpio(_ texto: String?) -> String? {
        let t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    /// Qué falta para guardar el lote; `nil` = listo.
    static func falta(numero: String, producto: Int?, fabricado: String, caduca: String) -> String? {
        if producto == nil { return "Elige el producto" }
        if limpio(numero) == nil { return "Escribe el número de lote" }
        if let hecho = dia(fabricado), let vence = dia(caduca), vence < hecho {
            return "La caducidad no puede ser antes de la fabricación"
        }
        return nil
    }

    /// Al corregir, lo que se dejó vacío viaja como texto vacío: así se quita. En un alta no viaja.
    static func cuerpo(numero: String, producto: Int, fabricado: String, caduca: String, notas: String, corrige: Bool) -> LoteCuerpo {
        let vacio: String? = corrige ? "" : nil
        return LoteCuerpo(
            lotNumber: limpio(numero) ?? "",
            productId: producto,
            expirationDate: limpio(caduca) ?? vacio,
            manufacturingDate: limpio(fabricado) ?? vacio,
            notes: limpio(notas) ?? vacio
        )
    }

    /// «Bodega Norte» propone «BODEGA», el mismo código que arma la web.
    static func codigo(_ nombre: String) -> String {
        let base = (limpio(nombre) ?? "").uppercased().prefix(6)
        return String(base.map { $0.isWhitespace ? "-" : $0 }).trimmingCharacters(in: CharacterSet(charactersIn: "-"))
    }

    static func cuerpo(_ a: AlmacenFicha) -> AlmacenCuerpo {
        let nombre = limpio(a.name) ?? ""
        return AlmacenCuerpo(
            name: nombre,
            code: limpio(a.code)?.uppercased() ?? codigo(nombre),
            address: limpio(a.address) ?? "",
            city: limpio(a.city) ?? ""
        )
    }

    static func detalle(_ a: AlmacenFicha) -> String {
        [a.code, a.city, a.address].compactMap { limpio($0) }.joined(separator: " · ")
    }

    /// «Caja (12 pz)».
    static func presentacion(_ nombre: String?, piezas: Double?) -> String {
        let nombre = limpio(nombre) ?? "Caja"
        guard let piezas, piezas > 0 else { return nombre }
        return "\(nombre) (\(AlmacenReglas.cantidad(piezas)) pz)"
    }

    static func faltaPresentacion(nombre: String, piezas: Double?) -> String? {
        if limpio(nombre) == nil { return "Escribe cómo se llama: caja, paquete, rollo…" }
        guard let piezas, piezas > 0 else { return "Escribe cuántas piezas trae" }
        return nil
    }

    /// «Son 36 piezas», mientras se escribe cuántas cajas.
    static func enPiezas(_ cantidad: Double?, piezas: Double?) -> String? {
        guard let cantidad, cantidad > 0, let piezas, piezas > 0 else { return nil }
        let total = cantidad * piezas
        return total == 1 ? "Es 1 pieza" : "Son \(AlmacenReglas.cantidad(total)) piezas"
    }

    /// El servidor contesta un choque sin decir de qué: aquí sí se sabe.
    static func mensaje(_ error: Error, choque: String, fallo: String) -> String {
        if case ApiError.http(409, _) = error { return choque }
        return error.toUserMessage(fallback: fallo)
    }
}
