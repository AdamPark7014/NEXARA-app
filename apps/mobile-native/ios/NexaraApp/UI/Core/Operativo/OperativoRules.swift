import Foundation

/// Operativo (reestructura 14-12): lo que se pinta de `operativo-reglas.ts`. Espejo de Android `OperativoRules.kt`;
/// pruebas en `OperativoRulesTests`.
/// Lizeth, ventas y finanzas agregan tareas solo para sí mismas (Adam, 28-12-2026). Lo exige la API: `soloSusTareas`.
enum SoloSusTareasRules {
    static let roles: Set<String> = [RolePanelMatrix.coordAdmin, RolePanelMatrix.administrativo, RolePanelMatrix.coordVentas, RolePanelMatrix.vendedor]

    static func aplica(_ user: SessionUser?) -> Bool {
        guard let user, !user.isSuperAdmin, !CoreOrg.ceoEquivalentEmails.contains(CoreOrg.normalized(user.email)) else { return false }
        return roles.contains(RolePanelMatrix.canonicalRoleKey(roleKey: user.roleKey, orgRoleKey: user.orgRoleKey, roleDisplayName: user.role) ?? "")
    }

    /// Ven viáticos, gastos o herramientas de otros, pero no su actividad (`ROLES_SOLO_ACTIVIDAD_PROPIA` de la API).
    static func soloAbreLasSuyas(_ user: SessionUser?) -> Bool {
        guard let user, !user.isSuperAdmin, !CoreOrg.ceoEquivalentEmails.contains(CoreOrg.normalized(user.email)) else { return false }
        let clave = RolePanelMatrix.canonicalRoleKey(roleKey: user.roleKey, orgRoleKey: user.orgRoleKey, roleDisplayName: user.role) ?? ""
        return [RolePanelMatrix.coordAdmin, RolePanelMatrix.coordVentas, RolePanelMatrix.vendedor, RolePanelMatrix.contabilidad].contains(clave)
    }

    /// En un acuerdo de reunión: la actividad de otra persona se le solicita a su superior; la API la manda.
    static func solicita(_ user: SessionUser?, para responsableId: Int?) -> Bool {
        guard let user, aplica(user) else { return false }
        return responsableId.map(String.init) != user.id
    }
}

enum OperativoRules {
    enum Vista: String, CaseIterable {
        case tareas = "Tareas"
        /// Las actividades comerciales: en el área Comercial se llaman «Ventas» (como la web, 18-12-2026).
        case comercial = "Ventas"
        case clientes = "Clientes"
        /// Quien escribió y sigue esperando; a quien ya es cliente se le manda directo (5.4).
        case prospectos = "Prospectos"

        var tipoApi: String? {
            switch self {
            case .tareas: return "tarea"
            case .comercial: return "comercial"
            case .clientes, .prospectos: return nil
            }
        }
    }

    /// Las cuatro áreas de Nexara (Adam, 18-12-2026): Interna, Proyectos, Servicios y Comercial. Proyectos y
    /// Servicios tienen su módulo; aquí viven las otras dos, como la web (`erp/operativo`). Interna: lo de la
    /// oficina (en el teléfono, las tareas; actividades y traslados están en Actividades). Comercial: clientes
    /// finales, ventas y prospectos, sin traslados.
    enum Area: String, CaseIterable {
        /// En la web el área es `interna`, pero se rotula «Operativo», como su tarjeta del Inicio (18-12-2026).
        case interna = "Operativo"
        case comercial = "Comercial"

        var vistas: [Vista] {
            switch self {
            case .interna: return [.tareas]
            case .comercial: return [.clientes, .comercial, .prospectos]
            }
        }
    }

    static func area(de v: Vista) -> Area { Area.allCases.first { $0.vistas.contains(v) } ?? .interna }

    /// El área que pidió la tarjeta del Inicio que abrió Operativo (Comercial u Operativo). La pantalla la toma una
    /// vez al abrir y la borra; sin tarjeta (lanzadera, menú) se queda en Tareas.
    static var areaPedida: Area?

