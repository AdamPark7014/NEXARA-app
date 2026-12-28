import SwiftUI

// «Necesito un arquitecto, pero sin diseño de cámaras» (Adam, 25-12-2026): se dice o se escribe y el formulario de alta
// queda lleno. No crea la cuenta. Android `PerfilConIa.kt`.

@MainActor
final class PerfilIaModelo: ObservableObject {
    enum Paso { case reposo, grabando, transcribiendo, pensando }

    @Published var texto = ""
    @Published private(set) var paso = Paso.reposo
    @Published private(set) var ms = 0
    @Published var error: String?
    @Published private(set) var hecho: PerfilPropuesto?

    /// No hubo permiso: se ofrece ir a Ajustes.
    @Published private(set) var sinMicrofono = false
    /// El audio que no se pudo pasar a texto por la señal: se manda otra vez sin volver a hablar.
    @Published private(set) var pendiente: URL?

    private let grabador = GrabadorVoz()
    private var reloj: Task<Void, Never>?

    var ocupada: Bool { paso != .reposo }
    var armado: Bool { hecho?.roleKey != nil }

    /// `alCortarse`: llegó al tope de dos minutos o el sistema la cortó (una llamada).
    func grabar(alCortarse: @escaping () -> Void) async {
        guard !ocupada else { return }
        sinMicrofono = false
        switch GrabadorVoz.permiso() {
        case .negado:
            microfonoNegado()
            return
        case .noPreguntado:
            guard await GrabadorVoz.pedirPermiso() else {
                microfonoNegado()
                return
            }
        case .concedido:
            break
        }
        guard !ocupada else { return }
        guard grabador.iniciar() else {
            error = "No se pudo usar el micrófono. Ciérralo en otra app o escríbelo."
            return
        }
        tirarPendiente()
        error = nil
        ms = 0
        paso = .grabando
        NxHaptics.tick()
        reloj?.cancel()
        reloj = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 250_000_000)
                guard let self, self.paso == .grabando else { return }
                self.ms = self.grabador.transcurridoMs()
                if !self.grabador.sigueGrabando { alCortarse(); return }
            }
        }
    }

    private func microfonoNegado() {
        sinMicrofono = true
        error = "Sin permiso del micrófono. Escríbelo o actívalo en Ajustes."
    }

    func escribir(_ nuevo: String) {
        texto = String(nuevo.prefix(PersonalRules.maxPedido))
        error = nil
        sinMicrofono = false
    }

    private func tirarPendiente() {
        if let pendiente { try? FileManager.default.removeItem(at: pendiente) }
        pendiente = nil
    }

    func cerrar() {
        cancelarGrabacion()
        tirarPendiente()
    }

    func cancelarGrabacion() {
        reloj?.cancel()
        grabador.cancelar()
        if paso == .grabando { paso = .reposo }
    }

    /// Se transcribe y, si se entendió algo, el formulario se llena solo.
    func terminar(actual: PerfilActual?, onPerfil: @escaping (PerfilPropuesto) -> Void) async {
        guard paso == .grabando else { return }
        reloj?.cancel()
        let duracion = max(ms, grabador.transcurridoMs())
        guard let archivo = grabador.detener() else {
            paso = .reposo
            error = "Fue muy corto. Mantén el micrófono abierto mientras hablas."
            return
        }
        guard AsistenteIaRules.grabacionUtil(ms: duracion) else {
            try? FileManager.default.removeItem(at: archivo)
            paso = .reposo
            error = "Fue muy corto. Mantén el micrófono abierto mientras hablas."
            return
        }
        await transcribir(archivo, actual: actual, onPerfil: onPerfil)
    }

    /// El mismo audio, otra vez.
    func reintentarAudio(actual: PerfilActual?, onPerfil: @escaping (PerfilPropuesto) -> Void) async {
        guard !ocupada, let archivo = pendiente else { return }
        await transcribir(archivo, actual: actual, onPerfil: onPerfil)
    }

    private func transcribir(_ archivo: URL, actual: PerfilActual?, onPerfil: @escaping (PerfilPropuesto) -> Void) async {
        paso = .transcribiendo
        error = nil
        pendiente = nil
        do {
            let dictado = try await AsistenteIaRepository.shared.transcribir(archivo: archivo)
            paso = .reposo
            guard !dictado.isEmpty else {
                error = "No se entendió el audio. Habla más cerca o escríbelo."
                return
            }
            texto = String(AsistenteIaRules.unirDictado(actual: texto, dictado: dictado).prefix(PersonalRules.maxPedido))
            await armar(actual: actual, onPerfil: onPerfil)
        } catch {
            paso = .reposo
            self.error = error.toUserMessage(fallback: "No se pudo pasar el audio a texto")
            pendiente = FileManager.default.fileExists(atPath: archivo.path) ? archivo : nil
        }
    }

    func armar(actual: PerfilActual?, onPerfil: @escaping (PerfilPropuesto) -> Void) async {
        guard !ocupada, let pedido = PersonalRules.pedidoDePerfil(texto) else { return }
        paso = .pensando
        error = nil
        do {
            let perfil = try await AsistenteIaRepository.shared.proponerPerfil(pedido, actual: actual)
            hecho = perfil
            if perfil.roleKey != nil {
                texto = ""
                onPerfil(perfil)
                NxHaptics.exito()
            }
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo armar el perfil")
        }
        paso = .reposo
    }
}

