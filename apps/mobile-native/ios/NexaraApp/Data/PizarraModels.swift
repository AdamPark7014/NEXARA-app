import Foundation

// Pizarra del equipo, contrato C (rango, KPI y «Asignadas por mí»). Espejo de
// `TeamBoardKpisDto` y `BoardAsignadaPorMiDto` de Android y de `team-board.service.ts`
// del API. Todo es opcional: con una API vieja la pizarra se ve como antes.

/// Cómo le fue a una persona en el rango consultado (`kpis` de `me/board`).
struct TeamBoardKpis: Decodable, Hashable {
    let asignadas: Int?
    let cerradas: Int?
    let aTiempo: Int?
    let aTiempoPct: FlexDouble?
    let minutosPlan: FlexDouble?
    let minutosReales: FlexDouble?
    let eficienciaPct: FlexDouble?
    let minutosAsistidos: FlexDouble?
    let minutosEnActividad: FlexDouble?
    let productividadPct: FlexDouble?
    let rechazadas: Int?
}

/// `GET me/board/asignadas-por-mi`: lo que asignó quien consulta, con persona y semáforo.
struct BoardAsignadaPorMi: Decodable, Identifiable, Hashable {
    let id: Int
    let anNumber: String?
    let titulo: String?
    let estatus: String?
    let prioridad: String?
    /// rojo | amarillo | verde
    let semaforo: String?
    /// PENDIENTE | ACEPTADA | RECHAZADA
    let aceptacion: String?
    /// Solo histórico: rechazos de antes del 18-09 (ya no se puede rechazar).
    let motivoRechazo: String?
    /// Hora real en que la inició; nil = sin iniciar.
    let inicioRealAt: String?
    let fechaMaxima: String?
    let minutosPlan: FlexDouble?
    let minutosReales: FlexDouble?
    let excedida: Bool?
    /// A quién se la asignó.
    let persona: MyActivityAssigner?
    let usuario: MyActivityAssigner?

    /// El contrato dice «persona»; se acepta `usuario` por si el API lo nombra así.
    var quien: MyActivityAssigner? { persona ?? usuario }
}

/// `{ desde, hasta, items }` (la forma de hoy del API).
private struct BoardAsignadasPorMiSobre: Decodable {
    let items: [BoardAsignadaPorMi]?
}

/// `GET me/revisiones` → `pendientes`: evidencia enviada que quien mira puede aprobar o
/// devolver (web `RevisionPendiente`, Android `RevisionPendienteDto`).
struct RevisionPendiente: Decodable, Identifiable, Hashable {
    let activityId: Int
    let anNumber: String?
    let titulo: String?
    let estatus: String?
    /// Dueño de la evidencia.
    let persona: MyActivityAssigner?
    /// Desde cuándo espera: la corrección reenviada o, si no la hubo, el envío.
    let enviadaAt: String?
    /// Es una corrección de algo que se le devolvió.
    let correccion: Bool?
    /// Le toca a quien mira. `false`: la revisa su jefe directo; dirección la ve para saber que existe.
    var paraTi: Bool? = nil
    /// Su jefe directo, para decir a quién le toca.
    var jefe: String? = nil
    /// Revisión previa (20-12-2026): «Revísalo» o «Se ve bien», con motivos. nil con una API anterior.
    var prerevision: PrerevisionEvidencia? = nil

    var id: Int { activityId }
}

/// Lo que la regla (fotos, salida, hora) y la IA (borrosa o no corresponde) dicen antes que el jefe. Solo sugiere.
/// Todo opcional: un dato raro deja la fila sin revisión previa, nunca tumba la bandeja.
struct PrerevisionEvidencia: Decodable, Hashable {
    /// `revisalo` | `bien`.
    var estado: String?
    var motivos: [String]?
    var fuente: String?
    /// La IA aún no mira las fotos (pasa cada 10 minutos).
    var iaPendiente: Bool?
}

/// Una evidencia del lote: de qué actividad y de quién.
struct LoteItem: Codable, Hashable {
    let activityId: Int
    let userId: Int
}

struct LoteFallida: Decodable, Hashable {
    let activityId: Int?
    let userId: Int?
    let motivo: String?
}

/// `POST me/revisiones/aprobar-lote`.
struct ResultadoLote: Decodable {
    let aprobadas: [LoteItem]?
    let fallidas: [LoteFallida]?
}

/// `{ pendientes, revisadas }`; el teléfono solo usa lo pendiente.
private struct RevisionesSobre: Decodable {
    let pendientes: [RevisionPendiente]?
}

extension CoreRepository {
    /// `desde`/`hasta` como parámetros de consulta; vacío = el API usa hoy.
    static func rangoQuery(_ desde: String?, _ hasta: String?) -> [String: String] {
        var query: [String: String] = [:]
        if let desde, !desde.isEmpty { query["desde"] = desde }
        if let hasta, !hasta.isEmpty { query["hasta"] = hasta }
        return query
    }

    /// «En espera de revisión»: la misma regla de quién revisa a quién que
    /// `me/activities/:id/evidencias`. La que más lleva esperando, primero.
    func revisionesPendientes() async throws -> [RevisionPendiente] {
        let data = try await ApiClient.shared.get("me/revisiones")
        let sobre = try JSONDecoder().decode(RevisionesSobre.self, from: data)
        return EnEsperaRevision.ordenar(sobre.pendientes ?? [])
    }

    /// Varias a la vez, con la misma regla del botón «Aprobar» y un aviso por persona.
    func aprobarRevisionesLote(items: [LoteItem], calificacion: Int, observaciones: String) async throws -> ResultadoLote {
        struct Cuerpo: Encodable {
            let items: [LoteItem]
            let calificacion: Int
            let observaciones: String
        }
        let data = try await ApiClient.shared.postJSON(
            "me/revisiones/aprobar-lote",
            body: Cuerpo(items: items, calificacion: calificacion, observaciones: observaciones)
        )
        return try JSONDecoder().decode(ResultadoLote.self, from: data)
    }

    /// «Asignadas por mí» en el rango. Se aceptan las dos formas que puede tomar la
    /// respuesta: un arreglo suelto o `{ items: [...] }` (igual que Android). Si el
    /// endpoint no existe todavía, quien llama lo trata como lista vacía.
    func boardAsignadasPorMi(desde: String?, hasta: String?) async throws -> [BoardAsignadaPorMi] {
        let data = try await ApiClient.shared.get(
            "me/board/asignadas-por-mi",
            query: CoreRepository.rangoQuery(desde, hasta)
        )
        let decoder = JSONDecoder()
        if let lista = try? decoder.decode([BoardAsignadaPorMi].self, from: data) {
            return lista
        }
        if let sobre = try? decoder.decode(BoardAsignadasPorMiSobre.self, from: data) {
            return sobre.items ?? []
        }
        return []
    }
}
