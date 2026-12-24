import Foundation

/// Los términos y las condiciones que salen en el PDF, como en «04 Propuesta económica» de la web. Android:
/// `TerminosCotizacionRules.kt`. Los del segmento los arma el servidor; aquí solo viaja lo reescrito: los términos en
/// `note`, con su título, y entrega, garantía y vigencia en `opciones.condiciones`.
enum TerminosCotizacionRules {
    struct Termino: Equatable, Identifiable {
        let clave: String
        let titulo: String
        /// Lo que sale si no se reescribe.
        let base: String
        var texto: String

        var id: String { clave }
        var editado: Bool { recortado(texto) != recortado(base) }
    }

    /// En el orden en que se guardan; los títulos son los que lee el servidor.
    private static let titulos: [(clave: String, titulo: String)] = [
        ("pago", "Forma de pago"),
        ("alcance", "Alcance de la cotización"),
        ("noIncluye", "No incluye"),
        ("disponibilidad", "Disponibilidad"),
        ("otras", "Otras condiciones"),
    ]
    private static let condiciones = ["entrega": "tiempoEntrega", "garantia": "garantia", "vigencia": "vigencia"]

    static let entrega = "15 días naturales, o según disponibilidad de inventario al confirmar el pedido."
    static let garantia = "La otorgada por el fabricante."
    static let avisoGuardado = "Términos guardados."
    static let avisoAnticipo = "El anticipo está en 0 %, pero este texto todavía menciona un anticipo y así saldrá en el PDF."

    static func terminos(_ d: CotizacionDetalle) -> [Termino] {
        let base = (d.terminosBase?.partes ?? []).filter { p in titulos.contains { $0.clave == p.clave } }
        let hoy = d.terminos?.partes ?? []
        let claves = base.compactMap(\.clave) + titulos.map(\.clave).filter { c in !base.contains { $0.clave == c } }
        let propios = claves.map { clave -> Termino in
            let b = base.first { $0.clave == clave }
            // Uno que está en el segmento y no en el PDF se vació a propósito.
            return Termino(
                clave: clave,
                titulo: b?.titulo ?? titulos.first { $0.clave == clave }?.titulo ?? "",
                base: b?.texto ?? "",
                texto: hoy.first { $0.clave == clave }?.texto ?? ""
            )
        }
        let c = objeto(d.opcionesCrudas, "condiciones")
        func condicion(_ clave: String, _ titulo: String, _ omision: String) -> Termino {
            let propia = recortado(c[condiciones[clave] ?? ""]?.stringValue ?? "")
            return Termino(clave: clave, titulo: titulo, base: omision, texto: propia.isEmpty ? omision : propia)
        }
        let antigua = recortado(d.deliveryTime ?? "")
        return propios + [
            condicion("entrega", "Tiempo de entrega", antigua.isEmpty ? entrega : antigua),
            condicion("garantia", "Garantía", garantia),
            condicion("vigencia", "Vigencia", vigencia(d.issueDate, d.validUntil)),
        ]
    }

    /// Apagados en «Personalizar» solo quedan la forma de pago y las condiciones.
    static func incluidos(_ d: CotizacionDetalle) -> Bool { objeto(d.opcionesCrudas, "secciones")["terminos"] != .bool(false) }

    static func visibles(_ lista: [Termino], incluidos: Bool) -> [Termino] {
        incluidos ? lista : lista.filter { $0.clave == "pago" || condiciones[$0.clave] != nil }
    }

    /// Solo lo que cambió; nil = nada. Una condición vacía vuelve a la de siempre; un término vacío no se imprime.
    static func cuerpo(_ d: CotizacionDetalle, _ lista: [Termino], incluidos: Bool) -> EditarCotizacionCuerpo? {
        let antes = terminos(d)
        let cambios = lista.filter { t in recortado(t.texto) != recortado(antes.first { $0.clave == t.clave }?.texto ?? "") }
        let conCondicion = cambios.filter { condiciones[$0.clave] != nil }
        var c = EditarCotizacionCuerpo(versionEsperada: d.updatedAt)
        if cambios.count > conCondicion.count { c.note = escribir(lista) }
        if !conCondicion.isEmpty || incluidos != self.incluidos(d) {
            var opciones: [String: AsistenteJson] = [:]
            if case .object(let o)? = d.opcionesCrudas { opciones = o }
            var nuevas = objeto(d.opcionesCrudas, "condiciones")
            for t in conCondicion { nuevas[condiciones[t.clave] ?? t.clave] = .string(t.editado ? recortado(t.texto) : "") }
            var secciones = objeto(d.opcionesCrudas, "secciones")
            secciones["terminos"] = .bool(incluidos)
            opciones["condiciones"] = .object(nuevas)
            opciones["secciones"] = .object(secciones)
            c.opciones = .object(opciones)
        }
        return c.note == nil && c.opciones == nil ? nil : c
    }

    /// `Título:` y debajo el texto. Uno vaciado va con el título solo, para que el PDF no regrese el del segmento.
    static func escribir(_ lista: [Termino]) -> String {
        titulos.compactMap { fila -> String? in
            guard let t = lista.first(where: { $0.clave == fila.clave }), t.editado else { return nil }
            let texto = recortado(t.texto.replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n"))
            if !texto.isEmpty { return "\(fila.titulo):\n\(texto)" }
            return fila.clave == "otras" ? nil : "\(fila.titulo):"
        }.joined(separator: "\n\n")
    }

    /// Con el anticipo en 0, un texto que todavía lo menciona sale tal cual.
    static func mencionaAnticipo(_ d: CotizacionDetalle, _ t: Termino) -> Bool {
        Double(d.depositPercent ?? "") == 0 && d.segmento != "LICITACION" && t.editado && t.texto.lowercased().contains("anticipo")
    }

    static func vigencia(_ emitida: String?, _ vence: String?) -> String {
        guard let desde = dia(emitida), let hasta = dia(vence),
              let dias = calendario.dateComponents([.day], from: desde, to: hasta).day, dias > 0 else { return "La de la fecha de validez." }
        let f = calendario.dateComponents([.year, .month, .day], from: hasta)
        return "\(dias) días naturales (vence el " + String(format: "%02d/%02d/%d", f.day ?? 1, f.month ?? 1, f.year ?? 2000) + ")"
    }

    /// «2 partidas cuestan distinto hoy en CT» y la mayor diferencia. nil = nada cambió.
    static func avisoDeCostos(_ diferencias: [Double]) -> (titulo: String, detalle: String)? {
        guard let mayor = diferencias.filter(\.isFinite).max(by: { abs($0) < abs($1) }) else { return nil }
        let n = diferencias.count
        return (
            n == 1 ? "1 partida cuesta distinto hoy en CT" : "\(n) partidas cuestan distinto hoy en CT",
            "La mayor diferencia: \(mayor >= 0 ? "+" : "−")\(Int((abs(mayor) * 100).rounded())) %"
        )
    }

    private static let calendario: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return c
    }()

    private static func dia(_ s: String?) -> Date? {
        let p = (s ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return calendario.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }

    private static func objeto(_ json: AsistenteJson?, _ clave: String) -> [String: AsistenteJson] {
        guard case .object(let o)? = json, case .object(let dentro)? = o[clave] else { return [:] }
        return dentro
    }
}

private func recortado(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
