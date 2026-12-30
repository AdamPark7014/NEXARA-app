import SwiftUI

/// Reporte de viáticos en la mesa de la gestora (Adam, 18-12-2026: «el versus del total del mes… o dinámico por fechas
/// de solicitados versus los que se comprobaron… y por persona»). Las cuentas las hace la API
/// (`GET gestion-viaticos/reporte`); aquí solo se elige el periodo. Espejo de Android `ReporteViaticosSeccion`.
struct TotalesReporte: Decodable, Equatable {
    var viaticos: Int = 0
    var solicitado: Double = 0
    var aprobado: Double = 0
    var noAprobado: Double = 0
    var enTramite: Double = 0
    var comprobado: Double = 0
    var enRevision: Double = 0
    var porComprobar: Double = 0
    var excedente: Double = 0
    var porcentaje: Int = 0
    var usuarioId: Int? = nil
    var nombre: String? = nil
    var mes: String? = nil
}

struct ReporteViaticos: Decodable, Equatable {
    var desde: String = ""
    var hasta: String = ""
    var totales = TotalesReporte()
    var personas: [TotalesReporte] = []
    var meses: [TotalesReporte] = []
}

enum ReporteViaticosReglas {
    static let alDia = "Al día"

    /// Lo que se dice de quien ya no debe comprobar nada. «Al día» solo si hubo dinero y quedó cerrado: en trámite todavía no es nada.
    static func sinFaltante(_ t: TotalesReporte) -> String {
        if t.enRevision > 0 { return "En revisión" }
        if t.enTramite > 0 { return "En trámite" }
        return t.aprobado <= 0 ? "Sin aprobar" : alDia
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// «dic 2026».
    static func nombreMes(_ mes: String) -> String {
        let p = mes.split(separator: "-")
        guard p.count == 2, let m = Int(p[1]), (1...12).contains(m) else { return mes }
        return "\(meses[m - 1]) \(p[0])"
    }

    /// Mes de al lado: -1 el anterior, +1 el siguiente.
    static func moverMes(_ mes: String, _ delta: Int) -> String {
        let p = mes.split(separator: "-").compactMap { Int($0) }
        guard p.count == 2 else { return mes }
        let total = p[0] * 12 + (p[1] - 1) + delta
        return String(format: "%04d-%02d", total / 12, total % 12 + 1)
    }

    static func viaticos(_ n: Int) -> String { n == 1 ? "1 viático" : "\(n) viáticos" }

    static func diaMexico(_ fecha: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: fecha)
    }

    static func query(mes: String?, desde: String?, hasta: String?, usuarioId: Int?) -> [String: String] {
        var q: [String: String] = [:]
        if let mes { q["mes"] = mes }
        if let desde { q["desde"] = desde }
        if let hasta { q["hasta"] = hasta }
        if let usuarioId { q["usuarioId"] = String(usuarioId) }
        return q
    }
}

struct ReporteViaticosView: View {
    @State private var porFechas = false
    @State private var mes = String(ReporteViaticosReglas.diaMexico(Date()).prefix(7))
    @State private var desde = Calendar.current.date(from: Calendar.current.dateComponents([.year, .month], from: Date())) ?? Date()
    @State private var hasta = Date()
    @State private var persona: (id: Int, nombre: String)?
    @State private var datos: ReporteViaticos?
    @State private var error: String?
    @State private var cargando = false

    private var mesHoy: String { String(ReporteViaticosReglas.diaMexico(Date()).prefix(7)) }
    private var clave: String {
        porFechas
            ? "f:\(ReporteViaticosReglas.diaMexico(desde)):\(ReporteViaticosReglas.diaMexico(hasta)):\(persona?.id ?? 0)"
            : "m:\(mes):\(persona?.id ?? 0)"
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                periodo
                if let error {
                    NxAlertBanner(
                        alert: NxAlert(id: "reporte-error", title: error, subtitle: nil, tone: .danger),
                        actionLabel: "Reintentar",
                        onAction: { Task { await cargar() } }
                    )
                }
                if let d = datos {
                    totales(d.totales)
                    if d.totales.viaticos == 0 {
                        Text("No hay viáticos solicitados en este periodo.")
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                    } else {
                        Text("Por persona").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                        ForEach(d.personas, id: \.usuarioId) { p in
                            Button {
                                guard let id = p.usuarioId else { return }
                                persona = persona?.id == id ? nil : (id, p.nombre ?? "Persona")
                            } label: {
                                fila(p.nombre ?? "Persona", p)
                            }
                            .buttonStyle(.plain)
                        }
                        if d.meses.count > 1 {
                            Text("Por mes").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                            ForEach(d.meses, id: \.mes) { m in
                                fila(ReporteViaticosReglas.nombreMes(m.mes ?? ""), m)
                            }
                        }
                    }
                } else if cargando {
                    NxSkeletonList(itemCount: 2, itemHeight: 96)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxRecargable { await cargar() }
        .task(id: clave) { await cargar() }
    }

    private var periodo: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxFormChips(
                opciones: [NxOpcion(id: false, titulo: "Por mes"), NxOpcion(id: true, titulo: "Por fechas")],
                seleccion: porFechas
            ) { porFechas = $0 }
            if porFechas {
                HStack(spacing: NxSpacing.s) {
                    NxFechaCampo(label: "Desde", value: $desde.comoDia, permitirLimpiar: false, hasta: hasta, fondoEtiqueta: NxColors.surface)
                    NxFechaCampo(label: "Hasta", value: $hasta.comoDia, permitirLimpiar: false, desde: desde, fondoEtiqueta: NxColors.surface)
                }
            } else {
                HStack {
                    Button { mes = ReporteViaticosReglas.moverMes(mes, -1) } label: {
                        Image(systemName: "chevron.left").frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Mes anterior")
                    Text(ReporteViaticosReglas.nombreMes(mes).capitalized)
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .frame(maxWidth: .infinity)
                    Button { mes = ReporteViaticosReglas.moverMes(mes, 1) } label: {
                        Image(systemName: "chevron.right").frame(width: 44, height: 44)
                    }
                    .disabled(mes >= mesHoy)
                    .accessibilityLabel("Mes siguiente")
                }
            }
            if let persona {
                Button("\(persona.nombre) · Ver a todos") { self.persona = nil }
                    .font(NxType.bodyMedium)
                    .frame(minHeight: 44)
            }
        }
    }

