import SwiftUI

/// Cancelar y corregir lo propio mientras nadie lo haya revisado (tanda 2 de «funciones que faltan», 20-12-2026).
///
/// Viáticos, gastos y solicitudes de vehículo comparten la regla del API: quien lo pidió puede **cancelarlo** (cambio de
/// estado, nunca borrado; queda en el historial) y **corregirlo** mientras esté Pendiente y sin tocar. Aquí viven las
/// reglas puras (se prueban en `SolicitudPropiaTests`) y la hoja de confirmación que usan las tres pantallas.
///
/// Las reglas locales son una pista para no ofrecer un botón que casi seguro va a fallar; la autoridad es el servidor, y su
/// 400 / 403 se enseña con sus palabras (`mensajeDeError`).
enum SolicitudPropiaRules {

    /// Largo máximo del motivo opcional que viaja al historial.
    static let motivoMaximo = 300

    /// El motivo listo para mandar: sin espacios de sobra y recortado; `nil` si quedó vacío (el servidor lo acepta vacío).
    static func motivoLimpio(_ texto: String?) -> String? {
        let limpio = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !limpio.isEmpty else { return nil }
        return String(limpio.prefix(motivoMaximo))
    }

    // MARK: Quién puede

    /// El creador de un gasto. Solo quien lo CREÓ lo corrige o lo cancela, no la persona a quien se le carga
    /// (`createdById` en el API); si la fila no dice quién lo creó, no se ofrece nada.
    static func creadorDelGasto(_ gasto: Gasto) -> Int? {
        gasto.createdById ?? gasto.createdBy?.id
    }

    /// «Cancelar solicitud» y «Editar» en un gasto: soy quien lo creó y sigue «Por aprobar».
    static func puedeCorregirGasto(_ gasto: Gasto, miId: Int?) -> Bool {
        guard let miId, miId > 0, gasto.idServidor != nil else { return false }
        guard let creador = creadorDelGasto(gasto), creador == miId else { return false }
        return GastosRules.estadoDe(gasto) == .pendiente
    }

    /// Lo mismo en un viático: lo pedí yo (no me lo asignaron), sigue Pendiente, sin firmas y sin folio contable. Es lo que
    /// el API exige (`origen = SOLICITUD`, `approvalStep = 0`, sin firmas en el rastro, sin asiento).
    static func puedeCorregirViatico(_ viatico: Viatico, miId: Int?) -> Bool {
        guard let miId, miId > 0, viatico.id > 0, viatico.usuarioId == miId else { return false }
        guard viatico.estaPendiente else { return false }
        if (viatico.approvalStep ?? 0) > 0 { return false }
        if !viatico.firmas.isEmpty { return false }
        if let origen = viatico.origen?.trimmingCharacters(in: .whitespaces).uppercased(), origen == "ASIGNACION" { return false }
        let folio = (viatico.contabilidadRef ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return folio.isEmpty
    }

    /// «Cancelar solicitud» en «Mis solicitudes» de vehículos: sigue pendiente (`GET vehicles/mis-vehiculos` solo trae las mías).
    static func puedeCancelarVehiculo(_ solicitud: SolicitudResumen) -> Bool {
        solicitud.id > 0 && solicitud.pendiente
    }

    // MARK: Errores

    /// El mensaje de un fallo al cancelar o corregir: el que escribió el servidor y, si no escribió ninguno, uno claro para
    /// cada caso (400 ya la revisaron, 403 no es tuya, 404 ya no existe, 409 cambió). Nunca un «HTTP 400» crudo.
    static func mensajeDeError(_ error: Error, fallback: String) -> String {
        if let api = error as? ApiError, case .http(let codigo, let cuerpo) = api {
            if [400, 403, 404, 409].contains(codigo), let servidor = ApiError.parseServerErrorBody(cuerpo) {
                return servidor
            }
            switch codigo {
            case 400: return "Ya la revisaron: ya no se puede cancelar ni corregir desde aquí."
            case 403: return "Solo quien la creó puede cancelarla o corregirla."
            case 404: return "Esa solicitud ya no existe."
            case 409: return "La solicitud cambió mientras la mirabas. Ábrela de nuevo."
            default: break
            }
        }
        return error.toUserMessage(fallback: fallback)
    }

    // MARK: Textos

    static let avisoCancelar = "Se cancela y deja de esperar aprobación. Queda en el historial; no se borra."
    static let avisoSinConexion = "Cancelar y corregir necesitan señal: el servidor revisa que nadie la haya tocado."
}

/// La hoja que pide confirmar «Cancelar solicitud», con un motivo opcional. La misma para gastos, viáticos y vehículos:
/// cada pantalla pone su título, el resumen de lo que se cancela y la llamada al API.
struct HojaCancelarSolicitud: View {
    /// «Cancelar viático», «Cancelar gasto»…
    let titulo: String
    /// Qué se cancela, en una línea («Hotel Casa Azul · $3,950.00»).
    let resumen: String
    /// Recibe el motivo ya limpio (`nil` si no lo escribió) y lanza lo que el API conteste.
    let onConfirmar: (String?) async throws -> Void
    /// Ya se canceló: la pantalla suelta la hoja y relee.
    let onListo: () -> Void
    /// «No cancelar».
    let onCerrar: () -> Void

    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    var body: some View {
        NxSheet(
            title: titulo,
            cancelLabel: "No cancelar",
            actionLabel: "Cancelar solicitud",
            actionEnabled: !enviando,
            actionLoading: enviando,
            size: .ajustada,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: confirmar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                NxPanelShell(spacing: NxSpacing.s) {
                    Text(resumen)
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(SolicitudPropiaRules.avisoCancelar)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }

                FinanzasCampoContorno(
                    etiqueta: "¿Por qué la cancelas? (opcional)",
                    texto: $motivo,
                    ayuda: "Queda en el historial para quien la revise.",
                    multilinea: true,
                    lineasMinimas: 2,
                    habilitado: !enviando,
                    fondo: NxColors.surface
                )

                if let error {
                    NxStatusDot(text: error, color: NxColors.dangerText, fontSize: 13, fontWeight: .semibold, maxLines: 4)
                }
            }
        }
        .accessibilityIdentifier("hoja-cancelar-solicitud")
    }

    private func confirmar() {
        guard !enviando else { return }
        enviando = true
        error = nil
        let limpio = SolicitudPropiaRules.motivoLimpio(motivo)
        Task {
            do {
                try await onConfirmar(limpio)
                enviando = false
                NxHaptics.exito()
                onListo()
            } catch {
                enviando = false
                self.error = SolicitudPropiaRules.mensajeDeError(error, fallback: "No se pudo cancelar la solicitud")
            }
        }
    }
}
