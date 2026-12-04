import Foundation

/// Historial de un registro (`GET expediente/:tipo/:id`) y notas (`POST expediente/:tipo/:id/notas`).
///
/// El API decide quién lo ve y quién puede escribir; aquí solo se piden y se mandan. El tipo va con su
/// clave canónica («Activity», «Cotizacion», «OperationalProject», «VehicleAsset»).
final class ExpedienteRepository {
    static let shared = ExpedienteRepository()
    private let api = ApiClient.shared
    private init() {}

    /// Cuántas entradas se piden por omisión (el API corta ahí aunque se pida más).
    static let limiteDeEntradas = 100

    func historial(tipo: String, registroId: Int, limite: Int = ExpedienteRepository.limiteDeEntradas) async throws -> ExpedienteHistorial {
        let data = try await api.get(
            Self.ruta(tipo: tipo, registroId: registroId),
            query: ["limite": String(limite)]
        )
        return try ExpedienteHistorial.leer(data)
    }

    /// Agrega una nota. Sin señal, `ApiClient` la deja en la cola del teléfono y contesta `{"queued":true}`:
    /// eso sale como `.enCola`, no como error, porque la nota no se pierde.
    ///
    /// `clave` va SIEMPRE como `Idempotency-Key` (por eso es obligatoria: no hay forma de mandar una nota sin
    /// ella). Contrato con el API: si la misma persona manda la misma clave para el mismo registro, el
    /// servidor no guarda otra nota y contesta la que ya guardó, con el mismo cuerpo y el mismo código de
    /// éxito que la primera vez. Si el envío se corta justo después de llegar, la cola reenvía la nota con
    /// la misma clave (`ApiClient` la guarda en la cola junto con la nota). La misma nota reintentada
    /// lleva la misma clave; una nota distinta, otra.
    func agregarNota(tipo: String, registroId: Int, nota: String, clave: String) async throws -> ResultadoNotaExpediente {
        struct Cuerpo: Encodable {
            let nota: String
        }
        let data = try await api.postJSON(
            Self.ruta(tipo: tipo, registroId: registroId) + "/notas",
            body: Cuerpo(nota: nota),
            idempotencyKey: clave
        )
        return ExpedienteHistorial.leerRespuestaDeNota(data)
    }

    /// Devuelve los datos de una entrada a como estaban (`POST …/entradas/:id/deshacer`). Nunca va a la cola sin
    /// conexión (`ApiClient.isOnlineOnly` cubre `/deshacer`): sin señal se dice, no se guarda para después.
    func deshacer(tipo: String, registroId: Int, entradaId: Int) async throws {
        struct Vacio: Encodable {}
        _ = try await api.postJSON(
            Self.ruta(tipo: tipo, registroId: registroId) + "/entradas/\(entradaId)/deshacer",
            body: Vacio()
        )
    }

    /// `expediente/Activity/5`, sin barra al principio (el cliente ya trae `/api`).
    static func ruta(tipo: String, registroId: Int) -> String {
        "expediente/\(tipo)/\(registroId)"
    }
}
