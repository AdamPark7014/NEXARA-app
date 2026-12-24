import Foundation

// Recibos de nómina firmados (docs/RECIBOS-NOMINA.md, 20-12-2026) — espejo de `RecibosNominaApi.kt` de Android y de
// `apps/web/lib/recibos-nomina.ts`. La regla de negocio vive en el API (`apps/api/src/employee-payments/recibos`): quién
// emite, cuándo sale cada correo, qué firma vale. Aquí solo se lee, se ordena y se dice en palabras de la persona.
//
// Todo opcional y tolerante: un campo que el servidor deje de mandar no tumba la pantalla. Un importe que no se entiende
// se enseña como «—», nunca como cero.

// MARK: - Lectura tolerante

fileprivate enum ReciboLectura {
    static func texto<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> String? {
        if let valor = try? c.decodeIfPresent(String.self, forKey: key) { return valor }
        if let valor = try? c.decodeIfPresent(Int.self, forKey: key) { return String(valor) }
        return nil
    }

    static func entero<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Int? {
        if let valor = try? c.decodeIfPresent(Int.self, forKey: key) { return valor }
        if let valor = try? c.decodeIfPresent(Double.self, forKey: key), valor.isFinite, abs(valor) < 9e15 {
            return Int(valor)
        }
        if let valor = try? c.decodeIfPresent(String.self, forKey: key) {
            return Int(valor.trimmingCharacters(in: .whitespaces))
        }
        return nil
    }

    static func numero<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Double? {
        if let valor = try? c.decodeIfPresent(Double.self, forKey: key), valor.isFinite { return valor }
        if let valor = try? c.decodeIfPresent(String.self, forKey: key),
           let numero = Double(valor.trimmingCharacters(in: .whitespaces)), numero.isFinite {
            return numero
        }
        return nil
    }

    static func bool<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Bool? {
        try? c.decodeIfPresent(Bool.self, forKey: key)
    }
}

// MARK: - Modelos

/// Una línea del recibo (sueldo, descuento, ajuste…).
struct ReciboRenglon: Decodable, Hashable {
    var concepto: String
    var detalle: String?
    var importe: Double?

    private enum CodingKeys: String, CodingKey { case concepto, detalle, importe }

    init(concepto: String, detalle: String? = nil, importe: Double? = nil) {
        self.concepto = concepto
        self.detalle = detalle
        self.importe = importe
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        concepto = ReciboLectura.texto(c, .concepto) ?? ""
        detalle = ReciboLectura.texto(c, .detalle)
        importe = ReciboLectura.numero(c, .importe)
    }
}

/// Un pago de la semana que el recibo ampara.
struct ReciboPago: Decodable, Hashable {
    var fecha: String?
    var monto: Double?
    var forma: String?
    var conComprobante: Bool
    var registroId: Int?

    private enum CodingKeys: String, CodingKey { case fecha, monto, forma, conComprobante, registroId }

    init(fecha: String? = nil, monto: Double? = nil, forma: String? = nil, conComprobante: Bool = false, registroId: Int? = nil) {
        self.fecha = fecha
        self.monto = monto
        self.forma = forma
        self.conComprobante = conComprobante
        self.registroId = registroId
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        fecha = ReciboLectura.texto(c, .fecha)
        monto = ReciboLectura.numero(c, .monto)
        forma = ReciboLectura.texto(c, .forma)
        conComprobante = ReciboLectura.bool(c, .conComprobante) ?? false
        registroId = ReciboLectura.entero(c, .registroId)
    }
}

/// Un correo del recibo (el de «firma pendiente» o el de «ya firmado») y qué pasó con él.
struct ReciboCorreo: Decodable, Hashable, Identifiable {
    var id: Int
    /// `EMITIDO` · `FIRMADO`.
    var tipo: String?
    var para: String?
    var asunto: String?
    /// `real` · `prueba` · `apagado`.
    var modo: String?
    /// `ENVIADO` · `ENTREGADO` · `ABIERTO` · `REBOTADO` · `ERROR` · `NO_ENVIADO`.
    var estado: String?
    var enviadoAt: String?
    var entregadoAt: String?
    var abiertoAt: String?
    var error: String?