    /// Lo que abre cada tarjeta del Inicio dentro de Operativo; nil = no es de este módulo.
    static func area(deTarjeta v: ModulosRules.Vertiente) -> Area? {
        switch v {
        case .comercial: return .comercial
        case .operativo: return .interna
        case .proyectos, .servicios: return nil
        }
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// El día de México de una fecha con hora: «2026-12-28T05:59Z» es el 27. La medianoche UTC es una fecha sola y se queda en su día.
    static func fechaMexico(_ iso: String?) -> String? {
        guard let t = iso?.trimmingCharacters(in: .whitespaces), !t.isEmpty else { return nil }
        let dia = String(t.prefix(10))
        if t.count <= 10 || t.dropFirst(10).hasPrefix("T00:00") { return dia }
        let lector = ISO8601DateFormatter()
        lector.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let conMilisegundos = lector.date(from: t)
        lector.formatOptions = [.withInternetDateTime]
        guard let fecha = conMilisegundos ?? lector.date(from: t) else { return dia }
        return hoyMexico(fecha)
    }

    /// Días desde el 1-1-1970 de `aaaa-mm-dd` (algoritmo civil). nil si no se lee.
    static func dia(de iso: String?) -> Int? {
        guard let texto = fechaMexico(iso) else { return nil }
        let p = texto.split(separator: "-")
        guard p.count == 3, let y0 = Int(p[0]), let m = Int(p[1]), let d = Int(p[2]), (1...12).contains(m), (1...31).contains(d) else { return nil }
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
        return era * 146097 + doe - 719468
    }

    static func iso(dia dias: Int) -> String {
        let z = dias + 719468
        let era = (z >= 0 ? z : z - 146096) / 146097
        let doe = z - era * 146097
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let d = doy - (153 * mp + 2) / 5 + 1
        let m = mp < 10 ? mp + 3 : mp - 9
        let y = yoe + era * 400 + (m <= 2 ? 1 : 0)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    /// Hoy en México: las entregas se cuentan contra el día de la oficina.
    static func hoyMexico(_ ahora: Date = Date()) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: ahora)
    }

    /// «Venció hace 2 días», «Para hoy», «Para mañana» o «Para el 18 dic». nil sin fecha.
    static func entrega(_ iso: String?, hoy: String) -> (texto: String, tono: NxTone)? {
        guard let d = dia(de: iso), let base = dia(de: hoy) else { return nil }
        let n = d - base
        if n < 0 { return (n == -1 ? "Venció ayer" : "Venció hace \(-n) días", .danger) }
        if n == 0 { return ("Para hoy", .warning) }
        if n == 1 { return ("Para mañana", .neutral) }
        let p = self.iso(dia: d).split(separator: "-")
        return ("Para el \(Int(p[2]) ?? 0) \(meses[(Int(p[1]) ?? 1) - 1])", .neutral)
    }

    /// Lo vencido primero, luego por fecha; sin fecha al final, en el orden de la API.
    static func ordenar(_ lista: [OperativoActividad]) -> [OperativoActividad] {
        lista.enumerated()
            .sorted { a, b in
                let da = dia(de: a.element.entrega) ?? Int.max
                let db = dia(de: b.element.entrega) ?? Int.max
                return da != db ? da < db : a.offset < b.offset
            }
            .map { $0.element }
    }