    private func totales(_ t: TotalesReporte) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxMetricStrip(items: [
                NxMetric(clave: "solicitado", etiqueta: "Solicitado", valor: ComprobacionTicketsReglas.pesos(t.solicitado),
                         pista: ReporteViaticosReglas.viaticos(t.viaticos)),
                NxMetric(clave: "aprobado", etiqueta: "Aprobado", valor: ComprobacionTicketsReglas.pesos(t.aprobado),
                         pista: t.enTramite > 0 ? "\(ComprobacionTicketsReglas.pesos(t.enTramite)) en trámite" : nil),
                NxMetric(clave: "comprobado", etiqueta: "Comprobado", valor: ComprobacionTicketsReglas.pesos(t.comprobado),
                         pista: "\(t.porcentaje) % de lo aprobado"),
                NxMetric(clave: "falta", etiqueta: "Falta comprobar o devolver", valor: ComprobacionTicketsReglas.pesos(t.porComprobar),
                         pista: t.excedente > 0 ? "\(ComprobacionTicketsReglas.pesos(t.excedente)) gastado de más" : nil,
                         color: t.porComprobar > 0 ? NxColors.warningText : nil),
            ])
            // En cero, la barra vacía no decía nada que no diga ya «0 % de lo aprobado».
            if t.aprobado > 0, t.porcentaje > 0 {
                ProgressView(value: min(1, max(0, Double(t.porcentaje) / 100))).tint(NxColors.success)
            }
        }
    }

    private func fila(_ titulo: String, _ t: TotalesReporte) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(titulo)
                    .font(NxType.bodyLarge.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Spacer()
                let cerrado = ReporteViaticosReglas.sinFaltante(t)
                Text(t.porComprobar > 0 ? "Falta \(ComprobacionTicketsReglas.pesos(t.porComprobar))" : cerrado)
                    .font(NxType.bodyMedium.weight(.semibold))
                    .foregroundStyle(t.porComprobar > 0 ? NxColors.warningText : cerrado == ReporteViaticosReglas.alDia ? NxColors.successText : NxColors.muted)
            }
            Text("Pidió \(ComprobacionTicketsReglas.pesos(t.solicitado)) · aprobado \(ComprobacionTicketsReglas.pesos(t.aprobado)) · comprobó \(ComprobacionTicketsReglas.pesos(t.comprobado))")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            Text([
                ReporteViaticosReglas.viaticos(t.viaticos),
                t.aprobado > 0 ? "\(t.porcentaje) % comprobado" : nil,
                t.enRevision > 0 ? "\(ComprobacionTicketsReglas.pesos(t.enRevision)) en revisión" : nil,
                t.excedente > 0 ? "\(ComprobacionTicketsReglas.pesos(t.excedente)) de más" : nil,
            ].compactMap { $0 }.joined(separator: " · "))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard()
    }

    private func cargar() async {
        cargando = true
        error = nil
        let q = porFechas
            ? ReporteViaticosReglas.query(mes: nil, desde: ReporteViaticosReglas.diaMexico(desde),
                                         hasta: ReporteViaticosReglas.diaMexico(hasta), usuarioId: persona?.id)
            : ReporteViaticosReglas.query(mes: mes, desde: nil, hasta: nil, usuarioId: persona?.id)
        do {
            let data = try await ApiClient.shared.get("gestion-viaticos/reporte", query: q)
            datos = try JSONDecoder().decode(ReporteViaticos.self, from: data)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo leer el reporte")
        }
        cargando = false
    }
}
