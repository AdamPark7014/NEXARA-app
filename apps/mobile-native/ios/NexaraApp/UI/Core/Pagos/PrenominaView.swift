import SwiftUI

/// «Prenómina»: lo sugerido de cada quien en el periodo y un borrador por persona elegida. Espejo de `PrenominaHoja.kt`.
struct PrenominaView: View {
    typealias Reglas = PrenominaReglas

    let onCreados: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var desde: String
    @State private var hasta: String
    @State private var filas: [PrenominaFila]?
    @State private var elegidas: Set<Int> = []
    @State private var errorCarga: String?
    @State private var intento = 0
    @State private var enviando = false
    @State private var error: String?
    @State private var resultado: String?

    init(desde: String, hasta: String, onCreados: @escaping () -> Void) {
        self.onCreados = onCreados
        _desde = State(initialValue: desde)
        _hasta = State(initialValue: hasta)
    }

    var body: some View {
        if let resultado {
            NxSheet(title: "Prenómina", cancelLabel: "Cerrar", size: .corta, onCancel: { dismiss() }) {
                Text(resultado)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
        } else {
            formulario
        }
    }

    private var formulario: some View {
        NxSheet(
            title: "Prenómina",
            actionLabel: Reglas.etiquetaCrear(elegidas.count),
            actionEnabled: filas != nil && !elegidas.isEmpty && !enviando,
            actionLoading: enviando,
            disabledReason: filas != nil && elegidas.isEmpty ? "Elige al menos a una persona." : nil,
            size: .completa,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: crear
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                nota("Crea un pago en borrador por persona. El dinero no se mueve hasta marcarlo pagado.")
                NxFechaCampo(label: "Desde", value: $desde)
                NxFechaCampo(label: "Hasta", value: $hasta)
                ErrorEnHoja(texto: error)
                contenido
            }
            .disabled(enviando)
        }
        .task(id: "\(desde)|\(hasta)|\(intento)") { await cargar() }
    }

    @ViewBuilder
    private var contenido: some View {
        if let falta = Reglas.faltaPeriodo(desde: desde, hasta: hasta) {
            nota(falta)
        } else if let errorCarga {
            NxErrorBlock(message: errorCarga, onRetry: { intento += 1 })
        } else if let filas {
            if filas.isEmpty {
                nota("No hay personal en esta empresa.")
            } else {
                if let aviso = Reglas.aviso(filas) {
                    Text(aviso)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text("\(Dinero.pesos(Reglas.total(filas, elegidas: elegidas))) entre \(elegidas.count) de \(filas.count)")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                NxFormGroup {
                    ForEach(Array(filas.enumerated()), id: \.offset) { indice, f in
                        if indice > 0 { NxInsetDivider() }
                        fila(f)
                    }
                }
            }
        } else {
            NxSkeletonList(itemCount: 5, itemHeight: 56)
        }
    }

    private func fila(_ f: PrenominaFila) -> some View {
        let puede = Reglas.seElige(f)
        let marcada = f.userId.map { elegidas.contains($0) } ?? false
        return NxFila(
            titulo: f.nombre ?? "Sin nombre",
            subtitulo: Reglas.detalle(f),
            onClick: puede ? { alternar(f) } : nil,
            leading: {
                Image(systemName: marcada ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(marcada ? NxColors.brand : NxColors.muted)
                    .accessibilityLabel(marcada ? "Elegida" : "Sin elegir")
            },
            trailing: {
                Text(Reglas.monto(f))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(puede ? NxColors.fg : NxColors.muted)
            }
        )
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func alternar(_ f: PrenominaFila) {
        guard let id = f.userId, !enviando else { return }
        if elegidas.contains(id) { elegidas.remove(id) } else { elegidas.insert(id) }
    }

    @MainActor
    private func cargar() async {
        filas = nil
        errorCarga = nil
        error = nil
        guard Reglas.faltaPeriodo(desde: desde, hasta: hasta) == nil else { return }
        do {
            let leidas = try await PrenominaRepository.filas(desde: desde, hasta: hasta)
            guard !Task.isCancelled else { return }
            elegidas = Set(leidas.filter(Reglas.seElige).compactMap(\.userId))
            filas = leidas
        } catch {
            if Task.isCancelled { return }
            errorCarga = error.toUserMessage(fallback: "No se pudo calcular la prenómina")
        }
    }

    private func crear() {
        guard let leidas = filas, !elegidas.isEmpty, !enviando else { return }
        enviando = true
        error = nil
        let personas = elegidas.sorted()
        Task { @MainActor in
            do {
                let r = try await PrenominaRepository.crearBorradores(desde: desde, hasta: hasta, personas: personas)
                resultado = Reglas.resultado(r, filas: leidas)
                onCreados()
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudieron crear los borradores")
            }
            enviando = false
        }
    }
}
