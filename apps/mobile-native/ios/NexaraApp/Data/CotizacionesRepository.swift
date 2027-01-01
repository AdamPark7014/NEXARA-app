import Foundation

/// Cotizaciones de Core en el teléfono — espejo de `apps/api/src/cotizaciones`
/// y de `CotizacionesApi.kt` / `CotizacionesRepository.kt` de Android:
///
/// | Pantalla            | Endpoint                          |
/// |---------------------|-----------------------------------|
/// | Lista               | `GET cotizaciones/todas`          |
/// | Detalle             | `GET cotizaciones/core/:id`       |
/// | PDF de la propuesta | `GET cotizaciones/:id/pdf`        |
/// | PDF interno         | `GET cotizaciones/:id/pdf/internal` |
/// | «Ya la envié»       | `POST cotizaciones/:id/marcar-enviada` |
/// | «La ganamos»        | `POST cotizaciones/:id/ganar`     |
/// | «La perdimos»       | `POST cotizaciones/:id/rechazar`  |
/// | Aprobar (Aprobaciones) | `POST cotizaciones/:id/aprobar` |
///
/// «La ganamos», «La perdimos» y «Aprobar» solo valen con señal: son decisiones que el servidor tiene que aceptar
/// (`ApiClient.isOnlineOnly` debe listar `/ganar`, `/rechazar` y `/aprobar`; las dos funciones del repositorio piden
/// señal antes de salir y no dejan nada en la cola).
///
/// Se usan **las rutas de Core** (`/core`) porque el servidor ya las devuelve
/// presentadas: estado y segmento en español, partidas agrupadas en Equipos /
/// Materiales / Mano de obra y la cadena de quienes intervinieron. Traducir eso
/// en el teléfono sería tener dos verdades.
///
/// Todas piden `cotizaciones.access` (el PDF admite además `sales.view` y
/// `panel.ventas`), así que un 403 es una respuesta legítima: se enseña el
/// mensaje del servidor, que es quien decide.
///
/// Reglas de los modelos, iguales que en Android: **todo es opcional**, para que
/// un campo que el servidor deje de mandar no tumbe la pantalla, y **todo importe
/// se guarda como texto**: los `Decimal` de Prisma viajan unas veces como número
/// (`listaCore` hace `Number(...)`) y otras como texto. Quien necesita la cifra
/// llama a `CotizacionesRules.centavos`, que nunca inventa un cero.

// MARK: - Lectura tolerante

/// Lee un campo sin tumbar el registro entero cuando viene con otro tipo.
fileprivate enum CotizacionLectura {
    /// Texto o número como texto (`14500.5` → `"14500.5"`).
    static func texto<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> String? {
        if let valor = try? c.decodeIfPresent(String.self, forKey: key) { return valor }
        if let valor = try? c.decodeIfPresent(Int64.self, forKey: key) { return String(valor) }
        if let valor = try? c.decodeIfPresent(Double.self, forKey: key), valor.isFinite { return String(valor) }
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

    static func booleano<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Bool? {
        if let valor = try? c.decodeIfPresent(Bool.self, forKey: key) { return valor }
        return nil
    }

    static func objeto<T: Decodable, K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K, _ tipo: T.Type) -> T? {
        if let valor = try? c.decodeIfPresent(tipo, forKey: key) { return valor }
        return nil
    }

    static func lista<T: Decodable, K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K, _ tipo: T.Type) -> [T]? {
        if let valor = try? c.decodeIfPresent([T].self, forKey: key) { return valor }
        return nil
    }

    /// Lista de textos; si trae algo que no es texto se queda con lo legible.
    static func textos<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> [String]? {
        if let valor = try? c.decodeIfPresent([String].self, forKey: key) { return valor }
        if let valor = try? c.decodeIfPresent([JSONValue].self, forKey: key) {
            return valor.compactMap { $0.stringValue }
        }
        return nil
    }
}

/// Error con una frase que se puede enseñar tal cual.
fileprivate struct CotizacionesErrorLegible: LocalizedError {
    let mensaje: String
    var errorDescription: String? { mensaje }
}

// MARK: - Piezas compartidas por la lista y el detalle

/// Quien elaboró la cotización, con la clave de RH congelada en el folio.
struct CotizacionPersona: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    /// Nomenclatura con la que se emitió el folio.
    var clave: String?
    var siglas: String?
    var puesto: String?

    private enum CodingKeys: String, CodingKey { case id, nombre, clave, siglas, puesto }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        nombre = CotizacionLectura.texto(c, .nombre)
        clave = CotizacionLectura.texto(c, .clave)
        siglas = CotizacionLectura.texto(c, .siglas)
        puesto = CotizacionLectura.texto(c, .puesto)
    }
}

/// Quién intervino y con qué papel. `rol` es `ELABORO` · `LEVANTAMIENTO` ·
/// `REVISO` · `APROBO` · `ENVIO`; `rolEtiqueta` ya viene en español.
struct CotizacionParticipante: Decodable, Hashable {
    var userId: Int?
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
    var clave: String?
    var siglas: String?
    var rol: String?
    var rolEtiqueta: String?
    var at: String?

    private enum CodingKeys: String, CodingKey {
        case userId, nombre, puesto, avatarUrl, clave, siglas, rol, rolEtiqueta, at
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        userId = CotizacionLectura.entero(c, .userId)
        nombre = CotizacionLectura.texto(c, .nombre)
        puesto = CotizacionLectura.texto(c, .puesto)
        avatarUrl = CotizacionLectura.texto(c, .avatarUrl)
        clave = CotizacionLectura.texto(c, .clave)
        siglas = CotizacionLectura.texto(c, .siglas)
        rol = CotizacionLectura.texto(c, .rol)
        rolEtiqueta = CotizacionLectura.texto(c, .rolEtiqueta)
        at = CotizacionLectura.texto(c, .at)
    }
}

/// Actividad comercial ligada a la cotización (`AN-####`).
struct CotizacionActividad: Decodable, Hashable {
    var id: Int?
    var anNumber: String?
    var titulo: String?
    var estatus: String?

