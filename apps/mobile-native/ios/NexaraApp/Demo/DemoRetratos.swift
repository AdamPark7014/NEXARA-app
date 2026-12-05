import UIKit

/// Retratos de las personas del demo (Asset Catalog `Retrato-<nombre>`).
///
/// Son rostros SINTÉTICOS de personas que no existen, generados en local con un modelo de imagen para estas capturas y
/// para el demo de la revisión: ninguno es una persona real ni sale de una foto de alguien. Solo se usan con el demo
/// activo (`DemoMode.isActive`); la app real nunca los pinta, ahí manda la foto de perfil o las iniciales.
enum DemoRetratos {
    /// Primer nombre sin acento y en minúsculas → imagen del catálogo. Los diez nombres del demo son distintos.
    private static let imagenes: [String: String] = [
        "valeria": "Retrato-valeria",
        "mariana": "Retrato-mariana",
        "diego": "Retrato-diego",
        "fernanda": "Retrato-fernanda",
        "javier": "Retrato-javier",
        "sofia": "Retrato-sofia",
        "ricardo": "Retrato-ricardo",
        "paola": "Retrato-paola",
        "luis": "Retrato-luis",
        "andrea": "Retrato-andrea",
    ]

    /// Clave de la persona: su primer nombre, sin acentos, en minúsculas («Sofía Martínez Ruiz» → «sofia»).
    static func clave(_ nombre: String) -> String? {
        let limpio = nombre.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
        guard let primera = limpio.split(whereSeparator: { $0.isWhitespace }).first else { return nil }
        return String(primera).lowercased()
    }

    /// El retrato de esa persona del demo, o `nil` fuera del demo o si no es una de las diez.
    static func imagen(para nombre: String) -> UIImage? {
        guard DemoMode.isActive, let clave = clave(nombre), let asset = imagenes[clave] else { return nil }
        return UIImage(named: asset)
    }
}
