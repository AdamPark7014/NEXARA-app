import Foundation

/// Cómo se lee y qué pide cada incidencia (24-12-2026). Qué procede lo decide el servidor. Gemela de `IncidenciasRhRules.kt`;
/// mismos textos que la web (`PanelIncidencia`, `QueProcede`). Los días van como `AAAA-MM-DD`.
enum IncidenciasRhReglas {
    static let porDecidir = "POR_DECIDIR"
    static let conDireccion = "CON_DIRECCION"
    static let minimoVersion = 5
    static let topeVersion = 2000
    static let minimoMotivo = 3

    /// Las que pueden esperar a que alguien decida qué procede; lo demás es un dato de nómina.
    static func seDecide(_ tipo: String) -> Bool { ["RETARDO", "FALTA_INJUSTIFICADA", "OTRO"].contains(tipo) }

    struct Grupo: Equatable {
        let titulo: String
        let filas: [IncidenciaFila]
        /// Si cada renglón dice su día; agrupadas por día ya lo dice el título.
        var conDia = true
    }

    /// Desde cinco se separan por día: siete renglones iguales no se distinguían.
    static func porDia(_ g: Grupo, hoy: String) -> [Grupo] {
        guard g.filas.count >= 5, !g.filas.contains(where: { ($0.fecha ?? "").isEmpty }) else { return [g] }
        let dias = Dictionary(grouping: g.filas) { String(($0.fecha ?? "").prefix(10)) }
        return dias.keys.sorted(by: >).map { dia in
            Grupo(titulo: "\(g.titulo) · \(cuando(dia, hoy: hoy))", filas: dias[dia] ?? [], conDia: false)
        }
    }

    /// Primero lo que espera a quien mira (nunca lo suyo), luego lo que espera a otra persona y al final lo cerrado.
    static func grupos(_ filas: [IncidenciaFila], autoriza: Bool, yo: Int?) -> [Grupo] {
        func abierta(_ f: IncidenciaFila) -> Bool { f.situacion?.clave == porDecidir || f.situacion?.clave == conDireccion }
        func meToca(_ f: IncidenciaFila) -> Bool {
            if let yo, f.persona?.id == yo { return false }
            return f.situacion?.clave == porDecidir || (autoriza && f.situacion?.clave == conDireccion)
        }
        return [
            Grupo(titulo: "Te toca decidir", filas: filas.filter(meToca)),
            Grupo(titulo: "En espera", filas: filas.filter { !meToca($0) && abierta($0) }),
            Grupo(titulo: "Cerradas", filas: filas.filter { !abierta($0) }),
        ].filter { !$0.filas.isEmpty }
    }

    // MARK: Fechas

