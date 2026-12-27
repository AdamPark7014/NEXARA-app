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
                if let e = m.errorActividades {
                    NxErrorBlock(message: e, onRetry: { Task { await m.cargarActividades() } })
                }
                if let lista = m.actividades {
                    // Sin actividades abiertas no hace falta decirlo: lo de abajo crea la suya.
                    if !lista.isEmpty {
                        NxSeccionMaqueta("Tus actividades de cotización") {
                            NxAgrupadaLista(lista, pie: "Al enviarla al cliente, la actividad queda hecha.") { a in fila(a) }
                        }
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
                NxSeccionMaqueta((m.actividades ?? []).isEmpty ? "¿Qué vas a cotizar?" : "¿Otra cotización?") {
                    NxOutlinedCampo(label: "Qué y para quién", text: Binding(get: { que }, set: { que = String($0.prefix(180)) }), fondoEtiqueta: NxColors.elevada)
                        .accessibilityIdentifier("cotizar-que")
                    Text("Ej.: cámaras para la bodega de Plaza Norte")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .padding(.horizontal, 4)
                    if let e = m.errorAlEmpezar {
                        Text(e).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText).fixedSize(horizontal: false, vertical: true)
                    }
                    NxPrimaryButton(
                        "Empezar a cotizar",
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
        .frame(maxWidth: .infinity, maxHeight: .infinity).background(NxColors.elevada.ignoresSafeArea())
    }

    private func fila(_ a: ActividadParaCotizarDto) -> some View {
        HStack(alignment: .center, spacing: NxSpacing.s) {
            VStack(alignment: .leading, spacing: 2) {
                Text(a.titulo ?? "").font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
                Text([a.anNumber, a.iniciada ? "Iniciada" : a.estatus].compactMap { $0 }.joined(separator: " · "))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            Spacer(minLength: NxSpacing.s)
            if a.iniciada {
                NxBotonDeFila(titulo: "Cotizar") { m.cotizarCon(a.id) }
                    .accessibilityIdentifier("cotizar-\(a.id)")
            } else {
                NxBotonDeFila(titulo: m.iniciando == a.id ? "Iniciando…" : "Iniciar", habilitado: m.iniciando == nil) {
                    Task { await m.iniciarYCotizar(a.id) }
                }
                .accessibilityIdentifier("iniciar-\(a.id)")
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
    }
}
