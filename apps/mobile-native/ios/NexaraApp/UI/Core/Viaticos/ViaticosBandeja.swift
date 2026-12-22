import SwiftUI

/// Cifras y filtros rápidos de los viáticos del equipo (maqueta aprobada, tanda 4; web e78ad93,
/// `apps/web/lib/viaticos-bandeja.ts`): lo que espera tu visto bueno, lo que falta comprobar, lo comprobado en el mes y
/// los pasajes de traslados de hoy (categoría TRANSPORTE con motivo «Pasaje de …»). En la app va en «Del equipo», donde
/// quien aprueba ve los viáticos de su gente; el técnico sigue con su saldo.
enum ViaticosBandeja {
    enum Filtro: String, CaseIterable, Identifiable {
        case todas, teTocan, porRevisar, faltaComprobar, comprobadas
        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .teTocan: return "Te tocan"
            case .porRevisar: return "Por revisar"
            case .faltaComprobar: return "Falta comprobar"
            case .comprobadas: return "Comprobadas"
            }
        }
    }

    struct Cifras: Equatable {
        let esperan: Int
        /// En centavos.
        let porComprobar: Int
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

    private static func entregado(_ v: Viatico) -> Bool { v.estatus == "Aprobado" || v.estatus == "Pagado" }

    /// Algo espera que administración lo apruebe o lo rechace: tickets, repetidos o la foto de antes.
    static func porRevisar(_ v: Viatico) -> Bool {
        guard entregado(v), let l = v.liquidacion else { return false }
        return l.ticketsEnRevision + l.ticketsSinConfirmar > 0 || l.comprobacion == "EN_REVISION"
    }

    static func esPasajeDeTraslado(_ v: Viatico) -> Bool {
        v.categoria == "TRANSPORTE" && v.motivo.lowercased().hasPrefix("pasaje de ")
    }

    static func pasa(_ v: Viatico, _ filtro: Filtro, puedeAprobar: Bool) -> Bool {
        switch filtro {
        case .todas: return true
        // La API dice por viático si te toca (39e719eab); sin ese dato, el permiso general y «Pendiente».
        case .teTocan: return v.puedeDecidir?.aprobar ?? (puedeAprobar && v.estatus == "Pendiente")
        case .porRevisar: return porRevisar(v)
        case .faltaComprobar: return entregado(v) && comprobacion(v) == "FALTA"
        case .comprobadas: return v.estatus != "Rechazado" && comprobacion(v) == "COMPLETA"
        }
    }

    /// «2026-12-16» del instante, en la hora de México.
    static func dia(_ iso: String?) -> String? {
        guard let iso, !iso.isEmpty else { return nil }
        let f1 = ISO8601DateFormatter()
        f1.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let d = f1.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return nil }
        return ProyectoCronologiaDia.diaDeMexico(d)
    }

    static func cifras(_ lista: [Viatico], puedeAprobar: Bool, ahora: Date = NxClock.now) -> Cifras {
        let hoy = ProyectoCronologiaDia.diaDeMexico(ahora)
        let mes = String(hoy.prefix(7))
        let esperan = lista.filter { pasa($0, .teTocan, puedeAprobar: puedeAprobar) }.count
        let porComprobar = lista.filter { pasa($0, .faltaComprobar, puedeAprobar: puedeAprobar) }
            .reduce(0) { $0 + Dinero.deApi($1.liquidacion?.faltaComprobar ?? $1.montoSolicitado) }
        // La API no manda la fecha de comprobación en la lista: el mes se lee de la solicitud, como la web.
        let comprobadoMes = lista.filter { pasa($0, .comprobadas, puedeAprobar: puedeAprobar) && (dia($0.fechaSolicitud) ?? "").hasPrefix(mes) }
            .reduce(0) { n, v in
                let comprobado = Dinero.deApi(v.montoComprobado)
                return n + (comprobado != 0 ? comprobado : Dinero.deApi(v.montoSolicitado))
            }
        let pasajes = lista.filter { esPasajeDeTraslado($0) && $0.estatus != "Rechazado" && dia($0.fechaSolicitud) == hoy }
        let numeroMes = Int(hoy.dropFirst(5).prefix(2)) ?? 0
        return Cifras(
            esperan: esperan,
            porComprobar: porComprobar,
            comprobadoMes: comprobadoMes,
            mes: (1...12).contains(numeroMes) ? meses[numeroMes - 1] : "",
            pasajesHoy: pasajes.reduce(0) { $0 + Dinero.deApi($1.montoSolicitado) },
            trasladosHoy: pasajes.count
        )
    }

    struct Chip: Equatable, Identifiable {
        let filtro: Filtro
        let cuenta: Int
        var id: String { filtro.rawValue }
    }

    /// Los chips que se pintan: «Todas» siempre y los demás solo si traen algo (un chip con 0 no se pinta).
    static func chips(_ lista: [Viatico], puedeAprobar: Bool) -> [Chip] {
        Filtro.allCases.compactMap { f in
            let n = lista.filter { pasa($0, f, puedeAprobar: puedeAprobar) }.count
            return f == .todas || n > 0 ? Chip(filtro: f, cuenta: n) : nil
        }
    }
}

