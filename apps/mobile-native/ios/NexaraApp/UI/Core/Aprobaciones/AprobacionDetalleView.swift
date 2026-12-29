import SwiftUI

/// El detalle de una aprobación: aquí se decide. La lista solo avisa (toda la fila abre este detalle); Aprobar (la ÚNICA acción
/// primaria llena de la pantalla) y Rechazar viven abajo, después de ver QUÉ es, de QUIÉN, CUÁNTO y la
/// cadena completa de aprobaciones. Si la cubres por delegación, arriba dice «Cubres a Luis · hasta el 14 dic».
///
///  · **Difícil por accidente, fácil a propósito**: aprobar es un toque; rechazar abre una hoja y pide motivo.
///  · **La aprobación sale cuando el servidor confirma**: al decidirse (o si otro la decide mientras tanto), la
///    fila desaparece del modelo y esta pantalla se cierra sola, volviendo a la lista con su aviso («Aprobada en
///    nombre de Luis» si decidió un delegado).
///  · **Lo que todavía no se puede se ve apagado y dice por qué** (`motivoNoAprobar`); el 403/400 del servidor se
///    enseña tal cual arriba, sin cola sin conexión.
///
/// Orden de los botones (SISTEMA-APPS): secundario a la izquierda, primario a la derecha.
struct AprobacionDetalleView: View {
    @ObservedObject var modelo: AprobacionesModelo
    let aprobacionId: Int

    @Environment(\.dismiss) private var dismiss
    @State private var rechazando = false

    @MainActor private var fila: AprobacionesRules.Pendiente? { modelo.fila(aprobacionId) }

    /// Quien mira, para la pista «nadie aprueba un gasto suyo» (el servidor tiene la última palabra).
    private var miUsuarioId: Int? { SessionStore.shared.currentUser.flatMap { Int($0.id) } }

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
                        if !fila.cadena.isEmpty { cadenaDeAprobaciones(fila) }
                        if fila.cierraElFlujo {
                            MoreNotaDeAlcance(texto: "Tu aprobación es la última: después de ti no queda nadie.")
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
        return NxProtagonista(spacing: NxSpacing.s) {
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
            // Delegación: a quién cubres y hasta cuándo, discreto (tono informativo, nunca de alarma).
            if let cubresA = fila.cubresA {
                Text(cubresA)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.infoText)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("aprobacion-detalle-cubres")
            }
            if fila.traeImporte {
                Text(fila.importe)
                    .font(NxFont.fijo(size: 28, weight: .bold))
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
        .accessibilityLabel(vozDeLaCabecera(fila))
    }

    /// Lo que lee VoiceOver de la cabecera: qué es, cuánto, a quién cubres (si aplica) y cuánto lleva esperando.
    private func vozDeLaCabecera(_ fila: AprobacionesRules.Pendiente) -> String {
        let importe = fila.traeImporte ? fila.importe : AprobacionesRules.sinImporte
        var partes: [String] = [fila.tituloCompleto, importe]
        if let cubresA = fila.cubresA { partes.append(cubresA) }
        partes.append(fila.esperaTexto)
        return partes.joined(separator: ". ")
    }

    /// Los datos de la solicitud, una fila por dato con su separador.
    private func datos(_ fila: AprobacionesRules.Pendiente) -> some View {
        let rol = fila.solicitaRol == AprobacionesRules.sinDato ? nil : fila.solicitaRol
        return NxAgrupada(titulo: "Solicitud") {
            if let ficha = fila.ficha, ficha.seAbre {
                NxAbreFicha(ficha: ficha) { abre in NxFila(titulo: "Ver completo", subtitulo: fila.titulo, chevron: abre) }
                NxAgrupadaDivisor()
            }
            FilaDeDato(etiqueta: "Solicita", valor: fila.solicita, pie: rol)
            if let folio = fila.folio {
                NxAgrupadaDivisor()
                FilaDeDato(etiqueta: "Folio", valor: folio.replacingOccurrences(of: "Folio ", with: ""))
            }
            if fila.flujo != fila.titulo {
                NxAgrupadaDivisor()
                FilaDeDato(etiqueta: "Flujo", valor: fila.flujo)
            }
            if fila.recibida != AprobacionesRules.sinDato {
                NxAgrupadaDivisor()
                FilaDeDato(etiqueta: "Recibida", valor: fila.recibida)
            }
            if let paso = fila.pasoNumeros {
                NxAgrupadaDivisor()
                FilaDeDato(etiqueta: "Tu paso", valor: paso, pie: fila.pasoNombre)
            }
        }
    }

    /// Quién ya aprobó (y en nombre de quién, si fue un delegado), dónde estás tú y quién falta: una fila por paso.
    private func cadenaDeAprobaciones(_ fila: AprobacionesRules.Pendiente) -> some View {
        NxAgrupada(titulo: "Aprobaciones") {
            ForEach(Array(fila.cadena.enumerated()), id: \.offset) { indice, paso in
                if indice > 0 { NxAgrupadaDivisor() }
                FilaDeFirma(paso: paso)
            }
        }
    }

    private func acciones(_ fila: AprobacionesRules.Pendiente) -> some View {
        let enviando = modelo.decidiendo == fila.aprobacionId
        let bloqueada = modelo.ocupado
        // Una acción que todavía no se puede se ve apagada y dice por qué (gasto propio, tope de dirección…).
        let noPuede = AprobacionesRules.motivoNoAprobar(fila, miUsuarioId: miUsuarioId)
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Rechazar", enabled: !bloqueada, fullWidth: true, tint: NxColors.dangerText) {
                    rechazando = true
                }
                NxPrimaryButton(enviando ? "Enviando…" : "Aprobar", loading: enviando, enabled: !bloqueada && noPuede == nil) {
                    modelo.aprobar(fila.aprobacionId)
                }
            }
            // ¿Falta algo para decidir? Se le pregunta a quien lo pidió, con el folio ya escrito.
            if PedirInformacionBoton.visible(fila, usuario: SessionStore.shared.currentUser) {
                PedirInformacionBoton(fila: fila, enabled: !bloqueada)
            }
            if let noPuede {
                Text(noPuede)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .accessibilityIdentifier("aprobacion-detalle-no-puede")
            } else if bloqueada && !enviando {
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

/// Un paso de la cadena: quién aprueba (15 seminegrita), qué paso es o quién aprobó (13 secundario) y un chip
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

    /// «Aprobó Sofía» o, si decidió un delegado, «Aprobó Sofía en nombre de Luis»; si no, el nombre del paso.
    private var detalle: String {
        if !paso.esElTuyo, paso.estado == .aprobado, let texto = paso.aproboTexto { return texto }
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
