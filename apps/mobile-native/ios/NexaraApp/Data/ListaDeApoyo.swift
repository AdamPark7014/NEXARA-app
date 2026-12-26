import Foundation

/// Lee lo que alimenta un formulario (personas, proyectos, clientes…). `nil` si no llegó: una lista que falló no es una lista vacía, y decir
/// «no hay» manda a dar de alta un duplicado. A quien su puesto no se la enseña le llega vacía: reintentar no la va a traer.
/// Gemelo de `leerDeApoyo` en Android y de `vaciaSinPermiso` en la web.
func leerDeApoyo<T>(vacio: T, _ pedir: () async throws -> T) async -> T? {
    do {
        return try await pedir()
    } catch ApiError.http(403, _) {
        return vacio
    } catch {
        return nil
    }
}

func leerDeApoyo<T>(_ pedir: () async throws -> [T]) async -> [T]? {
    await leerDeApoyo(vacio: [], pedir)
}

enum ListaDeApoyoRules {
    static let personas = "las personas"
    static let proyectos = "los proyectos"
    static let clientes = "los clientes"
    static let clientesDeServicio = "los clientes de servicio"
    static let clientesFinales = "los clientes finales"
    static let actividades = "las actividades"
    static let vehiculos = "los vehículos"
    static let almacenes = "los almacenes"

    /// «No se pudieron cargar los proyectos ni las personas», igual que la web.
    static func titulo(_ nombres: [String]) -> String {
        var lista: [String] = []
        for nombre in nombres where !lista.contains(nombre) { lista.append(nombre) }
        guard lista.count > 1, let ultimo = lista.last else { return "No se pudieron cargar \(lista.first ?? "")" }
        return "No se pudieron cargar \(lista.dropLast().joined(separator: ", ")) ni \(ultimo)"
    }
}