/// Las cifras de arriba de «Del equipo». Ola 1 (19-12-2026): UNA línea de texto con solo las que no son cero (antes cuatro
/// cajas de 76 pt que empujaban la primera tarjeta bajo el pliegue, casi siempre con ceros).
struct ViaticosBandejaCifras: View {
    let cifras: ViaticosBandeja.Cifras

    private var lineas: [NxCifraEnLinea] {
        var salida: [NxCifraEnLinea] = []
        if cifras.esperan > 0 {
            salida.append(NxCifraEnLinea(
                id: "esperan",
                valor: "\(cifras.esperan)",
                etiqueta: cifras.esperan == 1 ? "espera tu visto bueno" : "esperan tu visto bueno",
                pideAccion: true
            ))
        }
        if cifras.porComprobar > 0 {
            salida.append(NxCifraEnLinea(id: "por-comprobar", valor: Dinero.pesos(cifras.porComprobar), etiqueta: "por comprobar"))
        }
        if cifras.comprobadoMes > 0 {
            salida.append(NxCifraEnLinea(
                id: "comprobado",
                valor: Dinero.pesos(cifras.comprobadoMes),
                etiqueta: cifras.mes.isEmpty ? "comprobado" : "comprobado en \(cifras.mes)"
            ))
        }
        if cifras.pasajesHoy > 0 {
            salida.append(NxCifraEnLinea(
                id: "pasajes",
                valor: Dinero.pesos(cifras.pasajesHoy),
                etiqueta: cifras.trasladosHoy == 1 ? "de pasajes de 1 traslado hoy" : "de pasajes de \(cifras.trasladosHoy) traslados hoy"
            ))
        }
        return salida
    }

    var body: some View {
        NxCifrasEnLinea(cifras: lineas)
            .accessibilityIdentifier("viaticos-cifras")
    }
}

/// Los chips de filtro rápido: los mismos `NxFilterPill` de toda la app (el elegido, en la tinta del módulo).
struct ViaticosBandejaChips: View {
    let chips: [ViaticosBandeja.Chip]
    @Binding var filtro: ViaticosBandeja.Filtro

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(chips) { chip in
                    let f = chip.filtro
                    NxFilterPill(
                        label: f == .todas ? f.etiqueta : "\(f.etiqueta) · \(chip.cuenta)",
                        selected: f == filtro,
                        onClick: {
                            NxHaptics.tick()
                            filtro = f
                        }
                    )
                    .accessibilityIdentifier("viaticos-chip-\(f.rawValue)")
                }
            }
        }
    }
}