    private enum CodingKeys: String, CodingKey {
        case id, tipo, para, asunto, modo, estado, enviadoAt, entregadoAt, abiertoAt, error
    }

    init(
        id: Int, tipo: String? = nil, para: String? = nil, asunto: String? = nil, modo: String? = nil,
        estado: String? = nil, enviadoAt: String? = nil, entregadoAt: String? = nil, abiertoAt: String? = nil,
        error: String? = nil
    ) {
        self.id = id
        self.tipo = tipo
        self.para = para
        self.asunto = asunto
        self.modo = modo
        self.estado = estado
        self.enviadoAt = enviadoAt
        self.entregadoAt = entregadoAt
        self.abiertoAt = abiertoAt
        self.error = error
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = ReciboLectura.entero(c, .id) ?? 0
        tipo = ReciboLectura.texto(c, .tipo)
        para = ReciboLectura.texto(c, .para)
        asunto = ReciboLectura.texto(c, .asunto)
        modo = ReciboLectura.texto(c, .modo)
        estado = ReciboLectura.texto(c, .estado)
        enviadoAt = ReciboLectura.texto(c, .enviadoAt)
        entregadoAt = ReciboLectura.texto(c, .entregadoAt)
        abiertoAt = ReciboLectura.texto(c, .abiertoAt)
        error = ReciboLectura.texto(c, .error)
    }
}

/// El recibo (`ReciboNominaDto` del API). `correos` viene vacío en la lista y completo en el detalle.
struct ReciboNomina: Decodable, Hashable, Identifiable {
    var id: Int
    /// `RN-2026-00012`.
    var folio: String?
    /// `PENDIENTE_FIRMA` · `FIRMADO` · `ANULADO`.
    var estado: String?
    var userId: Int?
    var nombre: String?
    var puesto: String?
    /// Primer día del periodo, `AAAA-MM-DD`; en un pago semanal, el lunes.
    var semana: String?
    /// Último día del periodo.
    var fin: String?
    /// «Semana del 14 al 20 de…» o «Del 1 al 15 de…», ya redactado. Un servidor anterior no lo manda.
    var periodo: String?
    var asistencia: AsistenciaNomina?
    var total: Double?
    var totalLetra: String?
    var moneda: String?
    /// Nombre de la empresa que paga (comercial o razón social). Opcional: un API anterior al 20-12 no lo manda.
    var empresa: String?
    /// El texto de conformidad exacto que lleva el PDF; se enseña tal cual al firmar. Opcional por la misma razón.
    var conformidad: String?
    var renglones: [ReciboRenglon]
    var pagos: [ReciboPago]
    var emitidoAt: String?
    var emitidoPor: String?
    var firmadoAt: String?
    var firmaEmpleadoUrl: String?
    var anuladoAt: String?
    var motivoAnulacion: String?
    var huella: String?
    var correos: [ReciboCorreo]
    var puedeFirmar: Bool
    var puedeAnular: Bool
    var puedeReenviar: Bool

    private enum CodingKeys: String, CodingKey {
        case id, folio, estado, userId, nombre, puesto, semana, fin, periodo, asistencia, total, totalLetra, moneda, empresa, conformidad
        case renglones, pagos
        case emitidoAt, emitidoPor, firmadoAt, firmaEmpleadoUrl, anuladoAt, motivoAnulacion, huella, correos
        case puedeFirmar, puedeAnular, puedeReenviar
    }