    private enum CodingKeys: String, CodingKey { case id, anNumber, titulo, estatus }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        anNumber = CotizacionLectura.texto(c, .anNumber)
        titulo = CotizacionLectura.texto(c, .titulo)
        estatus = CotizacionLectura.texto(c, .estatus)
    }
}

// MARK: - Lista

/// A dónde se mandó (`mandadaA`): proyecto, cliente de servicio o cliente final.
struct CotizacionMandadaA: Decodable, Hashable {
    var tipo: String?
    var nombre: String?
}

/// Una fila de `GET cotizaciones/todas` (`listaCore`).
struct CotizacionResumen: Decodable, Hashable {
    var id: Int?
    var folio: String?
    /// El folio sigue la nomenclatura de RH (`NEX-LJ75100126-0007…`); los viejos no.
    var conNomenclatura: Bool?
    var necesitaRefolio: Bool?
    var folioNomenclatura: String?
    var folioConsecutivo: Int?
    var projectName: String?
    var createdAt: String?
    var updatedAt: String?
    var clienteNombre: String?
    var clienteEmpresa: String?
    /// `COMERCIAL` · `OBRA` · `LICITACION` · `SERVICIO`.
    var segmento: String?
    var segmentoEtiqueta: String?
    /// `BORRADOR` · `ENVIADA` · `APROBADA` · `RECHAZADA` · `VENCIDA`.
    var estado: String?
    var estadoEtiqueta: String?
    var total: String?
    var currency: String?
    var issueDate: String?
    var validUntil: String?
    var sentAt: String?
    var revision: Int?
    var elaboro: CotizacionPersona?
    var intervinieron: [CotizacionParticipante]?
    var actividades: [CotizacionActividad]?
    /// `SIN_DESTINO` · `PROYECTO` · `SERVICIO` · `OPERATIVO`: la decide el servidor.
    var seccion: String?
    var mandadaA: CotizacionMandadaA?

    private enum CodingKeys: String, CodingKey {
        case id, folio, conNomenclatura, necesitaRefolio, folioNomenclatura, folioConsecutivo
        case projectName, createdAt, updatedAt, clienteNombre, clienteEmpresa
        case segmento, segmentoEtiqueta, estado, estadoEtiqueta, total, currency
        case issueDate, validUntil, sentAt, revision, elaboro, intervinieron, actividades, seccion, mandadaA
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        folio = CotizacionLectura.texto(c, .folio)
        conNomenclatura = CotizacionLectura.booleano(c, .conNomenclatura)
        necesitaRefolio = CotizacionLectura.booleano(c, .necesitaRefolio)
        folioNomenclatura = CotizacionLectura.texto(c, .folioNomenclatura)
        folioConsecutivo = CotizacionLectura.entero(c, .folioConsecutivo)
        projectName = CotizacionLectura.texto(c, .projectName)
        createdAt = CotizacionLectura.texto(c, .createdAt)
        updatedAt = CotizacionLectura.texto(c, .updatedAt)
        clienteNombre = CotizacionLectura.texto(c, .clienteNombre)
        clienteEmpresa = CotizacionLectura.texto(c, .clienteEmpresa)
        segmento = CotizacionLectura.texto(c, .segmento)
        segmentoEtiqueta = CotizacionLectura.texto(c, .segmentoEtiqueta)
        estado = CotizacionLectura.texto(c, .estado)
        estadoEtiqueta = CotizacionLectura.texto(c, .estadoEtiqueta)
        total = CotizacionLectura.texto(c, .total)
        currency = CotizacionLectura.texto(c, .currency)
        issueDate = CotizacionLectura.texto(c, .issueDate)
        validUntil = CotizacionLectura.texto(c, .validUntil)
        sentAt = CotizacionLectura.texto(c, .sentAt)
        revision = CotizacionLectura.entero(c, .revision)
        elaboro = CotizacionLectura.objeto(c, .elaboro, CotizacionPersona.self)
        intervinieron = CotizacionLectura.lista(c, .intervinieron, CotizacionParticipante.self)
        actividades = CotizacionLectura.lista(c, .actividades, CotizacionActividad.self)
        seccion = CotizacionLectura.texto(c, .seccion)
        mandadaA = CotizacionLectura.objeto(c, .mandadaA, CotizacionMandadaA.self)
    }

    /// Clave estable para la lista: el id; sin id, folio y fecha.
    var claveLista: String {
        if let id { return "id-\(id)" }
        return "sin-id-\(folio ?? "")-\(createdAt ?? "")"
    }
}

// MARK: - Detalle

/// Una partida de la propuesta, ya dentro de su grupo.
struct CotizacionPartida: Decodable, Hashable {
    var id: Int?
    /// `EQUIPOS` · `MATERIALES` · `MANO_DE_OBRA` cuando quien cotiza lo eligió.
    var grupo: String?
    var category: String?
    var name: String?
    var description: String?
    var unit: String?
    var qty: String?
    var unitPrice: String?
    var laborHours: String?
    var laborRate: String?
    var lineTotal: String?
    var paqueteClave: String?
    var paqueteCantidad: String?
    /// Solo en `items` (no en `grupos`): marca y modelo, el número impreso («1», «1.1»), el descuento y el IVA de la
    /// línea. El importe NO sale de `lineTotal`: ese ya trae el IVA de la línea (`calculateLine().total`) y no
    /// cuadra con «cantidad × precio»; ver `CotizacionEtapasRules.importeCentavos`.
    var brand: String?
    var model: String?
    var partida: String?
    var discount: String?
    var tax: String?
    /// Lo que la app no enseña y «Editar» conserva: costo, IEPS y retención.
    var unitCost: String? = nil
    var ieps: String? = nil
    var retention: String? = nil

