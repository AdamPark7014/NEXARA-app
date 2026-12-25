import SwiftUI

struct ReporteGastosPdf: Identifiable {
    let titulo: String
    let data: Data
    var id: String { titulo }
}

/// De qué días es el reporte: tres rangos de un toque o las dos fechas. Espejo de `ReporteGastosHoja.kt`.
struct ReporteGastosHoja: View {
    let onListo: (ReporteGastosPdf) -> Void
    let onCerrar: () -> Void

    @State private var desde = GastosRules.rango(.esteMes, hoy: NxHoraMexico.hoy()).desde
    @State private var hasta = NxHoraMexico.hoy()
    @State private var bajando = false
    @State private var error: String?

    private var falta: String? { GastosRules.faltaParaReporte(desde: desde, hasta: hasta) }

    private var elegido: GastosRules.RangoReporte? {
        GastosRules.RangoReporte.allCases.first { opcion in
            let r = GastosRules.rango(opcion, hoy: NxHoraMexico.hoy())
            return r.desde == desde && r.hasta == hasta
        }
    }

    var body: some View {
        NxSheet(
            title: "Reporte de gastos",
            actionLabel: "Ver reporte",
            actionEnabled: falta == nil,
            actionLoading: bajando,
            disabledReason: falta,
            onCancel: onCerrar,
            onAction: ver
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxFormChips(
                    opciones: GastosRules.RangoReporte.allCases.map { NxOpcion(id: $0, titulo: $0.rawValue) },
                    seleccion: elegido,
                    onSelect: { opcion in
                        let r = GastosRules.rango(opcion, hoy: NxHoraMexico.hoy())
                        desde = r.desde
                        hasta = r.hasta
                    }
                )
                NxFechaCampo(label: "Desde", value: $desde, permitirLimpiar: false, hasta: NxClock.now)
                NxFechaCampo(label: "Hasta", value: $hasta, permitirLimpiar: false, hasta: NxClock.now)
                if let error {
                    Text(error)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func ver() {
        guard !bajando else { return }
        bajando = true
        error = nil
        Task { @MainActor in
            defer { bajando = false }
            do {
                let data = try await GastosRepository.shared.reporte(desde: desde, hasta: hasta)
                onListo(ReporteGastosPdf(titulo: "gastos-\(desde)-\(hasta).pdf", data: data))
            } catch let problema {
                error = problema.toUserMessage(fallback: "No se pudo generar el reporte")
            }
        }
    }
}
