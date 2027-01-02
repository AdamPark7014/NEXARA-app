import Foundation

/// Apartar material sin sacarlo del almacén. Mismas reglas que la web, `ApartadoRules.kt` y
/// `createReservation` del servidor.
enum ApartadoReglas {
    struct Opcion: Identifiable, Hashable {
        let id: Int
        let nombre: String
        let disponible: Double
    }

    /// Solo los almacenes donde queda algo sin apartar.
    static func opciones(_ existencias: [ExistenciaCodigo]?) -> [Opcion] {
        var vistos = Set<Int>()
        return (existencias ?? []).compactMap { e -> Opcion? in
            guard let id = e.warehouseId else { return nil }
            let libre = max(0, (e.cantidad ?? 0) - (e.reservado ?? 0))
            guard libre > 0, vistos.insert(id).inserted else { return nil }
            return Opcion(id: id, nombre: e.almacen?.nilSiVacio ?? "Almacén \(id)", disponible: libre)
        }
    }

    static func error(cantidad: Double?, almacen: Opcion?, motivo: String) -> String? {
        guard let almacen else { return "Elige de qué almacén." }
        guard let cantidad else { return "Escribe una cantidad mayor a cero." }
        if cantidad > almacen.disponible {
            return "No alcanza: ahí quedan \(CoreExtrasFormato.numero(almacen.disponible)) sin apartar."
        }
        return motivo.nilSiVacio == nil ? "Escribe para qué se aparta." : nil
    }

    static func titulo(_ a: ApartadoDeAlmacen) -> String {
        let cantidad = CoreExtrasFormato.numero(a.cantidad)
        guard let almacen = a.warehouse?.name.nilSiVacio ?? a.warehouse?.code.nilSiVacio else { return cantidad }
        return "\(cantidad) en \(almacen)"
    }

    /// «Cotización COT-12 · vence 30 dic · Iván». La fecha ya viene escrita: un día sin hora no se convierte.
    static func detalle(_ a: ApartadoDeAlmacen, vence: String?) -> String {
        [a.reason?.nilSiVacio, vence.map { "vence \($0)" }, a.createdBy?.nombre?.nilSiVacio]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    /// Los apartados de esta existencia: los de su almacén. Sin almacén en alguno de los dos lados se queda, para no esconder nada.
    static func deEsteAlmacen(_ apartados: [ApartadoDeAlmacen], almacenId: Int?) -> [ApartadoDeAlmacen] {
        guard let almacenId, almacenId > 0 else { return apartados }
        return apartados.filter { a in
            let suyo: Int = a.warehouse?.id ?? 0
            return suyo <= 0 || suyo == almacenId
        }
    }

    /// «Material para Marco Ruiz»: para qué se apartó.
    static func paraQue(_ a: ApartadoDeAlmacen) -> String {
        a.reason?.nilSiVacio ?? "Sin motivo escrito"
    }

    /// «Lo apartó Iván · vence 30 dic»: quién y hasta cuándo.
    static func quienYHasta(_ a: ApartadoDeAlmacen, vence: String?) -> String? {
        var partes: [String] = []
        if let quien = a.createdBy?.nombre?.nilSiVacio { partes.append("Lo apartó \(quien)") }
        if let vence { partes.append("vence \(vence)") }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }
}
