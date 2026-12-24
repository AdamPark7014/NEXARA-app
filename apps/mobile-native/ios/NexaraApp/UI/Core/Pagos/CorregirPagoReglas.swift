import Foundation

/// Corregir o anular un pago ya registrado, como en la web. En borrador se corrige todo menos la persona; ya pagado solo el concepto,
/// la nota y el comprobante: su importe está en la póliza, así que se anula y se registra otra vez. Espejo de `CorregirPagoRules.kt`.
enum CorregirPagoReglas {
    /// `desde` y `hasta`: `AAAA-MM-DD`.
    struct Borrador: Equatable {
        var importe: String
        var concepto: String
        var desde: String
        var hasta: String
        var nota: String
    }

    private static func limpio(_ t: String?) -> String { (t ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    static func borrador(_ p: PagoEmpleado) -> Borrador {
        Borrador(
            importe: PagosRules.centavosDe(p).map { Dinero.textoApi($0) } ?? "",
            concepto: limpio(p.concepto),
            desde: String((p.periodFrom ?? "").prefix(10)),
            hasta: String((p.periodTo ?? "").prefix(10)),
            nota: limpio(p.note)
        )
    }

    static func puedeAbrir(_ p: PagoEmpleado) -> Bool {
        let estado = PagosRules.estadoDe(p)
        return p.id != nil && (estado == .borrador || estado == .pagado)
    }

    /// El importe y el periodo solo se mueven mientras el dinero no ha salido.
    static func cambiaImporte(_ p: PagoEmpleado) -> Bool { PagosRules.estadoDe(p) == .borrador }

    /// Solo lo que cambió: así un pago ligado a una semana o a un periodo acepta su nota sin tocar su importe.
    static func cambios(_ p: PagoEmpleado, _ b: Borrador) -> [String: String] {
        let antes = borrador(p)
        var salida: [String: String] = [:]
        if limpio(b.concepto) != antes.concepto { salida["concepto"] = limpio(b.concepto) }
        if limpio(b.nota) != antes.nota { salida["note"] = limpio(b.nota) }
        if cambiaImporte(p) {
            if let centavos = Dinero.parsearCentavos(b.importe), centavos != PagosRules.centavosDe(p) { salida["amount"] = Dinero.textoApi(centavos) }
            if b.desde != antes.desde { salida["periodFrom"] = b.desde }
            if b.hasta != antes.hasta { salida["periodTo"] = b.hasta }
        }
        return salida
    }

    /// Lo primero que falta; nil = se puede guardar.
    static func falta(_ p: PagoEmpleado, _ b: Borrador, conComprobante: Bool) -> String? {
        let conImporte = cambiaImporte(p)
        if conImporte, (Dinero.parsearCentavos(b.importe) ?? 0) <= 0 { return "Escribe el importe." }
        if limpio(b.concepto).isEmpty { return "Escribe el concepto." }
        if conImporte, b.desde.isEmpty || b.hasta.isEmpty { return "Elige el periodo: desde y hasta." }
        if conImporte, b.hasta < b.desde { return "El periodo no puede terminar antes de empezar." }
        if cambios(p, b).isEmpty, !conComprobante { return "Cambia algo para poder guardar." }
        return nil
    }

    /// Qué pasa al anular, antes de decir que sí.
    static func mensajeAnular(_ p: PagoEmpleado) -> String {
        let contable = PagosRules.estadoDe(p) == .pagado ? " Se revierte en contabilidad y su recibo deja de valer." : ""
        return "\(PagosRules.montoTexto(p)) a \(PagosRules.empleadoTexto(p)). Sale de la lista y deja de contar.\(contable) "
            + "No se puede deshacer; si hace falta, se registra otra vez."
    }
}
