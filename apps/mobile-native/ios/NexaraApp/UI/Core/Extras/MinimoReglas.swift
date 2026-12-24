import Foundation

/// El mínimo de un artículo por almacén: con esa cantidad o menos sale como «Bajo mínimo». Gemelo de `MinimoRules.kt`.
enum MinimoReglas {

    /// «12», «2,5» o «2.5»; `nil` si no es una cantidad de cero o más.
    static func leer(_ texto: String) -> Double? {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        guard let valor = Double(limpio), valor.isFinite, valor >= 0 else { return nil }
        return valor
    }

    /// Lo que ya tiene, sin decimales de sobra; vacío si no tiene mínimo.
    static func inicial(_ actual: Double?) -> String {
        guard let actual, actual > 0 else { return "" }
        return actual.truncatingRemainder(dividingBy: 1) == 0 ? String(Int(actual)) : String(actual)
    }

    /// El producto elegido ya tenía otro código y el servidor pide confirmar el cambio. El otro 409 («ya es de…») no
    /// se puede forzar: el código es de otro producto.
    static func pideReemplazo(_ codigoHttp: Int?, _ mensaje: String?) -> Bool {
        codigoHttp == 409 && (mensaje ?? "").lowercased().contains("reemplazar")
    }

    static func aviso(_ nombre: String, _ minimo: Double) -> String {
        minimo == 0 ? "«\(nombre)» ya no avisa por mínimo." : "«\(nombre)» avisa cuando queden \(inicial(minimo)) o menos."
    }
}
