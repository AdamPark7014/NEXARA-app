import SwiftUI

/// El detalle de una firma: aquí se decide. La lista solo avisa («Revisar ›»); Aprobar (la ÚNICA acción
/// primaria llena de la pantalla) y Rechazar viven abajo, después de ver QUÉ es, de QUIÉN, CUÁNTO y la
/// cadena completa de firmas.
///
///  · **Difícil por accidente, fácil a propósito**: aprobar es un toque; rechazar abre una hoja y pide motivo.
///  · **La firma sale cuando el servidor confirma**: al decidirse (o si otro la decide mientras tanto), la
///    fila desaparece del modelo y esta pantalla se cierra sola, volviendo a la lista con su aviso.
///
/// Orden de los botones (SISTEMA-APPS): secundario a la izquierda, primario a la derecha.
struct AprobacionDetalleView: View {
    @ObservedObject var modelo: AprobacionesModelo
    let aprobacionId: Int

    @Environment(\.dismiss) private var dismiss
    @State private var rechazando = false

    @MainActor private var fila: AprobacionesRules.Pendiente? { modelo.fila(aprobacionId) }

    var body: some View {
        Group {
            if let fila {
                ScrollView {
                    VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                        if let texto = modelo.errorDecision {
                            CintaDeDecision(texto: texto, fallo: true, onCerrar: { modelo.descartarAvisoDecision() })
                        }
                        cabecera(fila)
                        datos(fila)
                        if !fila.cadena.isEmpty { firmas(fila) }
                        if fila.cierraElFlujo {
                            MoreNotaDeAlcance(texto: "Tu firma es la última: después de ti no queda nadie.")
                        }
                        acciones(fila)
                    }
                    .padding(NxSpacing.screenH)
                }
            } else {
                // Ya se decidió (aquí o en otro lado): la pantalla se cierra sola.
                Color.clear
            }
        }
        .nxScreenBackground()
        .onChange(of: fila == nil) { _, yaNoEsta in
            if yaNoEsta { dismiss() }
        }
        .sheet(isPresented: $rechazando) {
            if let fila {
                HojaDeRechazo(
                    fila: fila,
                    onCancelar: { rechazando = false },
                    onConfirmar: { motivo in
                        rechazando = false
                        modelo.rechazar(fila.aprobacionId, motivo: motivo)
                    }
                )
            }
        }
    }

    // MARK: Bloques

    /// QUÉ es y CUÁNTO: título 22, de qué se trata y de quién (13 secundario), el importe grande y el
    /// ÚNICO chip de estado.
    private func cabecera(_ fila: AprobacionesRules.Pendiente) -> some View {
        let chip = fila.chipEspera
        return NxPanelShell(spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                Text(fila.titulo)
                    .font(NxType.titleLarge)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityAddTraits(.isHeader)
                NxStatusChip(text: chip.texto, tone: chip.tono)
                    .fixedSize()
            }
            if let concepto = fila.concepto {
                Text(concepto)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if fila.traeImporte {
                Text(fila.importe)
                    .font(.system(size: 28, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            } else {
                Text(AprobacionesRules.sinImporte)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(
            "\(fila.tituloCompleto). \(fila.traeImporte ? fila.importe : AprobacionesRules.sinImporte). \(fila.esperaTexto)"
        )
    }

    /// Los datos de la solicitud, una fila por dato con su separador.
    private func datos(_ fila: AprobacionesRules.Pendiente) -> some View {
        let rol = fila.solicitaRol == AprobacionesRules.sinDato ? nil : fila.solicitaRol
        return NxFormGroup(header: "Solicitud") {
            FilaDeDato(etiqueta: "Solicita", valor: fila.solicita, pie: rol)
            if let folio = fila.folio {
                NxInsetDivider()
                FilaDeDato(etiqueta: "Folio", valor: folio.replacingOccurrences(of: "Folio ", with: ""))
            }
            if fila.flujo != fila.titulo {
                NxInsetDivider()
                FilaDeDato(etiqueta: "Flujo", valor: fila.flujo)
            }
            if fila.recibida != AprobacionesRules.sinDato {
                NxInsetDivider()
                FilaDeDato(etiqueta: "Recibida", valor: fila.recibida)
            }
            if let paso = fila.pasoNumeros {
                NxInsetDivider()
                FilaDeDato(etiqueta: "Tu paso", valor: paso, pie: fila.pasoNombre)
            }
        }
    }

    /// Quién ya firmó, dónde estás tú y quién falta: una fila por paso, con su chip.
    private func firmas(_ fila: AprobacionesRules.Pendiente) -> some View {
        NxFormGroup(header: "Firmas") {
            ForEach(Array(fila.cadena.enumerated()), id: \.offset) { indice, paso in
                if indice > 0 { NxInsetDivider() }
                FilaDeFirma(paso: paso)
            }
        }
    }

    private func acciones(_ fila: AprobacionesRules.Pendiente) -> some View {
        let enviando = modelo.decidiendo == fila.aprobacionId
        let bloqueada = modelo.decidiendo != nil || modelo.aprobandoLote
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Rechazar", enabled: !bloqueada, fullWidth: true, tint: NxColors.dangerText) {
                    rechazando = true
                }
                NxPrimaryButton(enviando ? "Enviando…" : "Aprobar", loading: enviando, enabled: !bloqueada) {
                    modelo.aprobar(fila.aprobacionId)
                }
            }
            if bloqueada && !enviando {
                Text("Hay otra decisión en camino. Espera un momento.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }
}

// MARK: - Filas

/// Una fila de dato: la etiqueta a la izquierda y el valor a la derecha (15), con un pie opcional de 13
/// secundario bajo el valor (el puesto de quien solicita, el nombre del paso).
private struct FilaDeDato: View {
    let etiqueta: String
    let valor: String
    var pie: String? = nil

    var body: some View {
        HStack(alignment: .top, spacing: NxSpacing.m) {
            Text(etiqueta)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
            VStack(alignment: .trailing, spacing: 1) {
                Text(valor)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.trailing)
                    .fixedSize(horizontal: false, vertical: true)
                if let pie, !pie.trimmingCharacters(in: .whitespaces).isEmpty {
                    Text(pie)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.trailing)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Un paso de la cadena: quién firma (15 seminegrita), qué paso es o quién firmó (13 secundario) y un chip
/// con dónde va. El tuyo se distingue por el chip y el texto, no solo por el color.
private struct FilaDeFirma: View {
    let paso: AprobacionesRules.PasoCadena

    private var estadoDelPaso: (texto: String, tono: NxTone, icono: String) {
        if paso.esElTuyo { return ("Te toca a ti", .brand, "pencil.circle.fill") }
        switch paso.estado {
        case .aprobado: return ("Aprobada", .success, "checkmark.circle.fill")
        case .rechazado: return ("Rechazada", .danger, "xmark.circle.fill")
        case .pendiente: return ("Pendiente", .warning, "clock.fill")
        case .enEspera: return ("Aún no le toca", .neutral, "circle")
        }
    }

    private var detalle: String {
        if !paso.esElTuyo, paso.estado == .aprobado, let quien = paso.decidioNombre { return "Aprobó \(quien)" }
        return paso.nombre
    }

    var body: some View {
        let estado = estadoDelPaso
        HStack(alignment: .center, spacing: NxSpacing.s) {
            Image(systemName: estado.icono)
                .font(.system(size: 17, weight: .regular))
                .foregroundStyle(estado.tono.fg)
                .frame(width: 24)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(paso.aprobador)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            NxStatusChip(text: estado.texto, tone: estado.tono)
                .fixedSize()
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Hoja de rechazo

/// Rechazar cancela la instancia entera y avisa al solicitante con el motivo: confirmación aparte del botón
/// y motivo obligatorio. Es una `NxSheet` (antes, un diálogo propio): «Cancelar» arriba a la izquierda y
/// «Rechazar» arriba a la derecha, apagado —y diciendo por qué— hasta que haya motivo.
private struct HojaDeRechazo: View {
    let fila: AprobacionesRules.Pendiente
    let onCancelar: () -> Void
    let onConfirmar: (String) -> Void

    @State private var motivo = ""

    private var valido: Bool { AprobacionesRules.motivoValido(motivo) }

    var body: some View {
        NxSheet(
            title: "Rechazar solicitud",
            actionLabel: "Rechazar",
            actionEnabled: valido,
            disabledReason: "Escribe el motivo del rechazo (al menos \(AprobacionesRules.minimoMotivo) letras)",
            onCancel: onCancelar,
            onAction: { onConfirmar(motivo.trimmingCharacters(in: .whitespacesAndNewlines)) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxFormGroup(
                    footer: "La solicitud de \(fila.solicita) queda cancelada, no pasa al siguiente paso, "
                        + "y se le avisa con el motivo que escribas."
                ) {
                    NxFormRow(fila.tituloCompleto, detalle: fila.traeImporte ? fila.importe : nil)
                }
                CampoDelineado(
                    etiqueta: "Motivo",
                    texto: $motivo,
                    ayuda: "Por ejemplo: falta la factura del proveedor.",
                    multilinea: true,
                    minLineas: 2,
                    fondo: NxColors.surface
                )
            }
        }
    }
}