    private static let semana = ["Jue", "Vie", "Sáb", "Dom", "Lun", "Mar", "Mié"]
    private static let meses = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]

    /// «Hoy», «Ayer», «Lun 14», o «Lun 14 nov» si es de otro mes.
    static func cuando(_ dia: String?, hoy: String) -> String {
        guard let d = DiaMx.analizar(dia), let h = DiaMx.analizar(hoy) else { return "" }
        let resta = DiaMx.serie(h) - DiaMx.serie(d)
        if resta == 0 { return "Hoy" }
        if resta == 1 { return "Ayer" }
        // El 1 de enero de 1970 fue jueves.
        let base = "\(semana[((DiaMx.serie(d) % 7) + 7) % 7]) \(d.dia)"
        if d.anio != h.anio { return "\(base) \(DiaMx.meses[d.mes - 1]) \(d.anio)" }
        return d.mes == h.mes ? base : "\(base) \(DiaMx.meses[d.mes - 1])"
    }

    /// «Hoy 9:30», «Mar 15 18:05».
    static func momento(_ iso: String?, hoy: String) -> String {
        guard let t = fecha(iso) else { return "" }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        let c = cal.dateComponents([.year, .month, .day, .hour, .minute], from: t)
        let dia = DiaMx.texto(DiaMx.Dia(anio: c.year ?? 0, mes: c.month ?? 1, dia: c.day ?? 1))
        let minuto = c.minute ?? 0
        return "\(cuando(dia, hoy: hoy)) \(c.hour ?? 0):\(minuto < 10 ? "0" : "")\(minuto)"
    }

    private static func fecha(_ iso: String?) -> Date? {
        guard let iso else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let t = f.date(from: iso) { return t }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    /// `mes`: `AAAA-MM`.
    static func nombreDelMes(_ mes: String, hoy: String) -> String {
        guard let d = DiaMx.analizar(mes + "-01") else { return mes }
        return meses[d.mes - 1] + (hoy.hasPrefix(String(mes.prefix(4))) ? "" : " \(d.anio)")
    }

    // MARK: Personas

    static func primerNombre(_ nombre: String?) -> String {
        (nombre ?? "").split(whereSeparator: { $0.isWhitespace }).first.map(String.init) ?? ""
    }

    /// «Israel, David y tú».
    static func enLista(_ nombres: [String]) -> String {
        guard nombres.count > 1, let ultimo = nombres.last else { return nombres.first ?? "" }
        let u = ultimo.lowercased()
        let suena = (u.hasPrefix("i") && !u.hasPrefix("ie")) || (u.hasPrefix("hi") && !u.hasPrefix("hie"))
        return "\(nombres.dropLast().joined(separator: ", ")) \(suena ? "e" : "y") \(ultimo)"
    }

    static func quienesLaVen(_ d: IncidenciaDetalle) -> String? {
        guard let l = d.laVen, !l.isEmpty else { return nil }
        return "La ven \(enLista(l.map { $0 == "tú" || $0 == "Dirección" ? $0 : primerNombre($0) }))."
    }

    // MARK: Qué procede

    struct Campo: Equatable {
        let etiqueta: String
        let pista: String?
        let minimo: Int
    }

    static func conMonto(_ o: OpcionIncidencia?) -> Bool { o?.clave == "DESCUENTO" && o?.causa == "ADEUDO" }

    static func campo(_ o: OpcionIncidencia) -> Campo {
        if o.clave == "JUSTIFICADA" { return Campo(etiqueta: "Por qué se justifica", pista: "Queda en Asistencia y en su expediente.", minimo: 10) }
        if conMonto(o) { return Campo(etiqueta: "De qué es el adeudo", pista: nil, minimo: 5) }
        if o.clave == "LLAMADA_ATENCION" { return Campo(etiqueta: "Qué se agrega en la hoja (opcional)", pista: "Lo que pasó ya va escrito.", minimo: 0) }
        return Campo(etiqueta: "Nota (opcional)", pista: nil, minimo: 0)
    }

    static func limpio(_ texto: String?) -> String { (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    static func monto(_ texto: String) -> Double? {
        var t = limpio(texto).replacingOccurrences(of: ",", with: "")
        if t.hasPrefix("$") { t.removeFirst() }
        guard let n = Double(t), n > 0, n.isFinite else { return nil }
        return n
    }

    /// Qué falta para guardar la medida; nil = nada. `actual`: la que ya tiene, elegir la misma no cambia nada.
    static func falta(_ o: OpcionIncidencia?, actual: String?, nota: String, monto texto: String) -> String? {
        guard let o, o.clave != actual, o.noProcede == nil else { return "Elige qué procede" }
        if conMonto(o), monto(texto) == nil { return "Escribe de cuánto es" }
        let c = campo(o)
        return limpio(nota).count < c.minimo ? "\(c.etiqueta): al menos \(c.minimo) letras" : nil
    }

    static func cuerpo(_ o: OpcionIncidencia, nota: String, monto texto: String) -> DecidirIncidenciaBody {
        let n = limpio(nota)
        return DecidirIncidenciaBody(
            medida: o.clave ?? "",
            nota: n.isEmpty ? nil : n,
            monto: conMonto(o) ? monto(texto) : nil,
            causa: o.clave == "DESCUENTO" ? o.causa : nil
        )
    }

    static func accion(_ o: OpcionIncidencia?, autoriza: Bool) -> String {
        guard o?.clave == "DESCUENTO" else { return "Guardar" }
        return autoriza ? "Descontar" : "Mandar a Dirección"
    }

    static func hecho(_ medida: String?, autoriza: Bool) -> String {
        switch medida {
        case "SOLO_REGISTRO": return "Queda en su expediente."
        case "LLAMADA_ATENCION": return "La hoja quedó lista en «Medidas» para que la firme de enterado."
        case "DESCUENTO": return autoriza ? "El descuento ya está en su nómina." : "Dirección ya tiene el descuento por aprobar."
        case "JUSTIFICADA": return "Quedó justificada también en Asistencia."
        default: return "Quedó sin efecto."
        }
    }

    /// Lo que Recursos Humanos capturó con monto (un préstamo) no es un castigo: solo falta que entre a la nómina.
    static func soloCaptura(_ d: IncidenciaDetalle) -> Bool { d.decision?.clave != "DESCUENTO" }

    static func decidido(_ d: IncidenciaDetalle, pesos: (Double) -> String) -> String? {
        guard let x = d.decision else { return nil }
        var partes: [String]
        switch x.clave {
        case "SOLO_REGISTRO": partes = ["Solo queda registrada."]
        case "LLAMADA_ATENCION": partes = ["Llamada de atención por escrito."]
        case "DESCUENTO": partes = ["Descuento."]
        case "JUSTIFICADA": partes = ["Falta justificada."]
        default: partes = ["Sin efecto."]
        }
        if x.clave != "SIN_EFECTO", let monto = x.montoPropuesto ?? d.monto {
            partes.append("\(pesos(monto)).")
        } else if x.causa == "DIA_NO_TRABAJADO", x.direccion?.por == nil {
            partes.append("El día que no trabajó.")
        }
        let nota = limpio(x.nota)
        if !nota.isEmpty { partes.append(nota) }
        return partes.joined(separator: " ")
    }

    static func quienDecidio(_ d: IncidenciaDetalle, hoy: String) -> String? {
        guard let x = d.decision else { return nil }
        var partes: [String] = []
        if let por = x.por {
            let t = momento(x.at, hoy: hoy).lowercased()
            partes.append(t.isEmpty ? "\(por)." : "\(por), \(t).")
        } else {
            partes.append("Quedó así al llegar; nadie tuvo que decidirla.")
        }
        if let por = x.direccion?.por {
            partes.append("Lo aprobó \(por).")
        } else if d.situacion?.clave == conDireccion {
            partes.append(soloCaptura(d) ? "Falta que Dirección lo pase a la nómina." : "Falta que Dirección lo autorice.")
        }
        return partes.joined(separator: " ")
    }

    static func hoja(_ estado: String?) -> String? {
        switch estado {
        case "BORRADOR": return "La hoja está lista; falta entregársela."
        case "NOTIFICADA": return "Ya se le entregó; falta su firma."
        case "FIRMADA": return "Ya la firmó de enterado."
        case "CERRADA": return "Firmada y cerrada."
        case "ANULADA": return "La hoja se anuló."
        default: return nil
        }
    }

    static func faltaVersion(_ texto: String) -> String? {
        let n = limpio(texto).count
        if n < minimoVersion { return "Cuenta qué pasó (mínimo 5 letras)" }
        return n > topeVersion ? "Escribe hasta 2,000 letras" : nil
    }

    /// Qué hay de su versión cuando todavía no la escribe.
    static func sinVersion(_ d: IncidenciaDetalle, mia: Bool) -> String {
        let abierta = d.situacion?.clave == porDecidir
        if d.version?.pedidaAt != nil { return abierta ? "Aún no responde." : "No respondió." }
        if !abierta { return "No la escribió." }
        return mia ? "Aún no la escribes." : "No se le ha pedido."
    }

    static func cuenta(_ d: IncidenciaDetalle) -> String {
        let n = d.en90Dias ?? 0
        return "\(n == 1 ? "1 incidencia" : "\(n) incidencias") en 90 días · \(d.delMismoTipo ?? 0) del mismo tipo"
    }
}
