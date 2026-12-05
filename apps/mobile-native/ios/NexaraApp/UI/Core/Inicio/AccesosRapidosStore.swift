import Foundation

/// Los accesos rápidos del Inicio del técnico viven en el teléfono (no en la cuenta), en `UserDefaults` bajo
/// `nexara_accesos_rapidos` como «clave,clave,clave». `nil` = la persona nunca los tocó: rigen los de omisión de
/// `InicioTecnicoV2Rules.accesosEfectivos`; una lista vacía es «no quiero ninguno». Mismo formato que
/// `AccesosRapidosStore` de Android (y que `ModulosFavoritosStore`).
final class AccesosRapidosStore: ObservableObject {
    static let clavePrefs = "nexara_accesos_rapidos"

    @Published private(set) var claves: [String]? = nil

    private let defaults: UserDefaults
    private let clave: String

    init(defaults: UserDefaults = .standard, clave: String = AccesosRapidosStore.clavePrefs) {
        self.defaults = defaults
        self.clave = clave
        self.claves = AccesosRapidosStore.decodificar(defaults.string(forKey: clave))
    }

    func guardar(_ nuevas: [String]) {
        defaults.set(AccesosRapidosStore.codificar(nuevas), forKey: clave)
        claves = nuevas
    }

    /// `["a", "b"]` → `"a,b"`; la lista vacía → `""` (guardado, pero sin ninguno).
    static func codificar(_ claves: [String]) -> String {
        claves.joined(separator: ",")
    }

    /// `nil` → `nil` (nunca tocó); `""` → `[]`; `"a, b,,c"` → `["a", "b", "c"]`.
    static func decodificar(_ crudo: String?) -> [String]? {
        guard let crudo else { return nil }
        return crudo
            .split(separator: ",")
            .map { String($0).trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }
}