    private enum CodingKeys: String, CodingKey {
        case id, grupo, category, name, description, unit, qty, unitPrice
        case laborHours, laborRate, lineTotal, paqueteClave, paqueteCantidad
        case brand, model, partida, discount, tax, unitCost, ieps, retention
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        grupo = CotizacionLectura.texto(c, .grupo)
        category = CotizacionLectura.texto(c, .category)
        name = CotizacionLectura.texto(c, .name)
        description = CotizacionLectura.texto(c, .description)
        unit = CotizacionLectura.texto(c, .unit)
        qty = CotizacionLectura.texto(c, .qty)
        unitPrice = CotizacionLectura.texto(c, .unitPrice)
        laborHours = CotizacionLectura.texto(c, .laborHours)
        laborRate = CotizacionLectura.texto(c, .laborRate)
        lineTotal = CotizacionLectura.texto(c, .lineTotal)
        paqueteClave = CotizacionLectura.texto(c, .paqueteClave)
        paqueteCantidad = CotizacionLectura.texto(c, .paqueteCantidad)
        brand = CotizacionLectura.texto(c, .brand)
        unitCost = CotizacionLectura.texto(c, .unitCost)
        ieps = CotizacionLectura.texto(c, .ieps)
        retention = CotizacionLectura.texto(c, .retention)
        model = CotizacionLectura.texto(c, .model)
        partida = CotizacionLectura.texto(c, .partida)
        discount = CotizacionLectura.texto(c, .discount)
        tax = CotizacionLectura.texto(c, .tax)
    }
}

/// Un grupo de la propuesta técnica con su subtotal. El servidor ya los manda en
/// orden Equipos → Materiales → Mano de obra y sin los vacíos (`agruparPartidas`).
struct CotizacionGrupo: Decodable, Hashable {
    var grupo: String?
    var etiqueta: String?
    var subtotal: String?
    var partidas: [CotizacionPartida]?

    private enum CodingKeys: String, CodingKey { case grupo, etiqueta, subtotal, partidas }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        grupo = CotizacionLectura.texto(c, .grupo)
        etiqueta = CotizacionLectura.texto(c, .etiqueta)
        subtotal = CotizacionLectura.texto(c, .subtotal)
        partidas = CotizacionLectura.lista(c, .partidas, CotizacionPartida.self)
    }
}

/// Subtotal de cada grupo, siempre los tres (`totalesPorGrupo`).
struct CotizacionTotalesGrupo: Decodable, Hashable {
    var equipos: String?
    var materiales: String?
    var manoDeObra: String?

    private enum CodingKeys: String, CodingKey {
        case equipos = "EQUIPOS"
        case materiales = "MATERIALES"
        case manoDeObra = "MANO_DE_OBRA"
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        equipos = CotizacionLectura.texto(c, .equipos)
        materiales = CotizacionLectura.texto(c, .materiales)
        manoDeObra = CotizacionLectura.texto(c, .manoDeObra)
    }
}

/// Una condición de los términos, con su título ya en español.
struct CotizacionTerminoParte: Decodable, Hashable {
    var clave: String?
    var titulo: String?
    var texto: String?
    /// Lo reescribió quien cotiza; no es el texto por omisión del segmento.
    var personalizado: Bool?

    private enum CodingKeys: String, CodingKey { case clave, titulo, texto, personalizado }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        clave = CotizacionLectura.texto(c, .clave)
        titulo = CotizacionLectura.texto(c, .titulo)
        texto = CotizacionLectura.texto(c, .texto)
        personalizado = CotizacionLectura.booleano(c, .personalizado)
    }
}

/// `terminos` del detalle: lo que el cliente lee al final de la propuesta.
struct CotizacionTerminos: Decodable, Hashable {
    var modalidad: String?
    var titulo: String?
    var lineas: [String]?
    var partes: [CotizacionTerminoParte]?

    private enum CodingKeys: String, CodingKey { case modalidad, titulo, lineas, partes }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        modalidad = CotizacionLectura.texto(c, .modalidad)
        titulo = CotizacionLectura.texto(c, .titulo)
        lineas = CotizacionLectura.textos(c, .lineas)
        partes = CotizacionLectura.lista(c, .partes, CotizacionTerminoParte.self)
    }
}

/// A quién se le pasó la cotización por dentro (no sale en el PDF).
struct CotizacionAsignacion: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var puesto: String?

    private enum CodingKeys: String, CodingKey { case id, nombre, puesto }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        nombre = CotizacionLectura.texto(c, .nombre)
        puesto = CotizacionLectura.texto(c, .puesto)
    }
}

/// El proyecto que nació de la cotización ganada (`hilo.proyecto`, `hiloDe` del servidor).
/// `status` es el de `OperationalProject`: `PLANNED` · `ACTIVE` · `ON_HOLD` · `COMPLETED`.
struct CotizacionHiloProyecto: Decodable, Hashable {
    var id: Int?
    var title: String?
    var status: String?

    private enum CodingKeys: String, CodingKey { case id, title, status }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        title = CotizacionLectura.texto(c, .title)
        status = CotizacionLectura.texto(c, .status)
    }
}

/// Su factura (`hilo.factura`): `estado` es `SIN_FACTURA` · `BORRADOR` · `FACTURADA`.
struct CotizacionHiloFactura: Decodable, Hashable {
    var estado: String?
    var id: Int?
    var folio: String?

    private enum CodingKeys: String, CodingKey { case estado, id, folio }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        estado = CotizacionLectura.texto(c, .estado)
        id = CotizacionLectura.entero(c, .id)
        folio = CotizacionLectura.texto(c, .folio)
    }
}

/// Su cobro (`hilo.cobro`): `estado` es `PENDIENTE` · `PARCIAL` · `PAGADA`.
struct CotizacionHiloCobro: Decodable, Hashable {
    var estado: String?

    private enum CodingKeys: String, CodingKey { case estado }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        estado = CotizacionLectura.texto(c, .estado)
    }
}

/// En qué va el negocio después de ganarla: proyecto, factura y cobro. Las etapas «Proyecto» y «Facturada» salen
/// de aquí (`etapasDe` de la web).
struct CotizacionHilo: Decodable, Hashable {
    var proyecto: CotizacionHiloProyecto?
    var factura: CotizacionHiloFactura?
    var cobro: CotizacionHiloCobro?

    private enum CodingKeys: String, CodingKey { case proyecto, factura, cobro }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        proyecto = CotizacionLectura.objeto(c, .proyecto, CotizacionHiloProyecto.self)
        factura = CotizacionLectura.objeto(c, .factura, CotizacionHiloFactura.self)
        cobro = CotizacionLectura.objeto(c, .cobro, CotizacionHiloCobro.self)
    }
}

