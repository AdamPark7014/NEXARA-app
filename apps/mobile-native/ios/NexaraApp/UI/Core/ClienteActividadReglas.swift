import Foundation

/// El cliente de «Nueva actividad» (servicio y comercial). Gemelo de `ClienteActividadRules.kt`.
///
/// Un cliente llega de tres formas: ya en operación (`servicioId`, lo que guarda la actividad), dado de alta pero todavía
/// sin activar (`padronId`: se activa al guardar) o cliente final para quien no ve el padrón (`finalId`).
enum ClienteActividadReglas {
    struct Opcion: Equatable, Identifiable {
        var nombre: String
        var servicioId: Int?
        var padronId: Int?
        var finalId: Int?

        /// Con qué se reconoce la elegida: dos clientes pueden llamarse igual.
        var clave: String {
            if let servicioId { return "s\(servicioId)" }
            if let finalId { return "f\(finalId)" }
            return "p\(padronId ?? 0)"
        }
        var id: String { clave }
        var hayQueActivar: Bool { servicioId == nil && finalId == nil && padronId != nil }
    }

    /// Sin repetidos (un cliente puede venir en dos secciones) y por nombre.
    static func ordenar(_ opciones: [Opcion]) -> [Opcion] {
        var vistas = Set<String>()
        return opciones
            .filter { !limpio($0.nombre).isEmpty && vistas.insert($0.clave).inserted }
            .sorted { limpio($0.nombre).localizedCaseInsensitiveCompare(limpio($1.nombre)) == .orderedAscending }
    }

    static func elegida(_ opciones: [Opcion], clave: String?, servicioId: Int?) -> Opcion? {
        if let clave, let porClave = opciones.first(where: { $0.clave == clave }) { return porClave }
        guard let servicioId else { return nil }
        return opciones.first { $0.servicioId == servicioId }
    }

    /// Qué falta para guardar; nil = nada. Un traslado puede ir sin cliente: ahí decide su propia pregunta.
    static func falta(pideCliente: Bool, conProyecto: Bool, esTraslado: Bool, elegida: Opcion?, hayOpciones: Bool) -> String? {
        pideCliente && !conProyecto && !esTraslado && hayOpciones && elegida == nil ? "Elige el cliente" : nil
    }

    static func sinOpciones(_ error: String?) -> String {
        error ?? "Todavía no hay clientes de esta sección. Pídele a tu encargado que lo dé de alta."
    }

    private static func limpio(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
}
