import Foundation

// MARK: - «Nueva cotización» desde el teléfono (espejo de `CotizacionesApi.kt` de Android)
//
// | Qué                         | Endpoint                                   |
// |-----------------------------|--------------------------------------------|
// | Con qué abre                | `GET cotizaciones/valores-por-omision`     |
// | Padrón de clientes          | `GET ventas/clientes?sector=COMERCIAL`     |
// | Lo que la empresa ya cotizó | `GET cotizaciones/partidas-frecuentes`     |
// | Totales sin guardar         | `POST cotizaciones/vista-previa`           |
// | A quién pedir revisión      | `GET cotizaciones/revisores`               |
// | Guardar el borrador         | `POST cotizaciones`                        |
// | Pedir la revisión           | `POST cotizaciones/:id/pedir-revision`     |
//
// Ninguna de estas va a la cola sin conexión (`ApiClient.isOnlineOnly`): el folio sale del servidor y los totales solo
// sirven mientras se arma la cotización. Igual que en el resto de Cotizaciones, todo campo es opcional y todo importe
// viaja como texto: la app no suma ni multiplica, pinta lo que el servidor calculó.

/// Lectura tolerante: texto o número como texto.
fileprivate enum NuevaLectura {
    static func texto<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> String? {
        if let v = try? c.decodeIfPresent(String.self, forKey: key) { return v }
        if let v = try? c.decodeIfPresent(Int64.self, forKey: key) { return String(v) }
        if let v = try? c.decodeIfPresent(Double.self, forKey: key), v.isFinite { return String(v) }
        return nil
    }

    static func entero<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Int? {
        if let v = try? c.decodeIfPresent(Int.self, forKey: key) { return v }
        if let v = try? c.decodeIfPresent(Double.self, forKey: key), v.isFinite, abs(v) < 9e15 { return Int(v) }
        if let v = try? c.decodeIfPresent(String.self, forKey: key) { return Int(v.trimmingCharacters(in: .whitespaces)) }
        return nil
    }

    static func doble<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Double? {
        if let v = try? c.decodeIfPresent(Double.self, forKey: key), v.isFinite { return v }
        if let v = try? c.decodeIfPresent(String.self, forKey: key) { return Double(v.trimmingCharacters(in: .whitespaces)) }
        return nil
    }
}

fileprivate struct NuevaErrorLegible: LocalizedError {
    let mensaje: String
    var errorDescription: String? { mensaje }
}

/// `GET cotizaciones/valores-por-omision` (API v2): con qué abre una cotización nueva.
struct CotizacionValoresDto: Decodable, Equatable {
    var marginPercent: Double?
    var marginMode: String?
    var depositPercent: Int?
    var validityDays: Int?
    var taxPercent: Int?
    var conIva: Bool?
    var currency: String?

    private enum CodingKeys: String, CodingKey {
        case marginPercent, marginMode, depositPercent, validityDays, taxPercent, conIva, currency
    }

    init(marginPercent: Double? = nil, marginMode: String? = nil, depositPercent: Int? = nil, validityDays: Int? = nil,
         taxPercent: Int? = nil, conIva: Bool? = nil, currency: String? = nil) {
        self.marginPercent = marginPercent
        self.marginMode = marginMode
        self.depositPercent = depositPercent
        self.validityDays = validityDays
        self.taxPercent = taxPercent
        self.conIva = conIva
        self.currency = currency
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        marginPercent = NuevaLectura.doble(c, .marginPercent)
        marginMode = NuevaLectura.texto(c, .marginMode)
        depositPercent = NuevaLectura.entero(c, .depositPercent)
        validityDays = NuevaLectura.entero(c, .validityDays)
        taxPercent = NuevaLectura.entero(c, .taxPercent)
        conIva = try? c.decodeIfPresent(Bool.self, forKey: .conIva)
        currency = NuevaLectura.texto(c, .currency)
    }
}

/// Un cliente del padrón, con lo que la cotización copia (razón social, correo y teléfono de facturación).
struct CotizacionClienteDto: Decodable, Identifiable, Hashable {
    var id: Int
    var name: String?
    var legalName: String?
    var billingEmail: String?
    var billingPhone: String?
    var status: String?

    var activo: Bool { (status ?? "").trimmingCharacters(in: .whitespaces).lowercased() != "inactivo" }

    private enum CodingKeys: String, CodingKey { case id, name, legalName, billingEmail, billingPhone, status }

