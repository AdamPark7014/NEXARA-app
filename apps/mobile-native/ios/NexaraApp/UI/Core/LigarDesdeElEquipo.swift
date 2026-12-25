import SwiftUI

/// De qué cliente o proyecto es lo que alguien del equipo tiene abierto: se toca para cambiarlo, o «+ Ligar a cliente o proyecto» si no
/// tiene (Adam, 17-12-2026). Va bajo su renglón en «Mi equipo», como en Android (`PersonBoardCard`). Abre la misma hoja del detalle.
struct LigarDesdeElEquipo: View {
    let actividad: TeamBoardOpenActivity
    let onListo: () -> Void

    @State private var opciones: LigarOpciones?
    @State private var cargando = false
    @State private var error: String?

    var body: some View {
        let quien = LigarRules.deQuien(cliente: actividad.cliente, proyecto: actividad.proyecto)
        VStack(alignment: .leading, spacing: 0) {
            Button {
                Task { await abrir() }
            } label: {
                HStack(spacing: 8) {
                    Text(quien ?? "+ Ligar a cliente o proyecto")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(quien == nil ? NxColors.brandText : NxColors.fg)
                        .lineLimit(1)
                    if cargando { ProgressView().controlSize(.small) }
                }
                .frame(maxWidth: .infinity, minHeight: 26, alignment: .leading)
                // Se ve pegado a su renglón; el toque sigue llegando a 44 pt.
                .contentShape(Rectangle().inset(by: -9))
            }
            .buttonStyle(.plain)
            .disabled(cargando)
            .accessibilityLabel(quien.map { "Es de \($0). Cambiar" } ?? "Ligar a cliente o proyecto")
            .accessibilityIdentifier("equipo-ligar")
            if let error { Text(error).nxSeVe(error).font(NxV2Type.nota).foregroundStyle(NxColors.dangerText).padding(.bottom, 8) }
        }
        // Alineado con el nombre: margen (14), foto (36) y el hueco entre ambos (12).
        .padding(.leading, 62)
        .padding(.bottom, 10)
        .padding(.trailing, NxSpacing.screenH)
        .sheet(isPresented: Binding(get: { opciones != nil }, set: { if !$0 { opciones = nil } })) {
            if let opciones {
                LigarActividadSheet(actividadId: actividad.id, opciones: opciones) { _ in
                    self.opciones = nil
                    onListo()
                }
            }
        }
    }

    private func abrir() async {
        guard !cargando else { return }
        cargando = true
        error = nil
        do {
            opciones = try await LigarRepository.opciones(actividad.id)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir")
        }
        cargando = false
    }
}
