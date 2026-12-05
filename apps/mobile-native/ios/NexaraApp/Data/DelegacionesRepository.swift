import Foundation

// MARK: - «Cuando no esté»: delegar las aprobaciones (dirección v2, punto 6)
//
// Contrato: `C:\dev\datos\capataz\nexara-apps\direccion-v2\API-v2.md` §1. Todas las rutas llevan el prefijo `/api` y
// la empresa activa (`X-Company-Id`) las pone `ApiClient`.
//
//   GET  workflow/delegaciones/mias            → { hoy, dadas: [Delegacion], recibidas: [Delegacion] }
//   POST workflow/delegaciones                 → 201 Delegacion   { delegadoId, desde, hasta, motivo }
//   POST workflow/delegaciones/:id/cancelar    → 201 Delegacion   (cuerpo vacío)
//
// La regla de negocio (quién puede aprobar, traslapes, 90 días, «nadie aprueba lo suyo») la hace cumplir el servidor
// y la app solo muestra su `message` tal cual. Todo se lee con tolerancia: un campo que falte o llegue raro no
// tumba la tarjeta (una fila mala se descarta, no la lista). Crear y cancelar son SOLO en línea: se revisa la señal
// antes de mandar y nunca se encolan (ver `CoreRepository.requireOnline`; el coordinador agrega las dos rutas a
// `ApiClient.isOnlineOnly`).

// MARK: Lectura tolerante

private extension KeyedDecodingContainer {
    func valorTexto(_ key: Key) -> String? {
        if let texto = try? decodeIfPresent(String.self, forKey: key) { return texto }
        if let numero = try? decodeIfPresent(Int.self, forKey: key) { return String(numero) }
        return nil
    }

    /// Un entero, llegue como número, como número con decimales vacíos o como texto («12»).
    func valorEntero(_ key: Key) -> Int? {
        if let numero = try? decodeIfPresent(Int.self, forKey: key) { return numero }
        if let numero = try? decodeIfPresent(Double.self, forKey: key), numero.isFinite, abs(numero) < 1e12 {
            return Int(numero.rounded())
        }
        if let texto = try? decodeIfPresent(String.self, forKey: key) {
            return Int(texto.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return nil
    }
}

// MARK: Modelos (contrato exacto)

/// `{ "id": 1, "nombre": "Luis" }`.
struct DelegacionPersona: Codable, Equatable, Hashable {
    let id: Int
    let nombre: String

    init(id: Int, nombre: String) {
        self.id = id
        self.nombre = nombre
    }

    private enum CodingKeys: String, CodingKey { case id, nombre }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        guard let id = c.valorEntero(.id) else {
            throw DecodingError.keyNotFound(
                CodingKeys.id,
                DecodingError.Context(codingPath: c.codingPath, debugDescription: "La persona no trae id.")
            )
        }
        self.id = id
        self.nombre = c.valorTexto(.nombre) ?? ""
    }
}

/// `estado` de una delegación. Lo que la app no conozca se trata como «vencida»: no se muestra ni se puede cancelar.
enum DelegacionEstado: String, Codable, Equatable {
    case programada
    case vigente
    case vencida
    case cancelada
}

/// Una delegación (`Delegacion` del contrato).
struct Delegacion: Codable, Equatable, Identifiable {
    let id: Int
    let delegador: DelegacionPersona?
    let delegado: DelegacionPersona?
    /// `AAAA-MM-DD`, día de México.
    let desde: String
    let hasta: String
    let motivo: String
    let estado: DelegacionEstado
    /// ISO 8601 (UTC).
    let canceladaAt: String?
    let canceladaPorId: Int?
    let creadaAt: String?

    init(
        id: Int,
        delegador: DelegacionPersona? = nil,
        delegado: DelegacionPersona? = nil,
        desde: String,
        hasta: String,
        motivo: String = "",
        estado: DelegacionEstado,
        canceladaAt: String? = nil,
        canceladaPorId: Int? = nil,
        creadaAt: String? = nil
    ) {
        self.id = id
        self.delegador = delegador
        self.delegado = delegado
        self.desde = desde
        self.hasta = hasta
        self.motivo = motivo
        self.estado = estado
        self.canceladaAt = canceladaAt
        self.canceladaPorId = canceladaPorId
        self.creadaAt = creadaAt
    }

