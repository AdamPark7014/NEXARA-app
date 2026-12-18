import Foundation

/// El archivo de lo vencido (Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar…
/// que quede un archivo y que los puedas ver») — Android `ArchivoRules`. Qué se archiva lo decide la API; aquí solo
/// se presenta.
enum ArchivoRules {
    enum Tipo: String {
        case cotizaciones, proyectos

        var titulo: String { self == .cotizaciones ? "Archivo de cotizaciones" : "Archivo de proyectos" }
        var explicacion: String {
            self == .cotizaciones
                ? "Las que pasaron su vigencia quedan aquí. «Reactivar» la regresa como borrador con vigencia nueva."
                : "Los planeados o en pausa que pasaron su fecha de fin quedan aquí. Para reactivar uno se pone su nueva fecha de fin."
        }
        var vacio: String { self == .cotizaciones ? "No hay cotizaciones en el archivo." : "No hay proyectos en el archivo." }
    }

    struct Fila: Identifiable, Hashable {
        let id: Int
        let titulo: String
        let detalle: String
        var vencioFin: Bool = false
    }

    private static let estadoProyecto = [
        "PLANNED": "Planeado", "ON_HOLD": "En pausa", "ACTIVE": "En curso", "COMPLETED": "Terminado", "CANCELLED": "Cancelado",
    ]
    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// «2026-12-01T…» → (2026, 12, 1).
    private static func dia(_ iso: String?) -> DateComponents? {
        guard let iso, iso.count >= 10 else { return nil }
        let partes = iso.prefix(10).split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3, (1...12).contains(partes[1]), (1...31).contains(partes[2]) else { return nil }
        return DateComponents(year: partes[0], month: partes[1], day: partes[2])
    }

    /// «2026-12-01T…» → «1 dic 2026».
    static func fecha(_ iso: String?) -> String? {
        guard let d = dia(iso), let a = d.year, let m = d.month, let dd = d.day else { return nil }
        return "\(dd) \(meses[m - 1]) \(a)"
    }

    static func deCotizacion(_ c: CotizacionResumen) -> Fila? {
        guard let id = c.id else { return nil }
        let empresa = c.clienteEmpresa?.trimmingCharacters(in: .whitespaces) ?? ""
        let nombre = c.clienteNombre?.trimmingCharacters(in: .whitespaces) ?? ""
        let cliente = !empresa.isEmpty ? empresa : (!nombre.isEmpty ? nombre : "Sin cliente")
        let detalle = [c.estadoEtiqueta.flatMap { $0.isEmpty ? nil : $0 }, fecha(c.validUntil).map { "venció el \($0)" }]
            .compactMap { $0 }
            .joined(separator: " · ")
        return Fila(id: id, titulo: "\(c.folio ?? "#\(id)") · \(cliente)", detalle: detalle)
    }

    /// `hoy` en AAAA-MM-DD (hora de México).
    static func deProyecto(_ p: ProyectoResumenFila, hoy: String) -> Fila? {
        guard p.id > 0 else { return nil }
        let cliente = p.client?.name.trimmingCharacters(in: .whitespaces) ?? ""
        let detalle = [p.status.map { estadoProyecto[$0] ?? $0 }, fecha(p.endDate).map { "su fin era el \($0)" }]
            .compactMap { $0 }
            .joined(separator: " · ")
        let fin = p.endDate.map { String($0.prefix(10)) }
        return Fila(
            id: p.id,
            titulo: cliente.isEmpty ? p.title : "\(p.title) · \(cliente)",
            detalle: detalle,
            vencioFin: fin.map { $0 < hoy } ?? false
        )
    }

    /// La fecha nueva (AAAA-MM-DD): válida y de hoy en adelante; si no, por qué no.
    static func problemaDeFecha(_ texto: String, hoy: String) -> String? {
        let t = texto.trimmingCharacters(in: .whitespaces)
        guard t.count == 10, dia(t) != nil else { return "Escribe la fecha como 2027-01-31." }
        return t < hoy ? "Esa fecha ya pasó: elige una de hoy en adelante." : nil
    }

    /// Hoy en México, AAAA-MM-DD.
    static func hoyEnMexico(_ ahora: Date = Date()) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: ahora)
    }
}