/// Nexi, el campo con micrófono y lo que entendió.
struct PerfilConIa: View {
    @ObservedObject var ia: PerfilIaModelo
    let actual: PerfilActual?
    let onPerfil: (PerfilPropuesto) -> Void

    @FocusState private var enfocado: Bool

    var body: some View {
        NxAgrupada {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    PresenciaAsistente(estado: ia.ocupada ? .pensando : .reposo, talla: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ia.armado ? "¿Le cambiamos algo?" : "Dime qué perfil necesitas").font(NxType.titleMedium).foregroundStyle(NxColors.fg)
                        Text(ia.armado ? "Dilo y lo corrijo en el formulario." : "Yo lleno el formulario; tú pones el nombre y el correo.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if ia.paso == .grabando { grabando } else { entrada }
                if let error = ia.error {
                    Text(error).nxSeVe(error).font(NxType.bodyMedium).foregroundStyle(NxColors.dangerText).fixedSize(horizontal: false, vertical: true)
                    if ia.sinMicrofono {
                        NxTextButton("Abrir Ajustes") { GrabadorVoz.abrirAjustes() }
                    } else if ia.pendiente != nil {
                        NxTextButton("Mandar el audio otra vez") { Task { await ia.reintentarAudio(actual: actual, onPerfil: onPerfil) } }
                    }
                }
                if let hecho = ia.hecho, !ia.ocupada { respuesta(hecho) }
            }
            .padding(16)
        }
        .onDisappear { ia.cerrar() }
    }

