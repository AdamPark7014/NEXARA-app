import Foundation

/// Lo que se hace al escanear con la cámara en Almacén y Herramientas. Espejo de
/// `apps/api/src/warehouse/stock.controller.ts` (búsqueda, alta y movimiento por código)
/// y de `tool-requests.controller.ts` (etiqueta de herramienta, entregar y recibir).
/// Mismo contrato que `EscaneoApi.kt` en Android.
///
/// Aquí sí hay mutaciones que exigen `stock.manage` o `tools.manage`: la app no esconde
/// los botones por permiso (el rol puede cambiar sin cerrar sesión), los enseña y
/// traduce el 403 a un mensaje claro. Ninguna se encola sin conexión
/// (`ApiClient.isNeverQueued`): el API decide si el código existe y si el préstamo sigue
/// en el estado que se vio.
///
/// Las búsquedas usan la variante con `?code=` porque un código con «/» no cabe en un
/// segmento de ruta.

// MARK: - Almacén

/// Número o texto (Prisma `Decimal`), lo que mande el servidor.
private func numeroFlexible<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Double? {
    if let d = try? c.decode(Double.self, forKey: key) { return d }
    if let s = try? c.decode(String.self, forKey: key) { return StockParse.dbl(s) }
    return nil
}

struct ProductoCodigo: Decodable, Hashable {
    let id: Int?
    let sku: String?
    let name: String?
    let ean: String?
    let upc: String?
    let codigoBarras: String?
    let unitName: String?
    let imageUrl: String?

    var nombre: String { name?.nilSiVacio ?? sku?.nilSiVacio ?? "Producto sin nombre" }
}

/// Presentación (caja) cuyo código se escaneó: la cantidad del movimiento cuenta cajas.
struct EmpaqueCodigo: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var piezasPorUnidad: Double?

    private enum CodingKeys: String, CodingKey { case id, nombre, piezasPorUnidad }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try? c.decode(Int.self, forKey: .id)
        nombre = try? c.decode(String.self, forKey: .nombre)
        piezasPorUnidad = numeroFlexible(c, .piezasPorUnidad)
    }
}

struct ExistenciaCodigo: Decodable, Hashable {
    var warehouseId: Int?
    var almacen: String?
    var cantidad: Double?
    var reservado: Double?

    private enum CodingKeys: String, CodingKey { case warehouseId, almacen, cantidad, reservado }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        warehouseId = try? c.decode(Int.self, forKey: .warehouseId)
        almacen = try? c.decode(String.self, forKey: .almacen)
        cantidad = numeroFlexible(c, .cantidad)
        reservado = numeroFlexible(c, .reservado)
    }

    /// Disponible: cantidad menos reservado, nunca negativo.
    var disponible: Double { max(0, (cantidad ?? 0) - (reservado ?? 0)) }
}

/// `GET stock/barcode?code=`: producto o caja, con existencias. 404 si no existe.
struct ProductoPorCodigo: Decodable, Hashable {
    /// `empaque` (se leyó una caja) | `producto`.
    let match: String?
    let codigoBarras: String?
    /// UPC_A | EAN_13 | EAN_8 | GTIN_14 | INTERNO
    let tipo: String?
    let packaging: EmpaqueCodigo?
    let product: ProductoCodigo?
    let existencias: [ExistenciaCodigo]?

    /// Se leyó una caja (Android `r.match == "empaque"`): la cantidad cuenta cajas y la
    /// existencia (en piezas) no se compara contra ella.
    var esCaja: Bool { match == "empaque" }
}

struct ProductoUpc: Decodable, Hashable {
    let codigo: String?
    let nombre: String?
    let marca: String?
    let modelo: String?
    let descripcion: String?
    let imagenUrl: String?
    let categoria: String?
}

/// `GET stock/upc-lookup/:code`: catálogo internacional. Siempre 200.
struct ConsultaUpc: Decodable, Hashable {
    let encontrado: Bool?
    let codigo: String?
    let fuente: String?
    let producto: ProductoUpc?
    let motivo: String?
    let mensaje: String?
}

struct AltaPorCodigoBody: Encodable {
    let codigo: String
    let name: String
    var sku: String?
    var marca: String?
    var modelo: String?
    var descripcion: String?
    var imagenUrl: String?
    var categoria: String?
    var unidad: String?
}

