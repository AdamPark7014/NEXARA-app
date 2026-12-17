import SwiftUI

/// «Cronología por día» del proyecto (maqueta aprobada, tanda 2; web 7624d52, `apps/web/lib/proyecto-cronologia-dia.ts`).
/// Las actividades del proyecto agrupadas por el día en que se hacen: cuántas van cerradas, quién las lleva y si el día
/// ya se hizo, va hoy, está programado o se quedó atrás. Las actividades son de un solo día (regla de Adam, 20-11), así
/// que cada una cae en uno. `fechaInicio` es un instante y se lee en la hora de México; `periodoInicio` es un día de
/// calendario (medianoche UTC) y se toma tal cual.
enum ProyectoCronologiaDia {
    enum Estado: Equatable {
        case hecho, enCurso, programado, atrasado

        var etiqueta: String {
            switch self {
            case .hecho: return "Hecho"
            case .enCurso: return "En curso"
            case .programado: return "Programado"
            case .atrasado: return "Atrasado"
            }
        }
    }

    struct Dia: Equatable, Identifiable {
        let fecha: String
        let numero: Int
        let cuando: String
        let titulos: String
        let hechas: Int
        let total: Int
        let personas: [ProyectoRefPersona]
        let estado: Estado
        var id: String { fecha }
    }

    struct Cronologia: Equatable {
        let dias: [Dia]
        let sinFecha: Int
        let hechas: Int
        let total: Int
        /// nil sin actividades con fecha.
        var porcentaje: Int? { total == 0 ? nil : Int((Double(hechas) / Double(total) * 100).rounded()) }
    }

    private static let zona = TimeZone(identifier: "America/Mexico_City")!
    private static let diasCortos = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"]

    private static let isoConFraccion: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let isoSimple = ISO8601DateFormatter()

