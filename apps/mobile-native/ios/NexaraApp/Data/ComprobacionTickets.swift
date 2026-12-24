import Foundation
import UIKit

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
    /// Cuánto va aprobado, en revisión y cuánto falta, ya escrito por la API.
    var desglose: String?

    private enum CodingKeys: String, CodingKey {
        case entregado, comprobado, aprobado, enRevision, falta, excedente, porcentaje, completo, mensaje, desglose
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
        desglose = try? c.decode(String.self, forKey: .desglose)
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
    var fotoUrl: String?
    /// Este papel es respaldo de ese ticket (voucher y nota del mismo gasto): se guarda y no suma.
    var respaldoDeId: Int?
    /// El ticket con el que podría ser el mismo gasto (mismo importe); nulo si no hay duda.
    var mismoGastoQue: Int?
    /// El número impreso en el ticket (folio, comprobante, operación), si se leyó.
    var folio: String?
    /// Ya está en otro viático, y con cuál se repite: no suma hasta que administración diga que es otro gasto.
    var yaEstaEn: String?
    /// Lo que quien mira puede hacer con él: lo decide la API.
    var puedeAprobar = false
    var puedeCorregir = false
    var puedeQuitar = false
    var puedeJuntar = false
    var puedeSeparar = false

    private enum CodingKeys: String, CodingKey {
        // La API manda el comercio en `estacionComercio`; `comercio` se queda por si acaso.
        case id, monto, tipo, estado, comercio, estacionComercio, fechaHora, motivoRechazo, dudas, fotoUrl
        case folio = "folioTicket"
        case respaldoDeId, mismoGastoQue, yaEstaEn, puedeAprobar, puedeCorregir, puedeQuitar, puedeJuntar, puedeSeparar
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
        comercio = (try? c.decode(String.self, forKey: .estacionComercio)) ?? (try? c.decode(String.self, forKey: .comercio))
        fechaHora = try? c.decode(String.self, forKey: .fechaHora)
        motivoRechazo = try? c.decode(String.self, forKey: .motivoRechazo)
        dudas = (try? c.decode([String].self, forKey: .dudas)) ?? []
        fotoUrl = try? c.decode(String.self, forKey: .fotoUrl)
        respaldoDeId = try? c.decode(Int.self, forKey: .respaldoDeId)
        mismoGastoQue = try? c.decode(Int.self, forKey: .mismoGastoQue)
        folio = try? c.decode(String.self, forKey: .folio)
        yaEstaEn = try? c.decode(String.self, forKey: .yaEstaEn)
        puedeAprobar = (try? c.decode(Bool.self, forKey: .puedeAprobar)) ?? false
        puedeCorregir = (try? c.decode(Bool.self, forKey: .puedeCorregir)) ?? false
        puedeQuitar = (try? c.decode(Bool.self, forKey: .puedeQuitar)) ?? false
        puedeJuntar = (try? c.decode(Bool.self, forKey: .puedeJuntar)) ?? false
        puedeSeparar = (try? c.decode(Bool.self, forKey: .puedeSeparar)) ?? false
    }
}

struct ComprobacionViatico: Decodable, Hashable {
    var viaticoId: Int = 0
    var puedeSubir: Bool = false
    var iaDisponible: Bool = false
    /// Quien mira revisa los tickets de este viático (no es quien gastó).
    var puedeRevisar: Bool = false
    /// La foto suelta de un viático de antes, que nadie ha registrado con su importe.
    var fotoDeAntes: String?
    var puedeRegistrarFoto: Bool = false
    var avance = AvanceComprobacion()
    var tickets: [TicketComprobacion] = []

    private enum CodingKeys: String, CodingKey { case viaticoId, puedeSubir, iaDisponible, puedeRevisar, fotoDeAntes, puedeRegistrarFoto, avance, tickets }

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        viaticoId = (try? c.decode(Int.self, forKey: .viaticoId)) ?? 0
        puedeSubir = (try? c.decode(Bool.self, forKey: .puedeSubir)) ?? false
        iaDisponible = (try? c.decode(Bool.self, forKey: .iaDisponible)) ?? false
        puedeRevisar = (try? c.decode(Bool.self, forKey: .puedeRevisar)) ?? false
        fotoDeAntes = try? c.decode(String.self, forKey: .fotoDeAntes)
        puedeRegistrarFoto = (try? c.decode(Bool.self, forKey: .puedeRegistrarFoto)) ?? false
        avance = (try? c.decode(AvanceComprobacion.self, forKey: .avance)) ?? AvanceComprobacion()
        tickets = (try? c.decode([TicketComprobacion].self, forKey: .tickets)) ?? []
    }
}