struct MovimientoPorCodigoBody: Encodable {
    let codigo: String
    /// RECEIPT (entrada) | DISPATCH (salida) | TRANSFER (los dos almacenes) | RETURN | ADJUSTMENT.
    let type: String
    let quantity: Double
    var fromWarehouseId: Int?
    var toWarehouseId: Int?
    var notes: String?
    /// Evidencia de la salida (21-11-2026): a qué actividad se carga, series y quién recibe.
    var activityId: Int?
    var series: [String]?
    var recibidoPorId: Int?
}

/// Material apartado (`GET stock/reservations`).
struct ApartadoDeAlmacen: Decodable, Hashable, Identifiable {
    var id: Int = 0
    var cantidad: Double?
    var reason: String?
    var expiresAt: String?
    var warehouse: StockAlmacenRef?
    var createdBy: MovimientoPersona?

    private enum CodingKeys: String, CodingKey { case id, quantity, reason, expiresAt, warehouse, createdBy }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        cantidad = numeroFlexible(c, .quantity)
        reason = try? c.decode(String.self, forKey: .reason)
        expiresAt = try? c.decode(String.self, forKey: .expiresAt)
        warehouse = try? c.decode(StockAlmacenRef.self, forKey: .warehouse)
        createdBy = try? c.decode(MovimientoPersona.self, forKey: .createdBy)
    }
}

struct ApartarBody: Encodable {
    let productId: Int
    let warehouseId: Int
    let quantity: Double
    let reason: String
    /// AAAA-MM-DD.
    var expiresAt: String?
}

/// Alguien que puede recibir material de almacén (`GET stock/receptores`).
struct ReceptorDeMaterial: Decodable, Hashable, Identifiable {
    var id: Int = 0
    var nombre: String?

    private enum CodingKeys: String, CodingKey { case id, nombre }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        nombre = try? c.decode(String.self, forKey: .nombre)
    }
}

/// Una foto de evidencia guardada en el servidor (`/uploads/...`, pide sesión). El servidor
/// manda `{ url }`; se tolera también la dirección suelta.
struct FotoDeEvidencia: Decodable, Hashable {
    var url: String?

    private enum CodingKeys: String, CodingKey { case url }

    init(from decoder: Decoder) throws {
        if let c = try? decoder.container(keyedBy: CodingKeys.self) {
            url = try? c.decode(String.self, forKey: .url)
        } else {
            url = try? decoder.singleValueContainer().decode(String.self)
        }
    }
}

// MARK: - Herramientas

struct HerramientaPersona: Decodable, Hashable {
    let id: Int?
    let nombre: String?
    let email: String?
}

struct HerramientaActividad: Decodable, Hashable {
    let id: Int?
    let anNumber: String?
    let titulo: String?
}

struct HerramientaEscaneada: Decodable, Hashable {
    let id: Int?
    let toolName: String?
    let model: String?
    let serialNumber: String?
    let codigoInterno: String?
    let barcode: String?
    /// AVAILABLE | ASSIGNED | IN_REPAIR | RETIRED
    let status: String?
}

struct PrestamoEscaneado: Decodable, Hashable {
    let id: Int?
    /// PENDING | APPROVED | IN_USE
    let status: String?
    let usuario: HerramientaPersona?
    let activity: HerramientaActividad?
    let expectedReturnDate: String?
    /// Solo llega a quien gestiona herramientas.
    let pickupCode: String?
    let pickupExpiresAt: String?
    let vencido: Bool?
    /// Cómo salió: se enseña al recibirla para comparar.
    let deliveryDate: String?
    let deliveryPhotos: [FotoDeEvidencia]?
}

struct KitEscaneado: Decodable, Hashable {
    let id: Int?
    let assignmentType: String?
    let assignedAt: String?
    let user: HerramientaPersona?
}

/// `GET tool-requests/inventory/por-codigo?code=`.
struct HerramientaPorCodigo: Decodable, Hashable {
    let codigo: String?
    let item: HerramientaEscaneada?
    let prestamo: PrestamoEscaneado?
    let kit: KitEscaneado?
    /// La tiene (o la pidió) quien escanea.
    let esMia: Bool?
}

// MARK: - Escáner único