    private static func calendario(_ zona: TimeZone) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zona
        return c
    }

    /// «2026-12-16» del instante, en la hora de México.
    static func diaDeMexico(_ fecha: Date) -> String {
        let c = calendario(zona).dateComponents([.year, .month, .day], from: fecha)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    private static func diaDeInstante(_ valor: String) -> String? {
        guard let d = isoConFraccion.date(from: valor) ?? isoSimple.date(from: valor) else { return nil }
        return diaDeMexico(d)
    }

    private static func diaDe(_ a: ProyectoActividad) -> String? {
        if let v = a.fechaInicio, !v.isEmpty { return diaDeInstante(v) }
        if let v = a.periodoInicio, v.count >= 10 {
            let dia = String(v.prefix(10))
            return dia.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil ? dia : nil
        }
        if let v = a.fechaEntregaEsperada, !v.isEmpty { return diaDeInstante(v) }
        return nil
    }

    private static func fechaUTC(_ iso: String) -> Date? {
        var c = DateComponents()
        let partes = iso.split(separator: "-").compactMap { Int($0) }
        guard partes.count == 3 else { return nil }
        c.year = partes[0]; c.month = partes[1]; c.day = partes[2]; c.hour = 12
        return calendario(TimeZone(identifier: "UTC")!).date(from: c)
    }

    private static func sumarUnDia(_ iso: String) -> String {
        guard let d = fechaUTC(iso), let m = calendario(TimeZone(identifier: "UTC")!).date(byAdding: .day, value: 1, to: d) else { return iso }
        let c = calendario(TimeZone(identifier: "UTC")!).dateComponents([.year, .month, .day], from: m)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// «Hoy · mié 16», «Mañana · jue 17» o «Lun 21».
    static func cuandoEs(_ fecha: String, hoy: String) -> String {
        guard let d = fechaUTC(fecha) else { return fecha }
        let c = calendario(TimeZone(identifier: "UTC")!)
        let corto = "\(diasCortos[c.component(.weekday, from: d) - 1]) \(c.component(.day, from: d))"
        if fecha == hoy { return "Hoy · \(corto)" }
        if fecha == sumarUnDia(hoy) { return "Mañana · \(corto)" }
        return corto.prefix(1).uppercased() + corto.dropFirst()
    }

    /// Como `isActivityCompleted` de la web: finalizada, completada o aprobada.
    static func hecha(_ estatus: String?) -> Bool {
        (estatus ?? "").range(of: "finaliz|completada|approved|aprobada", options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// «IPADE — Cableado piso 2» → «Cableado piso 2» (el nombre del proyecto ya está arriba).
    static func sinPrefijo(_ titulo: String, proyecto: String?) -> String {
        guard let base = proyecto?.trimmingCharacters(in: .whitespaces), !base.isEmpty, titulo.hasPrefix(base) else { return titulo }
        var resto = String(titulo.dropFirst(base.count))
        if let r = resto.range(of: #"^\s*[—–:-]\s*"#, options: .regularExpression) { resto.removeSubrange(r) }
        return resto.isEmpty ? titulo : resto
    }

    static func cronologia(_ actividades: [ProyectoActividad], hoy: String, proyecto: String? = nil) -> Cronologia {
        var porDia: [String: [ProyectoActividad]] = [:]
        var sinFecha = 0
        for a in actividades {
            if (a.estatus ?? "").range(of: "cancel", options: .caseInsensitive) != nil { continue }
            guard let dia = diaDe(a) else { sinFecha += 1; continue }
            porDia[dia, default: []].append(a)
        }
        let dias = porDia.keys.sorted().enumerated().map { i, fecha -> Dia in
            let lista = porDia[fecha] ?? []
            let hechas = lista.filter { hecha($0.estatus) }.count
            var personas: [ProyectoRefPersona] = []
            for a in lista {
                if let r = a.responsable, !personas.contains(where: { $0.id == r.id }) { personas.append(r) }
            }
            let estado: Estado = hechas == lista.count ? .hecho : fecha < hoy ? .atrasado : fecha == hoy ? .enCurso : .programado
            let titulos = lista.map { a -> String in
                let t = (a.titulo ?? "").trimmingCharacters(in: .whitespaces)
                return sinPrefijo(t.isEmpty ? "Actividad sin título" : t, proyecto: proyecto)
            }.joined(separator: " · ")
            return Dia(fecha: fecha, numero: i + 1, cuando: cuandoEs(fecha, hoy: hoy), titulos: titulos,
                       hechas: hechas, total: lista.count, personas: personas, estado: estado)
        }
        return Cronologia(dias: dias, sinFecha: sinFecha,
                          hechas: dias.reduce(0) { $0 + $1.hechas }, total: dias.reduce(0) { $0 + $1.total })
    }

    /// Con muchos días: los atrasados y los que siguen desde hoy, hasta `n`; si todo quedó atrás y al día, los últimos.
    static func ventana(_ dias: [Dia], hoy: String, n: Int) -> [Dia] {
        guard dias.count > n else { return dias }
        let elegidos = Array(dias.filter { $0.estado == .atrasado || $0.fecha >= hoy }.prefix(n))
        return elegidos.isEmpty ? Array(dias.suffix(n)) : elegidos
    }
}

/// La tarjeta del Resumen: «Avance real» arriba y un renglón por día de obra.
struct ProyectoCronologiaDiaCard: View {
    let cronologia: ProyectoCronologiaDia.Cronologia
    let hoy: String

    @State private var todos = false
    private let maximo = 6

    private var visibles: [ProyectoCronologiaDia.Dia] {
        todos ? cronologia.dias : ProyectoCronologiaDia.ventana(cronologia.dias, hoy: hoy, n: maximo)
    }

    var body: some View {
        NxAgrupada(titulo: "Cronología por día", pie: cronologia.sinFecha > 0
            ? "\(cronologia.sinFecha) \(cronologia.sinFecha == 1 ? "actividad sin fecha" : "actividades sin fecha")" : nil) {
            VStack(alignment: .leading, spacing: 0) {
                if let pct = cronologia.porcentaje {
                    Text("Avance real: \(cronologia.hechas) de \(cronologia.total) \(cronologia.total == 1 ? "actividad" : "actividades") · \(pct) %")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.fg)
                        .monospacedDigit()
                        .padding(16)
                }
                ForEach(visibles) { dia in
                    NxAgrupadaDivisor()
                    renglon(dia)
                }
                if !todos && visibles.count < cronologia.dias.count {
                    NxAgrupadaDivisor()
                    Button {
                        NxHaptics.tick()
                        todos = true
                    } label: {
                        Text("Ver los \(cronologia.dias.count) días")
                            .font(NxV2Type.cuerpoFuerte)
                            .foregroundStyle(NxColors.brandText)
                            .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("proyecto-cronologia-todos")
                }
            }
        }
        .accessibilityIdentifier("proyecto-cronologia-dia")
    }

    private func colorDe(_ e: ProyectoCronologiaDia.Estado) -> Color {
        switch e {
        case .hecho: return NxColors.successText
        case .enCurso: return NxColors.infoText
        case .programado: return NxColors.neutralText
        case .atrasado: return NxColors.dangerText
        }
    }

    private func renglon(_ dia: ProyectoCronologiaDia.Dia) -> some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Día \(dia.numero)")
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundStyle(NxColors.muted)
                Text(dia.cuando)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(dia.estado == .enCurso ? NxColors.fg : NxColors.fg2)
            }
            .frame(width: 92, alignment: .leading)
            VStack(alignment: .leading, spacing: 6) {
                Text(dia.titulos)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                HStack(spacing: 8) {
                    // Barra en segmentos: uno por actividad, lleno si ya cerró.
                    HStack(spacing: 2) {
                        ForEach(0..<dia.total, id: \.self) { i in
                            Capsule()
                                .fill(i < dia.hechas ? colorDe(.hecho) : NxColors.seleccion)
                                .frame(height: 4)
                        }
                    }
                    .frame(maxWidth: 120)
                    Text("\(dia.hechas) de \(dia.total)")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .monospacedDigit()
                    Spacer(minLength: 0)
                    HStack(spacing: -6) {
                        ForEach(dia.personas.prefix(3), id: \.id) { p in
                            NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 22, estilo: .persona, borde: NxColors.card)
                        }
                    }
                    .accessibilityHidden(true)
                }
                Text(dia.estado.etiqueta)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(colorDe(dia.estado))
            }
        }
        .padding(16)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Día \(dia.numero), \(dia.cuando), \(dia.titulos), \(dia.hechas) de \(dia.total) cerradas, \(dia.estado.etiqueta)"
            + (dia.personas.isEmpty ? "" : ", con \(dia.personas.map(\.nombre).joined(separator: ", "))"))
    }
}