/// Las condiciones comerciales que quien cotiza capturó (`opciones.condiciones`). Vacías = no se capturaron.
struct CotizacionCondiciones: Decodable, Hashable {
    var formaPago: String?
    var tiempoEntrega: String?
    var garantia: String?
    var vigencia: String?

    private enum CodingKeys: String, CodingKey { case formaPago, tiempoEntrega, garantia, vigencia }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        formaPago = CotizacionLectura.texto(c, .formaPago)
        tiempoEntrega = CotizacionLectura.texto(c, .tiempoEntrega)
        garantia = CotizacionLectura.texto(c, .garantia)
        vigencia = CotizacionLectura.texto(c, .vigencia)
    }
}

/// `opciones` del detalle: de toda la personalización de la propuesta, la app solo lee las condiciones.
struct CotizacionOpciones: Decodable, Hashable {
    var condiciones: CotizacionCondiciones?

    private enum CodingKeys: String, CodingKey { case condiciones }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        condiciones = CotizacionLectura.objeto(c, .condiciones, CotizacionCondiciones.self)
    }
}

/// `GET cotizaciones/core/:id` (`detalleCore` → `presentar`).
///
/// Trae mucho más de lo que la app enseña (objetivo, bloques de alcance, planos,
/// personalización): eso se edita en la computadora y aquí ni se declara.
struct CotizacionDetalle: Decodable, Hashable {
    var id: Int?
    var folio: String?
    var folioBase: String?
    var quoteNumber: String?
    var conNomenclatura: Bool?
    var necesitaRefolio: Bool?
    var revision: Int?
    var cadenaParticipantes: String?
    var estado: String?
    var estadoEtiqueta: String?
    /// Enviada o cerrada: en la web editarla crea una versión nueva.
    var bloqueada: Bool?
    var segmento: String?
    var segmentoEtiqueta: String?
    var clientName: String?
    var clientCompany: String?
    var clientEmail: String?
    var clientPhone: String?
    var clientAddress: String?
    var projectName: String?
    var scope: String?
    var issueDate: String?
    var validUntil: String?
    var sentAt: String?
    var sentToEmail: String?
    var currency: String?
    var subtotal: String?
    var taxTotal: String?
    /// false = el cliente no requiere factura: la cotización va sin IVA.
    var conIva: Bool?
    var total: String?
    var depositPercent: String?
    var rejectedReason: String?
    var rejectedByName: String?
    var incluyeInstalacion: Bool?
    var elaboro: CotizacionPersona?
    var asignadoA: CotizacionAsignacion?
    var asignadoPor: CotizacionAsignacion?
    var asignadoNota: String?
    var asignadoEn: String?
    /// Reestructura 8.2: la empresa exige decir para qué es antes de que salga al cliente y esta aún no lo dice.
    var faltaDestino: Bool?
    var grupos: [CotizacionGrupo]?
    var totalesPorGrupo: CotizacionTotalesGrupo?
    var terminos: CotizacionTerminos?
    var participantes: [CotizacionParticipante]?
    var actividades: [CotizacionActividad]?
    /// El cliente dado de alta. Sin él el servidor no la deja salir (`validarParaEnviar`).
    var salesClientId: Int? = nil
    /// Lo que la ficha de la dirección v2 necesita para decidir (la web ya lo pinta; `presentar` lo manda siempre).
    /// Porcentaje de margen sobre el total con IVA (`20` = 20 %); `nil` si no se capturó.
    var marginPercent: String? = nil
    /// La lleva otra persona y quien mira no ve el margen ajeno: llega con los precios del cliente, sin PDF interno y sin editar.
    var margenReservado: Bool? = nil
    /// Suma de los descuentos de las partidas (antes de IVA).
    var discountTotal: String? = nil
    /// Dónde se aplicó el margen general: `ANTES_IVA` (las nuevas: subtotal, IVA y demás ya lo traen) o `DESPUES_IVA`
    /// (las de siempre: se suma al final). Una API vieja no lo manda y se lee como `DESPUES_IVA` (`modoMargen`).
    var marginMode: String? = nil
    /// IEPS y retenciones del total, tal como los guardó el servidor (con `ANTES_IVA` ya traen el margen).
    var iepsTotal: String? = nil
    var retentionTotal: String? = nil
    /// Lo que el margen suma al subtotal antes de impuestos. El detalle de hoy no lo manda (solo la vista previa de
    /// totales): sin él la ficha dice «Incluye margen X %» sin la cifra, y nunca la calcula en el teléfono.
    var marginSubtotalAmount: String? = nil
    /// A quién va dirigida («Atención»).
    var atencion: String? = nil
    /// Tiempo de entrega capturado a la antigua; las condiciones comerciales lo pisan si traen el suyo.
    var deliveryTime: String? = nil
    var aceptadaAt: String? = nil
    var updatedAt: String? = nil
    /// Proyecto, factura y cobro de lo que ya salió de esta cotización.
    var hilo: CotizacionHilo? = nil
    /// En qué sección vive, como en la lista.
    var seccion: String? = nil
    var opciones: CotizacionOpciones? = nil
    /// Las partidas tal como se capturaron (con descuento e IVA por línea); `grupos` trae las mismas ya agrupadas.
    var items: [CotizacionPartida]? = nil
    /// Si necesita la firma de dirección antes de enviarse, y el margen mínimo de la empresa.
    var autorizacion: CotizacionAutorizacion? = nil
    var margen: CotizacionMargenMinimo? = nil
    /// Los textos de la propuesta, que se editan en el teléfono, y la personalización del PDF como llegó.
    var objetivo: String? = nil
    var alcanceBloques: [AsistenteJson]? = nil
    var opcionesCrudas: AsistenteJson? = nil
    /// Los anexos del PDF: los propios y, solo de lectura, los del levantamiento.
    var planos: [PlanoCotizacion]? = nil
    /// Los del segmento sin tocar, para «Restablecer».
    var terminosBase: CotizacionTerminos? = nil

