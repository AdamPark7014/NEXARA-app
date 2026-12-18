import Foundation

// Comprobar un viático con fotos de tickets (Adam, 18-12-2026): la API lee cada ticket con IA, lo compara contra lo
// entregado y dice «te faltan $X por comprobar» hasta «ya comprobaste todos tus gastos, gracias». La app solo pinta lo
// que la API calcula. Espejo de `ComprobacionTicketsRules.kt` (Android) y `ComprobarConTickets.tsx` (web).

/// Número que puede llegar como 12.5 o como "12.50" (los Decimal de Prisma salen como texto).
private func numeroFlexible<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ k: K) -> Double? {
    if let d = try? c.decode(Double.self, forKey: k) { return d }
    if let s = try? c.decode(String.self, forKey: k) { return Double(s) }
    return nil
}

struct AvanceComprobacion: Decodable, Hashable {
    var entregado: Double = 0
    var comprobado: Double = 0
    var aprobado: Double = 0
    var enRevision: Int = 0
    var falta: Double = 0
    var excedente: Double = 0
    var porcentaje: Double = 0
    var completo: Bool = false
    var mensaje: String?

    private enum CodingKeys: String, CodingKey {
        case entregado, comprobado, aprobado, enRevision, falta, excedente, porcentaje, completo, mensaje
    }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        entregado = numeroFlexible(c, .entregado) ?? 0
        comprobado = numeroFlexible(c, .comprobado) ?? 0
        aprobado = numeroFlexible(c, .aprobado) ?? 0
        enRevision = (try? c.decode(Int.self, forKey: .enRevision)) ?? 0
        falta = numeroFlexible(c, .falta) ?? 0
        excedente = numeroFlexible(c, .excedente) ?? 0
        porcentaje = numeroFlexible(c, .porcentaje) ?? 0
        completo = (try? c.decode(Bool.self, forKey: .completo)) ?? false
        mensaje = try? c.decode(String.self, forKey: .mensaje)
    }
}

struct TicketComprobacion: Decodable, Identifiable, Hashable {
    var id: Int = 0
    var monto: Double = 0
    var tipo: String?
    var estado: String?
    var comercio: String?
    var fechaHora: String?
    var motivoRechazo: String?
    var dudas: [String] = []

    private enum CodingKeys: String, CodingKey {
        case id, monto, tipo, estado, comercio, fechaHora, motivoRechazo, dudas
    }

    init(id: Int, monto: Double, tipo: String? = nil, estado: String? = nil, motivoRechazo: String? = nil, dudas: [String] = []) {
        self.id = id
        self.monto = monto
        self.tipo = tipo
        self.estado = estado
        self.motivoRechazo = motivoRechazo
        self.dudas = dudas
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = (try? c.decode(Int.self, forKey: .id)) ?? 0
        monto = numeroFlexible(c, .monto) ?? 0
        tipo = try? c.decode(String.self, forKey: .tipo)
        estado = try? c.decode(String.self, forKey: .estado)
        comercio = try? c.decode(String.self, forKey: .comercio)
        fechaHora = try? c.decode(String.self, forKey: .fechaHora)
        motivoRechazo = try? c.decode(String.self, forKey: .motivoRechazo)
        dudas = (try? c.decode([String].self, forKey: .dudas)) ?? []
    }
}

struct ComprobacionViatico: Decodable, Hashable {
    var viaticoId: Int = 0
    var puedeSubir: Bool = false
    var iaDisponible: Bool = false
    var avance = AvanceComprobacion()
    var tickets: [TicketComprobacion] = []

    private enum CodingKeys: String, CodingKey { case viaticoId, puedeSubir, iaDisponible, avance, tickets }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        viaticoId = (try? c.decode(Int.self, forKey: .viaticoId)) ?? 0
        puedeSubir = (try? c.decode(Bool.self, forKey: .puedeSubir)) ?? false
        iaDisponible = (try? c.decode(Bool.self, forKey: .iaDisponible)) ?? false
        avance = (try? c.decode(AvanceComprobacion.self, forKey: .avance)) ?? AvanceComprobacion()
        tickets = (try? c.decode([TicketComprobacion].self, forKey: .tickets)) ?? []
    }
}

/// Respuesta al subir un ticket. `queued` = sin señal, se manda después.
struct TicketSubido: Decodable {
    var monto: Double = 0
    var dudas: [String] = []
    var avance: AvanceComprobacion?
    var queued: Bool = false

