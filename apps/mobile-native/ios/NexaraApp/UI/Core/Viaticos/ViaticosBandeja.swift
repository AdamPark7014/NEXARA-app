import SwiftUI

/// Cifras y filtros rápidos de los viáticos del equipo (maqueta aprobada, tanda 4; web e78ad93,
/// `apps/web/lib/viaticos-bandeja.ts`): lo que espera tu visto bueno, lo que falta comprobar, lo comprobado en el mes y
/// los pasajes de traslados de hoy (categoría TRANSPORTE con motivo «Pasaje de …»). En la app va en «Del equipo», donde
/// quien aprueba ve los viáticos de su gente; el técnico sigue con su saldo.
enum ViaticosBandeja {
    enum Filtro: String, CaseIterable, Identifiable {
        case todas, teTocan, faltaComprobar, comprobadas
        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .todas: return "Todas"
            case .teTocan: return "Te tocan"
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

    static func esPasajeDeTraslado(_ v: Viatico) -> Bool {
        v.categoria == "TRANSPORTE" && v.motivo.lowercased().hasPrefix("pasaje de ")
    }

    static func pasa(_ v: Viatico, _ filtro: Filtro, puedeAprobar: Bool) -> Bool {
        switch filtro {
        case .todas: return true
        // La API dice por viático si te toca (39e719eab); sin ese dato, el permiso general y «Pendiente».
        case .teTocan: return v.puedeDecidir?.aprobar ?? (puedeAprobar && v.estatus == "Pendiente")
        case .faltaComprobar: return (v.estatus == "Aprobado" || v.estatus == "Pagado") && !tieneComprobante(v)
        case .comprobadas: return v.estatus != "Rechazado" && tieneComprobante(v)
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
            .reduce(0) { $0 + Dinero.deApi($1.montoSolicitado) }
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

/// Las cuatro cifras arriba de «Del equipo».
struct ViaticosBandejaCifras: View {
    let cifras: ViaticosBandeja.Cifras

    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
            celda("\(cifras.esperan)", "Esperan tu visto bueno", tono: cifras.esperan > 0 ? NxColors.warningText : NxColors.fg)
            celda(Dinero.pesos(cifras.porComprobar), "Por comprobar")
            celda(Dinero.pesos(cifras.comprobadoMes), cifras.mes.isEmpty ? "Comprobado" : "Comprobado en \(cifras.mes)")
            celda(Dinero.pesos(cifras.pasajesHoy),
                  cifras.trasladosHoy == 1 ? "Pasajes de 1 traslado hoy" : "Pasajes de \(cifras.trasladosHoy) traslados hoy")
        }
        .accessibilityIdentifier("viaticos-cifras")
    }

    private func celda(_ valor: String, _ etiqueta: String, tono: Color = NxColors.fg) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(valor)
                .font(NxV2Type.cifra)
                .monospacedDigit()
                .foregroundStyle(tono)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(etiqueta)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(2)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 76, alignment: .topLeading)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
        .accessibilityElement(children: .combine)
    }
}

/// Los chips de filtro rápido.
struct ViaticosBandejaChips: View {
    let chips: [ViaticosBandeja.Chip]
    @Binding var filtro: ViaticosBandeja.Filtro

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(chips) { chip in
                    let f = chip.filtro
                    let n = chip.cuenta
                    let activo = f == filtro
                    Button {
                        NxHaptics.tick()
                        filtro = f
                    } label: {
                        Text(f == .todas ? f.etiqueta : "\(f.etiqueta) · \(n)")
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(activo ? NxColors.primarioTexto : NxColors.fg)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 36)
                            .background(activo ? NxColors.primario : NxColors.seleccion, in: Capsule())
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(activo ? .isSelected : [])
                    .accessibilityIdentifier("viaticos-chip-\(f.rawValue)")
                }
            }
        }
    }
}