    private var entrada: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                TextField(
                    "",
                    text: Binding(get: { ia.texto }, set: { ia.escribir($0) }),
                    prompt: Text(ia.armado ? "Ej.: que tampoco vea costos" : "Ej.: un arquitecto, pero que no vea el diseño de cámaras").foregroundColor(NxColors.muted),
                    axis: .vertical
                )
                .lineLimit(2...6)
                .font(NxType.bodyLarge)
                .foregroundStyle(NxColors.fg)
                .tint(NxColors.brand)
                .focused($enfocado)
                .disabled(ia.ocupada)
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(enfocado ? NxColors.brand : NxColors.border, lineWidth: enfocado ? 2 : 1))
                .accessibilityLabel("Qué perfil necesitas")
                .accessibilityIdentifier("perfil-ia-texto")
                Button {
                    enfocado = false
                    Task { await ia.grabar(alCortarse: terminar) }
                } label: {
                    Image(systemName: "mic.fill")
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(width: 56, height: 56)
                        .background(Circle().fill(ia.ocupada ? NxColors.muted : NxColors.brand))
                }
                .buttonStyle(.plain)
                .disabled(ia.ocupada)
                .accessibilityLabel("Dictar el perfil")
            }
            NxSecondaryButton(
                rotulo,
                loading: ia.ocupada,
                enabled: PersonalRules.pedidoDePerfil(ia.texto) != nil && !ia.ocupada,
                fullWidth: true
            ) {
                enfocado = false
                Task { await ia.armar(actual: actual, onPerfil: onPerfil) }
            }
            .accessibilityIdentifier("perfil-ia-llenar")
        }
    }

    private var rotulo: String {
        switch ia.paso {
        case .transcribiendo: return "Pasando a texto…"
        case .pensando: return "Llenando…"
        default: return ia.armado ? "Aplicar cambio" : "Llenar formulario"
        }
    }

    private var grabando: some View {
        let segundos = ia.ms / 1000
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                Circle().fill(NxColors.danger).frame(width: 12, height: 12)
                Text("Escuchando… di el puesto y lo que no debe ver")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Text(String(format: "%d:%02d", segundos / 60, segundos % 60)).font(NxType.titleSmall).monospacedDigit().foregroundStyle(NxColors.fg)
            }
            .accessibilityElement(children: .combine)
            HStack {
                NxTextButton("Cancelar") { ia.cancelarGrabacion() }
                Spacer()
                NxSecondaryButton("Terminar", systemImage: "stop.fill") { terminar() }
            }
        }
    }

    private func terminar() {
        Task { await ia.terminar(actual: actual, onPerfil: onPerfil) }
    }

    private func respuesta(_ p: PerfilPropuesto) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if ia.armado {
                // Sin la IA no hay palomita: el aviso y el «hecho» juntos se contradecían.
                if p.origen == "regla" {
                    renglon("exclamationmark.circle", NxColors.warningText, "La IA no contestó y se llenó con reglas básicas. Revísalo antes de guardar. " + (p.resumen ?? ""))
                } else {
                    renglon("checkmark.circle.fill", NxColors.brand, p.resumen ?? "")
                }
            } else {
                renglon("exclamationmark.circle", NxColors.warningText, p.resumen ?? "")
            }
            ForEach(p.avisos ?? [], id: \.self) { renglon("exclamationmark.circle", NxColors.warningText, $0) }
        }
    }

    private func renglon(_ simbolo: String, _ tinta: Color, _ texto: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: simbolo).font(.system(size: 17)).foregroundStyle(tinta).frame(width: 20, height: 20).accessibilityHidden(true)
            Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Lo que trae el puesto, con un interruptor por parte. Lo apagado sale del menú de la web y de las apps.
struct QueVe: View {
    let partes: [ParteDelPerfil]
    let delTipo: [String]
    @Binding var ocultas: [String]

    @State private var abierto = false

    private var suyas: [ParteDelPerfil] { partes.filter { delTipo.contains($0.id) } }
    private var quitadas: [ParteDelPerfil] { suyas.filter { ocultas.contains($0.id) } }

    var body: some View {
        if !suyas.isEmpty {
            NxAgrupada {
                VStack(alignment: .leading, spacing: 0) {
                    Button { withAnimation(.easeInOut(duration: 0.2)) { abierto.toggle() } } label: { cabecera }
                        .buttonStyle(.plain)
                        .accessibilityHint(abierto ? "Cerrar" : "Abrir")
                        .accessibilityIdentifier("perfil-que-ve")
                    if abierto {
                        ForEach(suyas) { parte in
                            Toggle(isOn: Binding(
                                get: { !ocultas.contains(parte.id) },
                                set: { ocultas = PersonalRules.conParte(ocultas, parte.id, ve: $0) }
                            )) {
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(parte.etiqueta).font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                                    if let ayuda = parte.ayuda {
                                        Text(ayuda).font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
                                    }
                                }
                            }
                            .tint(NxColors.brand)
                            .frame(minHeight: 56)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 4)
                        }
                        Text("Inicio, Actividades, Asistencias y Chat son de todo el personal y no se quitan.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(16)
                    }
                }
            }
        }
    }

    private var cabecera: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Qué puede ver").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                Text(PersonalRules.cuantoVe(suyas: suyas.count, quitadas: quitadas.count)).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                if !quitadas.isEmpty {
                    Text("No verá: \(quitadas.map(\.etiqueta).joined(separator: ", "))")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: abierto ? "chevron.up" : "chevron.down").font(.system(size: 14, weight: .semibold)).foregroundStyle(NxColors.muted)
        }
        .multilineTextAlignment(.leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(minHeight: 56)
        .contentShape(Rectangle())
    }
}
