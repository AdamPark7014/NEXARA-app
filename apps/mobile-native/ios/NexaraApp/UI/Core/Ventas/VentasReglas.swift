import Foundation

/// Lo que se pinta de Ventas — espejo de `VentasRules.kt`. Quién entra, qué ve y a quién reconoce como cliente lo decide la
/// API. Pruebas en `VentasTests`.
enum VentasReglas {
    enum Seccion: String, CaseIterable {
        case prospectos = "Prospectos"
        case embudo = "Embudo"
    }

    enum Vista: String, CaseIterable {
        case mios
        case sinDueno = "sin_dueno"
        case equipo

        var etiqueta: String {
            switch self {
            case .mios: return "Míos"
            case .sinDueno: return "Sin dueño"
            case .equipo: return "Equipo"
            }
        }
    }

    enum Estado: String, CaseIterable {
        case abiertos, perdidos, convertidos

        var etiqueta: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
    }

    /// Dirección y externas (sin actividades propias) abren en el equipo; el resto, en lo suyo.
    static func vistaInicial(soloSupervisa: Bool) -> Vista { soloSupervisa ? .equipo : .mios }

    /// «Sin dueño» solo en prospectos (toda oportunidad nace con quien la lleva); «Equipo» solo a quien lo ve.
    static func vistas(_ seccion: Seccion, veEquipo: Bool) -> [Vista] {
        var lista: [Vista] = [.mios]
        if seccion == .prospectos { lista.append(.sinDueno) }
        if veEquipo { lista.append(.equipo) }
        return lista
    }

    /// El embudo y los seguimientos no tienen «Sin dueño»: se quedan en «Míos».
    static func vistaDelEmbudo(_ v: Vista) -> Vista { v == .equipo ? .equipo : .mios }

    private static let estados = [
        "NEW": "Nuevo", "NURTURING": "En seguimiento", "QUALIFIED": "Calificado", "LOST": "Perdido", "CONVERTED": "Convertido",
    ]

    private static let abiertos: Set<String> = ["NEW", "NURTURING", "QUALIFIED"]

    static func etiquetaEstado(_ estado: String?) -> String { estado.flatMap { estados[$0] } ?? estado ?? "" }

    static func tonoEstado(_ estado: String?) -> NxTone {
        switch estado {
        case "NEW": return .info
        case "QUALIFIED", "CONVERTED": return .success
        case "LOST": return .danger
        default: return .neutral
        }
    }

    /// Los orígenes que elige el vendedor al dar de alta (los mismos que valida la API).
    static let origenes: [(valor: String, texto: String)] = [
        (valor: "recomendacion", texto: "Recomendación"), (valor: "visita", texto: "Visita"), (valor: "llamada", texto: "Llamada"),
        (valor: "redes", texto: "Redes sociales"), (valor: "evento", texto: "Evento"),
        (valor: "cliente_actual", texto: "Cliente actual"), (valor: "otro", texto: "Otro"),
    ]

    /// Lo que eligió el vendedor, o «Sitio web» para lo que entra por el formulario público.
    static func etiquetaOrigen(_ origen: String?) -> String {
        guard let o = limpio(origen) else { return "Sin origen" }
        if let conocido = origenes.first(where: { $0.valor == o }) { return conocido.texto }
        let minusculas = o.lowercased()
        return ["contact", "web", "sitio", "nexara.com"].contains { minusculas.contains($0) } ? "Sitio web" : o
    }

    /// A dónde se mueve una oportunidad: las cinco etapas, ganarla o perderla.
    static let etapas: [(valor: String, texto: String)] = [
        (valor: "DISCOVERY", texto: "Primer contacto"), (valor: "QUALIFICATION", texto: "Levantamiento"),
        (valor: "PROPOSAL", texto: "Cotización enviada"), (valor: "NEGOTIATION", texto: "Negociación"),
        (valor: "CLOSING", texto: "Por cerrar"), (valor: "WON", texto: "Ganada"), (valor: "LOST", texto: "Perdida"),
    ]

    static func etiquetaEtapa(_ etapa: String?) -> String { etapas.first { $0.valor == etapa }?.texto ?? etapa ?? "" }

    static func limpio(_ texto: String?) -> String? { texto?.nilSiVacio }

