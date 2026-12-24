import Foundation

/// Lo que se lee de una lista de viáticos (`apps/web/lib/viaticos-bandeja.ts`): en qué va su comprobación, lo comprobado en el
/// mes y los pasajes de traslados de hoy (categoría TRANSPORTE con motivo «Pasaje de …»). El orden de los pasos vive en
/// `PasosViaticosRules`.
enum ViaticosBandeja {
    struct Cifras: Equatable {
        /// En centavos.
        let comprobadoMes: Int
        let mes: String
        let pasajesHoy: Int
        let trasladosHoy: Int
    }

    private static let meses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
                                "septiembre", "octubre", "noviembre", "diciembre"]

    static func tieneComprobante(_ v: Viatico) -> Bool {
        !(v.comprobante ?? "").isEmpty || !(v.ticketEvidenciaUrl ?? "").isEmpty
    }

    /// En qué va: lo dicen los tickets (`liquidacion.comprobacion`). La foto suelta solo cuenta con una API vieja: mirar solo
    /// esa foto dejaba «Falta comprobar» con los tickets ya aprobados (22-12-2026).
    static func comprobacion(_ v: Viatico) -> String {
        v.liquidacion?.comprobacion ?? (tieneComprobante(v) ? "COMPLETA" : "FALTA")
    }

    /// La API pone ahí la foto del primer ticket aprobado para las versiones de antes.
    static func esFotoDeTicket(_ url: String) -> Bool { url.contains("/viatico-tickets/") }

    static func esPasajeDeTraslado(_ v: Viatico) -> Bool {
        v.categoria == "TRANSPORTE" && v.motivo.lowercased().hasPrefix("pasaje de ")
    }

    /// «2026-12-16» del instante, en la hora de México.
    static func dia(_ iso: String?) -> String? {
        guard let iso, !iso.isEmpty else { return nil }
        let f1 = ISO8601DateFormatter()
        f1.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let d = f1.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return nil }
        return ProyectoCronologiaDia.diaDeMexico(d)
    }

    static func cifras(_ lista: [Viatico], ahora: Date = NxClock.now) -> Cifras {
        let hoy = ProyectoCronologiaDia.diaDeMexico(ahora)
        let mes = String(hoy.prefix(7))
        // La API no manda la fecha de comprobación en la lista: el mes se lee de la solicitud, como la web.
        let comprobadoMes = lista.filter { $0.estatus != "Rechazado" && comprobacion($0) == "COMPLETA" && (dia($0.fechaSolicitud) ?? "").hasPrefix(mes) }
            .reduce(0) { n, v in
                let comprobado = Dinero.deApi(v.montoComprobado)
                return n + (comprobado != 0 ? comprobado : Dinero.deApi(v.montoSolicitado))
            }
        let pasajes = lista.filter { esPasajeDeTraslado($0) && $0.estatus != "Rechazado" && dia($0.fechaSolicitud) == hoy }
        let numeroMes = Int(hoy.dropFirst(5).prefix(2)) ?? 0
        return Cifras(
            comprobadoMes: comprobadoMes,
            mes: (1...12).contains(numeroMes) ? meses[numeroMes - 1] : "",
            pasajesHoy: pasajes.reduce(0) { $0 + Dinero.deApi($1.montoSolicitado) },
            trasladosHoy: pasajes.count
        )
    }
}
