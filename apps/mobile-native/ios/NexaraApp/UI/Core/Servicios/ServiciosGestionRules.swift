import Foundation

/// Servicios para quien gestiona, con los mismos textos que la web (`lib/servicios-tickets.ts`). Lo que se valida aquí es solo para
/// decirlo antes: la API lo vuelve a revisar. Gemela de `ServiciosGestionRules.kt`.
enum ServiciosGestionRules {
    private static let dias = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    private static let mx: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return c
    }()

    struct Opcion: Identifiable, Hashable {
        let id: String
        let texto: String
    }

    static let categorias = [
        Opcion(id: "POS", texto: "Punto de venta"), Opcion(id: "CCTV", texto: "Cámaras"), Opcion(id: "RED", texto: "Red y cableado"),
        Opcion(id: "COMPUTO", texto: "Cómputo"), Opcion(id: "ACCESO", texto: "Control de acceso"), Opcion(id: "ELECTRICO", texto: "Eléctrico"),
        Opcion(id: "OTRO", texto: "Otro"),
    ]
    static let prioridades = [
        Opcion(id: "BAJA", texto: "Baja"), Opcion(id: "NORMAL", texto: "Normal"), Opcion(id: "ALTA", texto: "Alta"), Opcion(id: "URGENTE", texto: "Urgente"),
    ]
    static let categoriasDeViatico = [
        Opcion(id: "COMBUSTIBLE", texto: "Gasolina"), Opcion(id: "CASETA", texto: "Casetas"), Opcion(id: "HOSPEDAJE", texto: "Hospedaje"),
        Opcion(id: "ALIMENTACION", texto: "Comidas"), Opcion(id: "TRANSPORTE", texto: "Transporte"), Opcion(id: "OTROS", texto: "Otro"),
    ]

    static func conceptoDeViatico(_ clave: String?) -> String { categoriasDeViatico.first { $0.id == clave }?.texto ?? "Otro" }

    static func pesos(_ n: Double) -> String {
        let entero = Int(n.rounded())
        var cifras = String(abs(entero))
        var grupos: [String] = []
        while cifras.count > 3 {
            grupos.insert(String(cifras.suffix(3)), at: 0)
            cifras.removeLast(3)
        }
        return "$" + (entero < 0 ? "-" : "") + ([cifras] + grupos).joined(separator: ",")
    }

    static func instante(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    // MARK: Plazo y orden de los tickets

    /// «09:05», en 24 h y hora de México, como toda la app.
    static func hora(_ d: Date) -> String {
        let h = mx.component(.hour, from: d), m = mx.component(.minute, from: d)
        return String(format: "%02d:%02d", h, m)
    }

    /// «hoy 09:05», «ayer 17:40», «vie 18 dic 10:00».
    static func cuando(_ iso: String?, ahora: Date) -> String? {
        guard let d = instante(iso) else { return nil }
        let texto: String
        switch diasEntre(ahora, d) {
        case 0: texto = "hoy"
        case -1: texto = "ayer"
        default: texto = "\(diaYNumero(d)) \(meses[mx.component(.month, from: d) - 1])"
        }
        return "\(texto) \(hora(d))"
    }

    private static func diaYNumero(_ d: Date) -> String { "\(dias[mx.component(.weekday, from: d) - 1]) \(mx.component(.day, from: d))" }

    private static func diasEntre(_ a: Date, _ b: Date) -> Int {
        mx.dateComponents([.day], from: mx.startOfDay(for: a), to: mx.startOfDay(for: b)).day ?? 0
    }

    /// 1720 min: «1 d 4 h»; 95: «1 h 35 min».
    static func tiempo(_ minutos: Int) -> String {
        let d = minutos / 1440, h = minutos % 1440 / 60, m = minutos % 60
        if d > 0 { return h > 0 ? "\(d) d \(h) h" : "\(d) d" }
        if h > 0 { return m > 0 ? "\(h) h \(m) min" : "\(h) h" }
        return "\(minutos) min"
    }

    struct Plazo: Equatable {
        let texto: String
        let tono: NxTone
    }

    /// Lo que dice la insignia: primero lo que urge. `nil` con un servidor que no manda el límite.
    static func plazo(estado: String?, limite: String?, vencido: Bool?, ahora: Date) -> Plazo? {
        switch estado {
        case "RESUELTO": return Plazo(texto: "Espera visto bueno", tono: .info)
        case "CERRADO": return Plazo(texto: "Cerrado", tono: .success)
        case "CANCELADO": return Plazo(texto: "Cancelado", tono: .neutral)
        default: break
        }
        let fin = instante(limite)
        if vencido == true {
            let tarde = fin.map { Int(ahora.timeIntervalSince($0) / 60) } ?? 0
            return Plazo(texto: tarde >= 60 ? "Va tarde \(tiempo(tarde - tarde % 60))" : "Va tarde", tono: .danger)
        }
        if estado == "ABIERTO" { return Plazo(texto: "Sin asignar", tono: .warning) }
        guard let fin else { return nil }
        let minutos = max(0, fin.timeIntervalSince(ahora)) / 60
        if minutos < 60 { return Plazo(texto: "Vence en \(max(1, Int(minutos.rounded()))) min", tono: .danger) }
        if minutos <= 360 { return Plazo(texto: "Vence en \(Int((minutos / 60).rounded())) h", tono: .danger) }
        switch diasEntre(ahora, fin) {
        case 0: return Plazo(texto: "Vence hoy \(hora(fin))", tono: .warning)
        case 1: return Plazo(texto: "Vence mañana", tono: .info)
        default: return Plazo(texto: "Vence \(diaYNumero(fin))", tono: .neutral)
        }
    }

    /// La cifra que se tocó filtra los abiertos; «Por cerrar» está en Terminados.
    enum Cifra: String, CaseIterable {
        case vencidos = "Van tarde", vencenHoy = "Vencen hoy", sinAsignar = "Sin asignar", enSitio = "En sitio", porCerrar = "Por cerrar"
    }

    static func valor(_ c: Cifra, _ r: ServiciosResumen) -> Int {
        switch c {
        case .vencidos: return r.vencidos ?? 0
        case .vencenHoy: return r.vencenHoy ?? 0
        case .sinAsignar: return r.sinAsignar ?? 0
        case .enSitio: return r.enSitio ?? 0
        case .porCerrar: return r.porCerrar ?? 0
        }
    }

    static func cumple(_ c: Cifra, _ t: ServicioTicketFila, ahora: Date) -> Bool {
        switch c {
        case .vencidos: return t.vencido == true
        case .vencenHoy: return t.vencido != true && instante(t.limite).map { diasEntre(ahora, $0) == 0 } == true
        case .sinAsignar: return t.estado == "ABIERTO"
        case .enSitio: return t.estado == "EN_SITIO"
        case .porCerrar: return t.estado == "RESUELTO"
        }
    }

    private static func turno(_ t: ServicioTicketFila) -> Int { ["RESUELTO": 0, "CERRADO": 1, "CANCELADO": 2][t.estado ?? ""] ?? -1 }

    /// Terminados: lo que espera visto bueno y luego lo más reciente. Lo empatado conserva su orden.
    static func ordenarTerminados(_ lista: [ServicioTicketFila]) -> [ServicioTicketFila] {
        lista.enumerated().sorted { a, b in
            if turno(a.element) != turno(b.element) { return turno(a.element) < turno(b.element) }
            let x = a.element.creado ?? "", y = b.element.creado ?? ""
            return x == y ? a.offset < b.offset : x > y
        }.map(\.element)
    }

    private static func llano(_ t: String) -> String {
        t.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX")).lowercased()
    }

    private static func contiene(_ consulta: String, _ textos: [String?]) -> Bool {
        let todo = llano(textos.compactMap { $0 }.joined(separator: " "))
        return llano(consulta).split(whereSeparator: \.isWhitespace).allSatisfy { todo.contains($0) }
    }

    static func buscar(_ lista: [ServicioTicketFila], _ consulta: String) -> [ServicioTicketFila] {
        lista.filter {
            contiene(consulta, [$0.folio, $0.titulo, $0.cliente?.nombre, $0.sucursal?.nombre, $0.sucursal?.clave, $0.sucursal?.ciudad, $0.atiende?.nombre])
        }
    }

    static func buscarClientes(_ lista: [ServiciosPanel.ClienteDelPanel], _ consulta: String) -> [ServiciosPanel.ClienteDelPanel] {
        lista.filter { contiene(consulta, [$0.nombre, $0.prefijo]) }
    }

    /// Cuántas sucursales se pintan de una vez: una cadena puede tener cientos.
    static let sucursalesPorTanda = 40

    /// Con pocas, el buscador estorba.
    static func conBuscador(_ cuantas: Int) -> Bool { cuantas > 5 }

    /// «214 · Centro», igual que en la web.
    static func nombre(_ s: ServicioSucursalFicha) -> String {
        [s.clave?.nilSiVacio, s.nombre].compactMap { $0 }.joined(separator: " · ")
    }

    /// Por número, nombre o ciudad. La que se llama justo así va primero: «229» antes que «1229».
    static func buscarSucursales(_ lista: [ServicioSucursalFicha], _ consulta: String) -> [ServicioSucursalFicha] {
        let q = llano(consulta).trimmingCharacters(in: .whitespacesAndNewlines)
        if q.isEmpty { return lista }
        let halladas = lista.filter { contiene(consulta, [$0.clave, $0.nombre, $0.ciudad]) }
        let exacta: (ServicioSucursalFicha) -> Bool = { s in
            [s.clave, s.nombre].contains { llano($0 ?? "").trimmingCharacters(in: .whitespacesAndNewlines) == q }
        }
        return halladas.filter(exacta) + halladas.filter { !exacta($0) }
    }

    /// «3 sucursales · 2 abiertos».
    static func resumen(_ c: ServiciosPanel.ClienteDelPanel) -> String {
        let suc = c.sucursales ?? 0, abiertos = c.abiertos ?? 0
        return [
            suc == 0 ? "Sin sucursales" : suc == 1 ? "1 sucursal" : "\(suc) sucursales",
            abiertos == 0 ? "sin tickets abiertos" : abiertos == 1 ? "1 abierto" : "\(abiertos) abiertos",
        ].joined(separator: " · ")
    }

    // MARK: Pasos del ticket para quien gestiona

    enum Paso { case asignar, cerrar, reabrir, cancelar }

    static func pasos(_ t: ServicioTicket) -> Set<Paso> {
        guard t.puedeGestionar == true else { return [] }
        switch t.estado {
        case "ABIERTO", "ASIGNADO": return [.asignar, .cancelar]
        case "RESUELTO": return [.cerrar, .reabrir]
        case "CERRADO": return [.reabrir]
        default: return []
        }
    }

    static func notaDeCierre(_ t: ServicioTicket) -> String {
        t.puedeCerrar == false
            ? "Tú lo atendiste: el visto bueno lo da otra persona o el cliente."
            : "También lo puede cerrar el cliente desde su portal, con su calificación."
    }

    /// «vie 18 dic 5:40 p.m. · 1 h 20 min en sitio · el cliente lo calificó con 5 de 5».
    static func comoQuedo(_ t: ServicioTicket, ahora: Date) -> String {
        [
            cuando(t.resueltoEn, ahora: ahora),
            ServiciosRules.duracion(t.minutosEnSitio).map { "\($0) en sitio" },
            t.calificacion.map { "el cliente lo calificó con \($0) de 5" },
        ].compactMap { $0 }.joined(separator: " · ")
    }

    private static let eventos = [
        "LEVANTADO": "Levantado", "ASIGNADO": "Asignado", "REASIGNADO": "Reasignado", "ENTRADA": "Llegó al sitio", "SALIDA": "Salió del sitio",
        "FOTO_ANTES": "Foto de antes", "FOTO_DESPUES": "Foto de después", "RESUELTO": "Resuelto", "TIEMPO_VENCIDO": "Pasó su tiempo límite",
        "CERRAR": "Cerrado por Nexara", "CERRADO_CLIENTE": "Visto bueno del cliente", "REABIERTO_CLIENTE": "El cliente no quedó conforme",
        "CORRECCION": "Corregido", "REABRIR": "Reabierto", "CANCELAR": "Cancelado",
    ]

    /// «Asignado a Diego», «Salió del sitio». Un tipo nuevo del servidor se lee como venga.
    static func evento(_ tipo: String?, detalle: String?) -> String {
        let crudo = (tipo ?? "").lowercased().replacingOccurrences(of: "_", with: " ")
        let texto = eventos[tipo ?? ""] ?? crudo.prefix(1).uppercased() + crudo.dropFirst()
        if esAsignacion(tipo), let detalle = detalle?.nilSiVacio { return "\(texto) a \(detalle)" }
        return texto
    }

    static func esAsignacion(_ tipo: String?) -> Bool { tipo == "ASIGNADO" || tipo == "REASIGNADO" }

    // MARK: Alta y datos del cliente

    private static let sinPeso: Set<String> = ["DE", "DEL", "LA", "LAS", "LOS", "EL", "Y", "SA", "CV", "SC"]

    /// «TASK US»: TUS. Es la sugerencia de la API (`prefijoSugerido`), para verla antes de dar de alta.
    static func prefijoSugerido(_ nombre: String) -> String {
        let palabras = llano(nombre).uppercased()
            .replacingOccurrences(of: "\\b([A-Z])\\.(?=[A-Z]\\.)", with: "$1", options: .regularExpression)
            .replacingOccurrences(of: "[^A-Z0-9 ]", with: " ", options: .regularExpression)
            .split(separator: " ").map(String.init)
            .filter { $0.count > 1 && !sinPeso.contains($0) }
        switch palabras.count {
        case 0: return ""
        case 1: return String(palabras[0].prefix(3))
        case 2: return String(palabras[0].prefix(1) + palabras[1].prefix(2))
        default: return palabras.prefix(4).map { String($0.prefix(1)) }.joined()
        }
    }

    static func limpiarPrefijo(_ texto: String) -> String {
        String(texto.uppercased().filter { ("A"..."Z").contains($0) || ("0"..."9").contains($0) }.prefix(6))
    }

    struct ClienteForm: Equatable {
        var nombre = ""
        /// `nil` mientras no lo toquen: el prefijo sigue al nombre.
        var prefijo: String?
        var encargadoId: Int?
        var razonSocial = ""
        var rfc = ""
        var contactoNombre = ""
        var contactoCorreo = ""
        var contactoTelefono = ""

        var prefijoFinal: String { prefijo ?? ServiciosGestionRules.prefijoSugerido(nombre) }
    }

    static func formDe(_ c: ServicioClienteFicha) -> ClienteForm {
        ClienteForm(
            nombre: c.nombre ?? "", prefijo: c.prefijo ?? "", encargadoId: c.encargado?.id, razonSocial: c.razonSocial ?? "", rfc: c.rfc ?? "",
            contactoNombre: c.contactoNombre ?? "", contactoCorreo: c.contactoCorreo ?? "", contactoTelefono: c.contactoTelefono ?? ""
        )
    }

    private static func limpio(_ t: String) -> String { t.trimmingCharacters(in: .whitespacesAndNewlines) }

    static func falta(_ f: ClienteForm) -> String? {
        if limpio(f.nombre).isEmpty { return "Escribe el nombre del cliente." }
        if f.prefijoFinal.count < 2 { return "El prefijo lleva al menos dos letras o números." }
        if !limpio(f.contactoCorreo).isEmpty, !correoValido(f.contactoCorreo) { return "Revisa el correo del contacto." }
        return nil
    }

    static func cuerpo(_ f: ClienteForm) -> ServicioClienteBody {
        ServicioClienteBody(
            nombre: limpio(f.nombre), prefijo: f.prefijoFinal, encargadoId: f.encargadoId.map(String.init) ?? "", razonSocial: limpio(f.razonSocial),
            rfc: limpio(f.rfc), contactoNombre: limpio(f.contactoNombre), contactoCorreo: limpio(f.contactoCorreo), contactoTelefono: limpio(f.contactoTelefono)
        )
    }

    /// Un alta equivocada: sin tickets, viáticos ni estancias. Con historia la API pide archivarlo.
    static func sePuedeBorrar(_ c: ServicioClienteFicha, _ v: ServicioViaticos?) -> Bool {
        guard let v, c.archivadoEn == nil else { return false }
        return (c.tickets ?? [:]).values.reduce(0, +) == 0 && (v.viaticos ?? []).isEmpty && (v.estancias ?? []).isEmpty
    }

    static func sucursal(_ s: ServicioSucursalFicha) -> ServicioSucursalBody {
        ServicioSucursalBody(
            clave: s.clave ?? "", nombre: s.nombre ?? "", direccion: s.direccion ?? "", ciudad: s.ciudad ?? "", estado: s.estado ?? "",
            contactoNombre: s.contactoNombre ?? "", contactoTelefono: s.contactoTelefono ?? "", activa: s.activa ?? true
        )
    }

    /// La dirección para el mapa; sin calle, `nil`: la pura ciudad no lleva a la tienda.
    static func paraMapa(_ s: ServicioSucursalFicha) -> String? {
        guard let calle = s.direccion?.nilSiVacio else { return nil }
        return [calle, s.ciudad?.nilSiVacio, s.estado?.nilSiVacio].compactMap { $0 }.joined(separator: ", ")
    }

    /// «Av. Reforma 1520, Puebla · Ana · 222 123 4567». La ciudad y el estado que se llaman igual van una sola vez.
    static func datos(_ s: ServicioSucursalFicha) -> String {
        let estado: String? = llano(s.estado ?? "") == llano(s.ciudad ?? "") ? nil : s.estado
        let lugar = [s.direccion, s.ciudad, estado].compactMap { $0?.nilSiVacio }.joined(separator: ", ")
        return [lugar.isEmpty ? "Sin dirección" : lugar, s.contactoNombre?.nilSiVacio, s.contactoTelefono?.nilSiVacio]
            .compactMap { $0 }.joined(separator: " · ")
    }

    // MARK: Acceso al portal

    static func correoValido(_ c: String) -> Bool {
        limpio(c).range(of: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$", options: .regularExpression) != nil
    }

    static func faltaAcceso(correo: String, contrasena: String) -> String? {
        if !correoValido(correo) { return "Escribe un correo válido." }
        if contrasena.count < 10 { return "La contraseña lleva al menos 10 caracteres." }
        let letra = contrasena.range(of: "[A-Za-z]", options: .regularExpression) != nil
        let numero = contrasena.range(of: "[0-9]", options: .regularExpression) != nil
        return letra && numero ? nil : "La contraseña lleva letras y números."
    }

    static func estadoDeAcceso(_ a: ServicioAcceso?, ahora: Date) -> String {
        guard let a, a.activo == true else { return "Sin acceso al portal" }
        return "\(a.correo ?? "") · \(cuando(a.ultimoAcceso, ahora: ahora).map { "entró \($0)" } ?? "aún no entra")"
    }

    // MARK: Viáticos y estancias

    /// «1,250.50»: 1250.5; `nil` si no es un monto mayor que cero.
    static func monto(_ texto: String) -> Double? {
        let t = limpio(texto.replacingOccurrences(of: ",", with: "").replacingOccurrences(of: "$", with: ""))
        guard let n = Double(t), n > 0, n.isFinite else { return nil }
        return n
    }

    /// Todo viático lleva la actividad a la que se carga (Adam, 28-12-2026).
    static func faltaActividad(_ elegidas: Int) -> String? { elegidas == 0 ? "Elige la actividad a la que se carga." : nil }

    static func faltaViatico(_ texto: String) -> String? {
        guard let n = monto(texto) else { return "Escribe el monto." }
        return n > 100_000 ? "El monto es demasiado alto para un viático." : nil
    }

    private static func dia(_ iso: String?) -> Date? {
        let p = (iso ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return mx.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }

    /// «10 dic al 14 dic»; las fechas llegan como día, sin zona que las mueva.
    static func rango(_ desde: String?, _ hasta: String?) -> String? {
        let textos = [desde, hasta].compactMap(dia).map { "\(mx.component(.day, from: $0)) \(meses[mx.component(.month, from: $0) - 1])" }
        guard let primero = textos.first else { return nil }
        return textos.count == 2 && desde?.prefix(10) != hasta?.prefix(10) ? textos.joined(separator: " al ") : primero
    }

    struct EstanciaForm: Equatable {
        var nombre = ""
        var ciudad = ""
        var desde = ""
        var hasta = ""
        var semanal = false
        var monto = ""
        var personas: Set<Int> = []
    }

    private static func diasDe(_ f: EstanciaForm) -> Int {
        guard let a = dia(f.desde), let b = dia(f.hasta) else { return 0 }
        return max(0, diasEntre(a, b) + 1)
    }

    static func porPersona(_ f: EstanciaForm) -> Double {
        let d = diasDe(f)
        return Double(f.semanal ? (d + 6) / 7 : d) * (monto(f.monto) ?? 0)
    }

    /// «5 días · $2,500 por persona · $5,000 en total».
    static func cuenta(_ f: EstanciaForm) -> String? {
        let d = diasDe(f), uno = porPersona(f)
        guard d > 0, uno > 0 else { return nil }
        var partes = [d == 1 ? "1 día" : "\(d) días", "\(pesos(uno)) por persona"]
        if !f.personas.isEmpty { partes.append("\(pesos(uno * Double(f.personas.count))) en total") }
        return partes.joined(separator: " · ")
    }

    static func falta(_ f: EstanciaForm) -> String? {
        if f.desde.isEmpty || f.hasta.isEmpty { return "Indica las fechas de la estancia." }
        if diasDe(f) == 0 { return "La fecha final va después de la inicial." }
        if monto(f.monto) == nil { return "Escribe el monto por \(f.semanal ? "semana" : "día")." }
        if f.personas.isEmpty { return "Elige quién va." }
        return porPersona(f) > 200_000 ? "El monto por persona es demasiado alto; revisa las fechas." : nil
    }
}
