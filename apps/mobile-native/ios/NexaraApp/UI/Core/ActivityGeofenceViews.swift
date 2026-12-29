import SwiftUI
import UIKit

// Geocerca de la actividad: espejo de Android `ui/console/activities/ActivityGeofence.kt`
// (`GeocercaActividadCard`, `AlertaZonaFila` y `JustificarZonaDialog`). Mismos textos,
// tamaños y colores; las horas siempre en America/Mexico_City (`ActivityGeofence.horaDe`).

/// Textos y colores de la geocerca, iguales en la captura del ejecutor y en las
/// evidencias del equipo.
enum ActivityGeofenceUI {
    /// Texto de una salida de zona y de los errores: `danger-text` (AA).
    static let rojoTexto = NxColors.dangerText
    /// Fondo suave de alarma (`danger-soft`).
    static let fondoFuera = NxColors.dangerSoft

    /// Chip de la salida: «Justificada» (azul) o «Sin justificar» (ámbar).
    static func alertStatus(_ alert: ActivityGeofenceAlert) -> (label: String, icon: String, color: Color) {
        if alert.isJustified { return ("Justificada", "checkmark.seal", NxTone.info.fg) }
        return ("Sin justificar", "exclamationmark.bubble", NxTone.warning.fg)
    }

    /// Tono del chip de la salida (Android `NxStatusChip(…, NxTone.Info / Warning)`).
    static func alertTone(_ alert: ActivityGeofenceAlert) -> NxTone {
        if alert.revision == "objetada" { return .danger }
        return alert.isJustified ? .info : .warning
    }

    /// Chip de la zona según la última lectura (Android: «Dentro de 500 m»,
    /// «Fuera de zona» o «Esperando ubicación»).
    static func zoneStatus(_ state: ActivityGeofenceState) -> (label: String, icon: String, color: Color) {
        let chip = zoneChip(state)
        return (chip.text, chip.systemImage ?? "location", chip.tone.fg)
    }

    static func zoneChip(_ state: ActivityGeofenceState) -> (text: String, tone: NxTone, systemImage: String?) {
        switch state.dentro {
        case .some(true): return ("Dentro de \(state.radioM) m", .success, nil)
        case .some(false): return ("Fuera de zona", .danger, "location.slash")
        case .none: return ("Esperando ubicación", .neutral, nil)
        }
    }

    /// «120 m»; «— m» sin distancia (Android `"${d ?: "—"} m"`).
    static func distance(_ meters: Int?) -> String {
        "\(meters.map { String($0) } ?? "—") m"
    }
}

// MARK: - Piezas privadas

/// Alto de línea de Android: un `Text(fontSize = …)` sin estilo propio hereda el de
/// `bodyLarge` (24); en el diálogo, el de `bodyMedium` (20).
private extension View {
    func geoLinea(_ size: CGFloat, alto: CGFloat = 24) -> some View {
        lineSpacing(max(0, alto - size * 1.2))
    }
}

/// Icono + texto en una fila (Android `NxIconText`): icono de 1,25 × el tamaño de
/// letra, 6 de separación, centrados. Sin color hereda el de su contenedor.
private struct GeoIconText: View {
    let systemName: String
    let text: String
    var size: CGFloat
    var weight: Font.Weight = .regular
    var color: Color? = nil

    var body: some View {
        HStack(alignment: .center, spacing: 6) {
            Image(systemName: systemName)
                .font(.system(size: size, weight: .regular))
                .frame(width: size * 1.25, height: size * 1.25)
                .accessibilityHidden(true)
            Text(text)
                .font(NxFont.fijo(size: size, weight: weight))
                .geoLinea(size)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(color.map { AnyShapeStyle($0) } ?? AnyShapeStyle(HierarchicalShapeStyle.primary))
    }
}

/// Botón de texto: letra 15 SemiBold `brand-text`, sin fondo, 44 de toque, radio 12.
private struct GeoTextButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        GeoTextButtonBody(configuration: configuration)
    }
}

private struct GeoTextButtonBody: View {
    let configuration: ButtonStyleConfiguration
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? NxColors.brandText : NxColors.muted)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(minHeight: NxMetrics.minTap)
            .background(
                configuration.isPressed ? NxColors.brand.opacity(0.08) : Color.clear,
                in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }
}

// MARK: - Fila de una salida de zona

