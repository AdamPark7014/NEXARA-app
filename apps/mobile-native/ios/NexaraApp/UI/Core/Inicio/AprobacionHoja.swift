import SwiftUI
import UIKit

/// La hoja de detalle de una aprobación (dirección v2, decisión 5): el monto en 28 negrita, quién lo pide, en qué
/// paso va y cuánto lleva esperando; «Aprobar» de 56 pt y «Rechazar» con su motivo obligatorio. Es el ÚNICO camino
/// para lo de dinero grande o sin importe conocido; lo rutinario (bajo $5,000) también se aprueba deslizando desde
/// la lista. Espejo de `AprobacionHoja.kt` de Android.
///
/// La decisión la toma `AprobacionesRepository.decidir` y la API manda: un 403 o «ya fue decidida» se enseña tal
/// cual y la hoja se queda abierta. Rechazar cancela la solicitud entera y avisa a quien la pidió, por eso pide un
/// motivo (al menos `AprobacionesRules.minimoMotivo` letras) antes de dejar confirmar.
struct AprobacionHoja: View {
    let espera: InicioV2Rules.Espera
    /// Por qué esta persona no puede aprobarlo (gasto propio…): sin «Aprobar», con la razón a la vista.
    var motivoNoAprobar: String?
    /// Abre directo en el motivo del rechazo (la acción «Rechazar» de VoiceOver).
    var iniciarRechazando: Bool
    let onCerrar: () -> Void
    /// Ya se decidió (aprobada o rechazada): quien la abrió quita la fila y recarga.
    let onDecidida: () -> Void

    @State private var enviando = false
    @State private var mensajeError: String?
    @State private var rechazando: Bool
    @State private var motivo = ""
    @FocusState private var enfocado: Bool

    init(
        espera: InicioV2Rules.Espera,
        motivoNoAprobar: String? = nil,
        iniciarRechazando: Bool = false,
        onCerrar: @escaping () -> Void,
        onDecidida: @escaping () -> Void
    ) {
        self.espera = espera
        self.motivoNoAprobar = motivoNoAprobar
        self.iniciarRechazando = iniciarRechazando
        self.onCerrar = onCerrar
        self.onDecidida = onDecidida
        _rechazando = State(initialValue: iniciarRechazando)
    }

    private var motivoValido: Bool { AprobacionesRules.motivoValido(motivo) }