    init(
        id: Int, folio: String? = nil, estado: String? = nil, userId: Int? = nil, nombre: String? = nil,
        puesto: String? = nil, semana: String? = nil, fin: String? = nil, periodo: String? = nil,
        asistencia: AsistenciaNomina? = nil, total: Double? = nil,
        totalLetra: String? = nil, moneda: String? = "MXN", empresa: String? = nil, conformidad: String? = nil,
        renglones: [ReciboRenglon] = [], pagos: [ReciboPago] = [],
        emitidoAt: String? = nil, emitidoPor: String? = nil, firmadoAt: String? = nil, firmaEmpleadoUrl: String? = nil,
        anuladoAt: String? = nil, motivoAnulacion: String? = nil, huella: String? = nil, correos: [ReciboCorreo] = [],
        puedeFirmar: Bool = false, puedeAnular: Bool = false, puedeReenviar: Bool = false
    ) {
        self.id = id
        self.folio = folio
        self.estado = estado
        self.userId = userId
        self.nombre = nombre
        self.puesto = puesto
        self.semana = semana
        self.fin = fin
        self.periodo = periodo
        self.asistencia = asistencia
        self.total = total
        self.totalLetra = totalLetra
        self.moneda = moneda
        self.empresa = empresa
        self.conformidad = conformidad
        self.renglones = renglones
        self.pagos = pagos
        self.emitidoAt = emitidoAt
        self.emitidoPor = emitidoPor
        self.firmadoAt = firmadoAt
        self.firmaEmpleadoUrl = firmaEmpleadoUrl
        self.anuladoAt = anuladoAt
        self.motivoAnulacion = motivoAnulacion
        self.huella = huella
        self.correos = correos
        self.puedeFirmar = puedeFirmar
        self.puedeAnular = puedeAnular
        self.puedeReenviar = puedeReenviar
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = ReciboLectura.entero(c, .id) ?? 0
        folio = ReciboLectura.texto(c, .folio)
        estado = ReciboLectura.texto(c, .estado)
        userId = ReciboLectura.entero(c, .userId)
        nombre = ReciboLectura.texto(c, .nombre)
        puesto = ReciboLectura.texto(c, .puesto)
        semana = ReciboLectura.texto(c, .semana)
        fin = ReciboLectura.texto(c, .fin)
        periodo = ReciboLectura.texto(c, .periodo)
        asistencia = try? c.decodeIfPresent(AsistenciaNomina.self, forKey: .asistencia)
        total = ReciboLectura.numero(c, .total)
        totalLetra = ReciboLectura.texto(c, .totalLetra)
        moneda = ReciboLectura.texto(c, .moneda)
        empresa = ReciboLectura.texto(c, .empresa)
        conformidad = ReciboLectura.texto(c, .conformidad)
        renglones = (try? c.decodeIfPresent([ReciboRenglon].self, forKey: .renglones)) ?? []
        pagos = (try? c.decodeIfPresent([ReciboPago].self, forKey: .pagos)) ?? []
        emitidoAt = ReciboLectura.texto(c, .emitidoAt)
        emitidoPor = ReciboLectura.texto(c, .emitidoPor)
        firmadoAt = ReciboLectura.texto(c, .firmadoAt)
        firmaEmpleadoUrl = ReciboLectura.texto(c, .firmaEmpleadoUrl)
        anuladoAt = ReciboLectura.texto(c, .anuladoAt)
        motivoAnulacion = ReciboLectura.texto(c, .motivoAnulacion)
        huella = ReciboLectura.texto(c, .huella)
        correos = (try? c.decodeIfPresent([ReciboCorreo].self, forKey: .correos)) ?? []
        puedeFirmar = ReciboLectura.bool(c, .puedeFirmar) ?? false
        puedeAnular = ReciboLectura.bool(c, .puedeAnular) ?? false
        puedeReenviar = ReciboLectura.bool(c, .puedeReenviar) ?? false
    }
}

/// `GET me/recibos-nomina`.
struct MisRecibosNomina: Decodable {
    var items: [ReciboNomina]
    var pendientes: Int

    private enum CodingKeys: String, CodingKey { case items, pendientes }

    init(items: [ReciboNomina], pendientes: Int) {
        self.items = items
        self.pendientes = pendientes
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let lista = (try? c.decodeIfPresent([ReciboNomina].self, forKey: .items)) ?? []
        items = lista
        pendientes = ReciboLectura.entero(c, .pendientes) ?? RecibosNominaRules.porFirmar(lista)
    }
}

/// `GET employee-payments/control-semanal/recibos?semana=`.
struct RecibosDeSemana: Decodable {
    var items: [ReciboNomina]
    /// Solo el director general emite, anula y reenvía.
    var puedeEmitir: Bool