    private enum CodingKeys: String, CodingKey { case monto, dudas, avance, queued }

    init(monto: Double = 0, avance: AvanceComprobacion? = nil, queued: Bool = false) {
        self.monto = monto
        self.avance = avance
        self.queued = queued
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        monto = numeroFlexible(c, .monto) ?? 0
        dudas = (try? c.decode([String].self, forKey: .dudas)) ?? []
        avance = try? c.decode(AvanceComprobacion.self, forKey: .avance)
        queued = (try? c.decode(Bool.self, forKey: .queued)) ?? false
    }
}

/// Palabras y formato; las cuentas son de la API.
enum ComprobacionTicketsReglas {
    /// Código con el que la API pide escribir el total porque la IA no lo leyó.
    static let sinTotal = "TICKET_SIN_TOTAL"

    /// Pesos de la API → «$1,234.50».
    static func pesos(_ monto: Double) -> String {
        Dinero.pesos(Int((monto * 100).rounded()))
    }

    static func estado(_ estado: String?) -> (texto: String, tono: NxTone) {
        switch (estado ?? "").uppercased() {
        case "PENDIENTE": return ("En revisión", .warning)
        case "APROBADO", "NO_FACTURABLE": return ("Aprobado", .success)
        case "FACTURADO": return ("Facturado", .success)
        case "RECHAZADO": return ("Rechazado", .danger)
        default: return (estado ?? "—", .neutral)
        }
    }

    static func tipo(_ tipo: String?) -> String {
        switch (tipo ?? "").uppercased() {
        case "GASOLINA": return "Gasolina"
        case "CASETA": return "Caseta"
        case "COMIDA": return "Comida"
        case "HOSPEDAJE": return "Hotel"
        case "ESTACIONAMIENTO": return "Estacionamiento"
        default: return "Gasto"
        }
    }

    /// Texto bajo un ticket: por qué se rechazó o qué tiene que revisar administración.
    static func nota(_ t: TicketComprobacion) -> String? {
        let estado = (t.estado ?? "").uppercased()
        if estado == "RECHAZADO", let motivo = t.motivoRechazo, !motivo.isEmpty {
            return "Rechazado: \(motivo). Sube otro en su lugar."
        }
        if estado == "PENDIENTE", !t.dudas.isEmpty {
            return "Por revisar: " + t.dudas.joined(separator: " ")
        }
        return nil
    }

    /// Lo que se dice al guardar un ticket.
    static func alGuardar(_ r: TicketSubido) -> String {
        if r.queued { return "Sin conexión: el ticket se sube al volver la señal." }
        if let avance = r.avance, avance.completo {
            return avance.mensaje ?? "Ya comprobaste todos tus gastos, gracias."
        }
        return ["Ticket de \(pesos(r.monto)) guardado.", r.avance?.mensaje].compactMap { $0 }.joined(separator: " ")
    }

    /// ¿El error es «la IA no leyó el total, escríbelo»?
    static func pideTotal(_ error: Error) -> Bool {
        if case ApiError.http(let code, let body) = error, code == 400 {
            return body?.contains(sinTotal) ?? false
        }
        return false
    }
}

final class ComprobacionTicketsRepository {
    static let shared = ComprobacionTicketsRepository()
    private let api = ApiClient.shared

    func comprobacion(viaticoId: Int) async throws -> ComprobacionViatico {
        let data = try await api.get("gestion-viaticos/viaticos/\(viaticoId)/comprobacion")
        do {
            return try JSONDecoder().decode(ComprobacionViatico.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Sube la foto; la API lee el total con IA. `centavos` solo cuando la API pidió escribirlo.
    func subir(viaticoId: Int, foto: CapturedGeoPhoto, centavos: Int?) async throws -> TicketSubido {
        var campos = ["viaticoId": String(viaticoId)]
        if let centavos { campos["monto"] = Dinero.textoApi(centavos) }
        let data = try await api.uploadMultipartFiles(
            "gestion-viaticos/tickets",
            fields: campos,
            files: [(field: "foto", data: foto.jpeg, fileName: "ticket.jpg", mimeType: "image/jpeg")]
        )
        if CoreRepository.isQueuedOffline(data) { return TicketSubido(queued: true) }
        do {
            return try JSONDecoder().decode(TicketSubido.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
