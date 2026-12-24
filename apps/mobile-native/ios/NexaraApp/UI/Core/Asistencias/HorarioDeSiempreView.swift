import SwiftUI

/// El horario de siempre de una persona de su gente: de aquí salen sus retardos y su tiempo extra.
struct HorarioDeSiempreView: View {
    let persona: PersonaHorario
    let onListo: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var inicial: HorarioDeSiempreReglas.Formulario?
    @State private var f = HorarioDeSiempreReglas.Formulario()
    @State private var errorDeCarga: String?
    @State private var error: String?
    @State private var guardando = false

    var body: some View {
        NxSheet(
            title: "Horario de siempre",
            actionLabel: "Guardar",
            actionEnabled: inicial != nil && f != inicial && !guardando,
            actionLoading: guardando,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: { dismiss() },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(persona.nombre ?? "")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                if inicial != nil {
                    campos
                } else if let errorDeCarga {
                    NxErrorBlock(message: errorDeCarga, onRetry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 56)
                }
            }
        }
        .task { await cargar() }
        .onChange(of: f) { _, _ in error = nil }
    }

    @ViewBuilder
    private var campos: some View {
        ErrorEnHoja(texto: error)
        Text("Lo que dejes vacío queda como el de todos: 10:00 a 18:00, de lunes a viernes, 8 horas y 15 minutos de tolerancia.")
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
        HStack(spacing: 4) {
            ForEach(HorarioDeSiempreReglas.dias) { dia in
                botonDeDia(dia)
            }
        }
        HStack(alignment: .center, spacing: NxSpacing.s) {
            CampoDelineado(etiqueta: "Entra (24 h)", texto: $f.entra, teclado: .numbersAndPunctuation, habilitado: !guardando, maxLargo: 5)
            CampoDelineado(etiqueta: "Sale (24 h)", texto: $f.sale, teclado: .numbersAndPunctuation, habilitado: !guardando, maxLargo: 5)
        }
        HStack(alignment: .center, spacing: NxSpacing.s) {
            CampoDelineado(etiqueta: "Horas al día", texto: $f.jornada, teclado: .decimalPad, habilitado: !guardando, maxLargo: 4)
            CampoDelineado(etiqueta: "Tolerancia (min)", texto: $f.tolerancia, teclado: .numberPad, habilitado: !guardando, maxLargo: 3)
        }
        Text("Con este horario se miden sus retardos y su tiempo extra.")
            .font(NxType.bodySmall)
            .foregroundStyle(NxColors.muted)
        if !f.plantilla {
            NxTextButton("Dejar el de todos") { f = HorarioDeSiempreReglas.Formulario() }
                .disabled(guardando)
        }
    }

    private func botonDeDia(_ dia: HorarioDeSiempreReglas.Dia) -> some View {
        let puesto = f.dias.contains(dia.id)
        return Button { f.alternar(dia.id) } label: {
            Text(dia.nombre)
                .font(NxType.bodySmall)
                .fontWeight(puesto ? .semibold : .regular)
                .foregroundStyle(puesto ? Color.white : NxColors.fg)
                .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                .background(RoundedRectangle(cornerRadius: NxRadius.s).fill(puesto ? NxColors.brand : NxColors.sunken))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(guardando)
        .accessibilityAddTraits(puesto ? .isSelected : [])
    }

    private func cargar() async {
        errorDeCarga = nil
        do {
            let leido = HorarioDeSiempreReglas.desde(try await HorariosRepository.shared.deSiempre(userId: persona.id))
            f = leido
            inicial = leido
        } catch is CancellationError {
            return
        } catch {
            errorDeCarga = error.toUserMessage(fallback: "No se pudo cargar su horario")
        }
    }

    private func guardar() async {
        guard !guardando else { return }
        if let falta = HorarioDeSiempreReglas.falta(f) {
            error = falta
            return
        }
        guardando = true
        error = nil
        do {
            try await HorariosRepository.shared.guardarDeSiempre(HorarioDeSiempreReglas.cuerpo(userId: persona.id, f))
            guardando = false
            onListo()
            dismiss()
        } catch {
            guardando = false
            self.error = error.toUserMessage(fallback: "No se pudo guardar el horario")
        }
    }
}