    private enum CodingKeys: String, CodingKey { case items, puedeEmitir }

    init(items: [ReciboNomina], puedeEmitir: Bool) {
        self.items = items
        self.puedeEmitir = puedeEmitir
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        items = (try? c.decodeIfPresent([ReciboNomina].self, forKey: .items)) ?? []
        puedeEmitir = ReciboLectura.bool(c, .puedeEmitir) ?? false
    }
}

// MARK: - Estados

/// Estado del recibo, en las palabras de la persona.
enum EstadoRecibo: String {
    case pendienteFirma = "PENDIENTE_FIRMA"
    case firmado = "FIRMADO"
    case anulado = "ANULADO"
    case desconocido = ""

    var etiqueta: String {
        switch self {
        case .pendienteFirma: return "Por firmar"
        case .firmado: return "Firmado"
        case .anulado: return "Anulado"
        case .desconocido: return "Sin estado"
        }
    }

    /// Ámbar pide acción; verde es lo cerrado; gris, lo que ya no vale.
    var tono: NxTone {
        switch self {
        case .pendienteFirma: return .warning
        case .firmado: return .success
        case .anulado, .desconocido: return .neutral
        }
    }

    var systemImage: String {
        switch self {
        case .pendienteFirma: return "pencil.and.scribble"
        case .firmado: return "checkmark.seal.fill"
        case .anulado: return "xmark.circle"
        case .desconocido: return "questionmark.circle"
        }
    }
}

/// Qué pasó con un correo del recibo.
enum EstadoCorreoRecibo: String {
    case enviado = "ENVIADO"
    case entregado = "ENTREGADO"
    case abierto = "ABIERTO"
    case rebotado = "REBOTADO"
    case error = "ERROR"
    case noEnviado = "NO_ENVIADO"
    case desconocido = ""

    var etiqueta: String {
        switch self {
        case .enviado: return "Enviado"
        case .entregado: return "Entregado"
        case .abierto: return "Abierto"
        case .rebotado: return "Rebotado"
        case .error: return "Error"
        case .noEnviado: return "No enviado"
        case .desconocido: return "Sin dato"
        }
    }

    var tono: NxTone {
        switch self {
        case .enviado: return .info
        case .entregado, .abierto: return .success
        case .rebotado, .error: return .danger
        case .noEnviado, .desconocido: return .neutral
        }
    }
}

// MARK: - Reglas

enum RecibosNominaRules {

    // MARK: Estado

