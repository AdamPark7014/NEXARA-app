import Foundation

/// Renglón 3.1 (Adam, 14-12-2026): «Flujo: lead → levantamiento → cotización → aprobación → planos → cronología →
/// cierre → proyectos anteriores». La API lo deduce (`GET proyectos/:id/expediente` → `flujo`); aquí se vuelve la línea
/// de pasos de la ficha del proyecto, con los nombres de la maqueta aprobada el 16-12. Igual que la web
/// (`apps/web/lib/flujo-proyecto.ts`).
struct FlujoProyectoApi: Decodable, Equatable {
    struct Paso: Decodable, Equatable {
        var clave: String
        var titulo: String?
        /// `hecho` | `actual` | `pendiente` | `saltado` | `no_aplica`
        var estado: String
        var detalle: String?
        var pestana: String?
    }

    var pasos: [Paso]
    var actual: String?
    var anterior: Bool?
    var cancelado: Bool?
}

/// Solo `flujo` del expediente: lo demás (cotizaciones, diseños) no se pinta aquí.
struct ExpedienteFlujoLeido: Decodable {
    var flujo: FlujoProyectoApi?
}

enum FlujoProyectoRules {
    static let nombres: [String: String] = [
        "prospecto": "Lead",
        "levantamiento": "Levantamiento",
        "cotizacion": "Cotización",
        "aprobacion": "Aprobación",
        "planos": "Planos",
        "cronologia": "Cronología",
        "cierre": "Cierre",
    ]

    static func pista(_ p: FlujoProyectoApi.Paso) -> String? {
        if p.estado == "saltado" { return "Sin registro" }
        if p.estado == "no_aplica" { return p.clave == "prospecto" ? "Directo, sin lead" : "No aplica" }
        let detalle = (p.detalle ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return detalle.isEmpty ? nil : detalle
    }

    /// Los ocho pasos (siete de la API y «Anteriores»). nil sin flujo o con el proyecto cancelado: no se pinta.
    static func etapas(_ flujo: FlujoProyectoApi?) -> [CotizacionEtapasRules.Etapa]? {
        guard let flujo, flujo.cancelado != true, !flujo.pasos.isEmpty else { return nil }
        var out = flujo.pasos.map { p in
            CotizacionEtapasRules.Etapa(
                id: "flujo-\(p.clave)",
                titulo: nombres[p.clave] ?? p.titulo ?? p.clave,
                estado: p.estado == "hecho" || p.estado == "no_aplica" ? .hecha : (p.estado == "actual" ? .actual : .pendiente),
                detalle: pista(p)
            )
        }
        let anterior = flujo.anterior == true
        out.append(CotizacionEtapasRules.Etapa(
            id: "flujo-anteriores",
            titulo: "Anteriores",
            estado: anterior ? .hecha : .pendiente,
            detalle: anterior ? "Ya está aquí" : "Al cerrar"
        ))
        return out
    }
}

extension CoreExtrasRepository {
    /// `GET proyectos/:id/expediente`, solo su `flujo` (3.1). nil si la API aún no lo manda.
    func flujoDelProyecto(proyectoId: Int) async throws -> FlujoProyectoApi? {
        let data = try await ApiClient.shared.get("proyectos/\(proyectoId)/expediente")
        return (try? JSONDecoder().decode(ExpedienteFlujoLeido.self, from: data))?.flujo
    }
}
