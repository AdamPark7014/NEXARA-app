import Foundation

/// Los favoritos de «Módulos» viven en el teléfono (no en la cuenta), en `UserDefaults` bajo
/// `nexara_modulos_favoritos` como «clave,clave,clave». `nil` = la persona nunca los tocó: rigen los de omisión de
/// `ModulosRules.favoritosPorOmision`; una lista vacía es «no quiero ninguno». Mismo formato que el de Android.
final class ModulosFavoritosStore: ObservableObject {
    static let clavePrefs = "nexara_modulos_favoritos"

    @Published private(set) var favoritos: [String]? = nil

    private let defaults: UserDefaults
    private let clave: String

    init(defaults: UserDefaults = .standard, clave: String = ModulosFavoritosStore.clavePrefs) {
        self.defaults = defaults
        self.clave = clave
        self.favoritos = ModulosFavoritosStore.decodificar(defaults.string(forKey: clave))
    }

    func guardar(_ claves: [String]) {
        defaults.set(ModulosFavoritosStore.codificar(claves), forKey: clave)
        favoritos = claves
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