    init(id: Int, name: String?, legalName: String? = nil, billingEmail: String? = nil, billingPhone: String? = nil, status: String? = nil) {
        self.id = id
        self.name = name
        self.legalName = legalName
        self.billingEmail = billingEmail
        self.billingPhone = billingPhone
        self.status = status
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        guard let id = NuevaLectura.entero(c, .id) else {
            throw DecodingError.dataCorruptedError(forKey: .id, in: c, debugDescription: "Cliente sin id")
        }
        self.id = id
        name = NuevaLectura.texto(c, .name)
        legalName = NuevaLectura.texto(c, .legalName)
        billingEmail = NuevaLectura.texto(c, .billingEmail)
        billingPhone = NuevaLectura.texto(c, .billingPhone)
        status = NuevaLectura.texto(c, .status)
    }
}

/// Una partida que la empresa ya cotizó (`GET cotizaciones/partidas-frecuentes`): nombre, marca, modelo, unidad y el
/// precio de la última vez.
/// «Cotizar con IA» (`POST cotizaciones/interpretar`, la misma de la web): lo que entendió de la frase. No guarda nada.
struct PropuestaCotizarDto: Decodable {
    var via: String?
    var cliente: ClientePropuestoDto?
    var proyecto: String?
    var partidas: [PartidaPropuestaDto] = []
    var avisos: [String] = []
    /// «Suele ir con esto»: se ofrece, no entra solo.
    var complementos: [PartidaPropuestaDto] = []
    /// Una cotización que ya se hizo casi igual.
    var parecida: CotizacionParecidaDto?
    /// Margen o IVA dichos en la frase («con 30 de margen», «sin IVA»); `nil` si no se dijo.
    var margen: Double?
    var conIva: Bool?

    private enum CodingKeys: String, CodingKey { case via, cliente, proyecto, partidas, avisos, complementos, parecida, margen, conIva }
    init(via: String? = nil, cliente: ClientePropuestoDto? = nil, proyecto: String? = nil, partidas: [PartidaPropuestaDto] = [], avisos: [String] = [],
         complementos: [PartidaPropuestaDto] = [], parecida: CotizacionParecidaDto? = nil, margen: Double? = nil, conIva: Bool? = nil) {
        self.via = via; self.cliente = cliente; self.proyecto = proyecto; self.partidas = partidas; self.avisos = avisos
        self.complementos = complementos; self.parecida = parecida; self.margen = margen; self.conIva = conIva
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        via = try? c.decode(String.self, forKey: .via)
        cliente = try? c.decode(ClientePropuestoDto.self, forKey: .cliente)
        proyecto = try? c.decode(String.self, forKey: .proyecto)
        partidas = (try? c.decode([PartidaPropuestaDto].self, forKey: .partidas)) ?? []
        avisos = (try? c.decode([String].self, forKey: .avisos)) ?? []
        complementos = (try? c.decode([PartidaPropuestaDto].self, forKey: .complementos)) ?? []
        parecida = try? c.decode(CotizacionParecidaDto.self, forKey: .parecida)
        margen = try? c.decode(Double.self, forKey: .margen)
        conIva = try? c.decode(Bool.self, forKey: .conIva)
    }
}

/// «Ya cotizaste casi lo mismo» (`parecida` de `cotizaciones/interpretar`).
struct CotizacionParecidaDto: Decodable, Equatable {
    var id: Int?
    var folio: String?
    var cliente: String?
    var proyecto: String?
    var enComun: Int?
    var deLineas: Int?
}

struct ClientePropuestoDto: Decodable {
    var salesClientId: Int?
    var nombre: String?
    /// alta = es este · media = parece (se pregunta) · nuevo = no está · falta = no lo dijeron.
    var seguridad: String?
    var parecidos: [ClienteParecidoDto]?
}

struct ClienteParecidoDto: Decodable {
    var id: Int
    var nombre: String?
}

struct PartidaPropuestaDto: Decodable {
    /// Lo que se pidió, para compararlo con lo que se eligió.
    var pedido: String?
    var cantidad: Double?
    var unidad: String?
    /// alta · media · ninguna: con menos de alta, quien cotiza la revisa.
    var seguridad: String?
    var name: String?
    var description: String?
    var brand: String?
    var model: String?
    var unitCost: Double?
    var unitPrice: Double?
}

extension PartidaPropuestaDto: Hashable {
    static func == (a: PartidaPropuestaDto, b: PartidaPropuestaDto) -> Bool {
        a.pedido == b.pedido && a.name == b.name && a.brand == b.brand && a.model == b.model && a.unitPrice == b.unitPrice
    }
    func hash(into h: inout Hasher) { h.combine(pedido); h.combine(name); h.combine(brand); h.combine(model) }
}

