import SwiftUI

/// Qué extra se abrió: el de todo el equipo o el de una persona.
struct ExtraPorAbrir: Identifiable, Hashable {
    /// nil = todo el equipo.
    let persona: Int?
    var id: Int { persona ?? 0 }
}

/// Todo el extra por decidir en una hoja: por persona, un día por renglón, con lo que se autoriza a la vista. Android
/// `HorasExtraHoja.kt`.
struct HorasExtraHoja: View {
    let filas: [KpiPersonaFila]
    let solo: Int?
    /// `true` si se decidió algo y hay que volver a leer los totales.
    let onCerrar: (Bool) -> Void

    /// Los días que ya se decidieron aquí: dejan de salir sin volver a pedir todo.
    @State private var decididos: Set<String> = []
    /// El día que se está guardando.
    @State private var ocupado: String?
    @State private var error: String?
    @State private var hecho: String?

    var body: some View {
        let personas = HorasExtraRules.pendientes(filas, decididos: decididos, solo: solo)
        NxSheet(
            title: "Horas extra por aprobar",
            cancelLabel: "Cerrar",
            size: .alta,
            dismissDisabled: ocupado != nil,
            swipeDisabled: !decididos.isEmpty,
            onCancel: { onCerrar(!decididos.isEmpty) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Solo lo aprobado llega a la nómina.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                ErrorEnHoja(texto: error)
                if let hecho {
                    Text(hecho)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxTone.success.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if personas.isEmpty {
                    NxEmptyState(
                        title: "Todo decidido",
                        subtitle: "Si te equivocaste en alguno, «Corregir horas extra» lo regresa a pendiente en la tarjeta de la persona.",
                        systemImage: "checkmark.circle"
                    )
                }
                ForEach(personas) { p in grupo(p) }
            }
        }
    }

    @ViewBuilder
    private func grupo(_ p: HorasExtraRules.Persona) -> some View {
        NxFormGroup(header: p.nombre) {
            ForEach(Array(p.dias.enumerated()), id: \.element) { i, d in
                if i > 0 { NxInsetDivider() }
                DiaPorDecidir(
                    dia: d,
                    ocupado: ocupado == HorasExtraRules.clave(p.id, d.fecha),
                    habilitado: ocupado == nil,
                    onDecidir: { minutos, aprobar in mandar(p, [(d, minutos)], aprobar: aprobar) }
                )
            }
        }
        if p.dias.count > 1 {
            NxTextButton("Aprobar los \(p.dias.count) días como salieron") {
                mandar(p, p.dias.map { ($0, HorasExtraRules.porOmision($0.minutos ?? 0)) }, aprobar: true)
            }
            .disabled(ocupado != nil)
            .frame(maxWidth: .infinity)
        }
    }

    /// Uno por uno: si el tercero falla, los dos primeros ya quedaron y la hoja lo enseña.
    private func mandar(_ p: HorasExtraRules.Persona, _ dias: [(KpiExtraPorDecidir, Int)], aprobar: Bool) {
        guard ocupado == nil else { return }
        ocupado = ""
        Task { @MainActor in
            do {
                for (d, minutos) in dias {
                    guard let fecha = d.fecha else { continue }
                    let clave = HorasExtraRules.clave(p.id, fecha)
                    ocupado = clave
                    error = nil
                    hecho = nil
                    try await CoreExtrasRepository.shared.decidirHorasExtra(userId: p.id, fecha: fecha, minutos: minutos, aprobar: aprobar)
                    decididos.insert(clave)
                    hecho = HorasExtraRules.hecho(p.nombre, fecha, minutos: minutos, aprobar: aprobar)
                }
            } catch let fallo {
                error = fallo.toUserMessage(fallback: "No se pudo guardar la decisión")
            }
            ocupado = nil
        }
    }
}

private struct DiaPorDecidir: View {
    let dia: KpiExtraPorDecidir
    let ocupado: Bool
    let habilitado: Bool
    let onDecidir: (Int, Bool) -> Void
    @State private var minutos: Int

    init(dia: KpiExtraPorDecidir, ocupado: Bool, habilitado: Bool, onDecidir: @escaping (Int, Bool) -> Void) {
        self.dia = dia
        self.ocupado = ocupado
        self.habilitado = habilitado
        self.onDecidir = onDecidir
        _minutos = State(initialValue: HorasExtraRules.porOmision(dia.minutos ?? 0))
    }

    private var calculado: Int { dia.minutos ?? 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(HorasExtraRules.dia(dia.fecha)).font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                Text(HorasExtraRules.detalle(dia)).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
            if let aviso = HorasExtraRules.aviso(calculado) {
                Text(aviso)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxTone.danger.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Stepper {
                HStack(spacing: NxSpacing.s) {
                    Text("Tiempo por aprobar").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    Text(HorasExtraRules.horas(minutos)).font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
                }
            } onIncrement: {
                minutos = HorasExtraRules.mas(minutos, calculado: calculado)
            } onDecrement: {
                minutos = HorasExtraRules.menos(minutos)
            }
            .disabled(!habilitado)
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Rechazar", enabled: habilitado, fullWidth: true) { onDecidir(calculado, false) }
                NxPrimaryButton("Aprobar", loading: ocupado, enabled: habilitado) { onDecidir(minutos, true) }
            }
        }
        .padding(NxSpacing.screenH)
    }
}
