import Foundation

/// Un renglón de `PUT activities/:id/herramientas`. `toolSource`: `INVENTORY` (tiene que estar libre) | `KIT` (del
/// responsable). Lo nulo no viaja y el servidor lo borra.
struct HerramientaPedida: Encodable, Equatable {
    let id: Int?
    let descripcion: String
    let cantidad: Double
    let productId: Int?
    let toolId: Int?
    let toolSource: String?
}

/// La lista de herramientas de una actividad vista por quien la gestiona, no por quien la lleva (`me/activities/…`).
/// Nunca se encola: guardar reemplaza la lista entera y borraría lo que otro agregó mientras tanto.
struct HerramientasDeActividadRepository {
    static let shared = HerramientasDeActividadRepository()
    private let api = ApiClient.shared

    func lista(_ activityId: Int) async throws -> HerramientasChecklist {
        try decodificar(try await api.get("activities/\(activityId)/herramientas"))
    }

    func palomear(_ activityId: Int, requirementId: Int, ok: Bool) async throws -> HerramientasChecklist {
        struct Cuerpo: Encodable { let ok: Bool }
        return try decodificar(try await api.postJSON(
            "activities/\(activityId)/herramientas/\(requirementId)/check", body: Cuerpo(ok: ok), soloEnLinea: true
        ))
    }

    /// Devuelve la lista guardada y si alguna pieza quedó anotada solo por su nombre (`HerramientasEditorReglas.intentos`).
    func definir(
        _ activityId: Int, renglones: [HerramientasEditorReglas.Renglon], kitPersonal: Bool
    ) async throws -> (lista: HerramientasChecklist, porNombre: Bool) {
        let intentos = HerramientasEditorReglas.intentos(renglones)
        for intento in intentos.dropLast() {
            do {
                return (try await mandar(activityId, intento, kitPersonal), false)
            } catch let ApiError.http(codigo, _) where codigo == 400 {
                continue
            }
        }
        return (try await mandar(activityId, intentos.last ?? [], kitPersonal), intentos.count > 1)
    }

    private func mandar(_ activityId: Int, _ requisitos: [HerramientaPedida], _ kit: Bool) async throws -> HerramientasChecklist {
        struct Cuerpo: Encodable {
            let requisitos: [HerramientaPedida]
            let usePersonalKit: Bool
        }
        return try decodificar(try await api.putJSON(
            "activities/\(activityId)/herramientas", body: Cuerpo(requisitos: requisitos, usePersonalKit: kit), soloEnLinea: true
        ))
    }

    private func decodificar(_ data: Data) throws -> HerramientasChecklist {
        try JSONDecoder().decode(HerramientasChecklist.self, from: data)
    }
}
