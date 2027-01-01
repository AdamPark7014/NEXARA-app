import Foundation

// Facturación en el teléfono: el mismo `accounting/invoices` de la web — espejo de `FacturasApi.kt` y `FacturasRepository.kt`.
// La API decide todo (saldos, si está vencida, si se puede timbrar); aquí solo se enseña. Todo opcional: un campo que el
// servidor deje de mandar no tumba la pantalla.

/// Un `Decimal` del servidor: llega como número o como texto.
struct NumeroDeApi: Decodable, Hashable, ExpressibleByStringLiteral {
    var texto: String

    init(stringLiteral valor: String) { texto = valor }

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let t = try? c.decode(String.self) {
            texto = t
        } else {
            texto = String(try c.decode(Double.self))
        }
    }
}

struct FacturasMeta: Decodable {
    var total: Int?
    var page: Int?
}

struct FacturasPagina: Decodable {
    var data: [Factura]?
    var meta: FacturasMeta?
}

/// Las cifras de arriba, sumadas por el servidor sobre todas las facturas.
struct FacturasResumen: Decodable {
    var facturado: NumeroDeApi?
    var cobrado: NumeroDeApi?
    var porCobrar: NumeroDeApi?
    /// De lo que falta cobrar en pesos, lo que ya pasó su fecha.
    var vencido: NumeroDeApi?
    /// Lo que falta cobrar en otra moneda: no se suma a los pesos.
    var otrasMonedas: [PorCobrarEnMoneda]?
}

struct PorCobrarEnMoneda: Decodable {
    var moneda: String?
    var porCobrar: NumeroDeApi?
}

/// Una factura: la misma forma en la lista y en la ficha (la ficha trae además lo que se puede hacer con ella).
struct Factura: Decodable, Hashable {
    var id: Int?
    var invoiceNumber: String?
    /// `ACCOUNTS_RECEIVABLE` (ingreso) o `ACCOUNTS_PAYABLE` (egreso).
    var type: String?
    var status: String?
    var issueDate: String?
    var dueDate: String?
    var totalAmount: NumeroDeApi?
    var paidAmount: NumeroDeApi?
    var currency: String?
    /// Pesos por unidad de la moneda; vacío si va en pesos o falta capturarlo.
    var exchangeRate: NumeroDeApi?
    var cfdiUuid: String?
    var cfdiUsage: String?
    var satPaymentMethod: String?
    var satPaymentForm: String?
    var isCancelled: Bool?
    var cancelRequestedAt: String?
    var esNotaCredito: Bool?
    var vencida: Bool?
    var receptorName: String?
    var receptorRfc: String?
    var receptorZipCode: String?
    var receptorRegime: String?
    var emisorName: String?
    var matchStatus: String?
    var matchNotes: String?
    var purchaseOrderId: Int?
    var goodsReceiptId: Int?
    var items: [FacturaConcepto]?
    var payments: [FacturaPago]?
    // Solo en la ficha
    var tieneXml: Bool?
    var tienePdf: Bool?
    var correoSugerido: String?
    var timbradoAtorado: Bool?
    /// Lo que el SAT pide y le falta; vacío o sin venir, se puede timbrar.
    var faltaParaTimbrar: [String]?
    var emailSentAt: String?
    var emailSentTo: String?
}

struct FacturaConcepto: Decodable, Hashable {
    var id: Int?
    var description: String?
    var quantity: NumeroDeApi?
    var unitPrice: NumeroDeApi?
    var subtotal: NumeroDeApi?
    var taxRate: NumeroDeApi?
    var discount: NumeroDeApi?
    var isrRetRate: NumeroDeApi?
    var ivaRetRate: NumeroDeApi?
    var satProductKey: String?
    var satUnitKey: String?
    var unitName: String?
}

struct FacturaPago: Decodable, Hashable {
    var id: Int?
    var amount: NumeroDeApi?
    var paymentDate: String?
    var method: String?
    var reference: String?
    var notes: String?
    var cfdiPaymentUuid: String?
}

struct FacturaCreada: Decodable {
    var id: Int?
    var invoiceNumber: String?
}

struct FacturaComplemento: Decodable {
    var cfdiPaymentUuid: String?
}

/// El pago siempre queda; si el complemento no se pudo timbrar, `complementStampWarning` dice por qué.
struct FacturaPagoRespuesta: Decodable {
    var complement: FacturaComplemento?
    var complementStampWarning: String?
}

/// De `cancel` llega `cancelacionPendiente`; de `cancel/refresh`, `resultado`: `cancelada`, `rechazada` o `en_espera`.
struct FacturaCancelacion: Decodable {
    var cancelacionPendiente: Bool?
    var resultado: String?
}

struct FacturaEnviada: Decodable {
    var enviadaA: String?
}

struct FacturaSat: Decodable {
    var estado: String?
    var esCancelable: String?
}

struct FacturasConexion: Decodable {
    /// `conectado`, `credenciales`, `sin_respuesta`, `sin_configurar`, `falta_sucursal` o `faltan_series`.
    var estado: String?
    var mensaje: String?
    var ambiente: String?
    var proveedor: String?
    var seriesFaltantes: [String]?
    var puedeCrearSeries: Bool?
}

