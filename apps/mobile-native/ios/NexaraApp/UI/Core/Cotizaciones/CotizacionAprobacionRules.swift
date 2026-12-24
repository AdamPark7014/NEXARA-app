import Foundation

/// Si la cotización necesita la firma de dirección: `motivo` `monto` · `margen` · nil; `estado` `por_pedir` · `pendiente` ·
/// `autorizada` · nil.
struct CotizacionAutorizacion: Decodable, Hashable {
    var motivo: String?
    var estado: String?
}

/// La firma de dirección antes de enviar (margen debajo del mínimo o monto sobre el tope). La regla la decide el servidor y
/// viene en la ficha (`autorizacion`); aquí solo se escoge el botón. Gemelo de `CotizacionAprobacionRules.kt` y de
/// `accionDelPanel` / `porQueEsaAccion` de la web.
enum CotizacionAprobacionRules {

    enum Paso { case libre, pedir, esperar }

    /// Solo cuenta en un borrador listo para salir: antes manda lo que le falta.
    static func paso(borradorListo: Bool, _ a: CotizacionAutorizacion?) -> Paso {
        guard borradorListo, let a, !(a.motivo ?? "").isEmpty else { return .libre }
        switch a.estado {
        case "por_pedir": return .pedir
        case "pendiente": return .esperar
        default: return .libre
        }
    }

    static func porQue(borradorListo: Bool, _ a: CotizacionAutorizacion?, margenMinimo: Double?) -> String? {
        guard borradorListo, let a, let motivo = a.motivo, !motivo.isEmpty else { return nil }
        if a.estado == "autorizada" { return yaAutorizada }
        if a.estado == "pendiente" { return "Ya la tiene dirección. Te avisamos cuando conteste." }
        if motivo == "margen" {
            return "Con margen debajo de \(porcentaje(margenMinimo ?? 10)) %, la autoriza dirección antes de enviarse."
        }
        return "Por su monto, la autoriza dirección antes de enviarse."
    }

    static let yaAutorizada = "Dirección ya la autorizó: se puede enviar."

    static func aviso(_ a: CotizacionAutorizacion) -> String {
        a.estado == "autorizada" ? yaAutorizada : "Se la pedimos a dirección. Te avisamos cuando conteste."
    }

    private static func porcentaje(_ n: Double) -> String {
        n.truncatingRemainder(dividingBy: 1) == 0 ? String(Int(n)) : String(n)
    }
}