    static func subtitulo(_ a: OperativoActividad) -> String {
        [a.folio, a.clienteFinal?.nombre, a.cotizacion?.total.map(pesos), a.responsable?.nombre]
            .compactMap { $0?.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    private static func limpio(_ t: String?) -> String { (t ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

    private static func oNada(_ t: String?) -> String? {
        let v = limpio(t)
        return v.isEmpty ? nil : v
    }

    private static func sinAcentos(_ t: String) -> String {
        t.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
    }

    /// Sin acentos, con las palabras en cualquier orden; un teléfono se encuentra aunque lleve espacios. Como `coincideCliente`.
    static func filtrar(_ lista: [ClienteFinalFila], _ consulta: String) -> [ClienteFinalFila] {
        let palabras = sinAcentos(consulta).split(whereSeparator: \.isWhitespace)
        if palabras.isEmpty { return lista }
        let digitos = consulta.filter(\.isNumber)
        if digitos.count >= 4 && limpio(consulta).allSatisfy({ $0.isNumber || " ()+.-".contains($0) }) {
            return lista.filter { ($0.telefono ?? "").filter(\.isNumber).contains(digitos) }
        }
        return lista.filter { c in
            let texto = sinAcentos([c.nombre, c.contacto, c.correo, c.rfc].compactMap { $0 }.joined(separator: " "))
            return palabras.allSatisfy { texto.contains($0) }
        }
    }

    /// Año, mes y día en México de un momento del servidor.
    private static func partesEnMexico(_ iso: String?) -> DateComponents? {
        guard let iso else { return nil }
        let conMs = ISO8601DateFormatter()
        conMs.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let f = conMs.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return nil }
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return c.dateComponents([.year, .month, .day], from: f)
    }

    /// «15 dic», en hora de México; vacío si no se lee.
    static func diaCorto(_ iso: String?) -> String {
        guard let f = partesEnMexico(iso), let d = f.day, let m = f.month else { return "" }
        return "\(d) \(meses[m - 1])"
    }

    /// «última venta 12 dic», «cotización enviada 10 dic»: lo más reciente con ese cliente.
    static func loUltimo(_ u: UltimoMovimiento?) -> String? {
        guard let u else { return nil }
        let que: String
        if u.que == "venta" {
            que = "última venta"
        } else if u.estado == "DRAFT" {
            que = "cotización en borrador"
        } else {
            que = estadoCotizacion(u.estado).map { "cotización " + $0.texto.lowercased() } ?? "cotización"
        }
        return limpio("\(que) \(diaCorto(u.fecha))")
    }

    static func detalle(_ c: ClienteFinalFila) -> String {
        let partes = [oNada(c.contacto) ?? oNada(c.telefono), loUltimo(c.ultimo)].compactMap { $0 }
        return partes.isEmpty ? "Sin contacto ni ventas todavía" : partes.joined(separator: " · ")
    }

    private static let mesesLargos = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    /// «Cliente final desde octubre», y con el año si no es este.
    static func desdeCuando(_ iso: String?, hoy: String) -> String {
        guard let f = partesEnMexico(iso), let a = f.year, let m = f.month else { return "Cliente final" }
        return "Cliente final desde \(mesesLargos[m - 1])" + (hoy.hasPrefix(String(a)) ? "" : " de \(a)")
    }

    typealias Marca = (texto: String, tono: NxTone)

    static func estadoCotizacion(_ estado: String?) -> Marca? {
        switch estado {
        case "DRAFT": return ("Borrador", .warning)
        case "SENT": return ("Enviada", .info)
        case "APPROVED": return ("Ganada", .success)
        case "REJECTED": return ("Perdida", .neutral)
        case "EXPIRED": return ("Vencida", .neutral)
        default: return nil
        }
    }

    static func estadoDocumento(_ estado: String?) -> Marca {
        estado == "EMITIDO" ? ("Emitido", .success) : ("Borrador", .warning)
    }

    /// Con su estado si ya cerró; abierta, con lo que falta para entregarla.
    static func marcaDeVenta(abierta: Bool?, estatus: String?, entrega fecha: String?, hoy: String) -> Marca? {
        if abierta != false { return entrega(fecha, hoy: hoy) }
        if estatus == "Finalizada" { return ("Finalizada", .success) }
        return oNada(estatus).map { ($0, .neutral) }
    }

    /// «Entregada el 12 dic» o quién la lleva.
    static func detalleVenta(_ a: ClienteFinalActividad) -> String? {
        let dia = diaCorto(a.fechaFinalizacion)
        let cerrada = a.abierta == false && a.cuenta != false && !dia.isEmpty ? "Entregada el \(dia)" : nil
        let partes = [a.anNumber, cerrada ?? a.responsable?.nombre].compactMap { $0 }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// «$48,720 · enviada el 3 dic».
    static func detalleCotizacion(_ q: ClienteFinalCotizacion) -> String {
        let dia = diaCorto(q.sentAt ?? q.issueDate)
        let cuando = dia.isEmpty ? nil : (q.sentAt != nil ? "enviada el \(dia)" : "del \(dia)")
        return [q.total.map(pesos), cuando].compactMap { $0 }.joined(separator: " · ")
    }

    /// Las canceladas se ven, pero no se cuentan.
    static func ventasQueCuentan(_ c: ClienteFinal) -> Int { (c.actividades ?? []).filter { $0.cuenta != false }.count }

    static func datos(de c: ClienteFinal) -> DatosDeClienteFinal {
        DatosDeClienteFinal(
            nombre: c.nombre ?? "", contacto: c.contacto ?? "", telefono: c.telefono ?? "",
            correo: c.correo ?? "", rfc: c.rfc ?? "", notas: c.notas ?? ""
        )
    }

    /// Sin espacios de más, como se manda.
    static func limpios(_ d: DatosDeClienteFinal) -> DatosDeClienteFinal {
        DatosDeClienteFinal(
            nombre: limpio(d.nombre), contacto: limpio(d.contacto), telefono: limpio(d.telefono),
            correo: limpio(d.correo), rfc: limpio(d.rfc), notas: limpio(d.notas)
        )
    }

    private static func cumple(_ t: String, _ patron: String) -> Bool { t.range(of: patron, options: .regularExpression) != nil }

    /// Lo mismo que revisa `limpiarClienteFinal`, para decirlo antes de mandarlo.
    static func faltaCliente(_ datos: DatosDeClienteFinal) -> String? {
        let d = limpios(datos)
        if d.nombre.count < 2 { return "Escribe el nombre del cliente" }
        if !d.telefono.isEmpty && d.telefono.filter(\.isNumber).count < 7 { return "El teléfono lleva al menos 7 dígitos" }
        if !d.correo.isEmpty && !cumple(d.correo, #"^[^\s@]+@[^\s@]+\.[^\s@]+$"#) { return "El correo no se ve bien escrito" }
        let rfc = d.rfc.uppercased().filter { !$0.isWhitespace }
        if !rfc.isEmpty && !cumple(rfc, #"^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$"#) { return "El RFC no tiene la forma de un RFC" }
        return nil
    }

    /// Con el mismo nombre no se ofrece crear otro: el servidor no lo deja.
    static func esElMismo(_ parecidos: [ClienteFinalParecido]) -> Bool { parecidos.contains { $0.porque == "Es el mismo nombre" } }

    static func detalle(parecido p: ClienteFinalParecido) -> String {
        [oNada(p.contacto), p.archivado == true ? "archivado" : nil, p.porque].compactMap { $0 }.joined(separator: " · ")
    }

    /// Una venta suelta o una tarea que se está escribiendo.
    struct Nueva: Hashable {
        var comercial: Bool
        var fecha: String
        var titulo = ""
        var clienteId: Int?
        var clienteNombre: String?
        var responsableId: Int?
        var nota = ""
    }

    /// A quién se le puede dar. Sin lista (no gestiona actividades), solo a uno mismo.
    static func quienLaLleva(_ asignables: [PersonaAsignable], yo: Int) -> [PersonaAsignable] {
        if asignables.isEmpty { return [PersonaAsignable(id: yo, nombre: "Yo")] }
        return asignables.map { $0.id == yo ? PersonaAsignable(id: yo, nombre: $0.nombre + " (yo)") : $0 }
    }

    /// Uno mismo, si puede llevarla; si no lleva actividades propias tiene que elegir a alguien.
    static func responsableInicial(_ asignables: [PersonaAsignable], yo: Int) -> Int? {
        quienLaLleva(asignables, yo: yo).contains { $0.id == yo } ? yo : nil
    }

    /// `gente` nil = todavía no se sabe a quién se le puede dar.
    static func falta(en n: Nueva, gente: [PersonaAsignable]?) -> String? {
        if limpio(n.titulo).count < 4 { return n.comercial ? "Escribe qué se vende" : "Escribe qué hay que hacer" }
        if n.comercial && n.clienteId == nil { return "Elige el cliente final" }
        if gente == nil { return "Espera a que cargue quién la puede llevar" }
        if n.responsableId == nil { return "Elige quién la lleva" }
        return dia(de: n.fecha) == nil ? "Pon la fecha" : nil
    }

    /// Sin folio quedó guardada en el teléfono, esperando señal.
    static func avisoCreada(comercial: Bool, folio: String?) -> String {
        let que = comercial ? "Venta" : "Tarea"
        guard let folio = oNada(folio) else { return "\(que) guardada. Se manda cuando haya señal." }
        return "\(que) \(folio) creada."
    }

    /// «3 ventas · 1 cotización».
    static func conteo(ventas: Int?, cotizaciones: Int?) -> String? {
        var partes: [String] = []
        let v = ventas ?? 0, c = cotizaciones ?? 0
        if v > 0 { partes.append(v == 1 ? "1 venta" : "\(v) ventas") }
        if c > 0 { partes.append(c == 1 ? "1 cotización" : "\(c) cotizaciones") }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// `tel:` con los dígitos; nil con menos de 7 (como la API).
    static func marcar(_ telefono: String?) -> String? {
        let t = telefono?.trimmingCharacters(in: .whitespaces) ?? ""
        let digitos = t.filter(\.isNumber)
        guard digitos.count >= 7 else { return nil }
        return "tel:" + (t.hasPrefix("+") ? "+" : "") + digitos
    }

    /// WhatsApp: 10 dígitos son de México (52).
    static func whatsapp(_ telefono: String?) -> String? {
        let digitos = (telefono ?? "").filter(\.isNumber)
        guard digitos.count >= 10 else { return nil }
        return "https://wa.me/" + (digitos.count == 10 ? "52" + digitos : digitos)
    }

    /// «$12,500» o «$1,234.50».
    static func pesos(_ total: Double) -> String {
        let centavos = Int((total * 100).rounded())
        let enteros = abs(centavos) / 100, resto = abs(centavos) % 100
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.numberStyle = .decimal
        f.groupingSeparator = ","
        f.usesGroupingSeparator = true
        let conComas = f.string(from: NSNumber(value: enteros)) ?? "\(enteros)"
        return (centavos < 0 ? "-$" : "$") + conComas + (resto != 0 ? String(format: ".%02d", resto) : "")
    }
}