struct FacturaEmisor: Decodable {
    var emisorRfc: String?
    var emisorName: String?
}

struct FacturaRfc: Decodable {
    var valid: Bool?
    var reason: String?
}

struct FacturaClientesPagina: Decodable {
    var data: [FacturaCliente]?
    var meta: FacturasMeta?
}

/// Cliente con los datos de su constancia, que rellenan el receptor.
struct FacturaCliente: Decodable {
    var id: Int?
    var name: String?
    var legalName: String?
    var taxId: String?
    var fiscalZipCode: String?
    var fiscalRegime: String?
}

struct FacturaProveedor: Decodable {
    var id: Int?
    var name: String?
    var rfc: String?
}

struct FacturaCuenta: Decodable {
    var id: Int?
    var name: String?
    var bankName: String?
}

// MARK: Lo que se manda (un `nil` no viaja)

struct FacturaConceptoCuerpo: Encodable {
    var description: String
    var quantity: Double
    var unitPrice: Double
    var taxRate: Double
    var satProductKey: String
    var satUnitKey: String
    var unitName: String
    var discount: Double?
    var isrRetRate: Double?
    var ivaRetRate: Double?
}

struct FacturaCuerpo: Encodable {
    /// Solo al crear.
    var type: String?
    var clientId: Int?
    var supplierId: Int?
    var issueDate: String
    var dueDate: String
    var receptorName: String
    var receptorRfc: String?
    var receptorZipCode: String?
    var receptorRegime: String?
    var cfdiUsage: String
    var satPaymentMethod: String
    var satPaymentForm: String
    /// Solo al corregir una que no va en pesos.
    var exchangeRate: Double?
    /// nil = los conceptos no se tocaron.
    var items: [FacturaConceptoCuerpo]?
}

struct FacturaPagoCuerpo: Encodable {
    var amount: Double
    var paymentDate: String
    var method: String
    var reference: String?
    var notes: String?
    var bankAccountId: Int?
    var stampComplement: Bool?
}

struct FacturaCancelarCuerpo: Encodable {
    var cancelReason: String
    var substitutionUuid: String?
}

struct FacturaNotaCuerpo: Encodable {
    var amount: Double?
    var reason: String?
}

struct FacturaEnviarCuerpo: Encodable {
    var email: String
    var cc: [String]
    var mensaje: String?
}

/// Facturación. Nada va a la cola de «sin conexión» (`ApiClient.isOnlineOnly`): timbrar, cancelar o cobrar encolado podría
/// repetirse o llegar tarde ante el SAT, así que sin señal se dice y no se hace.
final class FacturasRepository {
    static let shared = FacturasRepository()
    private init() {}

    private struct Vacio: Encodable {}
    private struct Eximir: Encodable { let notes: String }

    private static let base = "accounting/invoices"
    private static let porPagina = 100
    private static let maxPaginas = 20

    private func leer<T: Decodable>(_ tipo: T.Type, _ ruta: String, query: [String: String] = [:]) async throws -> T {
        let data = try await ApiClient.shared.get(ruta, query: query)
        return try JSONDecoder().decode(tipo, from: data)
    }

    private func mandar<T: Decodable, C: Encodable>(_ tipo: T.Type, _ ruta: String, _ cuerpo: C) async throws -> T {
        let data = try await ApiClient.shared.postJSON("\(Self.base)/\(ruta)", body: cuerpo, soloEnLinea: true)
        return try JSONDecoder().decode(tipo, from: data)
    }

    /// Sin leer la respuesta: lo que cambió se relee con la ficha.
    private func hacer<C: Encodable>(_ ruta: String, _ cuerpo: C) async throws {
        _ = try await ApiClient.shared.postJSON("\(Self.base)/\(ruta)", body: cuerpo, soloEnLinea: true)
    }

    func lista(pagina: Int = 1) async throws -> FacturasPagina {
        try await leer(FacturasPagina.self, Self.base, query: ["page": String(pagina), "limit": String(Self.porPagina)])
    }

    func resumen() async throws -> FacturasResumen { try await leer(FacturasResumen.self, "\(Self.base)/resumen") }

    func detalle(_ id: Int) async throws -> Factura { try await leer(Factura.self, "\(Self.base)/\(id)") }

    func guardar(_ id: Int?, _ cuerpo: FacturaCuerpo) async throws -> FacturaCreada {
        if let id {
            let data = try await ApiClient.shared.patchJSON("\(Self.base)/\(id)", body: cuerpo, soloEnLinea: true)
            return try JSONDecoder().decode(FacturaCreada.self, from: data)
        }
        let data = try await ApiClient.shared.postJSON(Self.base, body: cuerpo, soloEnLinea: true)
        return try JSONDecoder().decode(FacturaCreada.self, from: data)
    }

    func eliminar(_ id: Int) async throws { try await ApiClient.shared.delete("\(Self.base)/\(id)") }

    func timbrar(_ id: Int) async throws { try await hacer("\(id)/stamp", Vacio()) }

