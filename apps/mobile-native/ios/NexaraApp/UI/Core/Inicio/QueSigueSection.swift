import SwiftUI

/// «¿Qué sigue?» y Mis pendientes (Velocidad Core, Ola 6): en Mi día, cuando no traes nada corriendo.
/// «Empezar» crea la actividad a tu nombre y arranca el reloj, sin escribir nada.
struct QueSigueSection: View {
    let onOpenActivity: (Int) -> Void
    let onOpenActividades: () -> Void
    /// Capataz 13-12: si arriba ya está «Lo que sigue hoy», las sugerencias repetían la idea. Con agenda solo
    /// quedan tus pendientes; sin agenda, las sugerencias ocupan ese lugar.
    var hayAgenda: Bool = false

    @State private var datos: QueSigueRespuesta?
    @State private var pendientes: [PendientePersonal] = []
    @State private var texto = ""
    @State private var ocupado = false
    @State private var error: String?
    /// El campo para anotar solo aparece al pedirlo: antes era un campo vacío fijo en Inicio.
    @State private var anotando = false

    var body: some View {
        // Un `Group` vacío no aparece y su `.task` no corre: nunca llegaban los datos.
        VStack(alignment: .leading, spacing: 12) {
            if let datos, datos.aplica {
                if !hayAgenda, !datos.sugerencias.isEmpty {
                    tarjetaSugerencias(datos)
                }
                tarjetaPendientes
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await recargar() }
    }

    private func recargar() async {
        // Sin red o con una API vieja, esta parte no estorba: el resto de Mi día sigue.
        guard let q = try? await QueSigueRepository.shared.queSigue() else { return }
        datos = q
        if let p = try? await QueSigueRepository.shared.pendientes() { pendientes = p }
    }

    private func correr(porDefecto: String, _ accion: @escaping () async throws -> Void) {
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                try await accion()
            } catch {
                self.error = error.toUserMessage(fallback: porDefecto)
            }
            await recargar()
            ocupado = false
        }
    }

    private func arrancar(_ accion: @escaping () async throws -> ActividadArrancada) {
        ocupado = true
        error = nil
        Task { @MainActor in
            do {
                let r = try await accion()
                ocupado = false
                onOpenActivity(r.activityId)
            } catch {
                self.error = error.toUserMessage(fallback: "No se pudo empezar")
                await recargar()
                ocupado = false
            }
        }
    }

    /// Botón compacto de las filas: contorno, radio 12 y 44 pt (el mismo del sistema).
    private static var estiloCompacto: NxPillButtonStyle {
        NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong)
    }

    private func tarjetaSugerencias(_ d: QueSigueRespuesta) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("¿Qué sigue?")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            if let error {
                Text(error)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.dangerText)
            }
            ForEach(d.sugerencias) { s in
                filaSugerencia(s)
            }
            if let resumen = d.resumen {
                Text(resumen)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .nxCardSurface()
    }

    private func filaSugerencia(_ s: SugerenciaQueSigue) -> some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(s.titulo)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let detalle = s.detalle {
                    Text(detalle)
                        .font(.system(size: 13))
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            botonSugerencia(s)
        }
    }

    @ViewBuilder
    private func botonSugerencia(_ s: SugerenciaQueSigue) -> some View {
        switch QueSigueRules.boton(de: s) {
        case .empezar:
            // Los dos «Empezar» (fija o sugerida) se ven igual: botón compacto de contorno. Una sola
            // acción primaria por pantalla, y aquí no es ninguna de estas.
            Button("Empezar") { arrancar { try await QueSigueRepository.shared.empezar(clave: s.clave) } }
                .buttonStyle(Self.estiloCompacto)
                .disabled(ocupado)
        case .abrirActividad:
            Button("Abrir") {
                if let id = QueSigueRules.actividadDe(s.href) { onOpenActivity(id) }
            }
            .buttonStyle(Self.estiloCompacto)
            .disabled(ocupado)
        case .abrirActividades:
            Button("Abrir") { onOpenActividades() }
                .buttonStyle(Self.estiloCompacto)
                .disabled(ocupado)
        case .ninguno:
            EmptyView()
        }
    }

    private var tarjetaPendientes: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Mis pendientes")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                Spacer()
                if !anotando {
                    Button {
                        NxHaptics.tick()
                        anotando = true
                    } label: {
                        Label("Anotar", systemImage: "plus")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.brandText)
                            .frame(minHeight: NxMetrics.minTap)
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("pendientes-anotar")
                }
            }
            if hayAgenda, let error {
                Text(error)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.dangerText)
            }
            if anotando {
            // Campo de 50 (como los botones) con el contorno del sistema, y «Agregar» como botón de contorno legible:
            // apagado se lee gris con su borde, no gris sobre gris.
            HStack(spacing: 8) {
                TextField("Anota un pendiente…", text: $texto)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .tint(NxColors.brand)
                    .padding(.horizontal, 12)
                    .frame(minHeight: NxMetrics.primaryButtonHeight)
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                    )
                    .accessibilityLabel("Anota un pendiente")
                NxSecondaryButton(
                    "Agregar",
                    enabled: !(ocupado || !QueSigueRules.pendienteValido(texto))
                ) { agregar() }
            }
            }
            ForEach(pendientes) { p in
                filaPendiente(p)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 6)
        .nxCardSurface()
    }

    private func agregar() {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        correr(porDefecto: "No se pudo guardar tu pendiente") {
            try await QueSigueRepository.shared.agregar(texto: limpio)
            await MainActor.run { texto = ""; anotando = false }
        }
    }

    private func filaPendiente(_ p: PendientePersonal) -> some View {
        HStack(spacing: 8) {
            Button {
                correr(porDefecto: "No se pudo palomear") { try await QueSigueRepository.shared.palomear(id: p.id) }
            } label: {
                Image(systemName: "square")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.fg2)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
            .disabled(ocupado)
            .accessibilityLabel("Palomear \(p.texto)")
            Text(p.texto)
                .font(.system(size: 15))
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
            Button("Empezar") { arrancar { try await QueSigueRepository.shared.empezarPendiente(id: p.id) } }
                .buttonStyle(Self.estiloCompacto)
                .disabled(ocupado)
            Button {
                correr(porDefecto: "No se pudo borrar") { try await QueSigueRepository.shared.borrar(id: p.id) }
            } label: {
                Image(systemName: "trash")
                    .font(.system(size: 15, weight: .regular))
                    .foregroundStyle(NxColors.muted)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Borrar \(p.texto)")
            .disabled(ocupado)
        }
    }
}