    var body: some View {
        NxSheet(title: "Aprobación", cancelLabel: "Cerrar", dismissDisabled: enviando, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.l) {
                encabezado
                detalle
                avisos
                acciones
            }
        }
        .task {
            if iniciarRechazando {
                try? await Task.sleep(nanoseconds: 450_000_000)
                enfocado = true
            }
        }
        .onChange(of: mensajeError) { _, nuevo in
            if let nuevo { UIAccessibility.post(notification: .announcement, argument: nuevo) }
        }
    }

    // MARK: Piezas

    private var encabezado: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(espera.importeTexto ?? "Importe sin dato")
                .font(.system(.title, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .accessibilityLabel("Importe \(espera.importeTexto ?? "sin dato")")
            Text(espera.titulo)
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            if let flujo = espera.pendiente?.flujo, flujo != espera.titulo {
                Text(flujo)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var detalle: some View {
        if let p = espera.pendiente {
            NxAgrupada {
                NxFila(titulo: "Lo pide", subtitulo: quienLoPide(p))
                NxAgrupadaDivisor()
                NxFila(titulo: "Va en", subtitulo: p.paso + (p.cierraElFlujo ? " · tu firma es la última" : ""))
                NxAgrupadaDivisor()
                NxFila(titulo: "Espera", subtitulo: "\(p.esperaTexto) · llegó \(p.recibida)")
            }
        }
    }

    private func quienLoPide(_ p: AprobacionesRules.Pendiente) -> String {
        p.solicitaRol == AprobacionesRules.sinDato ? p.solicita : "\(p.solicita) · \(p.solicitaRol)"
    }

    @ViewBuilder
    private var avisos: some View {
        if let motivoNoAprobar {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "info.circle")
                    .foregroundStyle(NxColors.infoText)
                    .accessibilityHidden(true)
                Text(motivoNoAprobar)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        }
        if let mensajeError {
            Text(mensajeError)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("aprobacion-hoja-error")
        }
    }

    @ViewBuilder
    private var acciones: some View {
        if rechazando {
            panelDeRechazo
        } else {
            botones
        }
    }

    private var botones: some View {
        VStack(spacing: 12) {
            if motivoNoAprobar == nil {
                BotonDeHoja(titulo: "Aprobar", estilo: .primario, cargando: enviando) {
                    decidir(aprobar: true, motivo: nil)
                }
                .accessibilityIdentifier("aprobacion-hoja-aprobar")
            }
            BotonDeHoja(titulo: "Rechazar", estilo: .contornoRojo, deshabilitado: enviando) {
                NxHaptics.tick()
                rechazando = true
                enfocado = true
            }
            .accessibilityIdentifier("aprobacion-hoja-rechazar")
        }
    }

    private var panelDeRechazo: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("¿Por qué lo rechazas?")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            Text("Se le avisa a quien lo pidió, con tu motivo.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            TextField("Motivo", text: $motivo, axis: .vertical)
                .lineLimit(2...5)
                .font(NxV2Type.cuerpo)
                .padding(12)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                        .strokeBorder(NxColors.borderStrong, lineWidth: 1)
                )
                .focused($enfocado)
                .submitLabel(.done)
                .accessibilityIdentifier("aprobacion-hoja-motivo")
            if !motivoValido {
                Text("Escribe el motivo (al menos \(AprobacionesRules.minimoMotivo) letras).")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
            }
            BotonDeHoja(
                titulo: "Rechazar",
                estilo: .rojo,
                cargando: enviando,
                deshabilitado: !motivoValido
            ) {
                decidir(aprobar: false, motivo: motivo.trimmingCharacters(in: .whitespacesAndNewlines))
            }
            .accessibilityIdentifier("aprobacion-hoja-rechazar-confirmar")
            Button {
                NxHaptics.tick()
                rechazando = false
                enfocado = false
            } label: {
                Text("Volver")
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.brandText)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(enviando)
        }
    }

    // MARK: Decidir

    private func decidir(aprobar: Bool, motivo: String?) {
        guard let id = espera.aprobacionId, !enviando else { return }
        enviando = true
        mensajeError = nil
        Task { @MainActor in
            do {
                let respuesta = try await AprobacionesRepository.shared.decidir(aprobacionId: id, aprobar: aprobar, motivo: motivo)
                if aprobar { NxHaptics.exito() } else { NxHaptics.tick() }
                let dicho = AprobacionesRules.mensajeDeDecision(aprobado: aprobar, respuesta: respuesta)
                UIAccessibility.post(notification: .announcement, argument: dicho)
                onDecidida()
            } catch {
                NxHaptics.rechazo()
                enviando = false
                mensajeError = error.toUserMessage(fallback: "No se pudo registrar tu decisión")
            }
        }
    }
}

// MARK: - Botón de 56

/// Los botones de la hoja miden 56 (se tocan con guantes y sin mirar). Radio 12 del sistema.
private struct BotonDeHoja: View {
    enum Estilo {
        /// Relleno de marca: «Aprobar».
        case primario
        /// Relleno rojo: confirmar el rechazo.
        case rojo
        /// Contorno con letra roja: «Rechazar».
        case contornoRojo
    }

    let titulo: String
    let estilo: Estilo
    var cargando: Bool = false
    var deshabilitado: Bool = false
    let accion: () -> Void

    private var relleno: Color {
        if deshabilitado { return NxColors.border }
        switch estilo {
        case .primario: return NxColors.brand
        case .rojo: return NxColors.danger
        case .contornoRojo: return Color.clear
        }
    }

    private var letra: Color {
        if deshabilitado { return NxColors.muted }
        switch estilo {
        case .primario, .rojo: return Color.white
        case .contornoRojo: return NxColors.dangerText
        }
    }

    var body: some View {
        Button(action: accion) {
            ZStack {
                if cargando {
                    ProgressView().tint(letra)
                } else {
                    Text(titulo).font(NxV2Type.cuerpoFuerte)
                }
            }
            .foregroundStyle(letra)
            .frame(maxWidth: .infinity, minHeight: 56)
            .background(relleno, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(estilo == .contornoRojo && !deshabilitado ? NxColors.borderStrong : Color.clear, lineWidth: 1)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .disabled(deshabilitado || cargando)
        .accessibilityLabel(cargando ? "\(titulo), enviando" : titulo)
    }
}
