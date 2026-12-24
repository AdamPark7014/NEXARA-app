import Foundation

/// La evidencia que se ve en el anillo de «Tiempo» de la ficha (se prueba en `ActividadesPremiumTests`).
enum ActividadFichaReglas {
    /// Pasos de evidencia hechos contra los que lleva la actividad (0 a 1); nil si no lleva pasos.
    static func evidenciaAvance(_ pasos: [ActivityDockRules.Paso]) -> Double? {
        guard !pasos.isEmpty else { return nil }
        return min(1, max(0, Double(ActivityDockRules.hechos(pasos)) / Double(pasos.count)))
    }

    /// «2/4» para el centro del anillo; nil si no lleva pasos.
    static func evidenciaTexto(_ pasos: [ActivityDockRules.Paso]) -> String? {
        guard !pasos.isEmpty else { return nil }
        return "\(ActivityDockRules.hechos(pasos))/\(pasos.count)"
    }
}