/// Una salida de zona (Android `AlertaZonaFila`): «Salió de zona», la hora y los metros
/// cada uno en su renglón, con su chip, si regresó, el motivo, la foto y
/// «Justificar con motivo y foto».
struct ActivityGeofenceAlertRow: View {
    let alert: ActivityGeofenceAlert
    /// Se conserva por compatibilidad: Android dice «Salió de zona» en la captura y
    /// en las evidencias del equipo.
    var firstPerson: Bool = true
    var photoTitle: String = "Foto de la justificación"
    /// Con él, tocar la foto la abre en grande.
    var onPhoto: ((CorePhotoItem) -> Void)? = nil
    /// Solo quien salió puede justificar.
    var onJustify: (() -> Void)? = nil

    private var hasta: Int { alert.maxDistanciaM }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .center, spacing: 6) {
                VStack(alignment: .leading, spacing: 2) {
                    GeoIconText(
                        systemName: "location.slash",
                        text: "Salió de zona",
                        size: 13,
                        weight: .semibold,
                        color: ActivityGeofenceUI.rojoTexto
                    )
                    Text(ActivityGeofence.horaDe(alert.detectedAt))
                        .font(NxFont.fijo(size: 12))
                        .foregroundStyle(NxColors.fg)
                    Text("hasta \(ActivityGeofenceUI.distance(hasta))")
                        .font(NxFont.fijo(size: 12, weight: .semibold))
                        .foregroundStyle(ActivityGeofenceUI.rojoTexto)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(
                    text: alert.estadoTexto,
                    tone: ActivityGeofenceUI.alertTone(alert)
                )
            }
            Text(
                alert.returnedAt != nil
                    ? "Regresó a las \(ActivityGeofence.horaDe(alert.returnedAt))"
                    : "Sigue fuera de la zona"
            )
            .font(NxFont.fijo(size: 12))
            .foregroundStyle(NxColors.muted)
            if alert.hasJustificationText {
                Text("Motivo: \(alert.justificacion ?? "")")
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(NxColors.fg)
                    .geoLinea(12)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let objecion = alert.textoObjecion {
                Text(objecion)
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(ActivityGeofenceUI.rojoTexto)
                    .geoLinea(12)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let url = alert.fotoUrl, !url.isEmpty {
                foto(url)
            }
            if let onJustify, !alert.isJustified {
                Button(action: onJustify) {
                    Text("Justificar con motivo y foto")
                }
                .buttonStyle(NxPillButtonStyle(fill: NxColors.brand, foreground: .white, fullWidth: true))
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }

    @ViewBuilder
    private func foto(_ url: String) -> some View {
        let imagen = AuthenticatedImage(url: url, contentMode: .fill, background: NxColors.sunken)
            .frame(width: 96, height: 96)
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            .accessibilityLabel("Foto de la justificación")
        if let onPhoto {
            Button {
                onPhoto(CorePhotoItem(title: photoTitle, url: url, time: alert.justificadaAt))
            } label: {
                imagen
            }
            .buttonStyle(.plain)
        } else {
            imagen
        }
    }
}

// MARK: - Tarjeta del ejecutor

/// «Ubicación de la actividad» (Android `GeocercaActividadCard`): punto de inicio, si
/// está dentro del radio, la última lectura, el recorrido (solo dirección lo recibe)
/// y las salidas de zona con su justificación. Va dentro del panel «Captura de
/// evidencias»: dibuja su propio fondo (tinte de marca, o rojo suave con una salida
/// abierta sin justificar). No pinta nada sin punto de inicio.
///
/// Se vuelve a pedir cada 2 minutos mientras el seguimiento sigue activo y la
/// pantalla está abierta.
struct ActivityGeofenceCard: View {
    let activityId: Int
    var refreshToken: Int = 0
    /// Cada lectura buena (Android `onEstado`): la captura la guarda para medir la salida.
    var onEstado: ((ActivityGeofenceState?) -> Void)? = nil

    @State private var state: ActivityGeofenceState?
    @State private var error: String?
    @State private var recargar = 0
    @State private var justifying: ActivityGeofenceAlert?
    @State private var photo: CorePhotoItem?

    /// Android: `delay(120_000)` entre lecturas.
    private static let refreshSeconds: UInt64 = 120
    /// Android: `puntos.take(6)`.
    private static let puntosVisibles = 6

    private var taskKey: String { "\(activityId)-\(refreshToken)-\(recargar)" }

    var body: some View {
        contenido
            .task(id: taskKey) {
                // Seguimiento paulatino: se refresca solo mientras la pantalla está abierta.
                while !Task.isCancelled {
                    await load()
                    if Task.isCancelled || state?.seguimientoActivo != true { break }
                    try? await Task.sleep(nanoseconds: ActivityGeofenceCard.refreshSeconds * 1_000_000_000)
                }
            }
            .sheet(item: $justifying) { alert in
                ActivityGeofenceJustifySheet(
                    activityId: activityId,
                    alert: alert,
                    onDone: { _, _ in recargar += 1 },
                    onClose: { cerrarJustificacion() }
                )
            }
            .fullScreenCover(item: $photo) { item in
                CorePhotoViewer(item: item)
            }
    }

    @ViewBuilder
    private var contenido: some View {
        if let state {
            // Sin punto de inicio no hay contra qué medir: Android no pinta nada.
            if state.origen != nil {
                tarjeta(state)
            }
        } else if let error {
            Text(error).nxSeVe(error)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.muted)
                .geoLinea(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            // Primera carga: Android no dibuja nada; esta vista sin alto solo sostiene la tarea.
            Color.clear.frame(height: 0)
        }
    }

    private func tarjeta(_ e: ActivityGeofenceState) -> some View {
        let radio = e.radioM
        let chip = ActivityGeofenceUI.zoneChip(e)
        let parrafo = e.exigeMismaUbicacion
            ? "La foto de salida solo se acepta a no más de \(radio) m del punto de inicio."
            : "La foto de salida lleva tu ubicación y no tiene que coincidir con el inicio."
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
                GeoIconText(
                    systemName: "scope",
                    text: "Ubicación de la actividad",
                    size: 15,
                    weight: .semibold,
                    color: NxColors.fg
                )
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: chip.text, tone: chip.tone, systemImage: chip.systemImage)
            }
            Text(parrafo)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.muted)
                .geoLinea(12)
                .fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 2) {
                Text("Inicio")
                    .font(NxFont.fijo(size: 12, weight: .bold))
                    .foregroundStyle(NxColors.muted)
                Text(ActivityGeofence.horaDe(e.origen?.at))
                    .font(NxFont.fijo(size: 12, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
            }
            if let ultimo = e.ultimo {
                VStack(alignment: .leading, spacing: 2) {
                    GeoIconText(
                        systemName: "location",
                        text: "Última ubicación",
                        size: 13,
                        weight: .semibold,
                        color: NxColors.fg
                    )
                    Text(ActivityGeofence.horaDe(ultimo.at))
                        .font(NxFont.fijo(size: 12))
                        .foregroundStyle(NxColors.fg)
                    Text("a \(ActivityGeofenceUI.distance(ultimo.distanciaM)) del inicio")
                        .font(NxFont.fijo(size: 12, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                }
            }
            if !e.puntos.isEmpty {
                Text(e.seguimientoActivo ? "Seguimiento cada ~10 min" : "Recorrido registrado")
                    .font(NxFont.fijo(size: 12, weight: .bold))
                    .foregroundStyle(NxColors.muted)
                ForEach(Array(e.puntos.prefix(ActivityGeofenceCard.puntosVisibles).enumerated()), id: \.offset) { _, punto in
                    filaPunto(punto, radio: radio)
                }
            } else if e.seguimientoActivo {
                Text("Aún no llega tu primer punto de seguimiento.")
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(NxColors.muted)
                    .geoLinea(12)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(Array(e.alertas.enumerated()), id: \.offset) { _, alerta in
                let justificar: (() -> Void)? = alerta.isJustified ? nil : { abrirJustificacion(alerta) }
                ActivityGeofenceAlertRow(
                    alert: alerta,
                    onPhoto: { photo = $0 },
                    onJustify: justificar
                )
            }
        }
        // Tarjeta única; el borde de alarma solo aparece con una salida abierta sin justificar.
        .nxCard(padding: 12, highlight: e.alertaAbiertaSinJustificar != nil ? NxColors.danger : nil)
    }

    private func filaPunto(_ punto: ActivityGeofencePoint, radio: Int) -> some View {
        let fuera = (punto.distanciaM ?? 0) > radio
        return VStack(alignment: .leading, spacing: 2) {
            Text(ActivityGeofence.horaDe(punto.at))
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.fg)
            Text(ActivityGeofenceUI.distance(punto.distanciaM))
                .font(NxFont.fijo(size: 12, weight: .semibold))
                .foregroundStyle(fuera ? ActivityGeofenceUI.rojoTexto : NxColors.verde)
        }
    }

    /// El diálogo se abre como el de Android: encima, sin la animación de hoja.
    private func abrirJustificacion(_ alerta: ActivityGeofenceAlert) {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) { justifying = alerta }
    }

    private func cerrarJustificacion() {
        var transaction = Transaction()
        transaction.disablesAnimations = true
        withTransaction(transaction) { justifying = nil }
    }

    @MainActor
    private func load() async {
        do {
            let nuevo = try await ActivityGeofenceRepository.shared.estado(activityId: activityId)
            state = nuevo
            error = nil
            onEstado?(nuevo)
        } catch {
            if Task.isCancelled { return }
            if let core = error as? CoreError, case .queuedOffline = core { return }
            self.error = error.toUserMessage(fallback: "No se pudo cargar la ubicación de la actividad")
        }
    }
}