    private enum CodingKeys: String, CodingKey {
        case autorizacion, margen, objetivo, alcanceBloques, planos, terminosBase
        case salesClientId, seccion
        case margenReservado, marginPercent, discountTotal, atencion, deliveryTime, aceptadaAt, updatedAt, hilo, opciones, items
        case marginMode, iepsTotal, retentionTotal, marginSubtotalAmount
        case id, folio, folioBase, quoteNumber, conNomenclatura, necesitaRefolio, revision
        case cadenaParticipantes, estado, estadoEtiqueta, bloqueada, segmento, segmentoEtiqueta
        case clientName, clientCompany, clientEmail, clientPhone, clientAddress, projectName, scope
        case issueDate, validUntil, sentAt, sentToEmail, currency, subtotal, taxTotal, conIva, total
        case depositPercent, rejectedReason, rejectedByName, incluyeInstalacion, elaboro
        case asignadoA, asignadoPor, asignadoNota, asignadoEn, grupos, totalesPorGrupo, faltaDestino
        case terminos, participantes, actividades
    }

    init(from decoder: Decoder) throws {
        guard let c = try? decoder.container(keyedBy: CodingKeys.self) else { return }
        id = CotizacionLectura.entero(c, .id)
        folio = CotizacionLectura.texto(c, .folio)
        folioBase = CotizacionLectura.texto(c, .folioBase)
        quoteNumber = CotizacionLectura.texto(c, .quoteNumber)
        conNomenclatura = CotizacionLectura.booleano(c, .conNomenclatura)
        necesitaRefolio = CotizacionLectura.booleano(c, .necesitaRefolio)
        revision = CotizacionLectura.entero(c, .revision)
        cadenaParticipantes = CotizacionLectura.texto(c, .cadenaParticipantes)
        estado = CotizacionLectura.texto(c, .estado)
        estadoEtiqueta = CotizacionLectura.texto(c, .estadoEtiqueta)
        bloqueada = CotizacionLectura.booleano(c, .bloqueada)
        segmento = CotizacionLectura.texto(c, .segmento)
        segmentoEtiqueta = CotizacionLectura.texto(c, .segmentoEtiqueta)
        clientName = CotizacionLectura.texto(c, .clientName)
        clientCompany = CotizacionLectura.texto(c, .clientCompany)
        clientEmail = CotizacionLectura.texto(c, .clientEmail)
        clientPhone = CotizacionLectura.texto(c, .clientPhone)
        clientAddress = CotizacionLectura.texto(c, .clientAddress)
        projectName = CotizacionLectura.texto(c, .projectName)
        scope = CotizacionLectura.texto(c, .scope)
        issueDate = CotizacionLectura.texto(c, .issueDate)
        validUntil = CotizacionLectura.texto(c, .validUntil)
        sentAt = CotizacionLectura.texto(c, .sentAt)
        sentToEmail = CotizacionLectura.texto(c, .sentToEmail)
        currency = CotizacionLectura.texto(c, .currency)
        subtotal = CotizacionLectura.texto(c, .subtotal)
        taxTotal = CotizacionLectura.texto(c, .taxTotal)
        conIva = CotizacionLectura.booleano(c, .conIva)
        total = CotizacionLectura.texto(c, .total)
        depositPercent = CotizacionLectura.texto(c, .depositPercent)
        rejectedReason = CotizacionLectura.texto(c, .rejectedReason)
        rejectedByName = CotizacionLectura.texto(c, .rejectedByName)
        incluyeInstalacion = CotizacionLectura.booleano(c, .incluyeInstalacion)
        elaboro = CotizacionLectura.objeto(c, .elaboro, CotizacionPersona.self)
        asignadoA = CotizacionLectura.objeto(c, .asignadoA, CotizacionAsignacion.self)
        asignadoPor = CotizacionLectura.objeto(c, .asignadoPor, CotizacionAsignacion.self)
        asignadoNota = CotizacionLectura.texto(c, .asignadoNota)
        asignadoEn = CotizacionLectura.texto(c, .asignadoEn)
        faltaDestino = CotizacionLectura.booleano(c, .faltaDestino)
        grupos = CotizacionLectura.lista(c, .grupos, CotizacionGrupo.self)
        totalesPorGrupo = CotizacionLectura.objeto(c, .totalesPorGrupo, CotizacionTotalesGrupo.self)
        terminos = CotizacionLectura.objeto(c, .terminos, CotizacionTerminos.self)
        participantes = CotizacionLectura.lista(c, .participantes, CotizacionParticipante.self)
        actividades = CotizacionLectura.lista(c, .actividades, CotizacionActividad.self)
        salesClientId = CotizacionLectura.entero(c, .salesClientId)
        marginPercent = CotizacionLectura.texto(c, .marginPercent)
        margenReservado = CotizacionLectura.booleano(c, .margenReservado)
        discountTotal = CotizacionLectura.texto(c, .discountTotal)
        marginMode = CotizacionLectura.texto(c, .marginMode)
        iepsTotal = CotizacionLectura.texto(c, .iepsTotal)
        retentionTotal = CotizacionLectura.texto(c, .retentionTotal)
        marginSubtotalAmount = CotizacionLectura.texto(c, .marginSubtotalAmount)
        atencion = CotizacionLectura.texto(c, .atencion)
        deliveryTime = CotizacionLectura.texto(c, .deliveryTime)
        aceptadaAt = CotizacionLectura.texto(c, .aceptadaAt)
        updatedAt = CotizacionLectura.texto(c, .updatedAt)
        hilo = CotizacionLectura.objeto(c, .hilo, CotizacionHilo.self)
        seccion = CotizacionLectura.texto(c, .seccion)
        opciones = CotizacionLectura.objeto(c, .opciones, CotizacionOpciones.self)
        opcionesCrudas = CotizacionLectura.objeto(c, .opciones, AsistenteJson.self)
        objetivo = CotizacionLectura.texto(c, .objetivo)
        alcanceBloques = CotizacionLectura.lista(c, .alcanceBloques, AsistenteJson.self)
        items = CotizacionLectura.lista(c, .items, CotizacionPartida.self)
        planos = CotizacionLectura.lista(c, .planos, PlanoCotizacion.self)
        terminosBase = CotizacionLectura.objeto(c, .terminosBase, CotizacionTerminos.self)
        autorizacion = CotizacionLectura.objeto(c, .autorizacion, CotizacionAutorizacion.self)
        margen = CotizacionLectura.objeto(c, .margen, CotizacionMargenMinimo.self)
    }