    /// «Ana Ruiz · TaskUs», o lo que haya para nombrar a quien escribe.
    static func quienEs(_ p: ProspectoVenta) -> String {
        let nombres = [limpio(p.nombre), limpio(p.empresa)].compactMap { $0 }
        if !nombres.isEmpty { return nombres.joined(separator: " · ") }
        return limpio(p.correo) ?? limpio(p.telefono) ?? "Sin nombre"
    }

    private static let tituloMax = 80

    /// La primera frase de lo que escribió, como punto de partida para el título. Nunca corta una palabra.
    static func tituloSugerido(_ mensaje: String?) -> String {
        let texto = (mensaje ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let primera = texto.split(separator: "\n", omittingEmptySubsequences: false).first.map(String.init) ?? ""
        let corte = primera.range(of: "(?<=[.!?…])\\s", options: .regularExpression)
        let recorte = CharacterSet(charactersIn: ".!?…").union(.whitespaces)
        var frase = (corte.map { String(primera[..<$0.lowerBound]) } ?? primera).trimmingCharacters(in: .whitespaces)
        while let ultimo = frase.unicodeScalars.last, recorte.contains(ultimo) { frase.removeLast() }
        guard frase.count > tituloMax else { return frase }
        let cabeza = frase.prefix(tituloMax + 1)
        if let espacio = cabeza.lastIndex(of: " "), cabeza.distance(from: cabeza.startIndex, to: espacio) > 20 {
            return String(cabeza[..<espacio]).trimmingCharacters(in: .whitespaces)
        }
        return String(frase.prefix(tituloMax))
    }

    /// Por qué creemos que ya es cliente, dicho con palabras.
    static func razonEnPalabras(_ por: String?) -> String {
        switch por {
        case "correo": return "mismo correo"
        case "telefono": return "mismo teléfono"
        case "nombre": return "mismo nombre"
        case "dominio": return "correo de la misma empresa"
        default: return "datos parecidos"
        }
    }

    /// «Mandar a proyecto de IPADE».
    static func textoMandar(_ c: ClienteReconocido) -> String { "Mandar a \(c.vertiente ?? "") de \(c.nombre ?? "")" }

    static func puede(_ puedes: PuedesMandar?, _ c: ClienteReconocido) -> Bool {
        switch c.vertiente {
        case "proyecto": return puedes?.proyecto == true
        case "servicio": return puedes?.servicio == true
        default: return false
        }
    }

    /// Lo que se puede hacer con un prospecto, con la misma regla que la web (la API vuelve a revisar).
    struct Acciones: Equatable {
        var tomar = false
        var convertir = false
        var agendar = false
        var mandar: [ClienteReconocido] = []
        var perder = false
        var reabrir = false
        /// «Lo lleva Iván», cuando es de otra persona.
        var loLleva: String?

        var alguna: Bool { tomar || convertir || agendar || !mandar.isEmpty || perder || reabrir }
    }

    static func acciones(_ p: ProspectoVenta, veEquipo: Bool, puedes: PuedesMandar?) -> Acciones {
        let abierto = abiertos.contains(p.estado ?? "")
        let sinDueno = p.tomadoPor == nil
        let loLlevo = p.mio == true || veEquipo
        let lleva = p.mio == true ? nil : limpio(p.tomadoPor?.nombre)
        if sinDueno && abierto { return Acciones(tomar: true) }
        if abierto && loLlevo {
            return Acciones(
                convertir: true, agendar: true, mandar: (p.yaEsCliente ?? []).filter { puede(puedes, $0) }, perder: true, loLleva: lleva
            )
        }
        if p.estado == "LOST" && (loLlevo || sinDueno) { return Acciones(reabrir: true, loLleva: lleva) }
        return Acciones(loLleva: lleva)
    }

    // MARK: Lo que falta para guardar, con las palabras del servidor. nil = se puede.

    static func faltaEnProspecto(_ d: NuevoProspecto) -> String? {
        if limpio(d.nombre) == nil && limpio(d.empresa) == nil { return "Escribe el nombre de la persona o de la empresa." }
        let correo = limpio(d.correo), telefono = limpio(d.telefono)
        if correo == nil && telefono == nil { return "Deja un teléfono o un correo para poder buscarlo." }
        if let correo, correo.range(of: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$", options: .regularExpression) == nil {
            return "El correo no se ve bien escrito."
        }
        if let telefono, telefono.filter(\.isNumber).count < 7 { return "El teléfono lleva al menos 7 dígitos." }
        return nil
    }

    /// El monto que escribió: vacío = 0; nil si no se entiende o es negativo.
    static func monto(_ texto: String) -> Double? {
        let t = texto.filter { !",$ ".contains($0) }
        if t.isEmpty { return 0 }
        guard let n = Double(t), n.isFinite, n >= 0 else { return nil }
        return n
    }

    /// El monto guardado, listo para corregirlo: «12500» o «1234.5».
    static func montoEditable(_ n: Double?) -> String {
        guard let n, n > 0 else { return "" }
        return n == n.rounded() ? String(Int(n)) : String(n)
    }

    static func faltaEnOportunidad(titulo: String, valor: String) -> String? {
        if limpio(titulo) == nil { return "Escribe de qué es la oportunidad." }
        return monto(valor) == nil ? "Escribe el monto con números, por ejemplo 12500." : nil
    }

    static func faltaEnMandar(_ destino: String?, titulo: String) -> String? {
        if limpio(titulo) != nil { return nil }
        return destino == "proyecto" ? "Escribe el nombre del proyecto." : "Escribe qué pide el cliente."
    }

    /// El aviso al terminar de mandar un prospecto (los textos de la web).
    static func avisoMandado(_ destino: String?, cliente: String?, folio: String?) -> String {
        destino == "proyecto"
            ? "Proyecto abierto para \(cliente ?? "")."
            : "Ticket \(folio.map { $0 + " " } ?? "")levantado para \(cliente ?? "")."
    }

    // MARK: Fechas y dinero

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    private static let diasDeSemana = ["jue", "vie", "sáb", "dom", "lun", "mar", "mié"]

    static func diaMes(_ iso: String) -> String? {
        let p = iso.prefix(10).split(separator: "-")
        guard p.count == 3, let m = Int(p[1]), (1...12).contains(m), let d = Int(p[2]) else { return nil }
        return "\(d) \(meses[m - 1])"
    }

    /// «Cierra 20 ene», «Debió cerrar 10 dic» o «Sin fecha de cierre».
    static func textoCierre(_ iso: String?, hoy: String) -> (texto: String, vencida: Bool) {
        guard let iso = limpio(iso), let texto = diaMes(iso) else { return ("Sin fecha de cierre", false) }
        let vencida = String(iso.prefix(10)) < hoy
        return ("\(vencida ? "Debió cerrar" : "Cierra") \(texto)", vencida)
    }

    /// «15 dic»: el día en que escribió, en hora de México.
    static func diaCorto(_ iso: String?) -> String? {
        NxFormat.parseISO(iso).flatMap { diaMes(NxHoraMexico.dia($0)) }
    }

    /// «Recomendación · 15 dic», y antes, si ya es cliente.
    static func detalle(_ p: ProspectoVenta) -> String {
        let cliente = (p.yaEsCliente ?? []).isEmpty ? nil : "Ya es cliente"
        return [cliente, etiquetaOrigen(p.origen), diaCorto(p.creado)].compactMap { $0 }.joined(separator: " · ")
    }

    static func pesos(_ n: Double?) -> String { OperativoRules.pesos((n ?? 0).rounded()) }

    static func oportunidades(_ n: Int) -> String { n == 1 ? "1 oportunidad abierta" : "\(n) oportunidades abiertas" }

    // MARK: Seguimientos

    static let tipos: [(valor: String, texto: String)] = [
        (valor: "llamada", texto: "Llamada"), (valor: "whatsapp", texto: "WhatsApp"), (valor: "correo", texto: "Correo"),
        (valor: "visita", texto: "Visita"), (valor: "reunion", texto: "Reunión"), (valor: "otro", texto: "Otro"),
    ]

    private static let verbos = ["llamada": "Llamar", "whatsapp": "WhatsApp", "correo": "Correo", "visita": "Visita", "reunion": "Reunión"]

    static let atajos: [(valor: Int, texto: String)] = [
        (valor: 0, texto: "Hoy"), (valor: 1, texto: "Mañana"), (valor: 3, texto: "En 3 días"), (valor: 7, texto: "En una semana"),
    ]

    static let respuestas = ["No contestó", "Quiere que lo visitemos", "Pidió cotización", "Lo está pensando"]

    static func diaEn(_ dias: Int, hoy: String) -> String { OperativoRules.iso(dia: (OperativoRules.dia(de: hoy) ?? 0) + dias) }

    /// Del día y la hora elegidos (en México) al instante que guarda la API. México va en UTC-6 todo el año.
    static func instante(dia: String, hora: String) -> String { "\(dia)T\(hora.isEmpty ? "12:00" : hora):00-06:00" }

    /// «hoy», «mañana», «jue 17», «ayer», «hace 6 días»: contado en días de México.
    static func cuandoToca(dia: String, hoy: String) -> (texto: String, dias: Int)? {
        guard let d = OperativoRules.dia(de: dia), let base = OperativoRules.dia(de: hoy) else { return nil }
        let n = d - base
        switch n {
        case 0: return ("hoy", n)
        case 1: return ("mañana", n)
        case -1: return ("ayer", n)
        case ..<0: return ("hace \(-n) días", n)
        case 2..<7: return ("\(diasDeSemana[d % 7]) \(Int(dia.suffix(2)) ?? 0)", n)
        default: return (diaMes(dia) ?? dia, n)
        }
    }

    private static func diaMx(_ iso: String?) -> String? { NxFormat.parseISO(iso).map { NxHoraMexico.dia($0) } }

    /// La etiqueta de la fila: «Llamar hoy», «Visita jue 17», «Seguir mañana», «Venció ayer».
    static func textoSeguimiento(_ s: SeguimientoVenta?, hoy: String) -> (texto: String, tono: NxTone)? {
        guard let s, let dia = diaMx(s.cuando), let cuando = cuandoToca(dia: dia, hoy: hoy) else { return nil }
        if cuando.dias < 0 { return ("Venció \(cuando.texto)", .danger) }
        let tono: NxTone = cuando.dias == 0 ? .danger : cuando.dias == 1 ? .warning : .neutral
        return ("\(verbos[s.tipo ?? ""] ?? "Seguir") \(cuando.texto)", tono)
    }

    /// La etiqueta de «Hoy te toca»: «Venció ayer», «Hoy 12:00».
    static func textoVence(_ iso: String?, ahora: Date) -> (texto: String, tono: NxTone)? {
        guard let fecha = NxFormat.parseISO(iso),
              let cuando = cuandoToca(dia: NxHoraMexico.dia(fecha), hoy: NxHoraMexico.dia(ahora)) else { return nil }
        if cuando.dias < 0 { return ("Venció \(cuando.texto)", .danger) }
        let texto = cuando.dias == 0 ? "Hoy \(NxHoraMexico.hhmm(iso) ?? "")" : cuando.texto
        return (texto, fecha < ahora ? .warning : .info)
    }

    static func faltaEnDia(_ dia: String, hoy: String) -> String? {
        if dia.isEmpty { return "Pon el día del seguimiento." }
        return dia < hoy ? "Ese día ya pasó." : nil
    }

    // MARK: Vacíos

    /// Los textos de vacío de la web, por estado y vista.
    static func vacio(_ seccion: Seccion, estado: Estado, vista: Vista, buscando: Bool) -> (titulo: String, texto: String) {
        if seccion == .embudo {
            return (
                "Sin oportunidades abiertas",
                "Cuando un prospecto vaya en serio, conviértelo en oportunidad y aparecerá aquí con su etapa."
            )
        }
        if buscando { return ("Nada con esa búsqueda", "Prueba con otro nombre, empresa, correo o teléfono.") }
        switch (estado, vista) {
        case (.abiertos, .mios):
            return ("Sin prospectos", "Cuando conozcas a alguien que puede comprarnos, dalo de alta aquí: queda a tu nombre.")
        case (.abiertos, .sinDueno):
            return ("Nada sin dueño", "Lo que llega por el sitio o por la empresa aparece aquí hasta que alguien lo toma.")
        case (.abiertos, .equipo): return ("Sin prospectos", "Nadie del equipo tiene prospectos abiertos.")
        case (.perdidos, .mios):
            return ("Sin prospectos perdidos", "Los que marques como perdidos quedan aquí, con su motivo, y se pueden reabrir.")
        case (.perdidos, .sinDueno): return ("Sin prospectos perdidos", "No hay perdidos sin dueño.")
        case (.perdidos, .equipo): return ("Sin prospectos perdidos", "El equipo no ha marcado ninguno como perdido.")
        case (.convertidos, .mios):
            return ("Sin prospectos convertidos", "Los que pases al embudo, a un proyecto o a un servicio quedan aquí.")
        case (.convertidos, .sinDueno): return ("Sin prospectos convertidos", "No hay convertidos sin dueño.")
        case (.convertidos, .equipo): return ("Sin prospectos convertidos", "El equipo todavía no convierte ninguno.")
        }
    }
}