/// Lo que salió de buscar un código en el escáner (el de Almacén y el de Herramientas
/// son el mismo y entienden las dos cosas). Espejo de `ResultadoEscaneo` en Android.
enum ResultadoEscaneo: Equatable {
    case herramienta(HerramientaPorCodigo)
    case articulo(ProductoPorCodigo)
    /// Ni herramienta ni artículo. Con `puedeDarDeAlta` (quien abre Almacén) se ofrece
    /// el alta del artículo con ese código; sin él, «No es una herramienta registrada».
    case noEncontrado(codigo: String, puedeDarDeAlta: Bool)
}

// MARK: - Repositorio

final class EscaneoRepository {
    static let shared = EscaneoRepository()
    private let api = ApiClient.shared
    private init() {}

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    private func mutar(_ data: Data) throws {
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// `GET stock/barcode?code=` (`stock.view`). 404 = el código no existe (se ofrece el alta).
    func productoPorCodigo(_ codigo: String) async throws -> ProductoPorCodigo {
        let data = try await api.get("stock/barcode", query: ["code": codigo])
        return try decode(ProductoPorCodigo.self, from: data)
    }

    /// `GET stock/upc-lookup/:code` (`stock.manage`). Solo GTIN: son dígitos, caben en la ruta.
    func consultaUpc(_ codigo: String) async throws -> ConsultaUpc {
        let data = try await api.get("stock/upc-lookup/\(codigo)")
        return try decode(ConsultaUpc.self, from: data)
    }

    /// `POST stock/products/por-codigo` (`stock.manage`): alta con el código ya puesto.
    func altaPorCodigo(_ body: AltaPorCodigoBody) async throws {
        try await CoreRepository.requireOnline()
        try mutar(try await api.postJSON("stock/products/por-codigo", body: body))
    }

    /// El catálogo de productos, para ligar un código a uno que ya existe.
    func buscarProductos(_ q: String) async throws -> [ProductoCodigo] {
        struct Pagina: Decodable { let data: [ProductoCodigo]? }
        var permitidos = CharacterSet.urlQueryAllowed
        permitidos.remove(charactersIn: "&+=?#")
        let consulta = q.addingPercentEncoding(withAllowedCharacters: permitidos) ?? ""
        let data = try await api.get("catalog/products?take=12&q=\(consulta)")
        return try JSONDecoder().decode(Pagina.self, from: data).data ?? []
    }

    /// Liga un código de barras a un producto que ya existe (`stock.manage`); 409 si alguno ya tiene otro.
    func ligarCodigo(productId: Int, codigo: String, reemplazar: Bool = false) async throws {
        struct Cuerpo: Encodable { let codigo: String; let reemplazar: Bool }
        try await CoreRepository.requireOnline()
        try mutar(try await api.patchJSON("stock/products/\(productId)/codigo-barras", body: Cuerpo(codigo: codigo, reemplazar: reemplazar), soloEnLinea: true))
    }

    /// `POST stock/movements/por-codigo` (`stock.manage`): entrada o salida con solo el código.
    /// Devuelve el id del movimiento creado, para colgarle las fotos de lo que salió.
    @discardableResult
    func movimientoPorCodigo(_ body: MovimientoPorCodigoBody) async throws -> Int? {
        struct Creado: Decodable {
            struct Movimiento: Decodable { let id: Int? }
            let movement: Movimiento?
        }
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON("stock/movements/por-codigo", body: body)
        try mutar(data)
        return (try? JSONDecoder().decode(Creado.self, from: data))?.movement?.id
    }

    /// `GET stock/receptores` (`stock.manage`): personal activo que puede recibir material.
    func receptores() async throws -> [ReceptorDeMaterial] {
        let data = try await api.get("stock/receptores")
        return try ApiClient.decodeList(data)
    }

    /// `GET stock/receptores/:id/actividades` (`stock.manage`): actividades abiertas de quien recibe.
    func actividadesDeReceptor(_ userId: Int) async throws -> [HerramientaActividad] {
        let data = try await api.get("stock/receptores/\(userId)/actividades")
        return try ApiClient.decodeList(data)
    }

    /// `POST stock/movements/:id/evidencia` (`stock.manage`): fotos de lo que salió, sobre el
    /// movimiento ya hecho. Sin señal se quedan en la cola y suben cuando regrese.
    func evidenciaDeMovimiento(id: Int, fotos: [CapturedGeoPhoto]) async throws {
        guard !fotos.isEmpty else { return }
        _ = try await api.uploadMultipartFiles(
            "stock/movements/\(id)/evidencia",
            fields: [:],
            files: EscaneoRepository.archivos(de: fotos, prefijo: "material")
        )
    }

    /// Las fotos como archivos del campo `fotos`, con un nombre que diga qué son.
    private static func archivos(
        de fotos: [CapturedGeoPhoto], prefijo: String
    ) -> [(field: String, data: Data, fileName: String, mimeType: String)] {
        fotos.enumerated().map { i, foto in
            (field: "fotos", data: foto.jpeg, fileName: "\(prefijo)-\(i + 1).jpg", mimeType: "image/jpeg")
        }
    }

    /// `GET stock/reservations` (`stock.view`): lo apartado de un artículo que sigue vigente.
    func apartados(productId: Int) async throws -> [ApartadoDeAlmacen] {
        let data = try await api.get("stock/reservations", query: ["productId": String(productId)])
        return try ApiClient.decodeList(data)
    }

    /// `POST stock/reservations` (`stock.manage`): aparta sin sacarlo del almacén.
    func apartar(_ body: ApartarBody) async throws {
        try mutar(try await api.postJSON("stock/reservations", body: body, soloEnLinea: true))
    }

    /// `PATCH stock/reservations/:id/release` (`stock.manage`): regresa lo apartado a lo disponible.
    func liberarApartado(id: Int) async throws {
        try mutar(try await api.patchJSON("stock/reservations/\(id)/release", body: [String: String](), soloEnLinea: true))
    }

    /// `GET warehouse` (`warehouse.view`): almacenes de la empresa, para elegir destino.
    func almacenes() async throws -> [StockAlmacenRef] {
        let data = try await api.get("warehouse")
        return try ApiClient.decodeList(data)
    }

    /// `GET tool-requests/inventory/por-codigo?code=`.
    func herramientaPorCodigo(_ codigo: String) async throws -> HerramientaPorCodigo {
        let data = try await api.get("tool-requests/inventory/por-codigo", query: ["code": codigo])
        return try decode(HerramientaPorCodigo.self, from: data)
    }

    /// El escáner único (`EscaneoReglas.resolver`) con las búsquedas del API.
    func resolver(_ valor: String, puedeAbrirAlmacen: Bool) async throws -> ResultadoEscaneo {
        try await EscaneoReglas.resolver(
            valor,
            puedeAbrirAlmacen: puedeAbrirAlmacen,
            buscarHerramienta: { try await self.herramientaPorCodigo($0) },
            buscarArticulo: { try await self.productoPorCodigo($0) }
        )
    }

    /// `POST tool-requests/:id/deliver` (`tools.manage`): salida de almacén de un préstamo aprobado.
    func entregarHerramienta(prestamoId: Int, pickupCode: String?) async throws {
        struct Body: Encodable { let pickupCode: String? }
        let codigo = (pickupCode ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        try await CoreRepository.requireOnline()
        try mutar(try await api.postJSON(
            "tool-requests/\(prestamoId)/deliver",
            body: Body(pickupCode: codigo.isEmpty ? nil : codigo)
        ))
    }

    /// La misma entrega, con las fotos de cómo sale (evidencia, 21-11-2026). Campo `fotos`,
    /// hasta 6. Sin fotos cae a la entrega de siempre.
    func entregarHerramienta(prestamoId: Int, pickupCode: String?, fotos: [CapturedGeoPhoto]) async throws {
        guard !fotos.isEmpty else {
            try await entregarHerramienta(prestamoId: prestamoId, pickupCode: pickupCode)
            return
        }
        let codigo = (pickupCode ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        try await CoreRepository.requireOnline()
        try mutar(try await api.uploadMultipartFiles(
            "tool-requests/\(prestamoId)/deliver",
            fields: codigo.isEmpty ? [:] : ["pickupCode": codigo],
            files: EscaneoRepository.archivos(de: fotos, prefijo: "salida")
        ))
    }

    /// `POST tool-requests/:id/return` (`tools.manage`): entrada diciendo cómo volvió
    /// (`condicion`: BIEN | DESGASTE | DANADA | INCOMPLETA | EXTRAVIADA), qué le pasó y las
    /// fotos de después. Dañada o incompleta queda en reparación; extraviada se da de baja.
    func recibirHerramienta(
        prestamoId: Int, condicion: String, descripcion: String?, fotos: [CapturedGeoPhoto]
    ) async throws {
        let texto = (descripcion ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var campos = ["condicion": condicion]
        if !texto.isEmpty { campos["damageDescription"] = texto }
        try await CoreRepository.requireOnline()
        try mutar(try await api.uploadMultipartFiles(
            "tool-requests/\(prestamoId)/return",
            fields: campos,
            files: EscaneoRepository.archivos(de: fotos, prefijo: "entrada")
        ))
    }
}

// MARK: - Reglas puras

/// Qué movimiento se ofrece, en qué almacén, en qué unidad, qué acción tiene una
/// herramienta escaneada y cómo se explica un 403. Espejo de `EscaneoRules.kt`.
enum EscaneoReglas {

    enum Movimiento: String, CaseIterable, Identifiable {
        case entrada
        case salida
        case traspaso
        case devolucion
        case ajusteAlta
        case ajusteBaja

        var id: String { rawValue }
        /// El ajuste viaja siempre como `ADJUSTMENT`: lo que cambia es de qué lado va el almacén.
        var api: String {
            switch self {
            case .entrada: return "RECEIPT"
            case .salida: return "DISPATCH"
            case .traspaso: return "TRANSFER"
            case .devolucion: return "RETURN"
            case .ajusteAlta, .ajusteBaja: return "ADJUSTMENT"
            }
        }
        var etiqueta: String {
            switch self {
            case .entrada: return "Entrada"
            case .salida: return "Salida"
            case .traspaso: return "Traspaso"
            case .devolucion: return "Devolución"
            case .ajusteAlta: return "Ajuste (alta)"
            case .ajusteBaja: return "Ajuste (baja)"
            }
        }
        var verbo: String {
            switch self {
            case .entrada: return "Entrada registrada"
            case .salida: return "Salida registrada"
            case .traspaso: return "Traspaso registrado"
            case .devolucion: return "Devolución registrada"
            case .ajusteAlta, .ajusteBaja: return "Ajuste registrado"
            }
        }
        var explicacion: String {
            switch self {
            case .entrada, .salida: return ""
            case .traspaso: return "Pasa de un almacén a otro."
            case .devolucion: return "Material que salió y regresa."
            case .ajusteAlta: return "Hay más de lo que dice el sistema."
            case .ajusteBaja: return "Hay menos de lo que dice el sistema."
            }
        }
        /// `sale` y `entra` dicen qué almacén se pide: el traspaso lleva los dos.
        var sale: Bool { self == .salida || self == .traspaso || self == .ajusteBaja }
        var entra: Bool { self != .salida && self != .ajusteBaja }
        var esAjuste: Bool { api == "ADJUSTMENT" }
    }

    /// Entrada y salida van a la vista; lo demás, detrás de «Otro», para no estorbar lo de diario.
    static let otrosMovimientos: [Movimiento] = [.traspaso, .devolucion, .ajusteAlta, .ajusteBaja]

    struct OpcionAlmacen: Identifiable, Hashable {
        let id: Int
        let nombre: String
    }

    /// Lo que hay en todos los almacenes (sin restar lo reservado).
    static func totalExistencia(_ existencias: [ExistenciaCodigo]?) -> Double {
        (existencias ?? []).reduce(0) { $0 + ($1.cantidad ?? 0) }
    }

    /// Si sale material: solo donde hay existencia (sacar de donde no hay da 400). Si entra: todos
    /// los de la empresa; si no se pudieron leer, al menos los que ya tienen el producto.
    static func almacenesPara(
        _ movimiento: Movimiento,
        existencias: [ExistenciaCodigo]?,
        almacenes: [StockAlmacenRef]?
    ) -> [OpcionAlmacen] {
        typealias ConProducto = (id: Int, nombre: String, cantidad: Double)
        let conProducto: [ConProducto] = (existencias ?? []).compactMap { e -> ConProducto? in
            guard let id = e.warehouseId else { return nil }
            return (id: id, nombre: e.almacen?.nilSiVacio ?? "Almacén \(id)", cantidad: e.cantidad ?? 0)
        }
        let opciones: [OpcionAlmacen]
        if movimiento.sale {
            opciones = conProducto.filter { $0.cantidad > 0 }.map { OpcionAlmacen(id: $0.id, nombre: $0.nombre) }
        } else {
            let todos = (almacenes ?? []).compactMap { a -> OpcionAlmacen? in
                guard a.id > 0 else { return nil }
                return OpcionAlmacen(id: a.id, nombre: a.name.nilSiVacio ?? a.code.nilSiVacio ?? "Almacén \(a.id)")
            }
            opciones = todos.isEmpty ? conProducto.map { OpcionAlmacen(id: $0.id, nombre: $0.nombre) } : todos
        }
        var vistos = Set<Int>()
        return opciones.filter { vistos.insert($0.id).inserted }
    }

    /// A dónde puede llegar un traspaso: cualquier almacén menos el de origen.
    static func destinosDeTraspaso(
        origenId: Int?,
        existencias: [ExistenciaCodigo]?,
        almacenes: [StockAlmacenRef]?
    ) -> [OpcionAlmacen] {
        almacenesPara(.entrada, existencias: existencias, almacenes: almacenes).filter { $0.id != origenId }
    }

    static func etiquetaNota(_ movimiento: Movimiento, conActividad: Bool) -> String {
        if movimiento == .salida && !conActividad { return "¿Para qué es?" }
        return movimiento.esAjuste ? "Motivo del ajuste (opcional)" : "Nota (opcional)"
    }

    /// En qué se cuenta la cantidad: cajas si se escaneó una caja, si no la unidad del producto.
    static func unidad(_ r: ProductoPorCodigo) -> String {
        if r.esCaja, let empaque = r.packaging {
            let nombre = empaque.nombre?.nilSiVacio ?? "Caja"
            if let piezas = empaque.piezasPorUnidad, piezas > 0 {
                return "\(nombre) (\(CoreExtrasFormato.numero(piezas)) pz c/u)"
            }
            return nombre
        }
        return r.product?.unitName?.nilSiVacio ?? "piezas"
    }

    static func avisoMovimiento(_ movimiento: Movimiento, cantidad: Double, unidad: String, producto: String?) -> String {
        let nombre = producto?.nilSiVacio ?? "el producto"
        return "\(movimiento.verbo): \(CoreExtrasFormato.numero(cantidad)) \(unidad) de \(nombre)."
    }

    /// Validación antes de mandar el movimiento; nil si se puede.
    static func errorMovimiento(
        cantidad: Double?,
        almacenId: Int?,
        disponibleEnOrigen: Double?,
        movimiento: Movimiento,
        destinoId: Int? = nil
    ) -> String? {
        guard let cantidad else { return "Escribe una cantidad mayor a cero." }
        guard almacenId != nil else {
            return movimiento.sale ? "Elige de qué almacén sale." : "Elige a qué almacén entra."
        }
        if movimiento == .traspaso {
            guard let destinoId else { return "Elige a qué almacén llega." }
            if destinoId == almacenId { return "El almacén de origen y el de destino deben ser distintos." }
        }
        if movimiento.sale, let disponible = disponibleEnOrigen, cantidad > disponible {
            return "No alcanza: en ese almacén hay \(CoreExtrasFormato.numero(disponible))."
        }
        return nil
    }

    // MARK: Herramientas

    enum AccionHerramienta {
        /// Préstamo aprobado: sale del almacén con quien la recoge.
        case entregar
        /// Préstamo en uso: regresa al almacén.
        case recibir

        var etiqueta: String { self == .entregar ? "Registrar salida" : "Registrar entrada" }
    }

    static func accion(_ r: HerramientaPorCodigo) -> AccionHerramienta? {
        switch r.prestamo?.status {
        case "APPROVED": return .entregar
        case "IN_USE": return .recibir
        default: return nil
        }
    }

    static func estadoHerramienta(_ status: String?) -> String {
        switch status {
        case "AVAILABLE": return "En almacén"
        case "ASSIGNED": return "Asignada"
        case "IN_REPAIR": return "En reparación"
        case "RETIRED": return "Dada de baja"
        case nil, "": return "Sin estado"
        default: return status ?? "Sin estado"
        }
    }

    static func estadoPrestamo(_ status: String?) -> String {
        switch status {
        case "PENDING": return "Préstamo pendiente de aprobar"
        case "APPROVED": return "Préstamo aprobado, falta entregarla"
        case "IN_USE": return "Prestada"
        default: return "Sin préstamo abierto"
        }
    }

    /// Quién la tiene y, si hay folio, el folio en el renglón de abajo.
    /// Antes iban juntos: «La tiene Juan Pérez · AN-0123». Nil si está libre.
    /// El kit sigue en un renglón: «En el kit de Ana López».
    static func quienLaTiene(_ r: HerramientaPorCodigo) -> String? {
        if let p = r.prestamo {
            let quien = p.usuario?.nombre?.nilSiVacio ?? "alguien"
            let verbo = p.status == "IN_USE" ? "La tiene" : "La pidió"
            return ["\(verbo) \(quien)", p.activity?.anNumber?.nilSiVacio].compactMap { $0 }.joined(separator: "\n")
        }
        guard let kit = r.kit else { return nil }
        return "En el kit de \(kit.user?.nombre?.nilSiVacio ?? "alguien")"
    }

    /// Nombre y modelo en una línea («Multímetro · Fluke 117»): para los avisos
    /// («Salida registrada: …»), donde un salto de renglón no cabe.
    static func nombreHerramienta(_ r: HerramientaPorCodigo) -> String {
        let partes = partesDelNombre(r)
        return partes.isEmpty ? "Herramienta" : partes.joined(separator: " · ")
    }

    /// El mismo nombre para el título de la tarjeta: el modelo en el renglón de abajo.
    static func nombreHerramientaRenglones(_ r: HerramientaPorCodigo) -> String {
        let partes = partesDelNombre(r)
        return partes.isEmpty ? "Herramienta" : partes.joined(separator: "\n")
    }

    private static func partesDelNombre(_ r: HerramientaPorCodigo) -> [String] {
        [r.item?.toolName?.nilSiVacio, r.item?.model?.nilSiVacio].compactMap { $0 }
    }

    /// Código y serie, un dato por renglón. Antes iban juntos: «MUL-12345 · Serie …».
    static func codigoYSerie(_ r: HerramientaPorCodigo) -> String {
        [r.codigo?.nilSiVacio, r.item?.serialNumber?.nilSiVacio.map { "Serie \($0)" }]
            .compactMap { $0 }
            .joined(separator: "\n")
    }

    static let permisoGenerico = "No tienes permisos para esta acción"

    /// Un 403 explicado: qué no puede hacer y a quién pedírselo. Si el servidor dio un
    /// motivo propio (p. ej. «Solo almacén entrega herramientas»), se respeta.
    static func textoSinPermiso(_ accion: String, servidor: String?) -> String {
        var propio = (servidor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        while propio.hasSuffix(".") { propio.removeLast() }
        let generico = propio.isEmpty
            || propio.caseInsensitiveCompare(permisoGenerico) == .orderedSame
            || propio.lowercased().hasPrefix("sin permisos")
            || propio.lowercased().hasPrefix("forbidden")
        let base = "Tu usuario no tiene permiso para \(accion). Pídele a un administrador que te lo active."
        return generico ? base : "\(propio). \(base)"
    }

    /// Código HTTP del error, si vino del servidor.
    static func codigoHttp(_ error: Error) -> Int? {
        if case .http(let code, _)? = error as? ApiError { return code }
        return nil
    }

    /// Mensaje del servidor de un error HTTP (sin traducir), para explicar un 403.
    static func mensajeServidor(_ error: Error) -> String? {
        if case .http(_, let body)? = error as? ApiError { return ApiError.parseServerErrorBody(body) }
        return nil
    }

    /// Texto para la persona: un 403 dice qué no puede hacer y a quién pedirlo; lo demás,
    /// el mensaje de siempre.
    static func mensaje(_ error: Error, accion: String, fallback: String) -> String {
        if codigoHttp(error) == 403 {
            return textoSinPermiso(accion, servidor: mensajeServidor(error))
        }
        return error.toUserMessage(fallback: fallback)
    }

    // MARK: Escáner único

    /// Dónde se busca un código: etiqueta de herramienta o artículo de almacén.
    enum Fuente: Equatable {
        case herramienta
        case articulo
    }

    static let noEsHerramienta = "No es una herramienta registrada."

    /// Qué se busca y en qué orden. Quien no puede abrir Almacén solo busca herramientas,
    /// como siempre. Quien sí: forma de etiqueta (`MUL-12345`) → herramienta y luego
    /// artículo; cualquier otro código → artículo y luego herramienta (una herramienta
    /// puede traer el código de barras del fabricante, y sin esa segunda búsqueda se
    /// ofrecería darla de alta como artículo). Espejo de `EscaneoRules.ordenDeBusqueda`.
    static func ordenDeBusqueda(_ valor: String?, puedeAbrirAlmacen: Bool) -> [Fuente] {
        guard puedeAbrirAlmacen else { return [.herramienta] }
        return CodigoBarras.esFormaEtiquetaHerramienta(valor) ? [.herramienta, .articulo] : [.articulo, .herramienta]
    }

    /// Por qué no se puede buscar; nil si se puede. Se valida como lo primero que se va a buscar.
    static func motivoInvalido(_ valor: String?, puedeAbrirAlmacen: Bool) -> String? {
        ordenDeBusqueda(valor, puedeAbrirAlmacen: puedeAbrirAlmacen).first == .herramienta
            ? CodigoBarras.motivoEtiquetaInvalida(valor)
            : CodigoBarras.motivoInvalido(valor)
    }

    /// El código tal como lo espera cada búsqueda: la etiqueta en mayúsculas, el artículo tal cual.
    static func codigoPara(_ fuente: Fuente, _ valor: String?) -> String {
        switch fuente {
        case .herramienta: return CodigoBarras.normalizarEtiquetaHerramienta(valor)
        case .articulo: return CodigoBarras.limpiar(valor)
        }
    }

    /// Busca `valor` en el orden de `ordenDeBusqueda`. Un 404 pasa a la siguiente búsqueda;
    /// un 403 también (p. ej. alguien de almacén sin permiso de herramientas), salvo que
    /// todas den 403: entonces el problema es el permiso y se lanza ese error. Cualquier
    /// otro fallo (red, 5xx) se lanza tal cual: no es «no encontrado». Las búsquedas
    /// llegan de fuera para que la regla no dependa del API. Espejo de `EscaneoRules.resolver`.
    static func resolver(
        _ valor: String,
        puedeAbrirAlmacen: Bool,
        buscarHerramienta: (String) async throws -> HerramientaPorCodigo,
        buscarArticulo: (String) async throws -> ProductoPorCodigo
    ) async throws -> ResultadoEscaneo {
        let orden = ordenDeBusqueda(valor, puedeAbrirAlmacen: puedeAbrirAlmacen)
        var primerProhibido: Error?
        var noEncontrados = 0
        var articuloProhibido = false
        for fuente in orden {
            let codigo = codigoPara(fuente, valor)
            do {
                switch fuente {
                case .herramienta: return .herramienta(try await buscarHerramienta(codigo))
                case .articulo: return .articulo(try await buscarArticulo(codigo))
                }
            } catch {
                let http = codigoHttp(error)
                if http == 404 {
                    noEncontrados += 1
                } else if http == 403 {
                    if primerProhibido == nil { primerProhibido = error }
                    if fuente == .articulo { articuloProhibido = true }
                } else {
                    throw error
                }
            }
        }
        if noEncontrados == 0, let prohibido = primerProhibido { throw prohibido }
        let buscaArticulo = orden.contains(.articulo)
        return .noEncontrado(
            codigo: codigoPara(buscaArticulo ? .articulo : .herramienta, valor),
            puedeDarDeAlta: buscaArticulo && !articuloProhibido && CodigoBarras.motivoInvalido(valor) == nil
        )
    }

    /// Título del escáner (tarjeta y cámara) según la pantalla y si la persona abre Almacén.
    static func tituloEscaner(enAlmacen: Bool, puedeAbrirAlmacen: Bool) -> String {
        if enAlmacen { return "Escanear artículo o herramienta" }
        return puedeAbrirAlmacen ? "Escanear herramienta o artículo" : "Escanear herramienta"
    }

    static func subtituloEscaner(enAlmacen: Bool, puedeAbrirAlmacen: Bool) -> String {
        if enAlmacen || puedeAbrirAlmacen {
            return "Lee el código de barras o la etiqueta (o escríbelo): de un artículo ves existencias y "
                + "registras entradas o salidas; de una herramienta, quién la tiene."
        }
        return "Lee la etiqueta NEXARA de la herramienta (o escribe su código) para ver quién la tiene."
    }

    /// Etiqueta del campo para teclear el código.
    static func etiquetaCampoEscaner(puedeAbrirAlmacen: Bool) -> String {
        puedeAbrirAlmacen ? "Código de barras o etiqueta" : "Código de la etiqueta"
    }
}
