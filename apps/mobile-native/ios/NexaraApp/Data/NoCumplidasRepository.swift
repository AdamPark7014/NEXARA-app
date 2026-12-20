import Foundation

// «No cumplidas por reprogramar» (plan a 10, ola 2, 20-12-2026): espejo de `AprobacionesRepository.kt` (Android) y de
// `apps/web/lib/ops-activities-api.ts`. La API decide la fecha nueva (siguiente día laborable a la misma hora) y quién
// puede: aquí solo se lee la lista y se manda el lote.
//
// | Qué | Ruta |
// |---|---|
// | La lista | `GET activities/no-cumplidas/por-reprogramar?dias=14` → `{ dias, total, items }` |
// | El lote | `POST activities/no-cumplidas/reprogramar-lote` `{ ids, motivo }` → `{ reprogramadas, fallidas, resultados }` |
//
// El lote es SOLO EN LÍNEA: si se quedara en la cola, el jefe creería que ya reabrió actividades que siguen cerradas.

/// Quien ejecutaba la actividad.
struct PersonaNoCumplida: Decodable, Hashable {
    var id: Int?
    var nombre: String?
    var avatarUrl: String?
}

/// Una actividad «No cumplida» que el jefe puede reprogramar. Todo opcional menos el `id`.
struct NoCumplidaDto: Decodable, Hashable {
    var id: Int
    var titulo: String?
    var fecha: String?
    var responsable: PersonaNoCumplida?
    var causaEtiqueta: String?
    var fechaSugerida: String?

    init(
        id: Int,
        titulo: String? = nil,
        fecha: String? = nil,
        responsable: PersonaNoCumplida? = nil,
        causaEtiqueta: String? = nil,
        fechaSugerida: String? = nil
    ) {
        self.id = id
        self.titulo = titulo
        self.fecha = fecha
        self.responsable = responsable
        self.causaEtiqueta = causaEtiqueta
        self.fechaSugerida = fechaSugerida
    }
}

/// `{ dias, total, items }`. Un elemento que no se entiende se descarta sin tumbar la lista.
struct NoCumplidasRespuesta: Decodable, Hashable {
    var items: [NoCumplidaDto] = []

    private enum CodingKeys: String, CodingKey { case items }
    private struct Tolerante: Decodable {
        let valor: NoCumplidaDto?
        init(from decoder: Decoder) throws { valor = try? NoCumplidaDto(from: decoder) }
    }

    init(items: [NoCumplidaDto] = []) { self.items = items }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        items = ((try? c.decode([Tolerante].self, forKey: .items)) ?? []).compactMap(\.valor)
    }
}

/// Cómo le fue a cada una del lote.
struct ResultadoNoCumplida: Decodable, Hashable {
    var id: Int?
    var ok: Bool?
    var fecha: String?
    var error: String?
}

struct ReprogramarLoteRespuesta: Decodable, Hashable {
    var reprogramadas: Int?
    var fallidas: Int?
    var resultados: [ResultadoNoCumplida]?
}

extension AprobacionesRepository {
    /// La lista. Un 403 (sin permiso) o un 404 (API anterior) es «no hay ninguna», no un error.
    func noCumplidasPorReprogramar(dias: Int = 14) async throws -> [NoCumplidaDto] {
        let data: Data
        do {
            data = try await ApiClient.shared.get("activities/no-cumplidas/por-reprogramar", query: ["dias": String(dias)])
        } catch let error as ApiError {
            if case .http(let codigo, _) = error, codigo == 403 || codigo == 404 { return [] }
            throw error
        }
        do {
            return try JSONDecoder().decode(NoCumplidasRespuesta.self, from: data).items
        } catch {
            throw ApiError.decoding(error)
        }
    }

    /// Reprograma las elegidas con un motivo. Solo con señal y nunca a la cola.
    func reprogramarNoCumplidas(ids: [Int], motivo: String) async throws -> ReprogramarLoteRespuesta {
        struct Body: Encodable {
            let ids: [Int]
            let motivo: String
        }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON(
            "activities/no-cumplidas/reprogramar-lote",
            body: Body(ids: ids, motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines)),
            soloEnLinea: true
        )
        if CoreRepository.isQueuedOffline(data) {
            throw CoreError.message(NoCumplidasRules.sinConexion)
        }
        do {
            return try JSONDecoder().decode(ReprogramarLoteRespuesta.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
