import Foundation

/// Los textos de la propuesta («01 Alcance ejecutivo» y los puntos del «02») y las plantillas, en el teléfono y con las reglas de
/// la web (`lib/cotizacion-documento.ts`). El objetivo se guarda como un solo texto con las marcas «Beneficios:» y «Cierre:»: si
/// cambia allá, cambia aquí y en `TextosCotizacionRules.kt` de Android.
///
/// Sin Mac: `TextosCotizacionRulesTests`.
enum TextosCotizacionRules {
    typealias R = NuevaCotizacionRules

    /// Un apartado del alcance. `vinetas` va una por renglón; `parametros` es de los paquetes y se regresa como llegó.
    struct Bloque: Equatable, Identifiable {
        var clave: String
        var titulo: String = ""
        var texto: String = ""
        var vinetas: String = ""
        var parametros: AsistenteJson? = nil
        var id: String { clave }
    }

    /// `beneficios`, uno por renglón.
    struct Textos: Equatable {
        var intro: String = ""
        var beneficios: String = ""
        var cierre: String = ""
        var bloques: [Bloque] = []
    }

    /// De qué plantilla salió y lo que trae que aquí no se edita: se guarda tal cual.
    struct Plantilla: Equatable {
        var id: Int
        var nombre: String
        var segmento: String?
        var entrada: String?
        var nota: String?
    }

    static let maxIndicacion = 200
    static let maxNombrePlantilla = 120
    private static let dePaquete = "paquete:"

    private static func limpio(_ s: String?) -> String? {
        let t = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }

    private static func unEspacio(_ s: String) -> String {
        s.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    private static func cumple(_ s: String, _ patron: String) -> Bool {
        s.range(of: patron, options: [.regularExpression, .caseInsensitive]) != nil
    }

    // MARK: El objetivo, como lo guarda la web

    private static func parrafos(_ s: String) -> String {
        s.replacingOccurrences(of: "[ \\t]+\\n", with: "\n", options: .regularExpression)
            .replacingOccurrences(of: "\\n{3,}", with: "\n\n", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Una lista escrita en un campo: un renglón por elemento, sin vacíos.
    static func renglones(_ s: String) -> [String] {
        s.components(separatedBy: .newlines).map(unEspacio).filter { !$0.isEmpty }
    }

    /// «1. Uno», «- Uno» → «Uno»; `nil` si el renglón no es de una lista.
    private static func elemento(_ linea: String) -> String? {
        guard let marca = linea.range(of: "^\\s*(?:[0-9]{1,2}\\s*[.)-]|[-•*])\\s+", options: .regularExpression) else { return nil }
        return limpio(String(linea[marca.upperBound...]))
    }

    static func leerObjetivo(_ texto: String?) -> Textos {
        enum Fase { case intro, beneficios, cierre }
        var intro: [String] = []
        var beneficios: [String] = []
        var cierre: [String] = []
        var fase = Fase.intro
        var huboBlanco = false
        let lineas = (texto ?? "")
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: "\n")
        for linea in lineas {
            if cumple(linea, "^\\s*(cierre|conclusi[oó]n)\\s*:?\\s*$") {
                fase = .cierre
                continue
            }
            if fase == .cierre {
                cierre.append(linea)
                continue
            }
            if cumple(linea, "^\\s*beneficios\\s*:?\\s*$") || cumple(linea, "^\\s*entre los principales beneficios se encuentran\\s*:?\\s*$") {
                fase = .beneficios
                huboBlanco = false
                continue
            }
            let item = elemento(linea)
            if fase == .intro {
                if let item, cumple(linea, "^\\s*[0-9]") {
                    fase = .beneficios
                    beneficios.append(item)
                } else {
                    intro.append(linea)
                }
                continue
            }
            if let item {
                beneficios.append(item)
                huboBlanco = false
            } else if limpio(linea) == nil {
                huboBlanco = true
            } else if huboBlanco || beneficios.isEmpty {
                fase = .cierre
                cierre.append(linea)
            } else {
                beneficios[beneficios.count - 1] += " " + linea.trimmingCharacters(in: .whitespaces)
            }
        }
        return Textos(
            intro: parrafos(intro.joined(separator: "\n")),
            beneficios: beneficios.map(unEspacio).filter { !$0.isEmpty }.joined(separator: "\n"),
            cierre: parrafos(cierre.joined(separator: "\n"))
        )
    }

    static func escribirObjetivo(_ t: Textos) -> String {
        var partes: [String] = []
        let intro = parrafos(t.intro)
        let lista = renglones(t.beneficios)
        let cierre = parrafos(t.cierre)
        if !intro.isEmpty { partes.append(intro) }
        if !lista.isEmpty {
            partes.append((["Beneficios:"] + lista.enumerated().map { "\($0.offset + 1). \($0.element)" }).joined(separator: "\n"))
        }
        if !cierre.isEmpty { partes.append("Cierre:\n\(cierre)") }
        return partes.joined(separator: "\n\n")
    }

    // MARK: Los apartados del alcance

    private static func texto(_ v: AsistenteJson?) -> String {
        if case .string(let s)? = v { return s }
        return ""
    }

    static func leerBloques(_ crudos: [AsistenteJson]?) -> [Bloque] {
        (crudos ?? []).enumerated().compactMap { i, crudo in
            guard case .object(let b) = crudo else { return nil }
            var vinetas: [String] = []
            if case .array(let lista)? = b["vinetas"] { vinetas = lista.map { texto($0) } } else { vinetas = texto(b["vinetas"]).components(separatedBy: .newlines) }
            var parametros: AsistenteJson?
            if case .object? = b["parametros"] { parametros = b["parametros"] }
            return Bloque(
                clave: limpio(texto(b["clave"])) ?? "libre-\(i + 1)",
                titulo: texto(b["titulo"]),
                texto: texto(b["texto"]),
                vinetas: vinetas.compactMap { limpio($0) }.joined(separator: "\n"),
                parametros: parametros
            )
        }
    }

    /// Los vacíos no se mandan: en el PDF saldrían como «3.» solo.
    static func bloquesParaApi(_ bloques: [Bloque]) -> [AsistenteJson] {
        bloques.compactMap { b in
            let vinetas = renglones(b.vinetas)
            guard limpio(b.titulo) != nil || limpio(b.texto) != nil || !vinetas.isEmpty else { return nil }
            var o: [String: AsistenteJson] = [
                "clave": .string(b.clave),
                "titulo": .string(limpio(b.titulo) ?? ""),
                "texto": .string(limpio(b.texto) ?? ""),
                "vinetas": .array(vinetas.map { .string($0) }),
            ]
            if let p = b.parametros { o["parametros"] = p }
            return .object(o)
        }
    }

    static func leer(_ objetivo: String?, _ bloques: [AsistenteJson]?) -> Textos {
        var t = leerObjetivo(objetivo)
        t.bloques = leerBloques(bloques)
        return t
    }

    static func conBloqueNuevo(_ t: Textos) -> Textos {
        var n = t.bloques.count + 1
        while t.bloques.contains(where: { $0.clave == "libre-\(n)" }) { n += 1 }
        var nuevo = t
        nuevo.bloques.append(Bloque(clave: "libre-\(n)"))
        return nuevo
    }

    static func conBloque(_ t: Textos, _ b: Bloque) -> Textos {
        var nuevo = t
        nuevo.bloques = t.bloques.map { $0.clave == b.clave ? b : $0 }
        return nuevo
    }

    static func sinBloque(_ t: Textos, _ clave: String) -> Textos {
        var nuevo = t
        nuevo.bloques.removeAll { $0.clave == clave }
        return nuevo
    }

    /// Nada escrito por una persona ni por la IA: lo de un paquete no cuenta.
    static func sinTextos(_ t: Textos) -> Bool {
        limpio(t.intro) == nil && limpio(t.beneficios) == nil && limpio(t.cierre) == nil && t.bloques.allSatisfy { $0.clave.hasPrefix(dePaquete) }
    }

    static func resumen(_ t: Textos) -> String {
        if sinTextos(t) { return "Sin escribir: el PDF lleva el texto general" }
        var partes: [String] = []
        if !escribirObjetivo(t).isEmpty { partes.append("alcance ejecutivo") }
        let n = bloquesParaApi(t.bloques).count
        if n > 0 { partes.append(n == 1 ? "1 apartado" : "\(n) apartados") }
        let frase = partes.joined(separator: " y ")
        return frase.prefix(1).uppercased() + frase.dropFirst()
    }

    // MARK: Redactar con IA

    static func partidasParaRedactar(_ ps: [R.Partida]) -> [PartidaRedactarCuerpo] {
        ps.filter { limpio($0.nombre) != nil }.map { p in
            PartidaRedactarCuerpo(
                name: String(p.nombre.prefix(4_000)),
                description: p.descripcion.map { String($0.prefix(12_000)) },
                brand: p.marca.map { String($0.prefix(200)) },
                model: p.modelo.map { String($0.prefix(200)) },
                unit: String(p.unidad.prefix(60)),
                grupo: p.grupo.map { String($0.prefix(60)) },
                qty: p.cantidad,
                unitPrice: Double(p.precioCentavos) / 100,
                laborHours: p.horasManoDeObra,
                laborRate: p.tarifaManoDeObra
            )
        }
    }

    /// Pone lo redactado: reemplaza los textos y enciende sus dos secciones, porque quien lo pidió quiere verlas. Un título ya
    /// escrito se respeta y lo de un paquete se queda.
    static func conRedaccion(_ b: R.Borrador, _ r: CotizacionRedactadaDto) -> R.Borrador {
        var n = b
        if limpio(b.proyecto) == nil { n.proyecto = String((limpio(r.proyecto) ?? "").prefix(160)) }
        n.textos = Textos(
            intro: limpio(r.objetivo?.intro) ?? "",
            beneficios: (r.objetivo?.beneficios ?? []).compactMap { limpio($0) }.joined(separator: "\n"),
            cierre: limpio(r.objetivo?.cierre) ?? "",
            bloques: leerBloques(r.bloques) + b.textos.bloques.filter { $0.clave.hasPrefix(dePaquete) }
        )
        n.opciones = conSecciones(b.opciones)
        return n
    }

    /// Sin opciones propias rigen las de siempre, que ya traen las dos secciones.
    private static func conSecciones(_ opciones: AsistenteJson?) -> AsistenteJson? {
        guard case .object(var o)? = opciones else { return opciones }
        var secciones: [String: AsistenteJson] = [:]
        if case .object(let s)? = o["secciones"] { secciones = s }
        secciones["objetivo"] = .bool(true)
        secciones["alcance"] = .bool(true)
        o["secciones"] = .object(secciones)
        return .object(o)
    }

    /// «Deshacer»: regresa lo que la redacción cambió y nada más.
    static func deshacer(_ ahora: R.Borrador, antes: R.Borrador) -> R.Borrador {
        var n = ahora
        n.proyecto = antes.proyecto
        n.textos = antes.textos
        n.opciones = antes.opciones
        return n
    }

    static func avisoDeRedaccion(_ via: String?, partidas: Int) -> String {
        via == "ia"
            ? "Listo: escribí los textos con \(partidas == 1 ? "tu partida" : "tus \(partidas) partidas"). Revísalos antes de guardar."
            : "La IA no respondió: dejé el texto general para que lo ajustes, o vuelve a intentarlo en un momento."
    }

    // MARK: Plantillas

    static func detalleDePlantilla(_ p: PlantillaCotizacionDto) -> String {
        let partidas = p.conPartidas == true ? R.textoPartidas(p.partidas ?? 0) : "Sin partidas"
        let moneda: String? = R.monedaDe(p.currency) == R.dolares ? "En dólares" : nil
        return [partidas, moneda, limpio(p.projectName)].compactMap { $0 }.joined(separator: " · ")
    }

    static func problemaDePlantilla(_ p: PlantillaCompletaDto) -> String? {
        p.contenido == nil ? "La plantilla llegó vacía. Vuelve a intentarlo." : nil
    }

    /// Lo que se pierde al usar una plantilla con algo ya capturado; `nil` = nada.
    static func loQueReemplaza(_ b: R.Borrador, conPartidas: Bool) -> String? {
        let partidas = conPartidas && !b.partidas.isEmpty
        let textos = !sinTextos(b.textos)
        if partidas && textos { return "Se reemplazan tus partidas y los textos que ya tienes." }
        if partidas { return "Se reemplazan las partidas que ya tienes." }
        return textos ? "Se reemplazan los textos que ya tienes." : nil
    }

    /// Textos, secciones, términos, anticipo y, si las trae, partidas con sus precios. El cliente y las fechas los pone quien cotiza.
    static func conPlantilla(_ b: R.Borrador, _ p: PlantillaCompletaDto) -> R.Borrador {
        guard let c = p.contenido else { return b }
        let partidas = (c.items ?? []).filter { limpio($0.name) != nil }.enumerated().map { i, x in
            R.Partida(
                clave: i + 1,
                nombre: limpio(x.name) ?? "",
                descripcion: limpio(x.description),
                marca: limpio(x.brand),
                modelo: limpio(x.model),
                unidad: limpio(x.unit) ?? R.unidad,
                cantidad: Int(min(max(x.qty ?? 1, 1), Double(R.maxCantidad))),
                precioCentavos: Int(((x.unitPrice ?? 0) * 100).rounded()),
                descuentoPct: Int((x.discount ?? 0).rounded()),
                ivaPct: x.tax.map { Int($0.rounded()) },
                grupo: x.grupo,
                imagenUrl: x.imagenUrl
            )
        }
        var n = b
        n.proyecto = limpio(c.projectName) ?? b.proyecto
        // Sin partidas propias se quedan las ya capturadas, con la moneda en que se escribieron.
        if !partidas.isEmpty || b.partidas.isEmpty { n.moneda = R.monedaDe(c.currency) ?? R.moneda }
        if !partidas.isEmpty { n.partidas = partidas }
        if let a = c.depositPercent { n.anticipoPct = Int(min(max(a, 0), 100)) }
        n.textos = leer(c.objetivo, c.alcanceBloques)
        n.opciones = c.opciones
        n.plantilla = Plantilla(id: p.id, nombre: limpio(p.nombre) ?? "Plantilla", segmento: limpio(c.segmento), entrada: limpio(c.scope), nota: limpio(c.note))
        return n
    }

    static func nombreDePlantilla(_ s: String) -> String? {
        let t = String(unEspacio(s).prefix(maxNombrePlantilla))
        return t.count >= 2 ? t : nil
    }

    // MARK: Versiones

    /// «Versión 2 · $556.80».
    static func tituloDeVersion(_ v: CotizacionVersionDto) -> String {
        ["Versión \(v.version ?? 1)", v.total.map { Dinero.pesos(Int(($0 * 100).rounded())) }].compactMap { $0 }.joined(separator: " · ")
    }

    /// «Edición sobre Enviada · 24 dic · Ana López»; `fecha` ya viene en hora de México.
    static func detalleDeVersion(_ v: CotizacionVersionDto, fecha: String?) -> String {
        [limpio(v.note), limpio(fecha), limpio(v.por?.nombre)].compactMap { $0 }.joined(separator: " · ")
    }
}
