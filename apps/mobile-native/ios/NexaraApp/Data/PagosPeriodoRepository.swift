import Foundation

// Pagar la nómina de cuándo a cuándo (`employee-payments/periodos`, `docs/RECIBOS-NOMINA.md`) — espejo de
// `PagosPeriodoApi.kt`. Solo dirección. El importe lo calcula el servidor; la app manda el total que la persona vio y él
// contesta 409 si ya no cuadra o esos días ya se pagaron.

/// Lo que pasó en el periodo; el recibo lleva los mismos datos.
struct AsistenciaNomina: Decodable, Hashable {
    var diasEsperados: Int?
    var diasTrabajados: Int?
    var faltasInjustificadas: Int?
    var faltasJustificadas: Int?
    var vacaciones: Int?
    var permisos: Int?
    var retardos: Int?
    var minutosTarde: Int?
    var salidasAntes: Int?
    var minutosAntes: Int?
    var minutosEsperados: Int?
    var minutosTrabajados: Int?
    var minutosExtraAprobados: Int?
    /// Festivos que trabajó y se pagan aparte; el servidor viejo no lo manda.
    var festivosTrabajados: Int?
}

struct ReciboDePeriodo: Decodable, Hashable {
    var id: Int?
    var folio: String?
    var estado: String?
}

struct PagoDePeriodo: Decodable, Hashable {
    var id: Int?
    var titulo: String?
    var total: Double?
    var forma: String?
    var fecha: String?
    var pagadoPor: String?
    var recibo: ReciboDePeriodo?
}

/// Algún día del rango ya está pagado, por semana, por la lista o por otro periodo.
struct YaPagado: Decodable, Hashable {
    /// `periodo` · `semana` · `lista`.
    var tipo: String?
    var id: Int?
    var desde: String?
    var hasta: String?
    var texto: String?
}

struct FilaPeriodo: Decodable, Hashable, Identifiable {
    var userId: Int
    var nombre: String?
    var puesto: String?
    var avatarUrl: String?
    var total: Double?
    var sinSueldo: Bool?
    var asistencia: AsistenciaNomina?
    var sugeridos: Int?
    var pagado: YaPagado?
    var pago: PagoDePeriodo?

    var id: Int { userId }
}

struct TotalesPeriodo: Decodable, Hashable {
    var porPagar: Double?
    var personas: Int?
    var pagado: Double?
    var pagadas: Int?
}

struct EquipoPeriodo: Decodable {
    var hoy: String?
    var filas: [FilaPeriodo]?
    var totales: TotalesPeriodo?
}

struct DescuentoSugerido: Decodable, Hashable {
    var fecha: String?
    var concepto: String?
    var monto: Double?
}

/// Un día del periodo: `lugar` dice qué pasó («Falta», «Falta justificada», «Descanso»…).
struct DiaDeNomina: Decodable {
    var fecha: String?
    var lugar: String?
}

struct PersonaPeriodo: Decodable {
    var userId: Int?
    var nombre: String?
    var renglones: [ReciboRenglon]?
    var total: Double?
    var asistencia: AsistenciaNomina?
    var sugeridos: [DescuentoSugerido]?
    var dias: [DiaDeNomina]?
    var avisos: [String]?
    var pagado: YaPagado?
    var historial: [PagoDePeriodo]?
}

/// Lo que la persona decidió pagar.
struct PagoPorRegistrar {
    let userId: Int
    let periodo: PeriodoNomina
    let forma: String
    let fecha: String
    let centavos: Int
    let descontar: Set<String>
    let ajusteCentavos: Int
    let motivoAjuste: String
    let comprobante: ComprobanteAdjunto?
}

/// Nada se encola ni se enseña de lo guardado: una cuenta vieja haría pagar mal o dos veces.
final class PagosPeriodoRepository {
    static let shared = PagosPeriodoRepository()

    private init() {}

    private let base = "employee-payments/periodos"

    private struct Vacio: Encodable {}

    private struct Anular: Encodable {
        let motivo: String
    }

    private struct Pagado: Decodable {
        var aviso: String?
    }

    func equipo(_ p: PeriodoNomina) async throws -> EquipoPeriodo {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get(base, query: ["desde": p.desde, "hasta": p.hasta])
        return try JSONDecoder().decode(EquipoPeriodo.self, from: data)
    }

    func persona(_ userId: Int, _ p: PeriodoNomina) async throws -> PersonaPeriodo {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get(
            base + "/persona",
            query: ["userId": String(userId), "desde": p.desde, "hasta": p.hasta]
        )
        return try JSONDecoder().decode(PersonaPeriodo.self, from: data)
    }

    /// Transferencia y depósito piden comprobante; efectivo no. Devuelve lo que faltó («se pagó, pero…»), si algo faltó.
    func pagar(_ pago: PagoPorRegistrar) async throws -> String? {
        try await CoreRepository.requireOnline()
        var campos = [
            "userId": String(pago.userId),
            "desde": pago.periodo.desde,
            "hasta": pago.periodo.hasta,
            "forma": pago.forma,
            "fecha": pago.fecha,
            "total": PagoPeriodoReglas.decimal(pago.centavos),
            "descontar": pago.descontar.sorted().joined(separator: ","),
        ]
        if pago.ajusteCentavos != 0 {
            campos["ajusteMonto"] = PagoPeriodoReglas.decimal(pago.ajusteCentavos)
            campos["ajusteMotivo"] = pago.motivoAjuste.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        var archivos: [(field: String, data: Data, fileName: String, mimeType: String)] = []
        if let comprobante = pago.comprobante { archivos.append(comprobante.parte(campo: "comprobante")) }
        let data = try await ApiClient.shared.uploadMultipartFiles(base, fields: campos, files: archivos)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return (try? JSONDecoder().decode(Pagado.self, from: data))?.aviso
    }

    func emitirRecibo(_ id: Int) async throws {
        try await enviar("\(id)/recibo", Vacio())
    }

    func anular(_ id: Int, motivo: String) async throws {
        try await enviar("\(id)/anular", Anular(motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    private func enviar<T: Encodable>(_ ruta: String, _ cuerpo: T) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("\(base)/\(ruta)", body: cuerpo)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}