    /// Dónde se aplicó el margen general. Sin `marginMode` (API vieja o cotización de antes), después del IVA: la forma
    /// de siempre.
    var modoMargen: CotizacionMargenModo { CotizacionMargenModo.desdeApi(marginMode) }
}

// MARK: - Repositorio

/// Cotizaciones de Core.
///
/// La propuesta se arma en la computadora —objetivo, alcance, partidas, planos— y el
/// teléfono es para consultarla, enseñarla, mandar el PDF desde donde estés, decir que
/// ya salió y, para dirección, decir si la ganamos o la perdimos. Lo que la app no hace lo
/// dice la pantalla; ningún botón echa al navegador.
final class CotizacionesRepository {
    static let shared = CotizacionesRepository()

    private init() {}

    /// Todas las vivas, sin `search`, cada una con su `seccion` (Adam, 30-12-2026: «en cada destino deben venir las
    /// propias y en el módulo de puras cotizaciones es de todas divididas»).
    ///
    /// El filtro y la búsqueda se hacen en el teléfono (`CotizacionesRules`): la
    /// lista de Core cabe de sobra en memoria y filtrar sin red es instantáneo.
    func lista() async throws -> [CotizacionResumen] {
        let data = try await ApiClient.shared.get("cotizaciones/todas")
        if let filas = try? JSONDecoder().decode([CotizacionResumen].self, from: data) {
            return filas
        }
        // Sobre paginado (`{ data: [...] }`), por si algún día se pide con `limit`.
        if let objeto = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           ["items", "data", "results", "rows"].contains(where: { objeto[$0] is [Any] }) {
            return try ApiClient.decodeList(data)
        }
        // Una respuesta que no es una lista no es «cero cotizaciones»: se dice.
        throw CotizacionesErrorLegible(mensaje: "No se pudieron leer las cotizaciones que mandó el servidor.")
    }

    /// Cuántas filas se piden a la búsqueda del servidor: la lanzadera «Módulos» enseña cinco por grupo.
    static let limiteDeBusqueda = 20

    /// La búsqueda de folios y clientes por el servidor: `GET cotizaciones/todas?search=<texto>&limit=20`
    /// (`listaCore` busca, sin importar mayúsculas, en folio, cliente y empresa, igual que la lista de la web).
    /// La usa la lanzadera «Módulos», donde la lista completa no está cargada. La lista de Cotizaciones sigue
    /// filtrando en el teléfono (`lista()`). Sin texto no pregunta nada; sin red o con error, lanza: quien la
    /// llama decide que no aporta resultados.
    func buscar(texto: String) async throws -> [CotizacionResumen] {
        let consulta = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !consulta.isEmpty else { return [] }
        let data = try await ApiClient.shared.get(
            "cotizaciones/todas",
            query: ["search": consulta, "limit": String(Self.limiteDeBusqueda)]
        )
        if let filas = try? JSONDecoder().decode([CotizacionResumen].self, from: data) {
            return filas
        }
        if let objeto = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           ["items", "data", "results", "rows"].contains(where: { objeto[$0] is [Any] }) {
            return try ApiClient.decodeList(data)
        }
        throw CotizacionesErrorLegible(mensaje: "No se pudieron leer las cotizaciones que mandó el servidor.")
    }