struct PartidaFrecuenteDto: Decodable, Hashable {
    var name: String?
    var description: String?
    var brand: String?
    var model: String?
    var unit: String?
    var unitCost: String?
    var unitPrice: String?
    var veces: Int?

    private enum CodingKeys: String, CodingKey { case name, description, brand, model, unit, unitCost, unitPrice, veces }

    init(name: String?, description: String? = nil, brand: String? = nil, model: String? = nil, unit: String? = nil,
         unitCost: String? = nil, unitPrice: String? = nil, veces: Int? = nil) {
        self.name = name
        self.description = description
        self.brand = brand
        self.model = model
        self.unit = unit
        self.unitCost = unitCost
        self.unitPrice = unitPrice
        self.veces = veces
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        name = NuevaLectura.texto(c, .name)
        description = NuevaLectura.texto(c, .description)
        brand = NuevaLectura.texto(c, .brand)
        model = NuevaLectura.texto(c, .model)
        unit = NuevaLectura.texto(c, .unit)
        unitCost = NuevaLectura.texto(c, .unitCost)
        unitPrice = NuevaLectura.texto(c, .unitPrice)
        veces = NuevaLectura.entero(c, .veces)
    }
}

/// A quién se le puede pedir revisión (`GET cotizaciones/revisores`).
struct RevisorDto: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var puesto: String?

    private enum CodingKeys: String, CodingKey { case id, nombre, puesto }

    init(id: Int, nombre: String?, puesto: String? = nil) {
        self.id = id
        self.nombre = nombre
        self.puesto = puesto
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        guard let id = NuevaLectura.entero(c, .id) else {
            throw DecodingError.dataCorruptedError(forKey: .id, in: c, debugDescription: "Revisor sin id")
        }
        self.id = id
        nombre = NuevaLectura.texto(c, .nombre)
        puesto = NuevaLectura.texto(c, .puesto)
    }
}

/// Una partida de `CotizacionItemDto`: `qty`, `discount` y `tax` son enteros; `unitPrice` y `unitCost`, números.
struct CotizacionPartidaCuerpo: Encodable, Equatable {
    var name: String
    var description: String?
    var brand: String?
    var model: String?
    var unit: String?
    var qty: Int
    var unitPrice: Double
    var unitCost: Double?
    var discount: Int
    var tax: Int
    /// Solo al editar: la partida que ya estaba (el servidor conserva lo que no venga).
    var id: Int? = nil
    var laborHours: Double? = nil
    var laborRate: Double? = nil
    var ieps: Int? = nil
    var retention: Int? = nil
    /// Solo de una plantilla: en qué grupo va y su foto.
    var grupo: String? = nil
    var imagenUrl: String? = nil
}

/// Cuerpo de `PUT cotizaciones/:id`: lo nulo no viaja y el servidor lo deja como estaba.
struct EditarCotizacionCuerpo: Encodable, Equatable {
    /// El `updatedAt` con que se abrió: si alguien guardó en medio, el servidor avisa en vez de pisar su cambio.
    var versionEsperada: String? = nil
    /// 0 = quitar la liga con el padrón (solo el nombre escrito).
    var salesClientId: Int? = nil
    var clientName: String? = nil
    var clientCompany: String? = nil
    var clientEmail: String? = nil
    var clientPhone: String? = nil
    var clienteSinAlta: Bool? = nil
    var projectName: String? = nil
    var validUntil: String? = nil
    var depositPercent: Int? = nil
    var marginPercent: Double? = nil
    var conIva: Bool? = nil
    var currency: String? = nil
    var marginMode: String? = nil
    var items: [CotizacionPartidaCuerpo]? = nil
    var objetivo: String? = nil
    var alcanceBloques: [AsistenteJson]? = nil
    var opciones: AsistenteJson? = nil
    /// Los términos reescritos, con su título (`TerminosCotizacionRules.escribir`).
    var note: String? = nil
}

/// `POST cotizaciones/:id/send`.
struct EnviarCotizacionCuerpo: Encodable, Equatable {
    var email: String
    var cc: [String]? = nil
    var message: String? = nil
}

