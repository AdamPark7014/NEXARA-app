import SwiftUI

// «No cumplidas por reprogramar» dentro de la bandeja de Aprobaciones (plan a 10, ola 2, 20-12-2026). Cada fila se elige con
// un toque en TODA la fila (se usa caminando), «Elegir todas» y «Reprogramar (n)» al pie, y el motivo en una hoja que se
// queda abierta mientras el servidor contesta. Reglas y textos en `NoCumplidasRules`; espejo de `NoCumplidasSeccion.kt`.
// Escrito sin Mac: compila y prueba el CI.

struct SeccionNoCumplidas: View {
    @ObservedObject var modelo: AprobacionesModelo
    @State private var pidiendoMotivo = false

    var body: some View {
        let items = modelo.noCumplidas
        let elegidas = modelo.elegidasNoCumplidas
        let enviando = modelo.reprogramandoLote

        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxAgrupada(titulo: items.count > 1 ? "\(NoCumplidasRules.titulo) · \(items.count)" : NoCumplidasRules.titulo, subtitulo: NoCumplidasRules.subtitulo) {
                ForEach(Array(items.enumerated()), id: \.element.id) { indice, item in
                    if indice > 0 { NxAgrupadaDivisor() }
                    FilaNoCumplida(
                        item: item,
                        marcada: elegidas.contains(item.id),
                        habilitada: !enviando,
                        onAlternar: { modelo.alternarNoCumplida(item.id) }
                    )
                }
            }
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton(
                    NoCumplidasRules.textoTodas(elegidas: elegidas.count, total: items.count),
                    enabled: !enviando,
                    fullWidth: true,
                    action: { modelo.alternarTodasNoCumplidas() }
                )
                NxPrimaryButton(
                    NoCumplidasRules.textoBoton(elegidas.count),
                    loading: enviando,
                    enabled: !elegidas.isEmpty && !enviando,
                    fullWidth: true,
                    action: { pidiendoMotivo = true }
                )
            }
        }
        .padding(.top, NxSpacing.sectionGap - NxSpacing.listGap)
        .sheet(isPresented: $pidiendoMotivo) {
            HojaReprogramarNoCumplidas(
                elegidas: elegidas.count,
                onCancelar: { pidiendoMotivo = false },
                onReprogramar: { motivo in
                    let falla = await modelo.reprogramarNoCumplidas(motivo: motivo)
                    if falla == nil { pidiendoMotivo = false }
                    return falla
                }
            )
        }
    }
}

private struct FilaNoCumplida: View {
    let item: NoCumplidasRules.Item
    let marcada: Bool
    let habilitada: Bool
    let onAlternar: () -> Void

    /// La fila abre la actividad y el círculo la elige; sin ficha que abrir, toda la fila elige.
    var body: some View {
        if NxFicha.actividad(item.id).seAbre {
            HStack(alignment: .top, spacing: 0) {
                NxAbreFicha(ficha: .actividad(item.id)) { _ in
                    datos
                        .padding(.leading, NxSpacing.screenH)
                        .padding(.vertical, NxSpacing.m)
                }
                Button(action: onAlternar) {
                    circulo
                        .padding(.top, NxSpacing.m)
                        .frame(minWidth: 56, minHeight: 56, alignment: .top)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(!habilitada)
                .accessibilityLabel("Elegir \(item.titulo)")
                .accessibilityAddTraits(marcada ? [.isButton, .isSelected] : .isButton)
            }
        } else {
            filaQueElige
        }
    }

    private var circulo: some View {
        Image(systemName: marcada ? "checkmark.circle.fill" : "circle")
            .font(.system(size: 22, weight: .regular))
            .foregroundStyle(marcada ? NxColors.brand : NxColors.muted)
    }

    private var datos: some View {
        HStack(alignment: .top, spacing: NxSpacing.m) {
            NxAvatar(nombre: item.responsable ?? item.titulo, url: item.avatarUrl, size: 40, estilo: .persona).nxCaraAbre(item.responsableId)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.titulo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                let linea = NoCumplidasRules.linea(item)
                if !linea.isEmpty {
                    Text(linea)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                }
                Text(NoCumplidasRules.fechas(item))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var filaQueElige: some View {
        Button(action: onAlternar) {
            HStack(alignment: .top, spacing: NxSpacing.m) {
                datos
                circulo.accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.m)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!habilitada)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(marcada ? [.isButton, .isSelected] : .isButton)
    }
}

/// Pide el motivo y reprograma. Abierta mientras se manda; si el servidor contesta con error lo enseña adentro y conserva lo
/// escrito. Un doble toque no manda dos veces.
private struct HojaReprogramarNoCumplidas: View {
    let elegidas: Int
    let onCancelar: () -> Void
    /// Devuelve `nil` si salió bien (quien llama cierra la hoja) o el mensaje del error.
    let onReprogramar: @MainActor (String) async -> String?

    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var valido: Bool { NoCumplidasRules.motivoValido(motivo) }

    var body: some View {
        NxSheet(
            title: NoCumplidasRules.tituloHoja(elegidas),
            actionLabel: "Reprogramar",
            actionEnabled: valido && !enviando,
            actionLoading: enviando,
            disabledReason: valido ? nil : "Escribe el motivo (mínimo \(NoCumplidasRules.minimoMotivo) letras).",
            dismissDisabled: enviando,
            swipeDisabled: enviando,
            onCancel: { if !enviando { onCancelar() } },
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text(NoCumplidasRules.avisoHoja)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NxSpacing.screenH)
                CampoDelineado(
                    etiqueta: "Motivo",
                    texto: $motivo,
                    ayuda: "Por ejemplo: se cruzó con la urgencia de Plaza Norte.",
                    multilinea: true,
                    minLineas: 3,
                    habilitado: !enviando,
                    fondo: NxColors.surface,
                    maxLargo: 500
                )
                CoreMotivoCounter(
                    count: motivo.trimmingCharacters(in: .whitespacesAndNewlines).count,
                    minimo: NoCumplidasRules.minimoMotivo
                )
                .padding(.horizontal, NxSpacing.screenH)
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(.horizontal, NxSpacing.screenH)
                }
            }
        }
    }

    private func enviar() {
        guard !enviando, valido else { return }
        enviando = true
        error = nil
        let escrito = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        Task { @MainActor in
            let falla = await onReprogramar(escrito)
            enviando = false
            if let falla { error = falla }
        }
    }
}