// MARK: - Hoja de justificación

/// «¿Por qué saliste de la zona?» (Android `JustificarZonaDialog`): motivo (mínimo 5
/// caracteres) y una foto opcional tomada con la cámara. Hoja única (`NxSheet`, ronda 2): «Cancelar»
/// arriba a la izquierda y «Enviar» arriba a la derecha, que si está apagado dice por qué. La cámara
/// sí se abre a pantalla completa.
struct ActivityGeofenceJustifySheet: View {
    let activityId: Int
    let alert: ActivityGeofenceAlert
    /// Alerta actualizada (`nil` si quedó en la cola sin conexión) y el aviso que corresponde.
    let onDone: (ActivityGeofenceAlert?, String) -> Void
    /// Cierra sin animación (lo da quien presenta). Sin él se usa `dismiss`.
    var onClose: (() -> Void)? = nil

    @Environment(\.dismiss) private var dismiss
    @State private var motivo = ""
    @State private var photo: CapturedGeoPhoto?
    @State private var showsCamera = false
    @State private var saving = false
    @State private var error: String?

    private static let minMotivo = 5

    private var trimmed: String { motivo.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var listo: Bool { trimmed.count >= ActivityGeofenceJustifySheet.minMotivo }

    var body: some View {
        NxSheet(
            title: "¿Por qué saliste de la zona?",
            actionLabel: "Enviar",
            actionEnabled: listo && !saving,
            actionLoading: saving,
            disabledReason: "Escribe al menos \(ActivityGeofenceJustifySheet.minMotivo) caracteres de motivo.",
            size: .alta,
            dismissDisabled: saving,
            onCancel: { cerrar() },
            onAction: { Task { await submit() } }
        ) {
            VStack(alignment: .leading, spacing: 16) {
                Text("Tu encargado y dirección verán tu explicación.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup {
                    NxFormRow("Salida", trailing: {
                        Text(ActivityGeofence.horaDe(alert.detectedAt))
                            .font(NxType.bodyMedium)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                    })
                    NxInsetDivider()
                    NxFormRow("Se alejó hasta", trailing: {
                        Text(ActivityGeofenceUI.distance(alert.maxDistanciaM))
                            .font(NxType.bodyMedium)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                    })
                }
                ActivityOutlinedField(
                    label: "Motivo *",
                    text: $motivo,
                    placeholder: "Ej. Fui por material a la ferretería de enfrente",
                    minLines: 3,
                    enabled: !saving
                )
                if let photo {
                    Image(uiImage: photo.image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 120, height: 120)
                        .clipShape(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                        .accessibilityLabel("Foto para comprobar")
                }
                NxSecondaryButton(
                    photo == nil ? "Tomar foto para comprobarlo" : "Tomar otra foto",
                    systemImage: "camera",
                    enabled: !saving,
                    fullWidth: true
                ) {
                    error = nil
                    showsCamera = true
                }
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .fullScreenCover(isPresented: $showsCamera) {
            GeoPhotoCaptureView(
                title: "Foto para comprobar",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { captured in
                    photo = captured
                    showsCamera = false
                    return nil
                },
                onCancel: { showsCamera = false }
            )
        }
    }

    private func cerrar() {
        if let onClose {
            onClose()
        } else {
            dismiss()
        }
    }

    @MainActor
    private func submit() async {
        guard listo else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            let updated = try await ActivityGeofenceRepository.shared.justificar(
                activityId: activityId,
                alertId: alert.id,
                motivo: trimmed,
                fotoBase64: photo?.dataUrl
            )
            let message = updated == nil
                ? (CoreError.queuedOffline.errorDescription ?? "Sin conexión: se enviará al regresar la señal.")
                : "Justificación enviada."
            onDone(updated, message)
            cerrar()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo enviar la justificación")
        }
    }
}