/// Cuerpo de `POST cotizaciones`; lo nulo no viaja.
struct CrearCotizacionCuerpo: Encodable, Equatable {
    var segmento: String
    var salesClientId: Int?
    var clientName: String?
    var clientCompany: String?
    var clientEmail: String?
    var clientPhone: String?
    /// `true` = el nombre no es un cliente del padrón: la API lo guarda como texto y no lo da de alta.
    var clienteSinAlta: Bool?
    var trabajo: String?
    var projectName: String?
    var issueDate: String?
    var validUntil: String?
    var depositPercent: Int?
    var marginPercent: Double?
    var conIva: Bool?
    var currency: String?
    /// `ANTES_IVA` · `DESPUES_IVA`; sin él, la API usa `ANTES_IVA` en una cotización nueva.
    var marginMode: String?
    var items: [CotizacionPartidaCuerpo]
    /// La actividad (iniciada) de la que sale; la API no deja cotizar desde una sin iniciar (Adam, 18-12-2026).
    var activityId: Int? = nil
    /// Los textos de la propuesta (`TextosCotizacionRules`) y lo que trae una plantilla.
    var objetivo: String? = nil
    var alcanceBloques: [AsistenteJson]? = nil
    var scope: String? = nil
    var note: String? = nil
    var opciones: AsistenteJson? = nil
    /// La sección desde la que se empezó; sin ella, el servidor pone la de quien cotiza.
    var area: String? = nil
}

/// Una de mis actividades de cotización (`GET cotizaciones/para-cotizar`).
struct ActividadParaCotizarDto: Decodable, Identifiable, Hashable {
    var id: Int
    var anNumber: String?
    var titulo: String?
    var estatus: String?
    var iniciada: Bool

    private enum CodingKeys: String, CodingKey { case id, anNumber, titulo, estatus, iniciada }
    init(id: Int, anNumber: String? = nil, titulo: String? = nil, estatus: String? = nil, iniciada: Bool = false) {
        self.id = id; self.anNumber = anNumber; self.titulo = titulo; self.estatus = estatus; self.iniciada = iniciada
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = NuevaLectura.entero(c, .id) ?? 0
        anNumber = NuevaLectura.texto(c, .anNumber)
        titulo = NuevaLectura.texto(c, .titulo)
        estatus = NuevaLectura.texto(c, .estatus)
        iniciada = (try? c.decode(Bool.self, forKey: .iniciada)) ?? false
    }
}

/// De cada partida, en la vista previa solo cuentan estos campos (los mismos que viajan al guardar).
struct VistaPreviaPartidaCuerpo: Encodable, Equatable {
    var qty: Int
    var unitPrice: Double
    var unitCost: Double?
    var discount: Int
    var tax: Int
    var laborHours: Double? = nil
    var laborRate: Double? = nil
    var ieps: Int? = nil
    var retention: Int? = nil
}

/// Cuerpo de `POST cotizaciones/vista-previa`.
struct VistaPreviaCuerpo: Encodable, Equatable {
    var items: [VistaPreviaPartidaCuerpo]
    var marginPercent: Double?
    var depositPercent: Int?
    var conIva: Bool?
    var marginMode: String?
}

/// Respuesta de `POST cotizaciones/vista-previa`: todo importe como texto. Con `marginMode = ANTES_IVA` el subtotal y los
/// impuestos ya traen el margen y `marginAmount` es informativo; con `DESPUES_IVA` (o sin el campo) el margen se suma al final.
struct VistaPreviaDto: Decodable, Equatable {
    var conIva: Bool?
    var subtotal: String?
    var discountTotal: String?
    var taxTotal: String?
    var iepsTotal: String?
    var retentionTotal: String?
    var marginPercent: String?
    var marginAmount: String?
    var total: String?
    var depositPercent: Int?
    var depositAmount: String?
    var marginMode: String?
    var marginSubtotalAmount: String?

    private enum CodingKeys: String, CodingKey {
        case conIva, subtotal, discountTotal, taxTotal, iepsTotal, retentionTotal, marginPercent, marginAmount
        case total, depositPercent, depositAmount, marginMode, marginSubtotalAmount
    }

    init(conIva: Bool? = nil, subtotal: String? = nil, discountTotal: String? = nil, taxTotal: String? = nil,
         iepsTotal: String? = nil, retentionTotal: String? = nil, marginPercent: String? = nil, marginAmount: String? = nil,
         total: String? = nil, depositPercent: Int? = nil, depositAmount: String? = nil, marginMode: String? = nil,
         marginSubtotalAmount: String? = nil) {
        self.conIva = conIva
        self.subtotal = subtotal
        self.discountTotal = discountTotal
        self.taxTotal = taxTotal
        self.iepsTotal = iepsTotal
        self.retentionTotal = retentionTotal
        self.marginPercent = marginPercent
        self.marginAmount = marginAmount
        self.total = total
        self.depositPercent = depositPercent
        self.depositAmount = depositAmount
        self.marginMode = marginMode
        self.marginSubtotalAmount = marginSubtotalAmount
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        conIva = try? c.decodeIfPresent(Bool.self, forKey: .conIva)
        subtotal = NuevaLectura.texto(c, .subtotal)
        discountTotal = NuevaLectura.texto(c, .discountTotal)
        taxTotal = NuevaLectura.texto(c, .taxTotal)
        iepsTotal = NuevaLectura.texto(c, .iepsTotal)
        retentionTotal = NuevaLectura.texto(c, .retentionTotal)
        marginPercent = NuevaLectura.texto(c, .marginPercent)
        marginAmount = NuevaLectura.texto(c, .marginAmount)
        total = NuevaLectura.texto(c, .total)
        depositPercent = NuevaLectura.entero(c, .depositPercent)
        depositAmount = NuevaLectura.texto(c, .depositAmount)
        marginMode = NuevaLectura.texto(c, .marginMode)
        marginSubtotalAmount = NuevaLectura.texto(c, .marginSubtotalAmount)
    }
}