    /// Cambia de qué sección es, sin mandarla a ningún lado. Solo con señal.
    func cambiarArea(id: Int, area: CotizacionesRules.Area) async throws {
        struct Body: Encodable { let area: String }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/area", body: Body(area: area.rawValue))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// El archivo: lo vencido, fuera de la lista (Adam, 18-12-2026). Misma fila que la lista.
    func archivo() async throws -> [CotizacionResumen] {
        let data = try await ApiClient.shared.get("cotizaciones/archivo")
        if let filas = try? JSONDecoder().decode([CotizacionResumen].self, from: data) { return filas }
        return try ApiClient.decodeList(data)
    }

    /// La regresa a la lista: la vencida vuelve a borrador con vigencia nueva (la decide el servidor).
    func reactivar(id: Int) async throws {
        _ = try await ApiClient.shared.postJSON("cotizaciones/\(id)/reactivar", body: [String: String]())
    }

    func detalle(id: Int) async throws -> CotizacionDetalle {
        let data = try await ApiClient.shared.get("cotizaciones/core/\(id)")
        guard let objeto = try? JSONSerialization.jsonObject(with: data) as? [String: Any], !objeto.isEmpty,
              let detalle = try? JSONDecoder().decode(CotizacionDetalle.self, from: data) else {
            throw CotizacionesErrorLegible(mensaje: "No se pudo leer la cotización que mandó el servidor.")
        }
        return detalle
    }

    /// El PDF de la propuesta tal como lo recibe el cliente, en bytes.
    func pdf(id: Int) async throws -> Data {
        try await ApiClient.shared.getBinary("cotizaciones/\(id)/pdf")
    }

    /// PDF interno: costo, markup y precio. La API responde 403 si el rol no ve costos.
    func pdfInterno(id: Int) async throws -> Data {
        try await ApiClient.shared.getBinary("cotizaciones/\(id)/pdf/internal")
    }

    /// Reestructura 8.2: a dónde puede ir una cotización. Proyectos y clientes finales de `documentos/opciones`; clientes de
    /// servicio de `servicios/opciones` (si Servicios no está, esa lista queda vacía).
    func opcionesDestino() async -> OpcionesDestino {
        struct Documento: Decodable {
            struct P: Decodable { let id: Int; let titulo: String?; let cliente: String? }
            struct C: Decodable { let id: Int; let nombre: String? }
            let proyectos: [P]?
            let clientesFinales: [C]?
        }
        struct Servicio: Decodable {
            struct C: Decodable { let id: Int; let nombre: String? }
            let clientes: [C]?
        }
        let d = Task {
            await leerDeApoyo(vacio: Documento(proyectos: nil, clientesFinales: nil)) {
                try JSONDecoder().decode(Documento.self, from: try await ApiClient.shared.get("documentos/opciones"))
            }
        }
        let s = Task {
            await leerDeApoyo(vacio: Servicio(clientes: nil)) {
                try JSONDecoder().decode(Servicio.self, from: try await ApiClient.shared.get("servicios/opciones"))
            }
        }
        let (doc, ser) = await (d.value, s.value)
        return OpcionesDestino(
            proyectos: (doc?.proyectos ?? []).map { p in
                let titulo = p.titulo?.nilSiVacio ?? "Proyecto \(p.id)"
                return OpcionDestino(id: p.id, nombre: p.cliente?.nilSiVacio.map { "\(titulo) · \($0)" } ?? titulo)
            },
            clientes: (ser?.clientes ?? []).map { OpcionDestino(id: $0.id, nombre: $0.nombre?.nilSiVacio ?? "Cliente \($0.id)") },
            clientesFinales: (doc?.clientesFinales ?? []).map { OpcionDestino(id: $0.id, nombre: $0.nombre?.nilSiVacio ?? "Cliente \($0.id)") },
            clientesDeProyecto: (doc?.proyectos ?? []).compactMap { $0.cliente?.nilSiVacio },
            noCargaron: (doc == nil ? [ListaDeApoyoRules.proyectos, ListaDeApoyoRules.clientesFinales] : [])
                + (ser == nil ? [ListaDeApoyoRules.clientesDeServicio] : [])
        )
    }

    /// `POST cotizaciones/:id/destino` («Mandar a…», 8.2): la cotización queda en su proyecto, cliente de servicio o
    /// cliente final y sale de la lista de Cotizaciones.
    func mandar(id: Int, destino: DestinoGasto, ligaId: Int) async throws {
        struct Body: Encodable {
            let destino: String
            let proyectoId: Int?
            let servicioClienteId: Int?
            let clienteFinalId: Int?
            /// El propio cliente de la cotización; si no está dado de alta, el servidor lo crea.
            let suCliente: Bool?
        }
        let suyo = destino == .operativo && ligaId == DestinoGastoRules.suCliente
        try await CoreRepository.requireOnline()
        _ = try await ApiClient.shared.postJSON("cotizaciones/\(id)/destino", body: Body(
            destino: destino.rawValue,
            proyectoId: destino == .proyecto ? ligaId : nil,
            servicioClienteId: destino == .servicio ? ligaId : nil,
            clienteFinalId: destino == .operativo && !suyo ? ligaId : nil,
            suCliente: suyo ? true : nil
        ))
    }

    /// `POST cotizaciones/:id/marcar-enviada` («Ya la envié»): salió por fuera del correo del
    /// sistema. Solo con señal: da folio, bloquea la cotización y arranca el seguimiento.
    func marcarEnviada(id: Int, medio: CotizacionesRules.MedioEnvio) async throws {
        struct Body: Encodable { let medio: String }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/marcar-enviada", body: Body(medio: medio.rawValue))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST cotizaciones/:id/aprobar`: la aprobación pura (sin proyecto). Es lo que usa la tarjeta de la cotización en
    /// el Chat; la pantalla de la cotización usa `ganar`. Solo con señal: una ganada ya no se puede cambiar.
    func aprobar(id: Int) async throws {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/aprobar", body: Vacio())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// «La ganamos»: `POST cotizaciones/:id/ganar`, el mismo botón de la web (`ganarCotizacion`). La deja ganada y le
    /// crea su proyecto con las partidas como alcance; si el proyecto falla, la cotización YA quedó ganada y la
    /// respuesta trae el motivo (`errorProyecto`). Cuerpo opcional: `via` (cómo aceptó el cliente). Solo con señal.
    /// Permiso: `cotizaciones.access`; el servidor contesta en español si el estado no lo permite (400) o si el monto
    /// todavía espera aprobación (módulo Aprobaciones), y ese mensaje se enseña tal cual.
    @discardableResult
    func ganar(id: Int, via: CotizacionesRules.MedioAceptacion? = nil) async throws -> CotizacionGanadaResultado {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/ganar", body: CotizacionGanarCuerpo(via: via))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return CotizacionGanadaResultado(datos: data)
    }

    /// «La perdimos»: `POST cotizaciones/:id/rechazar` con el motivo (el servidor pide al menos 5 caracteres). Solo con
    /// señal. Un motivo muy corto ni sale: se dice aquí.
    func perder(id: Int, motivo: String) async throws {
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        guard CotizacionesRules.motivoDePerdidaValido(limpio) else {
            throw CotizacionesErrorLegible(mensaje: CotizacionesRules.avisoMotivoCorto)
        }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/rechazar", body: CotizacionPerderCuerpo(motivo: limpio))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    // MARK: Editar y enviar por correo (como el editor de la web)

    /// `PUT cotizaciones/:id`: solo viaja lo que cambió. Editar una que ya salió guarda la versión enviada y la regresa a
    /// borrador. Solo con señal: el servidor compara la versión y avisa si alguien más la cambió.
    func editar(id: Int, cuerpo: EditarCotizacionCuerpo) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.putJSON("cotizaciones/\(id)", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST cotizaciones/:id/send`: le manda al cliente el PDF y el enlace para firmarla o rechazarla, y la deja enviada.
    /// Si el correo no sale, el estado no cambia.
    func enviarPorCorreo(id: Int, cuerpo: EnviarCotizacionCuerpo) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/send", body: cuerpo, soloEnLinea: true)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    // MARK: Acciones del seguimiento (las mismas de la web)

    /// «Marcar como revisada»: `POST cotizaciones/:id/revisar`. Deja constancia de quién la revisó, sin cambiar el
    /// estado (la web la ofrece en toda cotización que no está ganada). Solo con señal.
    func marcarRevisada(id: Int) async throws {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/revisar", body: Vacio())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// A quién se la puedes pasar: `GET cotizaciones/companeros` (solo salen quienes pueden cotizar, sin ti).
    func companeros() async throws -> [CotizacionCompanero] {
        let data = try await ApiClient.shared.get("cotizaciones/companeros")
        if let filas = try? JSONDecoder().decode([CotizacionCompanero].self, from: data) {
            return filas
        }
        throw CotizacionesErrorLegible(mensaje: "No se pudo leer a quién se la puedes pasar.")
    }

    /// «Pasar a un compañero»: `POST cotizaciones/:id/asignar { destinatarioId, nota }`. La cotización sigue siendo de
    /// quien la hizo (el folio no cambia); solo dice a quién le toca ahora, y a esa persona le llega el aviso. Solo con
    /// señal.
    func pasarACompanero(id: Int, destinatarioId: Int, nota: String) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON(
            "cotizaciones/\(id)/asignar",
            body: CotizacionPasarCuerpo(destinatarioId: destinatarioId, nota: nota)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `POST cotizaciones/:id/pedir-aprobacion`: le pide a dirección que la autorice, sin enviarla. Contesta cómo quedó.
    func pedirAprobacion(id: Int) async throws -> CotizacionAutorizacion {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("cotizaciones/\(id)/pedir-aprobacion", body: Vacio(), soloEnLinea: true)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return (try? JSONDecoder().decode(CotizacionAutorizacion.self, from: data)) ?? CotizacionAutorizacion(motivo: nil, estado: nil)
    }

    /// `POST cotizaciones/:id/pedir-apoyo`: le deja una actividad a esa persona con esta cotización abierta.
    func pedirApoyo(id: Int, userId: Int, nota: String) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON(
            "cotizaciones/\(id)/pedir-apoyo",
            body: CotizacionApoyoCuerpo(userId: userId, nota: nota),
            soloEnLinea: true
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// «Retomar como borrador»: `PUT cotizaciones/:id { status: "BORRADOR" }`, lo mismo que hace la web con una perdida
    /// o vencida (la API guarda la versión que vio el cliente y la deja como borrador). Solo con señal.
    func retomarComoBorrador(id: Int) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.putJSON("cotizaciones/\(id)", body: CotizacionRetomarCuerpo())
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}

/// Un compañero que puede recibir una cotización (`GET cotizaciones/companeros`): `{ id, nombre, puesto }`.
struct CotizacionCompanero: Decodable, Identifiable, Hashable {
    let id: Int
    let nombre: String
    let puesto: String?

    private enum CodingKeys: String, CodingKey { case id, nombre, puesto }

    init(id: Int, nombre: String, puesto: String? = nil) {
        self.id = id
        self.nombre = nombre
        self.puesto = puesto
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(Int.self, forKey: .id)
        nombre = (try? c.decode(String.self, forKey: .nombre)) ?? ""
        puesto = try? c.decodeIfPresent(String.self, forKey: .puesto)
    }
}

/// Cuerpo de `POST cotizaciones/:id/asignar`: `{ "destinatarioId": 12, "nota": "Falta el precio del NVR" }` (la nota
/// solo viaja si trae algo).
struct CotizacionPasarCuerpo: Encodable, Equatable {
    let destinatarioId: Int
    let nota: String?

    init(destinatarioId: Int, nota: String) {
        self.destinatarioId = destinatarioId
        let limpia = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        self.nota = limpia.isEmpty ? nil : limpia
    }
}

/// Cuerpo de `POST cotizaciones/:id/pedir-apoyo` (la nota solo viaja si trae algo).
struct CotizacionApoyoCuerpo: Encodable, Equatable {
    let userId: Int
    let nota: String?

    init(userId: Int, nota: String) {
        self.userId = userId
        let limpia = nota.trimmingCharacters(in: .whitespacesAndNewlines)
        self.nota = limpia.isEmpty ? nil : limpia
    }
}

/// Lo único del margen que la ficha necesita: el mínimo de la empresa, para decir por qué pide la firma.
struct CotizacionMargenMinimo: Decodable, Hashable {
    var minimo: Double?
}

/// Cuerpo de `PUT cotizaciones/:id` para retomar: `{ "status": "BORRADOR" }`.
struct CotizacionRetomarCuerpo: Encodable, Equatable {
    let status = "BORRADOR"
}

// MARK: - «La ganamos» y «La perdimos»

/// Cuerpo de `POST cotizaciones/:id/ganar`: solo `via` (opcional; sin él el servidor usa «firmó el enlace» si ya
/// firmó). Va aparte para probar qué JSON sale.
struct CotizacionGanarCuerpo: Encodable, Equatable {
    let via: String?

    init(via: CotizacionesRules.MedioAceptacion?) {
        self.via = via?.rawValue
    }
}

/// Cuerpo de `POST cotizaciones/:id/rechazar`: `{ "motivo": "Por precio" }`.
struct CotizacionPerderCuerpo: Encodable, Equatable {
    let motivo: String
}

/// Lo que contesta `POST cotizaciones/:id/ganar`: `{ cotizacionId, proyecto: { id, title } | null, errorProyecto }`.
/// Se lee tolerante: una respuesta rara no tumba la pantalla (la cotización ya quedó ganada en el servidor).
struct CotizacionGanadaResultado: Equatable {
    let proyectoId: Int?
    let proyectoTitulo: String?
    /// Por qué no se pudo crear el proyecto; `nil` si se creó (o ya existía).
    let errorProyecto: String?

    init(proyectoId: Int?, proyectoTitulo: String?, errorProyecto: String?) {
        self.proyectoId = proyectoId
        self.proyectoTitulo = proyectoTitulo
        self.errorProyecto = errorProyecto
    }

    init(datos: Data) {
        let mapa = (try? JSONSerialization.jsonObject(with: datos)) as? [String: Any] ?? [:]
        let proyecto = mapa["proyecto"] as? [String: Any]
        proyectoId = StockParse.int(proyecto?["id"])
        proyectoTitulo = StockParse.str(proyecto?["title"]).nilIfEmpty
        errorProyecto = StockParse.str(mapa["errorProyecto"]).nilIfEmpty
    }
}