    func pagar(_ id: Int, _ cuerpo: FacturaPagoCuerpo) async throws -> FacturaPagoRespuesta {
        try await mandar(FacturaPagoRespuesta.self, "\(id)/payments", cuerpo)
    }

    func timbrarComplemento(_ pagoId: Int) async throws { try await hacer("payments/\(pagoId)/stamp-complement", Vacio()) }

    func cancelar(_ id: Int, _ cuerpo: FacturaCancelarCuerpo) async throws -> FacturaCancelacion {
        let data = try await ApiClient.shared.patchJSON("\(Self.base)/\(id)/cancel", body: cuerpo, soloEnLinea: true)
        return try JSONDecoder().decode(FacturaCancelacion.self, from: data)
    }

    func cancelarComplemento(_ pagoId: Int, _ cuerpo: FacturaCancelarCuerpo) async throws {
        _ = try await ApiClient.shared.patchJSON("\(Self.base)/payments/\(pagoId)/cancel-complement", body: cuerpo, soloEnLinea: true)
    }

    func revisarCancelacion(_ id: Int) async throws -> FacturaCancelacion {
        try await mandar(FacturaCancelacion.self, "\(id)/cancel/refresh", Vacio())
    }

    func notaDeCredito(_ id: Int, _ cuerpo: FacturaNotaCuerpo) async throws -> FacturaCreada {
        try await mandar(FacturaCreada.self, "\(id)/credit-note", cuerpo)
    }

    /// Con `pagoId`, el complemento de ese pago.
    func enviar(_ id: Int, pagoId: Int?, _ cuerpo: FacturaEnviarCuerpo) async throws -> FacturaEnviada {
        try await mandar(FacturaEnviada.self, pagoId.map { "payments/\($0)/send" } ?? "\(id)/send", cuerpo)
    }

    func estatusSat(_ id: Int) async throws -> FacturaSat { try await leer(FacturaSat.self, "\(Self.base)/\(id)/sat-status") }

    func cotejar(_ id: Int) async throws { try await hacer("\(id)/match/evaluate", Vacio()) }

    func eximirCotejo(_ id: Int) async throws { try await hacer("\(id)/match/waive", Eximir(notes: "Eximido desde la app")) }

    /// `tipo` es `pdf` o `xml`.
    func documento(_ id: Int, pagoId: Int?, tipo: String) async throws -> Data {
        let ruta = pagoId.map { "payments/\($0)" } ?? String(id)
        return try await ApiClient.shared.getBinary("\(Self.base)/\(ruta)/\(tipo)")
    }

    /// ¿Contesta el servicio de timbrado? `forzar` no usa lo que el servidor tenía guardado.
    func conexion(forzar: Bool = false) async throws -> FacturasConexion {
        try await leer(FacturasConexion.self, "\(Self.base)/pac-conexion", query: forzar ? ["forzar": "1"] : [:])
    }

    func crearSeries() async throws -> FacturasConexion { try await mandar(FacturasConexion.self, "pac-series", Vacio()) }

    func emisor() async throws -> FacturaEmisor { try await leer(FacturaEmisor.self, "\(Self.base)/issuer-profile") }

    func validarRfc(_ rfc: String) async throws -> FacturaRfc {
        // Sin codificar: `ApiClient` ya codifica la ruta (la Ñ y el & son letras válidas de un RFC).
        try await leer(FacturaRfc.self, "\(Self.base)/sat/validate-rfc/\(rfc)")
    }

    /// Todos los clientes: uno que faltara no se podría elegir.
    func clientes() async throws -> [FacturaCliente] {
        var todos: [FacturaCliente] = []
        for pagina in 1...Self.maxPaginas {
            let r = try await leer(
                FacturaClientesPagina.self, "ventas/clientes", query: ["page": String(pagina), "limit": String(Self.porPagina)]
            )
            let lote = r.data ?? []
            todos += lote
            if lote.count < Self.porPagina || todos.count >= (r.meta?.total ?? Int.max) { break }
        }
        return todos
    }

    func proveedores() async throws -> [FacturaProveedor] {
        try await leer([FacturaProveedor].self, "procurement/purchase-orders/suppliers")
    }

    /// Quien factura no siempre ve bancos: sin permiso no hay cuentas que ofrecer y el campo no sale.
    func cuentas() async -> [FacturaCuenta] {
        (try? await leer([FacturaCuenta].self, "accounting/banking/accounts")) ?? []
    }
}

extension Error {
    /// El mensaje que se enseña. En los 5xx la app dice «Error del servidor», pero aquí el servidor explica qué pasó con el
    /// timbrado o con el correo («Facturama no contesta…»), y eso es justo lo que quien factura necesita leer.
    func mensajeDeFactura(_ porOmision: String) -> String {
        if let api = self as? ApiError, case .http(let codigo, let cuerpo) = api, (500...599).contains(codigo),
           let explicado = FacturasReglas.mensajeDeCaida(cuerpo) {
            return explicado
        }
        return toUserMessage(fallback: porOmision)
    }
}