    static func estado(_ valor: String?) -> EstadoRecibo {
        EstadoRecibo(rawValue: (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()) ?? .desconocido
    }

    static func estado(_ recibo: ReciboNomina) -> EstadoRecibo { estado(recibo.estado) }

    static func estadoCorreo(_ valor: String?) -> EstadoCorreoRecibo {
        EstadoCorreoRecibo(rawValue: (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()) ?? .desconocido
    }

    /// «Modo prueba»: el correo no salió a la persona, se mandó a un buzón de pruebas.
    static func esModoPrueba(_ correo: ReciboCorreo) -> Bool {
        (correo.modo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "prueba"
    }

    /// «Entregado · modo prueba».
    static func etiquetaCorreo(_ correo: ReciboCorreo) -> String {
        var texto = estadoCorreo(correo.estado).etiqueta
        if esModoPrueba(correo) { texto += " · modo prueba" }
        return texto
    }

    static func tipoCorreo(_ valor: String?) -> String {
        switch (valor ?? "").uppercased() {
        case "EMITIDO": return "Recibo para firma"
        case "FIRMADO": return "Recibo firmado"
        default: return "Correo del recibo"
        }
    }

    static func porFirmar(_ lista: [ReciboNomina]) -> Int {
        lista.filter { estado($0) == .pendienteFirma }.count
    }

    /// Lo que pide acción primero, luego lo más reciente.
    static func ordenar(_ lista: [ReciboNomina]) -> [ReciboNomina] {
        lista.sorted { a, b in
            let ea = estado(a) == .pendienteFirma
            let eb = estado(b) == .pendienteFirma
            if ea != eb { return ea }
            let fa = a.emitidoAt ?? ""
            let fb = b.emitidoAt ?? ""
            if fa != fb { return fa > fb }
            return a.id > b.id
        }
    }

    // MARK: Dinero y periodo

    /// `$1,234.50`, o «—» cuando no hay cifra (nunca un cero que nadie pagó).
    static func dinero(_ valor: Double?) -> String {
        guard let valor, valor.isFinite else { return "—" }
        return NxFormat.mxn(valor)
    }

    private static let meses = [
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    ]

    private static func partes(_ dia: String?) -> (a: Int, m: Int, d: Int)? {
        let trozos = (dia ?? "").prefix(10).split(separator: "-").compactMap { Int($0) }
        guard trozos.count == 3, (1...12).contains(trozos[1]), (1...31).contains(trozos[2]) else { return nil }
        return (trozos[0], trozos[1], trozos[2])
    }

    /// «14 al 20 de diciembre de 2026», «28 de diciembre al 3 de enero de 2027». Igual que `periodoLargo` del API.
    static func periodoLargo(inicio: String?, fin: String?) -> String {
        guard let i = partes(inicio), let f = partes(fin) else {
            return [inicio, fin].compactMap { $0 }.joined(separator: " al ")
        }
        if i == f { return "\(i.d) de \(meses[i.m - 1]) de \(i.a)" }
        if i.a == f.a && i.m == f.m { return "\(i.d) al \(f.d) de \(meses[f.m - 1]) de \(f.a)" }
        if i.a == f.a { return "\(i.d) de \(meses[i.m - 1]) al \(f.d) de \(meses[f.m - 1]) de \(f.a)" }
        return "\(i.d) de \(meses[i.m - 1]) de \(i.a) al \(f.d) de \(meses[f.m - 1]) de \(f.a)"
    }

    /// «14–20 dic 2026» para la fila de una lista.
    static func periodoCorto(inicio: String?, fin: String?) -> String {
        guard let i = partes(inicio), let f = partes(fin) else { return inicio ?? "—" }
        func mes(_ m: Int) -> String { String(meses[m - 1].prefix(3)) }
        if i == f { return "\(i.d) \(mes(i.m)) \(i.a)" }
        if i.a == f.a && i.m == f.m { return "\(i.d)–\(f.d) \(mes(f.m)) \(f.a)" }
        if i.a == f.a { return "\(i.d) \(mes(i.m)) – \(f.d) \(mes(f.m)) \(f.a)" }
        return "\(i.d) \(mes(i.m)) \(i.a) – \(f.d) \(mes(f.m)) \(f.a)"
    }

    static func periodo(_ recibo: ReciboNomina) -> String {
        periodoLargo(inicio: recibo.semana, fin: recibo.fin)
    }

    /// De qué días es: «Semana del 14 al 20 de diciembre de 2026» o «Del 1 al 15 de diciembre de 2026».
    static func tituloPeriodo(_ recibo: ReciboNomina) -> String {
        let delServidor = (recibo.periodo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return delServidor.isEmpty ? "Semana del \(periodo(recibo))" : delServidor
    }

    // MARK: Firma

    /// Si el recibo no trae `empresa` (API anterior al 20-12), el API usaba el nombre comercial y, sin él, «NEXARA».
    static let empresaPorOmision = "NEXARA"

    /// Mismo texto que el API (`textoConformidad`): lo que la persona declara al firmar.
    static func textoConformidad(nombre: String, total: String, totalLetra: String, periodo: String, empresa: String = empresaPorOmision) -> String {
        var letra = totalLetra.trimmingCharacters(in: .whitespacesAndNewlines)
        if letra.hasPrefix("("), letra.hasSuffix(")"), letra.count >= 2 {
            letra = String(letra.dropFirst().dropLast())
        }
        return "Yo, \(nombre), recibí de \(empresa) la cantidad de \(total) (\(letra)) por concepto de mi pago "
            + "de nómina del periodo \(periodo), con el detalle de este recibo. Estoy de acuerdo con el importe y lo firmo de conformidad."
    }

    /// Lo que se enseña al firmar. Manda el texto que trae el API (`conformidad`, el mismo del PDF); solo si el API es
    /// anterior y no lo manda se arma aquí con la misma fórmula y la empresa del recibo (o «NEXARA»).
    static func textoConformidad(_ recibo: ReciboNomina) -> String {
        let delServidor = (recibo.conformidad ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !delServidor.isEmpty { return delServidor }
        let empresa = (recibo.empresa ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return textoConformidad(
            nombre: (recibo.nombre ?? "").isEmpty ? "la persona del recibo" : (recibo.nombre ?? ""),
            total: dinero(recibo.total),
            totalLetra: recibo.totalLetra ?? "",
            periodo: periodo(recibo),
            empresa: empresa.isEmpty ? empresaPorOmision : empresa
        )
    }

    /// Reglas de la firma, las mismas que `validarFirma` del API: la persona acepta, la firma es un PNG de verdad
    /// (por sus bytes), pesa 1 MB o menos y no está vacía (un lienzo en blanco a 600×200 pesa menos de 600 bytes).
    static let firmaMaxBytes = 1024 * 1024
    static let firmaMinBytes = 600
    /// Tamaño del PNG que se manda: 600×200 puntos como mínimo.
    static let firmaAncho = 600
    static let firmaAlto = 200

    private static let cabeceraPng: [UInt8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]

    static func esPng(_ datos: Data?) -> Bool {
        guard let datos, datos.count >= cabeceraPng.count else { return false }
        return Array(datos.prefix(cabeceraPng.count)) == cabeceraPng
    }

    /// `nil` si se puede firmar; si no, el motivo en palabras de la persona.
    static func validarFirma(png: Data?, acepto: Bool) -> String? {
        if !acepto { return "Para firmar hay que aceptar que recibiste el pago" }
        guard let png, !png.isEmpty else { return "Falta tu firma" }
        if png.count > firmaMaxBytes { return "La firma pesa más de 1 MB" }
        if !esPng(png) { return "La firma debe llegar como imagen PNG" }
        if png.count < firmaMinBytes { return "La firma está vacía; traza tu firma" }
        return nil
    }

    // MARK: Dirección

    /// Recibo vigente de una persona en la semana: el que no está anulado (si hay varios, el más reciente).
    static func vigente(de userId: Int, en lista: [ReciboNomina]) -> ReciboNomina? {
        lista
            .filter { $0.userId == userId && estado($0) != .anulado }
            .sorted { ($0.emitidoAt ?? "") > ($1.emitidoAt ?? "") }
            .first
    }

    /// «Emitir recibo» solo aparece si quien mira puede emitir (director general), la persona ya cobró toda la semana y
    /// no tiene un recibo vigente (uno anulado deja emitir otro).
    static func puedeEmitir(puedeEmitirRol: Bool, estadoPago: String?, reciboVigente: ReciboNomina?) -> Bool {
        puedeEmitirRol && semanaPagada(estadoPago) && reciboVigente == nil
    }

    /// `PagoFila.estado` = `pagado`.
    static func semanaPagada(_ estadoPago: String?) -> Bool {
        (estadoPago ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "pagado"
    }

    /// Anular exige un motivo de al menos 5 letras (lo mismo que el API).
    static let motivoMinimo = 5

    static func motivoValido(_ texto: String) -> Bool {
        texto.trimmingCharacters(in: .whitespacesAndNewlines).count >= motivoMinimo
    }

    // MARK: Rutas y folios

    static func rutaWeb(_ id: Int) -> String { "/erp/recibos-nomina/\(id)" }

    /// `RN-2026-00012`.
    static func esFolio(_ texto: String) -> Bool {
        texto.range(of: #"^RN-\d{4}-\d{1,6}$"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// Notificaciones: el API manda `entityType: 'NominaRecibo'`, `category: 'nomina'` y `relatedUrl: /erp/recibos-nomina/{id}`.
    static func esTipoDeRecibo(_ entityType: String?) -> Bool {
        switch (entityType ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "nominarecibo", "nomina_recibo", "payroll_receipt", "recibo_nomina", "recibonomina": return true
        default: return false
        }
    }
}
