import SwiftUI

/// «Para hacer una cotización se debe de iniciar la actividad de la cotización» (Adam, 18-12-2026). Igual que la web y
/// Android: se cotiza desde una de mis actividades de cotización (la que no está iniciada se inicia en el mismo toque) o
/// se crea la propia, se inicia y se abre el formulario. La API no deja cotizar desde una actividad sin iniciar.
struct NuevaCotizacionDesdeActividad: View {
    @ObservedObject var m: NuevaCotizacionModelo
    @State private var que = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                Text("Toda cotización sale de su actividad: iníciala y cotiza. Al enviar la cotización al cliente, la actividad queda hecha.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                if let e = m.errorActividades {
                    NxErrorBlock(message: e, onRetry: { Task { await m.cargarActividades() } })
                }
                if let lista = m.actividades {
                    if lista.isEmpty {
                        Text("No tienes actividades de cotización abiertas.")
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                    } else {
                        VStack(alignment: .leading, spacing: NxSpacing.s) {
                            Text("Tus actividades de cotización").font(NxType.titleMedium)
                            ForEach(lista) { a in fila(a) }
                        }
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
                VStack(alignment: .leading, spacing: NxSpacing.s) {
                    Text("¿Otra cotización?").font(NxType.titleMedium)
                    NxOutlinedCampo(label: "Qué vas a cotizar", text: Binding(get: { que }, set: { que = String($0.prefix(180)) }), fondoEtiqueta: NxColors.surface)
                        .accessibilityIdentifier("cotizar-que")
                    Text("Qué vas a cotizar y para quién. Ej.: cámaras para la bodega de IPADE.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                    NxPrimaryButton(
                        "Crear, iniciar y cotizar",
                        loading: m.iniciando == -1,
                        enabled: m.iniciando == nil && NuevaCotizacionRules.puedeCrearActividad(que)
                    ) { Task { await m.crearEIniciar(que) } }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.s)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .scrollDismissesKeyboard(.interactively)
        .nxScreenBackground()
    }

    private func fila(_ a: ActividadParaCotizarDto) -> some View {
        HStack(alignment: .center, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 2) {
                Text(a.titulo ?? "").font(NxType.bodyMedium).foregroundStyle(NxColors.fg)
                Text([a.anNumber, a.iniciada ? "Iniciada" : a.estatus].compactMap { $0 }.joined(separator: " · "))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            Spacer(minLength: NxSpacing.s)
            if a.iniciada {
                NxSecondaryButton("Cotizar") { m.cotizarCon(a.id) }
                    .accessibilityIdentifier("cotizar-\(a.id)")
            } else {
                NxSecondaryButton("Iniciar", loading: m.iniciando == a.id, enabled: m.iniciando == nil) {
                    Task { await m.iniciarYCotizar(a.id) }
                }
                .accessibilityIdentifier("iniciar-\(a.id)")
            }
        }
        .padding(NxSpacing.m)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 12))
    }
}