/// El total que la IA leyó en la foto suelta (nulo si no pudo) y qué hacer con él. Solo lo propone.
struct LecturaDeFoto: Decodable, Hashable {
    var importe: Double?
    var mensaje: String?

    private enum CodingKeys: String, CodingKey { case importe, mensaje }

    init(importe: Double? = nil, mensaje: String? = nil) {
        self.importe = importe
        self.mensaje = mensaje
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        importe = numeroFlexible(c, .importe)
        mensaje = try? c.decode(String.self, forKey: .mensaje)
    }
}

/// Respuesta al subir un ticket. `queued` = sin señal, se manda después.
struct TicketSubido: Decodable {
    var monto: Double = 0
    var dudas: [String] = []
    var avance: AvanceComprobacion?
    var queued: Bool = false
    /// Quedó como respaldo de otro ticket: es el mismo gasto y no se sumó.
    var respaldoDeId: Int?
    /// La misma foto ya estaba subida (un reenvío): no se guardó otra vez.
    var yaEstaba: Bool = false

    private enum CodingKeys: String, CodingKey { case monto, dudas, avance, queued, respaldoDeId, yaEstaba }

    init(monto: Double = 0, avance: AvanceComprobacion? = nil, queued: Bool = false, dudas: [String] = [], respaldoDeId: Int? = nil, yaEstaba: Bool = false) {
        self.monto = monto
        self.avance = avance
        self.queued = queued
        self.dudas = dudas
        self.respaldoDeId = respaldoDeId
        self.yaEstaba = yaEstaba
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        monto = numeroFlexible(c, .monto) ?? 0
        dudas = (try? c.decode([String].self, forKey: .dudas)) ?? []
        avance = try? c.decode(AvanceComprobacion.self, forKey: .avance)
        queued = (try? c.decode(Bool.self, forKey: .queued)) ?? false
        respaldoDeId = try? c.decode(Int.self, forKey: .respaldoDeId)
        yaEstaba = (try? c.decode(Bool.self, forKey: .yaEstaba)) ?? false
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
        case "RESPALDO": return ("No se suma", .neutral)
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

    /// Bajo el total de la foto suelta: que se está leyendo, qué leyó la IA o por qué «Aprobar» está apagado.
    static func notaDeLectura(leyendo: Bool, lectura: LecturaDeFoto?, centavos: Int) -> String? {
        if leyendo { return "Leyendo el total de la foto… Si prefieres, escríbelo." }
        guard let importe = lectura?.importe else {
            if centavos > 0 { return nil }
            let mensaje = lectura?.mensaje ?? ""
            return mensaje.isEmpty ? "Escribe el total para aprobar." : mensaje
        }
        if centavos <= 0 { return "Escribe el total para aprobar." }
        if Int((importe * 100).rounded()) != centavos { return "La IA leyó \(pesos(importe)). Se aprueba con lo que escribiste." }
        return lectura?.mensaje
    }

    /// Lo que se dice al guardar un ticket.
    static func alGuardar(_ r: TicketSubido) -> String {
        if r.queued { return "Sin conexión: el ticket se sube al volver la señal." }
        // Un reenvío de la misma foto, u otro papel del mismo gasto: no se sumó, y la API dice por qué.
        if noSumo(r) { return r.dudas.isEmpty ? "Ese papel ya estaba: no se sumó otra vez." : r.dudas.joined(separator: " ") }
        if let avance = r.avance, avance.completo {
            return avance.mensaje ?? "Ya comprobaste todos tus gastos, gracias."
        }
        return ["Ticket de \(pesos(r.monto)) guardado.", r.avance?.mensaje].compactMap { $0 }.joined(separator: " ")
    }

    /// Comprobado sin pasarse: si los tickets suman más que lo entregado, no se pinta como terminado.
    static func cuadra(_ a: AvanceComprobacion) -> Bool { a.completo && a.excedente <= 0 }

    /// El papel se guardó (o ya estaba) pero no se sumó a lo comprobado.
    static func noSumo(_ r: TicketSubido) -> Bool { r.yaEstaba || r.respaldoDeId != nil }

    /// Varios tickets de un mismo escaneo: cuántos se guardaron y cuánto falta (del último avance). `sinSumar`: los que
    /// resultaron otro papel de un gasto ya subido.
    static func alGuardarVarios(_ guardados: Int, _ ultimo: TicketSubido, sinSumar: Int = 0) -> String {
        if guardados <= 1 || ultimo.queued { return alGuardar(ultimo) }
        if sinSumar > 0 {
            let resto = sinSumar == 1
                ? "1 es del mismo gasto que otro y no se sumó."
                : "\(sinSumar) son del mismo gasto que otro y no se sumaron."
            return ["Se guardaron \(guardados) papeles; \(resto)", ultimo.avance?.mensaje].compactMap { $0 }.joined(separator: " ")
        }
        return ["Se guardaron \(guardados) tickets.", ultimo.avance?.mensaje].compactMap { $0 }.joined(separator: " ")
    }

    /// Un gasto con los papeles que lo respaldan: el voucher y la nota van juntos y cuentan una vez.
    struct Gasto: Identifiable {
        let ticket: TicketComprobacion
        let respaldos: [TicketComprobacion]
        var id: Int { ticket.id }
    }

    /// Los papeles agrupados por gasto. Un respaldo cuyo ticket no venga se enseña suelto: no se esconde nada.
    static func gastos(_ tickets: [TicketComprobacion]) -> [Gasto] {
        let ids = Set(tickets.map(\.id))
        func esRespaldo(_ t: TicketComprobacion) -> Bool { t.respaldoDeId.map { ids.contains($0) } ?? false }
        return tickets.filter { !esRespaldo($0) }.map { t in
            Gasto(ticket: t, respaldos: tickets.filter { esRespaldo($0) && $0.respaldoDeId == t.id })
        }
    }

    static func nombre(_ t: TicketComprobacion) -> String {
        let comercio = (t.comercio ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return comercio.isEmpty ? tipo(t.tipo) : comercio
    }

    /// El día del ticket en México: la API manda la hora en UTC y después de las 6 de la tarde ya es el día siguiente.
    static func dia(_ fechaHora: String?) -> String? {
        guard let texto = fechaHora, !texto.isEmpty else { return nil }
        guard let leida = FechaMexico.leer(texto) else { return String(texto.prefix(10)) }
        let c = FechaMexico.calendario.dateComponents([.year, .month, .day], from: leida.fecha)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// «Cuesta lo mismo que «Gasolinera» del 2026-12-20. ¿Es el mismo gasto?» — nulo si no hay nada que preguntar.
    static func pregunta(_ t: TicketComprobacion, _ todos: [TicketComprobacion]) -> String? {
        // Con cuál se repite ya lo dice la duda del ticket.
        if !(t.yaEstaEn ?? "").isEmpty { return "¿Es el mismo ticket que ya está en el otro viático?" }
        guard t.puedeJuntar, let otro = todos.first(where: { $0.id == t.mismoGastoQue }) else { return nil }
        let dia = dia(otro.fechaHora).map { " del \($0)" } ?? ""
        let parecido = pesos(otro.monto) == pesos(t.monto) ? "Cuesta lo mismo que" : "Trae el mismo número que"
        return "\(parecido) «\(nombre(otro))»\(dia). ¿Es el mismo gasto?"
    }

    /// El motivo que lee quien subió la foto, a partir de lo que preguntó la API.
    static func motivoDeRepetido(_ aviso: String) -> String {
        guard aviso.hasPrefix("Este ticket ya está") else { return "Es el mismo gasto que otro ticket ya aprobado en este viático" }
        let primera = aviso.components(separatedBy: ". ").first ?? aviso
        return primera.hasSuffix(".") ? String(primera.dropLast()) : primera
    }

    /// El motivo de un rechazo lo lee quien subió el ticket; la API pide al menos 3 letras.
    static func motivoValido(_ motivo: String) -> Bool {
        motivo.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3
    }

    /// Un PDF se abre como PDF; lo demás que se sube como ticket es una foto.
    static func esPdf(_ url: String?) -> Bool { extensionDe(url) == "pdf" }

    /// Nombre del archivo al guardarlo o compartirlo.
    static func nombreArchivo(_ url: String?, numero: Int) -> String {
        let ext = extensionDe(url)
        let valida = ["pdf", "jpg", "jpeg", "png", "webp", "heic", "heif"].contains(ext) ? ext : "jpg"
        return "Comprobante \(numero).\(valida)"
    }

    private static func extensionDe(_ url: String?) -> String {
        let limpia = (url ?? "").split(whereSeparator: { $0 == "?" || $0 == "#" }).first.map(String.init) ?? ""
        return (limpia as NSString).pathExtension.lowercased()
    }

    /// Al aprobar el segundo ticket del mismo importe, la API pregunta con este código.
    static let posibleMismoGasto = "POSIBLE_MISMO_GASTO"

    static func preguntaMismoGasto(_ error: Error) -> Bool {
        if case ApiError.http(let code, let body) = error, code == 400 {
            return body?.contains(posibleMismoGasto) ?? false
        }
        return false
    }

    /// ¿El error es «la IA no leyó el total, escríbelo»?
    static func pideTotal(_ error: Error) -> Bool {
        if case ApiError.http(let code, let body) = error, code == 400 {
            return body?.contains(sinTotal) ?? false
        }
        return false
    }
}

/// Un cambio sobre un ticket ya subido, mientras nadie lo haya revisado (Adam, 21-12-2026).
enum CambioDeTicket {
    case corregir(id: Int, centavos: Int)
    case quitar(id: Int)
    /// «Es el mismo gasto»: cuenta uno y se guardan los dos papeles. Sin `otroId`, la API busca la pareja.
    case mismoGasto(id: Int, otroId: Int?)
    case otroGasto(id: Int)
    /// Quien revisa, con la foto a la vista (22-12-2026: solo se podía desde la mesa, sin verla).
    case aprobar(id: Int)
    case rechazar(id: Int, motivo: String)
    /// La foto suelta de un viático de antes: con el total que se lee, o rechazada con motivo.
    /// `distinto`: quien revisa ya vio con cuál se repite y dice que es otro gasto.
    case aprobarFoto(viaticoId: Int, centavos: Int, distinto: Bool = false)
    case rechazarFoto(viaticoId: Int, motivo: String)

    var hecho: String {
        switch self {
        case .corregir: return "Importe corregido."
        case .quitar: return "Ticket quitado."
        case .mismoGasto: return "Listo: cuenta una sola vez."
        case .otroGasto: return "Listo: cuenta como otro gasto."
        case .aprobar: return "Ticket aprobado."
        case .rechazar: return "Ticket rechazado."
        case .aprobarFoto: return "Foto aprobada."
        case .rechazarFoto: return "Foto rechazada."
        }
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

    /// Que la IA lea el total de la foto suelta. Si no se puede, se escribe a mano: nunca estorba para aprobar.
    func leerFoto(viaticoId: Int) async -> LecturaDeFoto {
        struct Vacio: Encodable {}
        guard let data = try? await api.postJSON("gestion-viaticos/viaticos/\(viaticoId)/leer-foto", body: Vacio(), soloEnLinea: true),
              let leida = try? JSONDecoder().decode(LecturaDeFoto.self, from: data)
        else { return LecturaDeFoto(mensaje: "No se pudo leer la foto. Escribe el total que se ve.") }
        return leida
    }

    /// La API contesta la comprobación al día. Exige señal: puede negarlo (alguien ya lo revisó), así que no se encola.
    /// `viaticoId` hace falta al aprobar o rechazar: esa ruta contesta el ticket y la comprobación se vuelve a leer.
    func cambiar(_ cambio: CambioDeTicket, viaticoId: Int? = nil) async throws -> ComprobacionViatico {
        struct Vacio: Encodable {}
        struct Revision: Encodable { let accion: String; var monto: Double?; var motivo: String?; var distinto: Bool? }
        struct Monto: Encodable { let monto: Double }
        struct Otro: Encodable { let otroId: Int? }
        try await CoreRepository.requireOnline()
        let data: Data
        switch cambio {
        case .corregir(let id, let centavos):
            data = try await api.postJSON("gestion-viaticos/tickets/\(id)/corregir", body: Monto(monto: Double(centavos) / 100), soloEnLinea: true)
        case .quitar(let id):
            data = try await api.postJSON("gestion-viaticos/tickets/\(id)/quitar", body: Vacio(), soloEnLinea: true)
        case .mismoGasto(let id, let otroId):
            data = try await api.postJSON("gestion-viaticos/tickets/\(id)/mismo-gasto", body: Otro(otroId: otroId), soloEnLinea: true)
        case .otroGasto(let id):
            data = try await api.postJSON("gestion-viaticos/tickets/\(id)/otro-gasto", body: Vacio(), soloEnLinea: true)
        case .aprobar(let id):
            data = try await api.postJSON("gestion-viaticos/tickets/\(id)/revisar", body: Revision(accion: "aprobar"), soloEnLinea: true)
        case .rechazar(let id, let motivo):
            data = try await api.postJSON("gestion-viaticos/tickets/\(id)/revisar", body: Revision(accion: "rechazar", motivo: motivo), soloEnLinea: true)
        case .aprobarFoto(let viatico, let centavos, let distinto):
            data = try await api.postJSON("gestion-viaticos/viaticos/\(viatico)/registrar-foto", body: Revision(accion: "aprobar", monto: Double(centavos) / 100, distinto: distinto ? true : nil), soloEnLinea: true)
        case .rechazarFoto(let viatico, let motivo):
            data = try await api.postJSON("gestion-viaticos/viaticos/\(viatico)/registrar-foto", body: Revision(accion: "rechazar", motivo: motivo), soloEnLinea: true)
        }
        if case .aprobar = cambio, let viaticoId { return try await comprobacion(viaticoId: viaticoId) }
        if case .rechazar = cambio, let viaticoId { return try await comprobacion(viaticoId: viaticoId) }
        do {
            return try JSONDecoder().decode(ComprobacionViatico.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Sube el ticket escaneado o el PDF; la API lee el total con IA. `centavos` solo cuando la API pidió escribirlo.
    func subir(viaticoId: Int, archivo: ArchivoTicket, centavos: Int?) async throws -> TicketSubido {
        var campos = ["viaticoId": String(viaticoId)]
        if let centavos { campos["monto"] = Dinero.textoApi(centavos) }
        let data = try await api.uploadMultipartFiles(
            "gestion-viaticos/tickets",
            fields: campos,
            files: [(field: "foto", data: archivo.data, fileName: archivo.nombre, mimeType: archivo.mime)]
        )
        if CoreRepository.isQueuedOffline(data) { return TicketSubido(queued: true) }
        do {
            return try JSONDecoder().decode(TicketSubido.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}

/// Lo que se sube como comprobante de un gasto: la imagen de un ticket (escaneada, de la cámara o de la galería) o el
/// PDF de una factura o de un comprobante del banco (Adam, 18-12-2026).
struct ArchivoTicket: Identifiable {
    let id = UUID()
    let data: Data
    let mime: String
    let nombre: String
    /// Para enseñar cuál ticket espera su total; nulo en un PDF.
    var vista: UIImage? = nil

    var esPdf: Bool { mime == "application/pdf" }

    static let maxBytes = 12 * 1024 * 1024

    /// Imagen de un ticket, del tamaño justo para leerse (cuida el ancho de los tickets largos).
    static func imagen(_ imagen: UIImage) -> ArchivoTicket? {
        let f = TamanoEscaneo.escala(ancho: imagen.size.width * imagen.scale, alto: imagen.size.height * imagen.scale)
        let destino = CGSize(
            width: max(1, (imagen.size.width * imagen.scale * f).rounded()),
            height: max(1, (imagen.size.height * imagen.scale * f).rounded())
        )
        let formato = UIGraphicsImageRendererFormat.default()
        formato.scale = 1
        let lista = UIGraphicsImageRenderer(size: destino, format: formato).image { _ in
            imagen.draw(in: CGRect(origin: .zero, size: destino))
        }
        guard let jpeg = lista.jpegData(compressionQuality: 0.85) else { return nil }
        return ArchivoTicket(data: jpeg, mime: "image/jpeg", nombre: "ticket.jpg", vista: lista)
    }

    /// PDF tal cual (la API lee sus primeras páginas). Nulo si no es PDF o pesa más de 12 MB.
    static func pdf(_ data: Data, nombre: String) -> ArchivoTicket? {
        guard data.count <= maxBytes, data.count > 5, data.prefix(5) == Data("%PDF-".utf8) else { return nil }
        return ArchivoTicket(data: data, mime: "application/pdf", nombre: nombre.lowercased().hasSuffix(".pdf") ? nombre : "comprobante.pdf")
    }
}

/// Tamaño de la imagen escaneada. Un ticket es largo y angosto: si se achica por el lado largo como una foto, el
/// ancho queda en 200 px y los números se pierden. Se cuida el lado corto y se topa el largo. Igual que Android.
enum TamanoEscaneo {
    static let ladoCortoMin: CGFloat = 720
    static let ladoLargoMax: CGFloat = 2400
    static let ladoLargoFoto: CGFloat = 1600

    /// Factor de escala (≤ 1: nunca se agranda).
    static func escala(ancho: CGFloat, alto: CGFloat) -> CGFloat {
        guard ancho > 0, alto > 0 else { return 1 }
        let corto = min(ancho, alto)
        let largo = max(ancho, alto)
        var f = ladoLargoFoto / largo
        if corto * f < ladoCortoMin { f = min(ladoCortoMin / corto, ladoLargoMax / largo) }
        return min(1, f)
    }
}