/// Lo que contesta `POST cotizaciones`: el id y el folio.
struct CotizacionCreadaDto: Decodable, Equatable {
    var id: Int?
    var quoteNumber: String?

    private enum CodingKeys: String, CodingKey { case id, quoteNumber }

    init(id: Int?, quoteNumber: String?) {
        self.id = id
        self.quoteNumber = quoteNumber
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = NuevaLectura.entero(c, .id)
        quoteNumber = NuevaLectura.texto(c, .quoteNumber)
    }
}

extension CotizacionesRepository {
    /// Mis actividades de cotización sin cotización, las iniciadas primero; una fila rara no vacía la lista.
    func paraCotizar() async throws -> [ActividadParaCotizarDto] {
        let data = try await ApiClient.shared.get("cotizaciones/para-cotizar")
        return ApiClient.decodeMapList(data).compactMap { fila in
            guard let bytes = try? JSONSerialization.data(withJSONObject: fila) else { return nil }
            return try? JSONDecoder().decode(ActividadParaCotizarDto.self, from: bytes)
        }.filter { $0.id > 0 }
    }

    func valoresPorOmision() async throws -> CotizacionValoresDto {
        let data = try await ApiClient.shared.get("cotizaciones/valores-por-omision")
        return try JSONDecoder().decode(CotizacionValoresDto.self, from: data)
    }

    /// El padrón comercial (`sector=COMERCIAL`), fila por fila: un registro raro no vacía la lista.
    func clientesParaCotizar() async throws -> [CotizacionClienteDto] {
        let data = try await ApiClient.shared.get("ventas/clientes", query: ["sector": NuevaCotizacionRules.segmento])
        return ApiClient.decodeMapList(data).compactMap { fila in
            guard let bytes = try? JSONSerialization.data(withJSONObject: fila) else { return nil }
            return try? JSONDecoder().decode(CotizacionClienteDto.self, from: bytes)
        }
    }

    func partidasFrecuentes(_ q: String, moneda: String) async throws -> [PartidaFrecuenteDto] {
        let data = try await ApiClient.shared.get(
            "cotizaciones/partidas-frecuentes",
            query: ["q": q, "moneda": moneda]
        )
        if let filas = try? JSONDecoder().decode([PartidaFrecuenteDto].self, from: data) { return filas }
        throw NuevaErrorLegible(mensaje: "No se pudo leer el catálogo que mandó el servidor.")
    }

    func revisores() async throws -> [RevisorDto] {
        let data = try await ApiClient.shared.get("cotizaciones/revisores")
        if let filas = try? JSONDecoder().decode([RevisorDto].self, from: data) { return filas }
        throw NuevaErrorLegible(mensaje: "No se pudo leer a quién pedir revisión.")
    }

    /// «Cotizar con IA»: de la frase a una propuesta (primero el código; a Claude solo si hace falta, menos de un centavo).
    func interpretar(_ texto: String, moneda: String) async throws -> PropuestaCotizarDto {
        struct Cuerpo: Encodable { let texto: String; let moneda: String }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/interpretar", body: Cuerpo(texto: texto, moneda: moneda))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return try JSONDecoder().decode(PropuestaCotizarDto.self, from: data)
    }

    func vistaPrevia(_ cuerpo: VistaPreviaCuerpo) async throws -> VistaPreviaDto {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/vista-previa", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return try JSONDecoder().decode(VistaPreviaDto.self, from: data)
    }

    func crear(_ cuerpo: CrearCotizacionCuerpo) async throws -> CotizacionCreadaDto {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return (try? JSONDecoder().decode(CotizacionCreadaDto.self, from: data)) ?? CotizacionCreadaDto(id: nil, quoteNumber: nil)
    }

    func pedirRevision(id: Int, userId: Int) async throws {
        struct Cuerpo: Encodable { let userId: Int }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/pedir-revision", body: Cuerpo(userId: userId))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