    private enum CodingKeys: String, CodingKey {
        case id, delegador, delegado, desde, hasta, motivo, estado, canceladaAt, canceladaPorId, creadaAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        guard let id = c.valorEntero(.id) else {
            throw DecodingError.keyNotFound(
                CodingKeys.id,
                DecodingError.Context(codingPath: c.codingPath, debugDescription: "La delegación no trae id.")
            )
        }
        self.id = id
        self.delegador = try? c.decodeIfPresent(DelegacionPersona.self, forKey: .delegador)
        self.delegado = try? c.decodeIfPresent(DelegacionPersona.self, forKey: .delegado)
        self.desde = String((c.valorTexto(.desde) ?? "").prefix(10))
        self.hasta = String((c.valorTexto(.hasta) ?? "").prefix(10))
        self.motivo = c.valorTexto(.motivo) ?? ""
        let crudo = (c.valorTexto(.estado) ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        self.estado = DelegacionEstado(rawValue: crudo) ?? .vencida
        self.canceladaAt = c.valorTexto(.canceladaAt)
        self.canceladaPorId = c.valorEntero(.canceladaPorId)
        self.creadaAt = c.valorTexto(.creadaAt)
    }
}

/// Una fila que se lee sin tumbar a las demás: si no se entiende, queda en `nil`.
private struct DelegacionTolerante: Decodable {
    let valor: Delegacion?

    init(from decoder: Decoder) throws {
        valor = try? Delegacion(from: decoder)
    }
}

/// `GET workflow/delegaciones/mias`.
struct DelegacionesMias: Equatable, Decodable {
    /// Hoy según el servidor (`AAAA-MM-DD`, México).
    var hoy: String?
    /// Las que yo delegué.
    var dadas: [Delegacion]
    /// Las que me delegaron.
    var recibidas: [Delegacion]

    init(hoy: String? = nil, dadas: [Delegacion] = [], recibidas: [Delegacion] = []) {
        self.hoy = hoy
        self.dadas = dadas
        self.recibidas = recibidas
    }

    private enum CodingKeys: String, CodingKey { case hoy, dadas, recibidas }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let dia = c.valorTexto(.hoy).map { String($0.prefix(10)) }
        self.hoy = (dia ?? "").isEmpty ? nil : dia
        let crudasDadas: [DelegacionTolerante]? = try? c.decodeIfPresent([DelegacionTolerante].self, forKey: .dadas)
        let crudasRecibidas: [DelegacionTolerante]? = try? c.decodeIfPresent([DelegacionTolerante].self, forKey: .recibidas)
        self.dadas = (crudasDadas ?? []).compactMap { $0.valor }
        self.recibidas = (crudasRecibidas ?? []).compactMap { $0.valor }
    }
}

/// Cuerpo de `POST workflow/delegaciones`.
struct DelegacionNueva: Codable, Equatable {
    let delegadoId: Int
    /// `AAAA-MM-DD`.
    let desde: String
    let hasta: String
    /// De 3 a 300 caracteres.
    let motivo: String
}

private struct DelegacionesCuerpoVacio: Encodable {}

// MARK: Repositorio

final class DelegacionesRepository {
    static let shared = DelegacionesRepository()
    private init() {}

    /// Lo vigente y lo programado, lo que delegué y lo que me delegaron. Si la API contesta 403 (este rol no aprueba)
    /// o 404 (servidor viejo), quien llama NO pinta el bloque (`CuandoNoEsteRules.esSinPermiso`).
    func mias() async throws -> DelegacionesMias {
        let data = try await ApiClient.shared.get("workflow/delegaciones/mias")
        return try Self.leerMias(data)
    }

    /// A quién puedo delegar: activos que sí pueden aprobar, sin mí (`GET workflow/delegaciones/candidatos` → `[{ id, nombre }]`).
    /// Lanza si el servidor es viejo (404) o el rol no delega (403): quien llama cae en la lista de personas asignables.
    func candidatos() async throws -> [PersonaAsignable] {
        let data = try await ApiClient.shared.get("workflow/delegaciones/candidatos")
        return ApiClient.decodeMapList(data).compactMap { fila -> PersonaAsignable? in
            guard let id = ActivityParse.int(fila["id"]) else { return nil }
            return PersonaAsignable(id: id, nombre: ActivityParse.str(fila["nombre"]))
        }
    }

    /// Delega mis aprobaciones. Solo en línea. Repetir exactamente la misma delegación devuelve la que ya existe.
    func crear(_ cuerpo: DelegacionNueva) async throws -> Delegacion {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("workflow/delegaciones", body: cuerpo)
        return try Self.leerDelegacion(data)
    }

    /// Cancela una delegación: lo que el delegado ya decidió no se toca. Solo en línea.
    func cancelar(id: Int) async throws -> Delegacion {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("workflow/delegaciones/\(id)/cancelar", body: DelegacionesCuerpoVacio())
        return try Self.leerDelegacion(data)
    }

    // MARK: Lectura

    static func leerMias(_ data: Data) throws -> DelegacionesMias {
        do {
            return try JSONDecoder().decode(DelegacionesMias.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    static func leerDelegacion(_ data: Data) throws -> Delegacion {
        // Sin señal a medias, `ApiClient` pudo guardarla en la cola: no es una respuesta del servidor.
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        do {
            return try JSONDecoder().decode(Delegacion.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
